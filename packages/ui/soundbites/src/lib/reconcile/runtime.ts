/**
 * Runs the takes needing attention (`./model`) against home, through the
 * ports the build hands in (www's `lib/take-reconcile`), and the phone's
 * player. It owns the playback under way and turns each effect into a call
 * and each answer into an event; which answer still counts is
 * `stepReconcile`'s, by the read's, the play's and the act's numbers. Once
 * the screen is left, no answer reaches it.
 *
 * Delete is not run here: the build's own delete path (My data's, LA19)
 * deletes, and tells this runtime what went (`ports.deletes`), so a take
 * home deleted leaves the list.
 */
import { assertNever } from "@some-ui/core-utils"
import type { ManyRun } from "@some-ui/shared"
import type { Playback, Player, WatchPage } from "@some-ui/voice-capture"
import { readWhileShown } from "@some-ui/voice-capture"
import type { HearAgainAnswer } from "@soundbites/lib/hear-again/model"
import type { Refresh } from "@soundbites/lib/refresh"
import { checkAgainOf } from "@soundbites/lib/refresh"

import type {
  ActAnswer,
  AttentionRead,
  ReconcileAct,
  ReconcileEffect,
  ReconcileEvent,
  ReconcileIntent,
  ReconcileState,
} from "./model"
import { INITIAL_RECONCILE, stepReconcile } from "./model"
import { RECONCILE_WORDS } from "./words"

/** Home, as the takes needing attention reach it. Every call resolves. */
export type ReconcileHome = {
  /**
   * Every take home couldn't hear well that no act answers yet. `wanted`
   * says whether the answer is still wanted.
   */
  readonly takes: (wanted: () => boolean) => Promise<AttentionRead>
  /** Take `id`'s audio from home; null when home can't give it back now. */
  readonly audio: (id: string) => Promise<Blob | null>
  /** Tells home the owner's act on take `id`, kept for good there. */
  readonly act: (id: string, act: ReconcileAct) => Promise<ActAnswer>
  /** Asks home to hear take `id` again (#3339). */
  readonly hearAgain: (id: string) => Promise<HearAgainAnswer>
}

export type ReconcilePorts = {
  readonly home: ReconcileHome
  readonly player: Player
  /**
   * Hears each delete the build's delete path made, with the ids it has a
   * receipt for; returns the unsubscribe. Absent, nothing is deleted here.
   */
  readonly deletes?:
    | ((listener: (ids: ReadonlyArray<string>) => void) => () => void)
    | undefined
  /** The shell's refresh port: a pull reads the takes again (HERD2); absent, none. */
  readonly refresh?: Refresh | undefined
  /**
   * Whether the page is hidden, watched while a take's audio is being read
   * (VC4); the page's own (`onPageVisibility`) unless a test gives its own.
   */
  readonly page?: WatchPage | undefined
}

export type ReconcileRuntime = {
  readonly getSnapshot: () => ReconcileState
  readonly subscribe: (listener: () => void) => () => void
  readonly dispatch: (intent: ReconcileIntent) => void
  /** The screen is showing: reads. Returns the detach, which stops playing. */
  readonly attach: () => () => void
  /**
   * Keeps each of `ids` as it is, one at a time through the same act as a
   * take's own Keep (C2654), and resolves with how many home kept or had
   * nothing left to settle on, by home's answers. It rejects, so the
   * collection says the run didn't finish, when another act or ask is under
   * way (asking nothing) or home kept none of a run nobody stopped. Stops once the screen is left
   * (resolving with what it kept), the list is read again, or `goesOn` says
   * no (the collection's Stop, C2693), each after the take in hand.
   */
  readonly keepMany: ManyRun
  /** Stops take `id` playing, if it is: its row left the screen. */
  readonly hidden: (id: string) => void
}

