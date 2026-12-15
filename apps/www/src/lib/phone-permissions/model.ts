/**
 * Settings › Permissions as a state machine (#3908): what the page knows of
 * each row, and what a tap or a reading does next. Pure; `./runtime` owns
 * the native port and runs the effects `step` returns.
 *
 * - A reading carries the generation it was asked in, so a late answer never
 *   lands over a newer one (the app came back to the front twice).
 * - Turning one on asks Android; a special access, which Android never asks
 *   about, says what it reads first (`disclose`). Where there is no
 *   question, it opens Android's screen for it; where Android may not ask again, it offers that
 *   screen, since no app can tell a no for good from a dismissed question.
 *   One at a time: a second tap while one is under way does nothing.
 * - While a tap waits on Android (`busy`), the page says what it waits on and
 *   offers to let go (`let-go`), which abandons the wait and reads again
 *   (CBT1, #3959): every wait ends in words or in the person's own way out.
 */
import { assertNever } from "@some-ui/core-utils"

import type {
  PhoneAsk,
  PhonePermission,
  PhonePermissionId,
  PhoneScreen,
  PhoneSpecial,
} from "./table"
import { PHONE_PERMISSION_IDS, PHONE_PERMISSIONS } from "./table"

/** Whether a row is on, as last read. */
export type Reading = "on" | "off" | "unknown"

/** A row the person can turn on: it has a reading. */
export type SwitchableId = {
  [K in PhonePermissionId]: (typeof PHONE_PERMISSIONS)[K]["kind"] extends
    | "prompt"
    | "special"
    ? K
    : never
}[PhonePermissionId]

/** A row turned on only in Android's own screen. */
export type SpecialId = {
  [
    K in PhonePermissionId
  ]: (typeof PHONE_PERMISSIONS)[K]["kind"] extends "special" ? K : never
}[PhonePermissionId]

/** What the native port reads, by what it reads it with. */
export type ReadKey =
  | { readonly by: "ask"; readonly ask: PhoneAsk }
  | { readonly by: "special"; readonly special: PhoneSpecial }

/**
 * Android's answer to an ask: `denied` when it would ask again; `blocked`
 * when it gives no sign it would (said no for good, anywhere in the app, or
 * the question dismissed, which Android tells apart to no app); and
 * `settings-only` where there is no question (notifications before 13).
 */
export type AskAnswer = "granted" | "denied" | "blocked" | "settings-only"

export type Note =
  /** Android's own screen for the app was opened. */
  | { readonly kind: "opened-screen"; readonly id: SwitchableId }
  /** Android may not ask again: its screen is offered, never opened unasked. */
  | { readonly kind: "offer-screen"; readonly id: SwitchableId }
  /**
   * A special access says what it reads and where it is kept before its
   * screen opens (Play's prominent disclosure, C2256); taking the offer
   * opens it.
   */
  | { readonly kind: "disclose"; readonly id: SpecialId }
  /** The person said no to Android's question. */
  | { readonly kind: "declined"; readonly id: SwitchableId }
  /** Asking, or opening the screen, didn't work. */
  | { readonly kind: "failed"; readonly id: SwitchableId }

/** What a tap waits on Android for: its question, or opening its screen. */
export type Busy = {
  readonly id: SwitchableId
  readonly on: "ask" | "open"
}

export type PermissionsState = {
  /** `unavailable`: this build of the app can't read them (no plugin). */
  readonly phase: "reading" | "ready" | "unavailable"
  readonly generation: number
  /** The phone these readings are from; null until the first read. */
  readonly phone: string | null
  readonly readings: Readonly<Partial<Record<SwitchableId, Reading>>>
  /** The row being turned on, and what it waits on, if any. */
  readonly busy: Busy | null
  readonly note: Note | null
}

export type PermissionsEvent =
  /** The page opened, or the app came back to the front. */
  | { readonly type: "read" }
  | {
      readonly type: "read-done"
      readonly generation: number
      readonly phone: string
      readonly readings: Readonly<Partial<Record<SwitchableId, Reading>>>
    }
  | { readonly type: "read-failed"; readonly generation: number }
  | { readonly type: "unavailable" }
  | { readonly type: "turn-on"; readonly id: SwitchableId }
  /** The person took the offer of Android's screen. */
  | { readonly type: "open-screen"; readonly id: SwitchableId }
  | {
      readonly type: "asked"
      readonly id: SwitchableId
      readonly answer: AskAnswer
    }
  | { readonly type: "opened"; readonly id: SwitchableId }
  | { readonly type: "turn-on-failed"; readonly id: SwitchableId }
  | { readonly type: "dismiss" }
  /** "Not now" while a tap waits on Android. */
  | { readonly type: "let-go" }

export type PermissionsEffect =
  | { readonly kind: "read"; readonly generation: number }
  | { readonly kind: "ask"; readonly id: SwitchableId; readonly ask: PhoneAsk }
  | {
      readonly kind: "open"
      readonly id: SwitchableId
      readonly screen: PhoneScreen
    }
  /** Lets go of the wait under way: its answer, if one comes, is never read. */
  | { readonly kind: "abandon" }

export type Stepped = {
  readonly state: PermissionsState
  readonly effects: ReadonlyArray<PermissionsEffect>
}

export const INITIAL: PermissionsState = {
  phase: "reading",
  generation: 0,
  phone: null,
  readings: {},
  busy: null,
  note: null,
}

