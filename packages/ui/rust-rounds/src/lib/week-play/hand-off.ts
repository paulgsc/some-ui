/**
 * A ticket worked through with a model the owner picks (RR35,
 * paulgsc/some-ui#4057, C2581): the `partner` case of the hand-off family
 * (`HandOff`, `@some-ui/core-utils`), kept with the attempt.
 *
 * - **Copying is the hand-off.** "Copy for any chat" puts the ticket on the
 *   clipboard (`lib/partner-copy`); once the copy lands, the hand-off is
 *   kept: `{ ticket, purpose, at }`. A copy that failed keeps nothing, and
 *   its text stays on screen to select by hand.
 * - **The return is asked, never seen.** The app can't see another app, so
 *   while a ticket's latest hand-off has no return, its screen asks "did
 *   you work it through with a model?": Claude, ChatGPT, Gemini, another,
 *   or not this time. The answer is the hand-off's `cameBack`; a later one
 *   to the same hand-off is the one that counts, and both stay kept.
 * - **Kept with the attempt, never a kind of its own** (C2551): every
 *   hand-off and return is appended to one list on this phone
 *   (`./store`'s `weekHandOffs`), which only grows, and folded into the
 *   week's send (`./spec`'s `handOffs`), which goes home with the rest of
 *   the week. The feedback reads it as how the owner worked, beside how
 *   well they understand, and never lowers that.
 * - **Said over the screen** (HS1): a copy that landed or failed, or a
 *   hand-off the phone couldn't keep, is the state's `notice`.
 *
 * The record's shapes are `./hand-off-record`. `stepHandOff` is the pure step; `handOffRuntime` runs it over the
 * clipboard and the store.
 */
import type { Pick as ForkPick } from "@rust-rounds/lib/decisions"
import { currentPick } from "@rust-rounds/lib/decisions"
import type { Week } from "@rust-rounds/lib/formats/week"
import { copyForPartner } from "@rust-rounds/lib/partner-copy"
import type { CameBack, CameBackWith, KeyedStorage } from "@some-ui/core-utils"
import { assertNever, createListeners } from "@some-ui/core-utils"

import type { HandOffMade, WeekHandOff } from "./hand-off-record"
import { PARTNER } from "./hand-off-record"
import type { OfWeek } from "./store"
import { ofWeek, weekHandOffs, weekPicks } from "./store"

/**
 * The hand-offs `made` holds, in the order they were made, each with its
 * latest return. A return that names no hand-off kept changes nothing.
 */
export function handOffsOf(
  made: ReadonlyArray<HandOffMade>
): ReadonlyArray<WeekHandOff> {
  const kept = new Map<string, WeekHandOff>()
  const key = (ticket: string, at: string): string => `${ticket}@${at}`
  for (const each of made) {
    if (each.kind === "handedOff") {
      const id = key(each.ticket, each.at)
      if (!kept.has(id)) {
        kept.set(id, { ticket: each.ticket, purpose: PARTNER, at: each.at })
      }
      continue
    }
    const id = key(each.ticket, each.handedOffAt)
    const handOff = kept.get(id)
    if (handOff === undefined) continue
    kept.set(id, { ...handOff, cameBack: { with: each.with, at: each.at } })
  }
  return [...kept.values()]
}

/** `ticket`'s latest hand-off, or undefined. */
function latestOf(
  handOffs: ReadonlyArray<WeekHandOff>,
  ticket: string
): WeekHandOff | undefined {
  let latest: WeekHandOff | undefined
  for (const each of handOffs) if (each.ticket === ticket) latest = each
  return latest
}

/** `ticket`'s latest hand-off, while it waits on its return; else null. */
export function awaitingReturn(
  handOffs: ReadonlyArray<WeekHandOff>,
  ticket: string
): WeekHandOff | null {
  const latest = latestOf(handOffs, ticket)
  return latest !== undefined && latest.cameBack === undefined ? latest : null
}

/** `ticket`'s latest hand-off that came back, or null. */
export function lastReturn(
  handOffs: ReadonlyArray<WeekHandOff>,
  ticket: string
): CameBack | null {
  return latestOf(handOffs, ticket)?.cameBack ?? null
}

type HandOffState = {
  /** Whether the owner's picks go in the copy: off until they switch it on. */
  readonly prediction: boolean
  /** A copy under way, by its sequence number, or null. */
  readonly copying: number | null
  /** The text of a copy the clipboard refused, to select by hand. */
  readonly failed: { readonly ticket: string; readonly text: string } | null
  /** This week's hand-offs, as kept. */
  readonly made: ReadonlyArray<HandOffMade>
  /** Said over the screen once. */
  readonly notice: "copied" | "notKept" | "failed" | null
}

type HandOffEvent =
  | { readonly type: "prediction"; readonly on: boolean }
  | { readonly type: "copy"; readonly ticket: string }
  | {
      readonly type: "cameBack"
      readonly ticket: string
      readonly with: CameBackWith
    }
  | { readonly type: "noticeDismissed" }

/** What the runtime reports back to the step. */
type HandOffSignal =
  | { readonly type: "copied"; readonly seq: number; readonly ticket: string }
  | {
      readonly type: "copyFailed"
      readonly seq: number
      readonly ticket: string
      readonly text: string
    }

type HandOffEffect =
  | {
      readonly type: "copy"
      readonly seq: number
      readonly ticket: string
      readonly text: string
    }
  | { readonly type: "keep"; readonly made: HandOffMade }

