/**
 * The take kit: what a screen uses to record. One take at a time, started and
 * stopped by a tap (D1), its phase, elapsed time against the cap and level
 * while it runs, and exactly one ending once it is over, which the kit
 * records in its own step: no layer above keeps a copy of "a take is under
 * way" or compares snapshots to find where one ended.
 *
 * - `stepTakeKit(state, event, limits)` is the pure step; it embeds the
 *   voice note's (`./voice-note`), which embeds the take's (`./take`).
 * - `takeKit(ports, limits)` runs it over ports: the microphone
 *   (`takeRunner`, through the phone's one owner, `./owner`), the clock,
 *   and `keep`, which is the screen's: where a take's audio is kept and
 *   under which id.
 *
 * A screen's parameters, not copies: what each take answers (`start`'s
 * `answers`, carried to its ending), the cap and the minimum (`limits`).
 * One current take or many, Redo, Let go and playing a take back are the
 * take pattern's (`./take-pattern`), which embeds this step.
 *
 * The properties every trace of the kit keeps (VC2, VC3) are `./properties`.
 */
import { assertNever } from "@some-ui/core-utils"

import { keepOrHold } from "./held-takes"
import type { MicOwner } from "./owner"
import type { RecordingFailure, StartRecording, Take } from "./recorder"
import { RECORDING_FAILURE_COPY } from "./recorder"
import type { TakeDeadlines, TakeLimits, TakeSignal } from "./take"
import { takeRunner } from "./take"
import { reportTakeEnded } from "./take-outcomes"
import type {
  TakeEnding,
  VoiceNoteEffect,
  VoiceNoteEvent,
  VoiceNoteOutcome,
  VoiceNoteState,
} from "./voice-note"
import {
  initialVoiceNote,
  stepVoiceNote,
  takeEnding,
  VOICE_NOTE_SAID,
} from "./voice-note"

/** How the last take ended: one per take, `seq` counting them. */
export type TakeEnded = {
  readonly seq: number
  /** What the take answers: `start`'s `answers`. */
  readonly answers: string
  readonly ending: TakeEnding
  /** Where `keep` put it, when `ending` is `kept`. */
  readonly id: string | null
  /** Why the microphone refused it, when `ending` is `blocked`. */
  readonly reason: RecordingFailure | null
  /**
   * Not kept, and its audio held in memory until the person keeps it or
   * throws it away (FP1, `./held-takes`): the app says so, over any screen.
   */
  readonly held?: true
  /** D4: kept, measured (`Recording.metered`), and never reached `HEARD_FLOOR`. */
  readonly unheard: boolean
}

/**
 * Below this level (`Recording.level`, 0 to 1) the microphone hears no
 * talking: speech reads 0.2 and up, a room's hum and a TV across it lower.
 * A take's loudest moment must reach it to count as heard (D4), and Game
 * Week's quiet stop reads the same line. To tune from the peaks CK2's
 * outcome events carry (CK2, #2381; `./take-outcomes`).
 */
export const HEARD_FLOOR = 0.12

export type TakeKitState = {
  readonly note: VoiceNoteState
  /** What the take under way, or the last one, answers. */
  readonly answers: string
  /** The id `keep` gave the take being kept. */
  readonly keptId: string | null
  /**
   * The loudest measured level the take under way, or the last one,
   * reached; null while no read of it was measured.
   */
  readonly peak: number | null
  /**
   * When the take under way, or the last one, was started, by the runtime's
   * clock; null when the start carried no time (a test's).
   */
  readonly startedAt: number | null
  /** From that start to the microphone opening; null until it opens. */
  readonly readyMs: number | null
  /** The recording's length as the recorder handed it over; null until then. */
  readonly durationMs: number | null
  readonly ended: TakeEnded | null
}

/** What `keep` answers: the take's id once kept, or why it was not. */
export type KeepResult =
  | { readonly outcome: "kept"; readonly id: string }
  | {
      readonly outcome: Extract<VoiceNoteOutcome, "full" | "failed">
      /** Its audio is held (`./held-takes`), as the runtimes answer. */
      readonly held?: true
    }

export type TakeKitEvent =
  | {
      readonly type: "start"
      readonly answers: string
      /** When, by the runtime's clock (`ports.now`); a test may leave it out. */
      readonly at?: number | undefined
    }
  /** D1: a tap starts a take when none is under way, and stops one that is. */
  | {
      readonly type: "tap"
      readonly answers: string
      /** As `start`'s. */
      readonly at?: number | undefined
    }
  | { readonly type: "stop" }
  /** The screen went: a take under way is kept. */
  | { readonly type: "left" }
  | TakeSignal
  | { readonly type: "kept"; readonly result: KeepResult }
  /** The held take that ended `seq` is kept after all, under `id` (FP1). */
  | { readonly type: "keptLater"; readonly seq: number; readonly id: string }

