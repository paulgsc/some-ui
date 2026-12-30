/**
 * The owner's desk, on the lan web's Settings › Account (RR43,
 * paulgsc/some-ui#4660; paulgsc/server `docs/identity.md`, "Pairing the
 * desk"): the machine where Rust Rounds' exercises are worked, paired by a
 * one-time code typed there. An account has one.
 *
 * `step` is the whole of what the screen can show; the runtime under it asks
 * home, one thing at a time. This browser isn't told when the desk takes the
 * code, so the owner says they typed it and home is read again. Pairing again
 * takes the old one's place, and home's answer doesn't tell the two apart: the
 * desk itself says when it is paired.
 */
import { assertNever, createListeners } from "@some-ui/core-utils"

import type { PairingCode } from "@/lib/auth/session"

/** What home says of the desk. */
export type DeskSeen =
  | { readonly kind: "reading" }
  /** A home from before desks: there is nothing to pair. */
  | { readonly kind: "none-here" }
  | { readonly kind: "unpaired" }
  /** Paired until then (ms since the epoch), and longer each day it's used. */
  | { readonly kind: "paired"; readonly expiresAt: number }
  | { readonly kind: "unread" }

type Doing =
  | "idle"
  /** Home is asked again. */
  | "checking"
  | "gettingCode"
  /** Asked whether to unpair. */
  | "confirming"
  | "unpairing"

export type DeskSaid =
  | "noCode"
  | "unpaired"
  | "notUnpaired"
  | "notYet"
  /** A desk is paired, as one was before the code: only the desk can tell. */
  | "askTheDesk"

export type DeskState = {
  readonly desk: DeskSeen
  /**
   * The code shown, until the owner typed it and home, which had no desk
   * paired when it was asked for, nor a code before it (`isFirst`), has one.
   */
  readonly code: (PairingCode & { readonly isFirst: boolean }) | null
  readonly doing: Doing
  /** What came of the last thing asked, said over the screen. */
  readonly said: DeskSaid | null
}

/** Why home was read: the screen opened, or a press or a failed unpair. */
type ReadFor = "opening" | "again" | "typed" | "notUnpaired"

export type DeskEvent =
  | { readonly type: "checkPressed" }
  | { readonly type: "read"; readonly desk: DeskSeen; readonly why: ReadFor }
  | { readonly type: "codePressed" }
  | { readonly type: "code"; readonly code: PairingCode | null }
  | { readonly type: "unpairPressed" }
  | { readonly type: "kept" }
  | { readonly type: "confirmed" }
  | { readonly type: "unpaired" }
  | { readonly type: "unpairFailed" }
  | { readonly type: "dismissed" }

export const INITIAL: DeskState = {
  desk: { kind: "reading" },
  code: null,
  doing: "idle",
  said: null,
}

/** What a read asked for `why` has to say, beside the desk it shows. */
function saidOf(
  { desk, why }: { readonly desk: DeskSeen; readonly why: ReadFor },
  code: DeskState["code"]
): DeskSaid | null {
  if (why === "typed" && desk.kind === "unpaired") return "notYet"
  if (why === "typed" && desk.kind === "paired" && code?.isFirst === false)
    return "askTheDesk"
  if (why !== "notUnpaired") return null
  // One whose answer was lost may have landed all the same.
  if (desk.kind === "unpaired") return "unpaired"
  return desk.kind === "paired" ? "notUnpaired" : null
}

export function step(state: DeskState, event: DeskEvent): DeskState {
  switch (event.type) {
    case "checkPressed": {
      return state.doing === "idle"
        ? { ...state, doing: "checking", said: null }
        : state
    }
    case "read": {
      const { desk, why } = event
      const isTaken =
        why === "typed" && desk.kind === "paired" && state.code?.isFirst
      return {
        desk,
        code: isTaken === true ? null : state.code,
        doing: "idle",
        said: saidOf(event, state.code),
      }
    }
    case "codePressed": {
      return state.doing === "idle"
        ? { ...state, doing: "gettingCode", said: null }
        : state
    }
    case "code": {
      return {
        ...state,
        doing: "idle",
        code:
          event.code === null
            ? state.code
            : {
                ...event.code,
                // One shown before it may have been typed since home was read.
                isFirst: state.desk.kind === "unpaired" && state.code === null,
              },
        said: event.code === null ? "noCode" : null,
      }
    }
    case "unpairPressed": {
      return state.doing === "idle" && state.desk.kind === "paired"
        ? { ...state, doing: "confirming", said: null }
        : state
    }
    case "kept": {
      return state.doing === "confirming" ? { ...state, doing: "idle" } : state
    }
    case "confirmed": {
      return state.doing === "confirming"
        ? { ...state, doing: "unpairing" }
        : state
    }
    case "unpaired": {
      return {
        ...state,
        desk: { kind: "unpaired" },
        doing: "idle",
        said: "unpaired",
      }
    }
    case "unpairFailed": {
      return { ...state, doing: "checking" }
    }
    case "dismissed": {
      return { ...state, said: null }
    }
    default: {
      return assertNever(event)
    }
  }
}

/**
 * What the runtime asks of home. `read` never rejects ("unread" is its
 * failure), and `unpair` resolves for a desk home no longer has.
 */
export type DeskPorts = {
  readonly read: () => Promise<DeskSeen>
  readonly startPairing: () => Promise<PairingCode>
  readonly unpair: () => Promise<void>
}

export type Desk = {
  readonly getSnapshot: () => DeskState
  readonly subscribe: (listener: () => void) => () => void
  /** Reads home as the screen opens. */
  readonly open: () => void
  /** Reads home again. */
  readonly check: () => void
  readonly getCode: () => void
  readonly typedIt: () => void
  readonly unpairPressed: () => void
  readonly keep: () => void
  readonly confirm: () => void
  readonly dismiss: () => void
}

export function createDesk(ports: DeskPorts): Desk {
  let state = INITIAL
  const listeners = createListeners()

  const dispatch = (event: DeskEvent): boolean => {
    const next = step(state, event)
    if (next === state) return false
    state = next
    listeners.notify()
    return true
  }

  const read = (why: ReadFor): void => {
    void ports.read().then((desk) => dispatch({ type: "read", desk, why }))
  }

  return {
    getSnapshot: () => state,
    subscribe: listeners.add,
    open: (): void => {
      if (state.desk.kind === "reading") read("opening")
    },
    check: (): void => {
      if (dispatch({ type: "checkPressed" })) read("again")
    },
    typedIt: (): void => {
      if (dispatch({ type: "checkPressed" })) read("typed")
    },
    getCode: (): void => {
      if (!dispatch({ type: "codePressed" })) return
      ports.startPairing().then(
        (code) => dispatch({ type: "code", code }),
        () => dispatch({ type: "code", code: null })
      )
    },
    unpairPressed: () => void dispatch({ type: "unpairPressed" }),
    keep: () => void dispatch({ type: "kept" }),
    confirm: (): void => {
      if (!dispatch({ type: "confirmed" })) return
      ports.unpair().then(
        () => dispatch({ type: "unpaired" }),
        () => {
          dispatch({ type: "unpairFailed" })
          read("notUnpaired")
        }
      )
    },
    dismiss: () => void dispatch({ type: "dismissed" }),
  }
}
