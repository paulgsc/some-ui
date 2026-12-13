/**
 * Settings › Permissions as a state machine (#3908): what the page knows of
 * each row, and what a tap or a reading does next. Pure; `./runtime` owns
 * the native port and runs the effects `step` returns.
 *
 * - A reading carries the generation it was asked in, so a late answer never
 *   lands over a newer one (the app came back to the front twice).
 * - Turning one on asks Android (a `prompt` row) or opens Android's screen
 *   for it (a `special` row, or a `prompt` row Android won't ask again). One
 *   at a time: a second tap while one is under way does nothing.
 */
import { assertNever } from "@some-ui/core-utils"

import type {
  PhoneAsk,
  PhonePermission,
  PhonePermissionId,
  PhoneScreen,
  PhoneSpecialCheck,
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

/** What the native port reads, by what it reads it with. */
export type ReadKey =
  | { readonly by: "ask"; readonly ask: PhoneAsk }
  | { readonly by: "special"; readonly check: PhoneSpecialCheck }

/** Android's answer to an ask; `blocked` is a no Android won't ask again. */
export type AskAnswer = "granted" | "denied" | "blocked"

export type Note =
  /** Android won't ask again, so its own screen was opened. */
  | { readonly kind: "opened-screen"; readonly id: SwitchableId }
  /** The person said no to Android's question. */
  | { readonly kind: "declined"; readonly id: SwitchableId }
  /** Asking, or opening the screen, didn't work. */
  | { readonly kind: "failed"; readonly id: SwitchableId }

export type PermissionsState = {
  /** `unavailable`: this build of the app can't read them (no plugin). */
  readonly phase: "reading" | "ready" | "unavailable"
  readonly generation: number
  /** The phone these readings are from; null until the first read. */
  readonly phone: string | null
  readonly readings: Readonly<Partial<Record<SwitchableId, Reading>>>
  /** The row being turned on, if any. */
  readonly busy: SwitchableId | null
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
  | {
      readonly type: "asked"
      readonly id: SwitchableId
      readonly answer: AskAnswer
    }
  | { readonly type: "opened"; readonly id: SwitchableId }
  | { readonly type: "turn-on-failed"; readonly id: SwitchableId }
  | { readonly type: "dismiss" }

export type PermissionsEffect =
  | { readonly kind: "read"; readonly generation: number }
  | { readonly kind: "ask"; readonly id: SwitchableId; readonly ask: PhoneAsk }
  | {
      readonly kind: "open"
      readonly id: SwitchableId
      readonly screen: PhoneScreen
    }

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

/** The switchable rows, in the table's order. */
export const SWITCHABLE: ReadonlyArray<SwitchableId> =
  PHONE_PERMISSION_IDS.filter(isSwitchable)

type SwitchableRow = Extract<PhonePermission, { kind: "prompt" | "special" }>

const rowOf = (id: SwitchableId): SwitchableRow => PHONE_PERMISSIONS[id]

/** Where a special row's tap goes, said beside its button; null for a prompt row. */
export function specialScreen(id: SwitchableId): PhoneScreen | null {
  const row = rowOf(id)
  return row.kind === "special" ? row.screen : null
}

/** How the native port reads a row. */
export function readKeyOf(id: SwitchableId): ReadKey {
  const row = rowOf(id)
  return row.kind === "prompt"
    ? { by: "ask", ask: row.ask }
    : { by: "special", check: row.check }
}

const same = (state: PermissionsState): Stepped => ({ state, effects: [] })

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
      return {
        state: {
          ...state,
          phase: "ready",
          phone: event.phone,
          readings: event.readings,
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
      const row = rowOf(event.id)
      const next = { ...state, busy: event.id, note: null }
      return {
        state: next,
        effects:
          row.kind === "prompt"
            ? [{ kind: "ask", id: event.id, ask: row.ask }]
            : [{ kind: "open", id: event.id, screen: row.screen }],
      }
    }
    case "asked": {
      if (state.busy !== event.id) return same(state)
      if (event.answer === "blocked") {
        const row = rowOf(event.id)
        return {
          state,
          effects: [{ kind: "open", id: event.id, screen: row.screen }],
        }
      }
      const settled: PermissionsState = {
        ...state,
        busy: null,
        note:
          event.answer === "denied" ? { kind: "declined", id: event.id } : null,
      }
      return startRead(settled)
    }
    case "opened": {
      if (state.busy !== event.id) return same(state)
      const row = rowOf(event.id)
      // A prompt row reaches its screen only when Android won't ask again.
      return same({
        ...state,
        busy: null,
        note:
          row.kind === "prompt"
            ? { kind: "opened-screen", id: event.id }
            : null,
      })
    }
    case "turn-on-failed": {
      if (state.busy !== event.id) return same(state)
      return same({
        ...state,
        busy: null,
        note: { kind: "failed", id: event.id },
      })
    }
    case "dismiss": {
      return same({ ...state, note: null })
    }
    default: {
      return assertNever(event)
    }
  }
}
