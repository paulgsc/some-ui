/**
 * Runs the recorder's machine (`machine.ts`) against the outside world. It
 * holds the handles (the take and the playback through the pattern's own
 * `takeRecording` and `takePlayback`, the page clock, home's feed), turns each
 * effect into a call on a port and each result into an event, and decides
 * nothing: whether a result still matters is `step`'s. Plain TypeScript, so
 * deleting React deletes none of this.
 *
 * What it starts it also ends: the page clock, the feed and the store's
 * word on bites it held run while the page is attached. While attached it
 * tells the feed what the recorder is on (`homeChoice`) each time that
 * changes, so home offers for the game on screen in the mode picked. A take under way
 * when the page is left is finished and kept, and its keep still runs after
 * the detach: the bite outlives the page.
 */
import { assertNever } from "@some-ui/core-utils"
import { reportNotKept } from "@some-ui/intent-kit"
import type {
  MicOwner,
  Player,
  StartRecording,
  TakeDeadlines,
} from "@some-ui/voice-capture"
import {
  takePlayback,
  takeRecording,
  tellLostTake,
} from "@some-ui/voice-capture"

import { zoneAt } from "./day"
import type { FeedPort } from "./feed"
import type {
  GameWeekEffect,
  GameWeekEvent,
  GameWeekIntent,
  GameWeekState,
} from "./machine"
import { homeChoice, initialState, step } from "./machine"
import type {
  BitesKeptPort,
  BiteStore,
  PrefsPort,
  DoneWaitingPort,
} from "./ports"

/** How often a bite's clock and level are read while it records. */
const TAKE_TICK_MS = 100

/** How often the page's clock moves: "how long ago", Undo's window. */
const PAGE_TICK_MS = 500

export type GameWeekPorts = {
  startRecording: StartRecording
  store: BiteStore
  /**
   * The bites that wait for home no more (GWR1): home holds them, refused
   * them, or their recording is gone. Required, so no screen counts them
   * against the limit for want of it.
   */
  doneWaiting: DoneWaitingPort
  /** Where each bite is kept (#4348); absent, each waits to go home. */
  kept?: BitesKeptPort | undefined
  feed: FeedPort
  prefs: PrefsPort
  /** Milliseconds since the epoch. */
  now: () => number
  /**
   * The phone's offset from UTC at a time, in minutes east; the device's
   * own (`zoneAt`) unless a test gives its own.
   */
  zone?: ((at: number) => number) | undefined
  newId: () => string
  /**
   * Calls `listener` at once with whether the page is hidden now, then on
   * each change. Returns an unsubscribe.
   */
  onVisibility: (listener: (hidden: boolean) => void) => () => void
  /** Plays a kept bite back; the kit's `audioPlayer` unless a test gives its own. */
  player?: Player | undefined
  /** The phone's one microphone unless a test gives its own. */
  owner?: MicOwner | undefined
  /** The microphone's deadlines unless a test gives its own. */
  deadlines?: TakeDeadlines | undefined
}

export type GameWeekRuntime = {
  getSnapshot: () => GameWeekState
  subscribe: (listener: () => void) => () => void
  dispatch: (intent: GameWeekIntent) => void
  /** The page is showing; returns the detach, which keeps a bite under way. */
  attach: () => () => void
}