export function createReconcile(ports: ReconcilePorts): ReconcileRuntime {
  let state = INITIAL_RECONCILE
  let attached = false
  let playback: Playback | null = null
  const listeners = new Set<() => void>()

  const send = (event: ReconcileEvent): void => {
    const next = stepReconcile(state, event)
    if (next.state !== state) {
      state = next.state
      for (const listener of listeners) listener()
    }
    for (const effect of next.effects) run(effect)
  }

  /** An answer, once it lands, while the screen still shows. */
  const later = <T>(
    answer: Promise<T>,
    event: (value: T) => ReconcileEvent
  ): void => {
    void answer.then((value) => {
      if (attached) send(event(value))
    })
  }

  function run(effect: ReconcileEffect): void {
    switch (effect.type) {
      case "readTakes": {
        const { seq } = effect
        const wanted = (): boolean => attached && state.seq === seq
        later(ports.home.takes(wanted), (read) => ({
          type: "takesRead",
          seq,
          read,
        }))
        return
      }
      case "readAudio": {
        const { play } = effect
        // Hidden before it answers, the play stops: nothing starts on return.
        const read = readWhileShown(
          ports.home.audio(effect.id),
          () => send({ type: "stop" }),
          ports.page
        )
        later(read, (audio) => ({
          type: "audioRead",
          play,
          audio,
        }))
        return
      }
      case "startPlayback": {
        const { play } = effect
        const started = ports.player.play(effect.audio)
        playback = started
        later(started.ended, () => {
          if (playback === started) playback = null
          return { type: "playEnded", play }
        })
        return
      }
      case "stopPlayback": {
        playback?.stop()
        playback = null
        return
      }
      case "sendHearAgain": {
        const { seq } = effect
        later(ports.home.hearAgain(effect.id), (answer) => ({
          type: "hearAgainAnswered",
          seq,
          answer,
        }))
        return
      }
      case "sendAct": {
        const { seq } = effect
        later(ports.home.act(effect.id, effect.act), (answer) => ({
          type: "actAnswered",
          seq,
          answer,
        }))
        return
      }
      default: {
        assertNever(effect)
      }
    }
  }

  const subscribe = (listener: () => void): (() => void) => {
    listeners.add(listener)
    return (): void => {
      listeners.delete(listener)
    }
  }

  /** Resolves once no act is under way, or the screen was left. */
  const actSettled = (): Promise<void> =>
    new Promise((resolve) => {
      const check = (): void => {
        if (state.acting !== null && attached) return
        off()
        resolve()
      }
      const off = subscribe(check)
      check()
    })

  // Read through a call: an await between reads can change it.
  const isAttached = (): boolean => attached

  const listed = (id: string): boolean =>
    state.read.kind === "read" &&
    state.read.page.takes.some((take) => take.id === id)

  async function keepMany(
    ids: ReadonlyArray<string>,
    goesOn: () => boolean
  ): Promise<number> {
    // Another act or ask is out: nothing is asked, and the collection says
    // the run didn't finish, never that home refused.
    if (state.acting !== null || state.hearAgain.asking !== null) {
      throw new Error("busy")
    }
    let kept = 0
    let refused = false
    for (const id of ids) {
      // Left, stopped, or the list is being read again: the rest wait.
      if (!attached || !goesOn() || state.read.kind !== "read") break
      if (!listed(id)) continue
      const asked = state.acts
      send({ type: "act", id, act: "keep", many: true })
      // The model took no act: nothing was asked.
      if (state.acts === asked) break
      await actSettled()
      // The detach while it waited ends the run, with nothing to say.
      if (!isAttached()) return kept
      // Counted by home's answer, never by what the list shows.
      const { said } = state
      if (said?.kind === "kept" || said?.kind === "settled") {
        kept += 1
      } else {
        // Home didn't take it, or wasn't told: the rest wait for another try,
        // and the page says why.
        refused = true
        break
      }
    }
    // None kept: the collection says the run didn't finish, the page why. One
    // that was stopped ended as asked, and says they are as before.
    if (kept === 0 && goesOn())
      throw new Error(refused ? "not kept" : "none asked")
    // One notice says how many: the take's own "kept" gives way to it.
    if (
      kept > 0 &&
      (state.said?.kind === "kept" || state.said?.kind === "settled")
    ) {
      send({ type: "keptMany", n: kept })
    }
    return kept
  }

  return {
    getSnapshot: () => state,
    subscribe,
    dispatch: (intent) => send(intent),
    keepMany,
    hidden(id): void {
      const { playback } = state
      if (playback.kind !== "quiet" && playback.id === id) {
        send({ type: "stop" })
      }
    },
    attach(): () => void {
      attached = true
      const unhear = ports.deletes?.((ids) => {
        if (attached) send({ type: "deleted", ids })
      })
      const unpull = ports.refresh?.({
        what: RECONCILE_WORDS.pullWhat,
        checkAgain: checkAgainOf({
          getSnapshot: () => state,
          subscribe,
          readAgain: () => send({ type: "readAgain" }),
        }),
      })
      send({ type: "entered" })
      return (): void => {
        unpull?.()
        unhear?.()
        send({ type: "left" })
        attached = false
        // A Keep on many waiting on an answer that won't come ends here.
        for (const listener of listeners) listener()
      }
    },
  }
}
