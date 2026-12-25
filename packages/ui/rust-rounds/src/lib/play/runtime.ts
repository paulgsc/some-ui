/**
 * Runs the session's machine (`./machine`) against the outside world. It
 * holds the handles (the microphone's notes, the page's visibility), turns
 * each effect into a call on a port and each result into an event, and
 * decides nothing: whether a result still matters is `step`'s. Plain
 * TypeScript, so deleting React deletes none of this.
 *
 * Its ports (#2235): what is held and the log (`store`, through the one
 * kept-record reader), the microphone (`notes`: the phone's take pattern
 * and the notes it keeps), the clipboard, the clock, the page and the
 * engagement sink (`engage`). None of them is the network: every card
 * plays from what is on the phone.
 *
 * While attached, it tells ENGAGE's places runtime where on a card the
 * owner is (CLK14, `./place`), and the page hidden: a `taken` as a place
 * comes on, a `left` naming it as it goes, the screen gone included.
 *
 * Only an attached runtime acts: it hears the microphone from `attach` to its
 * detach and no longer. What it leaves unsettled (a take under way, a card
 * waiting on its note) is kept with the place, and the next opening settles
 * it from what the phone holds. Each route mount makes a runtime, and all of
 * them share one microphone, so a detached one that went on hearing it would
 * act on records a newer one now owns. Voice notes wait on the phone in the
 * microphone's own list, which the app's voice lane sends home (RR6,
 * #2237); sending the log home is RR7 (#2238).
 */
import { assertNever, runCopy } from "@some-ui/core-utils"
import type { EngagementEvent } from "@some-ui/engagement"
import { createPlaces, SCREEN_HANDOFF } from "@some-ui/engagement"
import type {
  PatternTake,
  TakePattern,
  TakePatternSnapshot,
} from "@some-ui/voice-capture"
import {
  initialTakePattern,
  ONE_TAKE,
  takePatternSnapshot,
} from "@some-ui/voice-capture"

import type { PlayEffect, PlayEvent, PlayIntent, PlayState } from "./machine"
import { initialState, step } from "./machine"
import type { CardPlace, CardView } from "./place"
import { cardPlace, viewCard } from "./place"
import type { Played } from "./played"
import type { RoundsStore } from "./store"

/**
 * The microphone's voice notes: the phone's take pattern, one take at a
 * time, each answering a card's line (`lineOf`), and the notes it keeps.
 */
export type NotesPort = {
  /** One current note per card (`per: "one"`), Redo and Let go. */
  readonly pattern: TakePattern
  /** The notes kept, as the pattern lists them; the same array while nothing changed. */
  readonly takes: {
    readonly getSnapshot: () => ReadonlyArray<PatternTake>
    readonly subscribe: (listener: () => void) => () => void
  }
  /**
   * The note kept on `line` at or after `since` (ms since the epoch), the
   * earliest such; null when the phone holds none.
   */
  readonly keptOn: (line: string, since: number) => string | null
  /**
   * Calls its argument with true once `keptOn` knows every note this phone
   * holds: at once when it does, as when this is absent. With false when the
   * phone couldn't read them; the next call has it try again.
   */
  readonly whenRead?: ((then: (read: boolean) => void) => void) | undefined
}