type HandOffInputs = {
  readonly week: Week
  /** The owner's pick at each of `ticket`'s forks, by fork from 1. */
  readonly picks: (ticket: string) => ReadonlyArray<ForkPick | null>
  /** Now, ISO. */
  readonly now: string
  /** The next copy's sequence number. */
  readonly seq: number
}

type HandOffStep = {
  readonly state: HandOffState
  readonly effects: ReadonlyArray<HandOffEffect>
}

/** The pure step. A signal from a copy that isn't the one under way is stale and changes nothing. */
function stepHandOff(
  state: HandOffState,
  event: HandOffEvent | HandOffSignal,
  inputs: HandOffInputs
): HandOffStep {
  const stay = { state, effects: [] }
  switch (event.type) {
    case "prediction": {
      return event.on === state.prediction
        ? stay
        : { state: { ...state, prediction: event.on }, effects: [] }
    }
    case "copy": {
      const ticket = inputs.week.tickets.find(({ id }) => id === event.ticket)
      if (ticket === undefined) return stay
      const text = copyForPartner({
        week: inputs.week,
        ticket,
        prediction: state.prediction ? inputs.picks(ticket.id) : null,
      })
      return {
        state: { ...state, copying: inputs.seq, failed: null },
        effects: [{ type: "copy", seq: inputs.seq, ticket: ticket.id, text }],
      }
    }
    case "copied": {
      if (event.seq !== state.copying) return stay
      const made: HandOffMade = {
        kind: "handedOff",
        ticket: event.ticket,
        at: inputs.now,
      }
      return {
        state: {
          ...state,
          copying: null,
          made: [...state.made, made],
          notice: "copied",
        },
        effects: [{ type: "keep", made }],
      }
    }
    case "copyFailed": {
      if (event.seq !== state.copying) return stay
      return {
        state: {
          ...state,
          copying: null,
          failed: { ticket: event.ticket, text: event.text },
          notice: "failed",
        },
        effects: [],
      }
    }
    case "cameBack": {
      // The latest hand-off, open or answered: a return said again is kept
      // beside the earlier, and the later counts.
      const of = latestOf(handOffsOf(state.made), event.ticket)
      if (of === undefined) return stay
      const made: HandOffMade = {
        kind: "cameBack",
        ticket: event.ticket,
        handedOffAt: of.at,
        with: event.with,
        at: inputs.now,
      }
      return {
        state: { ...state, made: [...state.made, made] },
        effects: [{ type: "keep", made }],
      }
    }
    case "noticeDismissed": {
      return state.notice === null
        ? stay
        : { state: { ...state, notice: null }, effects: [] }
    }
    default: {
      return assertNever(event)
    }
  }
}

export type HandOffPorts = {
  readonly week: Week
  readonly storage: KeyedStorage | null
  /** Milliseconds since the epoch. */
  readonly now: () => number
  /** Puts `text` on the clipboard: resolves once it is there. */
  readonly copy: (text: string) => Promise<void>
}

export type HandOffRuntime = {
  readonly getSnapshot: () => HandOffState
  readonly subscribe: (listener: () => void) => () => void
  readonly dispatch: (event: HandOffEvent) => void
}

/**
 * Runs the hand-offs of `ports.week`: owns the clipboard's wait, decides
 * which copy is stale by its sequence number, and keeps each hand-off and
 * return as it is made. One the phone couldn't keep is taken back off the
 * screen and said (`notKept`).
 */
export function handOffRuntime(ports: HandOffPorts): HandOffRuntime {
  const { week } = ports
  const kept = weekHandOffs(ports.storage)
  const picksKept = weekPicks(ports.storage)
  const listeners = createListeners()
  let seq = 0
  let state: HandOffState = {
    prediction: false,
    copying: null,
    failed: null,
    made: ofWeek(kept.list() ?? [], week.id),
    notice: null,
  }

  const picks = (ticket: string): ReadonlyArray<ForkPick | null> => {
    const ofThisWeek = ofWeek(picksKept.list() ?? [], week.id)
    const forks = week.tickets.find(({ id }) => id === ticket)?.forks ?? []
    return forks.map((_, index) => currentPick(ofThisWeek, ticket, index + 1))
  }

  function send(event: HandOffEvent | HandOffSignal): void {
    if (event.type === "copy") seq += 1
    const before = state
    const next = stepHandOff(state, event, {
      week,
      picks,
      now: new Date(ports.now()).toISOString(),
      seq,
    })
    state = next.state
    for (const effect of next.effects) {
      switch (effect.type) {
        case "copy": {
          ports.copy(effect.text).then(
            () =>
              send({ type: "copied", seq: effect.seq, ticket: effect.ticket }),
            () =>
              send({
                type: "copyFailed",
                seq: effect.seq,
                ticket: effect.ticket,
                text: effect.text,
              })
          )
          break
        }
        case "keep": {
          const row: OfWeek<HandOffMade> = { ...effect.made, week: week.id }
          if (kept.keep((all) => [...all, row]) === null) {
            state = {
              ...state,
              made: state.made.filter((each) => each !== effect.made),
              notice: "notKept",
            }
          }
          break
        }
        default: {
          assertNever(effect)
        }
      }
    }
    if (state !== before) listeners.notify()
  }

  return {
    getSnapshot: () => state,
    subscribe: listeners.add,
    dispatch: send,
  }
}