// A parameter, so the row is read as the family, not as today's rows.
const canTurnOn = (row: PhonePermission): boolean =>
  row.kind === "prompt" || row.kind === "special"

const isSwitchable = (id: PhonePermissionId): id is SwitchableId =>
  canTurnOn(PHONE_PERMISSIONS[id])

export const isSpecial = (id: PhonePermissionId): id is SpecialId =>
  PHONE_PERMISSIONS[id].kind === "special"

/** The rows turned on only in Android's screen, in the table's order. */
export const SPECIAL: ReadonlyArray<SpecialId> =
  PHONE_PERMISSION_IDS.filter(isSpecial)

/** The switchable rows, in the table's order. */
export const SWITCHABLE: ReadonlyArray<SwitchableId> =
  PHONE_PERMISSION_IDS.filter(isSwitchable)

/** The rows Android asks about, in the table's order. */
export const ASKED: ReadonlyArray<SwitchableId> = SWITCHABLE.filter(
  (id) => !isSpecial(id)
)

type SwitchableRow = Extract<PhonePermission, { kind: "prompt" | "special" }>

const rowOf = (id: SwitchableId): SwitchableRow => PHONE_PERMISSIONS[id]

/** How the native port reads a row. */
export function readKeyOf(id: SwitchableId): ReadKey {
  const row = rowOf(id)
  return row.kind === "prompt"
    ? { by: "ask", ask: row.ask }
    : { by: "special", special: row.special }
}

/** Asking Android for a row it asks about. */
function askEffect(id: Exclude<SwitchableId, SpecialId>): PermissionsEffect {
  return { kind: "ask", id, ask: PHONE_PERMISSIONS[id].ask }
}

const same = (state: PermissionsState): Stepped => ({ state, effects: [] })

/** Whether `id` is the row waiting on Android. */
const waiting = (state: PermissionsState, id: SwitchableId): boolean =>
  state.busy?.id === id

function startRead(state: PermissionsState): Stepped {
  const generation = state.generation + 1
  return {
    state: {
      ...state,
      phase: state.phase === "unavailable" ? "unavailable" : "reading",
      generation,
    },
    effects:
      state.phase === "unavailable" ? [] : [{ kind: "read", generation }],
  }
}

export function step(
  state: PermissionsState,
  event: PermissionsEvent
): Stepped {
  switch (event.type) {
    case "read": {
      return startRead(state)
    }
    case "read-done": {
      if (event.generation !== state.generation) return same(state)
      // A note about a row that is now on has nothing left to say.
      const settled =
        state.note !== null && event.readings[state.note.id] === "on"
          ? null
          : state.note
      return {
        state: {
          ...state,
          phase: "ready",
          phone: event.phone,
          readings: event.readings,
          note: settled,
        },
        effects: [],
      }
    }
    case "read-failed": {
      if (event.generation !== state.generation) return same(state)
      return {
        state: {
          ...state,
          phase: "ready",
          readings: Object.fromEntries(
            SWITCHABLE.map((id) => [id, "unknown"] as const)
          ),
        },
        effects: [],
      }
    }
    case "unavailable": {
      return same({ ...state, phase: "unavailable", busy: null })
    }
    case "turn-on": {
      if (state.busy !== null || state.phase === "unavailable") {
        return same(state)
      }
      if (isSpecial(event.id))
        return same({ ...state, note: { kind: "disclose", id: event.id } })
      return {
        state: { ...state, busy: { id: event.id, on: "ask" }, note: null },
        effects: [askEffect(event.id)],
      }
    }
    case "asked": {
      if (!waiting(state, event.id)) return same(state)
      if (event.answer === "settings-only") {
        return {
          state: { ...state, busy: { id: event.id, on: "open" } },
          effects: [
            { kind: "open", id: event.id, screen: rowOf(event.id).screen },
          ],
        }
      }
      if (event.answer === "blocked") {
        return same({
          ...state,
          busy: null,
          note: { kind: "offer-screen", id: event.id },
        })
      }
      const settled: PermissionsState = {
        ...state,
        busy: null,
        note:
          event.answer === "denied" ? { kind: "declined", id: event.id } : null,
      }
      return startRead(settled)
    }
    case "open-screen": {
      if (state.busy !== null || state.phase === "unavailable") {
        return same(state)
      }
      return {
        state: { ...state, busy: { id: event.id, on: "open" }, note: null },
        effects: [
          { kind: "open", id: event.id, screen: rowOf(event.id).screen },
        ],
      }
    }
    case "opened": {
      if (!waiting(state, event.id)) return same(state)
      return same({
        ...state,
        busy: null,
        note: { kind: "opened-screen", id: event.id },
      })
    }
    case "turn-on-failed": {
      if (!waiting(state, event.id)) return same(state)
      // The person may have answered after all: read what is on now.
      return startRead({
        ...state,
        busy: null,
        note: { kind: "failed", id: event.id },
      })
    }
    case "dismiss": {
      return same({ ...state, note: null })
    }
    case "let-go": {
      if (state.busy === null) return same(state)
      // The person may have answered Android meanwhile: read what is on now.
      const read = startRead({ ...state, busy: null, note: null })
      return { ...read, effects: [{ kind: "abandon" }, ...read.effects] }
    }
    default: {
      return assertNever(event)
    }
  }
}