export type RustRoundsPorts = {
  readonly store: RoundsStore
  /**
   * The sessions home holds that this phone's log doesn't, as home last gave
   * them: other phones', and its own that have left it (HS4, #4050; LG2): the same array while nothing changed. Read as the
   * session opens and before each thing the person does, never between, so
   * nothing home says moves the screen under them (C2851), but once as the
   * phone comes to know which home it has (`playedAtHome`), before which none
   * is taken in: they may be another home's. Absent where no home is.
   */
  readonly fromHome?: () => ReadonlyArray<unknown>
  /**
   * What home says was played, over every sitting it holds (HS8, #4277):
   * `UNHEARD` before it has, `NOTHING_PLAYED` where the phone has no home,
   * `READING_HOME` until it knows whether it has, and the same object while
   * nothing changed. Read when `fromHome` is, and once more as `READING_HOME`
   * ends, a moment after the app starts, which `subscribe` tells of. Absent
   * where no home is.
   */
  readonly playedAtHome?: {
    readonly getSnapshot: () => Played
    readonly subscribe: (listener: () => void) => () => void
  }
  /**
   * The microphone; null in a build that has none (the viewer's sample on
   * Pages, #2241). There a card says what it would do in place of
   * the take button, so no take ever starts, and the session reads the
   * pattern at rest (`NO_MICROPHONE`).
   */
  readonly notes: NotesPort | null
  /** Puts `text` on the clipboard; rejects when it could not. */
  readonly copy: (text: string) => Promise<void>
  /** Milliseconds since the epoch. */
  readonly now: () => number
  readonly newId: () => string
  /**
   * Calls `listener` at once with whether the page is hidden now, then on
   * each change. Returns an unsubscribe.
   */
  readonly onVisibility: (listener: (hidden: boolean) => void) => () => void
  /** Where each card's places are told (`./place`): the app's engagement sink. */
  readonly engage: (event: EngagementEvent) => void
  /**
   * Whether this build reaches a home that runs programs; false on the
   * viewer's sample (Pages), where a card with no run says none comes with it.
   */
  readonly home: boolean
}

export type RustRoundsRuntime = {
  readonly getSnapshot: () => PlayState
  readonly subscribe: (listener: () => void) => () => void
  readonly dispatch: (intent: PlayIntent) => void
  /**
   * The screen is showing; returns the detach, after which the runtime hears
   * the microphone no more. What the detach leaves unsettled is kept with the
   * place, and the next opening settles it.
   */
  readonly attach: () => () => void
}

const iso = (ms: number): string => new Date(ms).toISOString()

const NONE: ReadonlyArray<PatternTake> = []

/** Where `notes` is null: the pattern at rest, as the kit makes it, and no notes. */
export const NO_MICROPHONE: {
  readonly snapshot: TakePatternSnapshot
  readonly takes: NotesPort["takes"]
} = {
  snapshot: takePatternSnapshot(initialTakePattern, ONE_TAKE),
  takes: { getSnapshot: () => NONE, subscribe: () => () => undefined },
}

/** Each line still waiting on its note, with when its take was started. */
function unsettled(state: PlayState): ReadonlyMap<string, number> {
  const { taking, pending, deskPending } = state
  return new Map(
    [...(taking === null ? [] : [taking]), ...pending, ...deskPending].map(
      ({ line, since }) => [line, since]
    )
  )
}