export function createGameWeek(ports: GameWeekPorts): GameWeekRuntime {
  const zone = ports.zone ?? zoneAt
  const clock = (): { now: number; zone: number } => {
    const now = ports.now()
    return { now, zone: zone(now) }
  }
  const started = clock()
  let state = initialState(ports.prefs.read(), started.now, started.zone)
  const listeners = new Set<() => void>()
  // What home was last told the recorder is on, as its JSON; null while
  // the page is not attached.
  let told: string | null = null

  /** Tells home what the recorder is on, once per change, while attached. */
  function tellHome(): void {
    if (told === null) return
    const choice = homeChoice(state)
    const said = JSON.stringify(choice)
    if (said === told) return
    told = said
    ports.feed.choose(choice)
  }

  const dispatch = (event: GameWeekEvent): void => {
    const next = step(state, event)
    if (next.state !== state) {
      tellLostTake("game-week", state.takes.kit, next.state.takes.kit)
      state = next.state
      for (const listener of listeners) listener()
    }
    for (const effect of next.effects) run(effect)
    tellHome()
  }

  const take = takeRecording(
    {
      startRecording: ports.startRecording,
      now: ports.now,
      tickMs: TAKE_TICK_MS,
      owner: ports.owner,
      deadlines: ports.deadlines,
    },
    (signal) =>
      dispatch(
        signal.type === "taken"
          ? { ...signal, id: ports.newId(), at: ports.now() }
          : signal
      )
  )

  const playback = takePlayback(
    { audio: (id) => ports.store.audio(id), player: ports.player },
    dispatch
  )

  /**
   * Tells `step` of each bite the store held and has since kept, and what
   * the store keeps now, when that changed.
   */
  function reconcile(): void {
    const kept = state.keeping
      .filter(({ id, held }) => held && ports.store.isKept(id))
      .map(({ id }) => id)
    for (const id of kept) dispatch({ type: "kept", id })
    const bites = ports.store.getSnapshot()
    if (bites !== state.shelf) dispatch({ type: "stored", bites })
  }

  function run(effect: GameWeekEffect): void {
    switch (effect.type) {
      case "openMic":
      case "startClock":
      case "stopClock":
      case "finishTake":
      case "discardTake": {
        take.run(effect)
        return
      }
      case "loadAudio":
      case "playAudio":
      case "stopAudio": {
        playback.run(effect)
        return
      }
      case "keep": {
        const { bite, audio } = effect
        ports.store.keep(bite, audio).then(
          (outcome) => {
            switch (outcome) {
              case "kept": {
                dispatch({ type: "kept", id: bite.id })
                return
              }
              case "saved": {
                dispatch({ type: "keepFailed", id: bite.id, saved: true })
                return
              }
              default: {
                assertNever(outcome)
              }
            }
          },
          () => {
            // The page gone, its notice is read by nobody (VC6).
            if (state.page === "left") reportNotKept("gameBite")
            dispatch({ type: "keepFailed", id: bite.id, saved: false })
          }
        )
        return
      }
      case "amend": {
        ports.store.amend(effect.id, effect.fields, effect.holdUntil).then(
          (outcome) => {
            if (outcome === "on-its-way")
              dispatch({ type: "amendFailed", onItsWay: true })
          },
          () => dispatch({ type: "amendFailed", onItsWay: false })
        )
        return
      }
      case "release": {
        // Ignored: a bite whose release fails is still offered home once
        // its hold runs out (`holdUntil`), so nothing waits on this.
        ports.store.release(effect.id).catch(() => undefined)
        return
      }
      case "undo": {
        ports.store.undo(effect.id).then(
          (outcome) => {
            if (outcome === "on-its-way")
              dispatch({ type: "undoFailed", id: effect.id, onItsWay: true })
          },
          () => dispatch({ type: "undoFailed", id: effect.id, onItsWay: false })
        )
        return
      }
      case "savePrefs": {
        ports.prefs.save(effect.prefs)
        return
      }
      default: {
        assertNever(effect)
      }
    }
  }

  return {
    getSnapshot: () => state,
    subscribe(listener): () => void {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    dispatch,
    attach(): () => void {
      const unwatchPage = ports.onVisibility((hidden) => {
        dispatch({ type: hidden ? "hidden" : "shown" })
        // Back from the background: what ran out meanwhile closes now.
        if (!hidden) dispatch({ type: "clock", ...clock() })
      })
      dispatch({ type: "arrived" })
      told = ""
      const unwatchFeed = ports.feed.watch((feed) =>
        dispatch({ type: "fed", feed })
      )
      tellHome()
      const unwatchStore = ports.store.subscribe(reconcile)
      reconcile()
      const tellDoneWaiting = (): void => {
        const ids = ports.doneWaiting.getSnapshot()
        if (ids !== state.doneWaiting) dispatch({ type: "doneWaiting", ids })
      }
      const unwatchDoneWaiting = ports.doneWaiting.subscribe(tellDoneWaiting)
      tellDoneWaiting()
      const ticking = setInterval(
        () => dispatch({ type: "clock", ...clock() }),
        PAGE_TICK_MS
      )
      return () => {
        clearInterval(ticking)
        unwatchStore()
        unwatchDoneWaiting()
        told = null
        unwatchFeed()
        unwatchPage()
        dispatch({ type: "left" })
      }
    },
  }
}