export type TakeKitEffect =
  | Exclude<VoiceNoteEffect, { type: "save" }>
  | { readonly type: "keep"; readonly take: Take; readonly answers: string }

export const initialTakeKit: TakeKitState = {
  note: initialVoiceNote,
  answers: "",
  keptId: null,
  peak: null,
  startedAt: null,
  readyMs: null,
  durationMs: null,
  ended: null,
}

/** A take is under way from its start until its ending. */
function underway(note: VoiceNoteState): boolean {
  return note.kind === "taking" || note.kind === "saving"
}

type Next = {
  readonly state: TakeKitState
  readonly effects: ReadonlyArray<TakeKitEffect>
}

export function stepTakeKit(
  state: TakeKitState,
  event: TakeKitEvent,
  limits: TakeLimits
): Next {
  if (event.type === "keptLater") {
    const { ended } = state
    // A take that has ended since says its own ending.
    if (ended?.seq !== event.seq) return { state, effects: [] }
    const { held: _held, ...rest } = ended
    return {
      state: { ...state, ended: { ...rest, ending: "kept", id: event.id } },
      effects: [],
    }
  }
  const busy = underway(state.note)
  let { answers, keptId, peak, startedAt, readyMs, durationMs } = state
  let noteEvent: VoiceNoteEvent
  let held = false
  switch (event.type) {
    case "start":
    case "tap": {
      if (busy) {
        if (event.type === "start") return { state, effects: [] }
        noteEvent = { type: "stop" }
      } else {
        answers = event.answers
        keptId = null
        peak = null
        startedAt = event.at ?? null
        readyMs = null
        durationMs = null
        noteEvent = { type: "start", atMs: null }
      }
      break
    }
    case "kept": {
      const { result } = event
      keptId = result.outcome === "kept" ? result.id : null
      held = result.outcome !== "kept" && result.held === true
      noteEvent = { type: "saved", outcome: result.outcome }
      break
    }
    case "ticked": {
      if (busy && event.metered === true)
        peak = Math.max(peak ?? 0, event.level)
      noteEvent = event
      break
    }
    case "micOpened": {
      if (busy && readyMs === null && startedAt !== null)
        readyMs = Math.max(0, event.at - startedAt)
      noteEvent = event
      break
    }
    case "taken": {
      if (busy) durationMs = event.take.durationMs
      noteEvent = event
      break
    }
    case "stop":
    case "left":
    case "micFailed":
    case "takeFailed": {
      noteEvent = event
      break
    }
    default: {
      return assertNever(event)
    }
  }
  const next = stepVoiceNote(state.note, noteEvent, limits)
  const effects = next.effects.map((effect): TakeKitEffect =>
    effect.type === "save"
      ? { type: "keep", take: effect.take, answers }
      : effect
  )
  const ending = busy && !underway(next.state) ? takeEnding(next.state) : null
  const ended: TakeEnded | null =
    ending === null
      ? state.ended
      : {
          seq: (state.ended?.seq ?? 0) + 1,
          answers,
          ending,
          id: ending === "kept" ? keptId : null,
          reason: next.state.kind === "blocked" ? next.state.reason : null,
          ...(held ? { held: true as const } : {}),
          unheard: ending === "kept" && peak !== null && peak < HEARD_FLOOR,
        }
  if (
    next.state === state.note &&
    ended === state.ended &&
    answers === state.answers &&
    keptId === state.keptId &&
    peak === state.peak &&
    startedAt === state.startedAt &&
    readyMs === state.readyMs &&
    durationMs === state.durationMs
  ) {
    return { state, effects }
  }
  return {
    state: {
      note: next.state,
      answers,
      keptId,
      peak,
      startedAt,
      readyMs,
      durationMs,
      ended,
    },
    effects,
  }
}

/** A take as a screen shows it: the button, the time against the cap, the level. */
export type TakeKitView =
  | { readonly kind: "idle" }
  | { readonly kind: "opening" }
  | {
      readonly kind: "recording"
      readonly elapsedMs: number
      readonly capMs: number
      /** How loud the input is, 0 (silence) to 1. */
      readonly level: number
    }
  /** Stopped; being kept. */
  | { readonly kind: "keeping" }

export function takeKitView(
  state: TakeKitState,
  limits: TakeLimits
): TakeKitView {
  const { note } = state
  if (note.kind === "saving") return { kind: "keeping" }
  if (note.kind !== "taking") return { kind: "idle" }
  const { phase } = note
  switch (phase.kind) {
    case "opening": {
      return { kind: "opening" }
    }
    case "recording": {
      return {
        kind: "recording",
        elapsedMs: phase.elapsed,
        capMs: limits.maxMs,
        level: phase.level,
      }
    }
    case "finishing": {
      return { kind: "keeping" }
    }
    default: {
      return assertNever(phase)
    }
  }
}