export function createRustRounds(ports: RustRoundsPorts): RustRoundsRuntime {
  const pattern = ports.notes?.pattern ?? null
  const notesNow = (): TakePatternSnapshot =>
    pattern?.getSnapshot() ?? NO_MICROPHONE.snapshot
  let state = initialState(
    ports.store.open(),
    { id: ports.newId(), startedAt: iso(ports.now()) },
    notesNow()
  )
  const listeners = new Set<() => void>()

  const send = (event: PlayEvent): void => {
    const next = step(state, event)
    if (next.state !== state) {
      state = next.state
      for (const listener of listeners) listener()
    }
    for (const effect of next.effects) run(effect)
  }

  let heardHome: ReadonlyArray<unknown> = []
  /** Takes in what home gave since it was last read: the sessions the log lacks, and what was played. */
  function hearHome(): void {
    const played = ports.playedAtHome?.getSnapshot() ?? state.atHome
    const isReading = played.missing.cards === "reading"
    const sessions = (isReading ? null : ports.fromHome?.()) ?? heardHome
    if (sessions === heardHome && played === state.atHome) return
    heardHome = sessions
    send({ type: "fromHome", sessions, played })
  }

  function run(effect: PlayEffect): void {
    switch (effect.type) {
      case "append": {
        send({
          type: "stored",
          record: "log",
          ok: ports.store.append(effect.head, effect.add),
        })
        return
      }
      case "hold": {
        send({
          type: "stored",
          record: "held",
          ok: ports.store.hold(effect.held),
        })
        return
      }
      case "savePlace": {
        send({
          type: "stored",
          record: "place",
          ok: ports.store.place({
            place: effect.place,
            taking: effect.taking,
            pending: effect.pending,
            desk: effect.desk,
            deskPending: effect.deskPending,
          }),
        })
        return
      }
      case "tapNote": {
        pattern?.tap(effect.line, effect.supersedes)
        return
      }
      case "stopNote": {
        pattern?.leave()
        return
      }
      case "playNote": {
        pattern?.play(effect.id)
        return
      }
      case "setAsideNote": {
        pattern?.letGo(effect.id, effect.place)
        return
      }
      case "copy": {
        runCopy(ports.copy, effect.seq, effect.text, send)
        return
      }
      default: {
        assertNever(effect)
      }
    }
  }

  /** Tells the card's place while the screen shows (`./place`); returns the stop. */
  function watchCard(): () => void {
    const places = createPlaces<CardPlace>(
      { pipeline: "rust-rounds", affordance: "card", surface: "apk" },
      () => new Date(ports.now()),
      ports.engage,
      SCREEN_HANDOFF
    )
    // A view starts here: a note the card already holds was said before it.
    let view: CardView = null
    const look = (): void => {
      view = viewCard(state, view, ports.now())
      places.at(cardPlace(view))
    }
    listeners.add(look)
    const stopSeen = ports.onVisibility(places.hidden)
    look()
    return (): void => {
      listeners.delete(look)
      stopSeen()
      places.at(null)
    }
  }

  /**
   * Takes in what home said once the phone knows whether it has a home, when
   * the session opened before it did; returns the stop.
   */
  function hearOnceRead(): () => void {
    const settle = (): void => {
      const isStillReading = state.atHome.missing.cards === "reading"
      const now = ports.playedAtHome?.getSnapshot().missing.cards
      if (isStillReading && now !== "reading") hearHome()
    }
    const stop = ports.playedAtHome?.subscribe(settle)
    settle()
    return (): void => stop?.()
  }

  // Before the first paint, so the menu opens on what both phones played.
  hearHome()

  return {
    getSnapshot: () => state,
    subscribe(listener): () => void {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    dispatch(intent): void {
      hearHome()
      send({ ...intent, at: iso(ports.now()) })
    },
    attach(): () => void {
      const stopNotes =
        pattern?.subscribe(() =>
          send({ type: "notes", view: pattern.getSnapshot() })
        ) ?? ((): void => undefined)
      // What changed between making the runtime and attaching it.
      send({ type: "notes", view: notesNow() })
      // Additions an earlier opening's log refused: written before any new one.
      if (state.notKept.log) {
        send({ type: "stored", record: "log", ok: ports.store.flush() })
      }
      // The take, and the cards and pastes an earlier opening left
      // unsettled: the phone may hold their notes, once it has read them.
      const left = unsettled(state)
      let here = true
      const settle = (): void => {
        const now = unsettled(state)
        // One settled since, or said again, is this opening's own.
        const lines = [...left].filter(
          ([line, since]) => now.get(line) === since
        )
        if (!here || lines.length === 0) return
        send({
          type: "reopened",
          found: lines.map(([line, since]) => ({
            line,
            note: ports.notes?.keptOn(line, since) ?? null,
          })),
          busy: notesNow().take.kind !== "idle",
        })
      }
      const whenRead = ports.notes?.whenRead
      if (whenRead === undefined) settle()
      else {
        // A read that failed is tried once more. Failing again, what waits is
        // settled by the notes the phone's list has, so a card can record.
        whenRead((read) => {
          if (read) settle()
          else if (here) whenRead(() => settle())
        })
      }
      const stopVisibility = ports.onVisibility((hidden) => {
        if (hidden) send({ type: "hidden" })
      })
      const stopPlaces = watchCard()
      const stopReading = hearOnceRead()
      // What home sent while the screen was away, then each write after.
      const hear = (): void => {
        send({ type: "held", held: ports.store.held() })
      }
      const stopHeld = ports.store.subscribe(hear)
      hear()
      return (): void => {
        here = false
        stopHeld()
        stopReading()
        stopVisibility()
        // The screen is gone: the place on it is left before what follows.
        stopPlaces()
        // Ends a take under way; its end is the next opening's to hear.
        send({ type: "left" })
        stopNotes()
      }
    },
  }
}