/**
 * A screen's words for every ending: a sentence for each, and the
 * microphone's refusal by its reason. Closed: an ending added to `TakeEnding` fails to compile in every table
 * until it has words.
 */
export type TakeEndingWords = {
  readonly [Ending in Exclude<TakeEnding, "blocked">]: string
} & {
  readonly blocked: (reason: RecordingFailure) => string
  readonly unheard: string
}

/** The shared words, which a screen's table may start from. */
export const TAKE_ENDING_WORDS: TakeEndingWords = {
  ...VOICE_NOTE_SAID,
  blocked: (reason) => RECORDING_FAILURE_COPY[reason],
  unheard: "Kept, but I didn't hear you. Try it again.",
}

/** Said of a take not kept and held (FP1), whatever screen it was said on. */
const HELD_SAID =
  "Not kept yet. It's held while the app stays open, until you keep it or throw it away."

/** How `ended` is said in `words`. */
export function takeEndingSaid(
  words: TakeEndingWords,
  ended: TakeEnded
): string {
  if (ended.ending === "blocked") return words.blocked(ended.reason ?? "failed")
  if (ended.unheard) return words.unheard
  if (ended.held === true) return HELD_SAID
  return words[ended.ending]
}

export type TakeKitSnapshot = {
  readonly take: TakeKitView
  /** The last take to end, kept until the next one ends. */
  readonly ended: TakeEnded | null
  /** Why the microphone refuses, while it does. */
  readonly blocked: RecordingFailure | null
}

export type TakeKit = {
  /** The same object while nothing changed. */
  readonly getSnapshot: () => TakeKitSnapshot
  readonly subscribe: (listener: () => void) => () => void
  /** D1's gesture: starts a take answering `answers`, or stops the one under way. */
  readonly tap: (answers: string) => void
  /** Starts a take answering `answers`; nothing while one is under way. */
  readonly start: (answers: string) => void
  /** Stops the take under way and keeps it. */
  readonly stop: () => void
  /** The screen went: a take under way is kept. */
  readonly leave: () => void
}

export type TakeKitPorts = {
  /**
   * The screen recording, by the code's name for it (`jobs.pass`): what
   * each take's outcome says it came from (`./take-outcomes`).
   */
  readonly screen: string
  readonly startRecording: StartRecording
  /** Milliseconds since the epoch. */
  readonly now: () => number
  /**
   * Keeps a take's audio under an id of its own, then says how it went,
   * once. The kit records the ending; this decides only what is kept.
   */
  readonly keep: (
    take: Take,
    answers: string,
    done: (result: KeepResult) => void
  ) => void
  /** Defaults to the phone's one microphone. */
  readonly owner?: MicOwner | undefined
  /** Defaults to `takeRunner`'s own. */
  readonly deadlines?: TakeDeadlines | undefined
  /** How often the level and elapsed time are read while recording. */
  readonly tickMs?: number | undefined
}

export const TICK_MS = 200

/**
 * Runs `stepTakeKit` over the ports: it holds the microphone through
 * `takeRunner`, hands a finished take to `keep`, and decides nothing.
 */
export function takeKit(ports: TakeKitPorts, limits: TakeLimits): TakeKit {
  let state = initialTakeKit
  const listeners = new Set<() => void>()
  const snapshotOf = (): TakeKitSnapshot => ({
    take: takeKitView(state, limits),
    ended: state.ended,
    blocked: state.note.kind === "blocked" ? state.note.reason : null,
  })
  let snapshot = snapshotOf()

  const dispatch = (event: TakeKitEvent): void => {
    const next = stepTakeKit(state, event, limits)
    if (next.state !== state) {
      reportTakeEnded(ports.screen, state, next.state)
      state = next.state
      snapshot = snapshotOf()
      for (const listener of listeners) listener()
    }
    for (const effect of next.effects) {
      if (effect.type === "keep") {
        const take = { ...effect.take, saidAt: ports.now() }
        let seq = 0
        let first = true
        keepOrHold(
          (done) => {
            ports.keep(first ? effect.take : take, effect.answers, done)
            first = false
          },
          (result) => {
            dispatch({ type: "kept", result })
            seq = state.ended?.seq ?? 0
          },
          (id) => dispatch({ type: "keptLater", seq, id })
        )
      } else {
        runner.run(effect)
      }
    }
  }

  const runner = takeRunner(
    {
      startRecording: ports.startRecording,
      now: ports.now,
      tickMs: ports.tickMs ?? TICK_MS,
      maxMs: limits.maxMs,
      deadlines: ports.deadlines,
      owner: ports.owner,
    },
    dispatch
  )

  return {
    getSnapshot: () => snapshot,
    subscribe(listener): () => void {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    tap: (answers) => dispatch({ type: "tap", answers, at: ports.now() }),
    start: (answers) => dispatch({ type: "start", answers, at: ports.now() }),
    stop: () => dispatch({ type: "stop" }),
    leave: () => dispatch({ type: "left" }),
  }
}
