/**
 * Copying a command for the box (RR37, C2611): the hand-off family's copy
 * step (`CopyState`, `startCopy`, `settleCopy`, `runCopy`,
 * `@some-ui/core-utils`), whose `what` is the command copied, and what the
 * screen says once over itself (HS1). Nothing is kept: a command is
 * written again from the step whenever it is asked for.
 */
import type { CopySignal, CopyState } from "@some-ui/core-utils"
import {
  assertNever,
  createListeners,
  runCopy,
  settleCopy,
  startCopy,
} from "@some-ui/core-utils"

/** What the screen says once a copy settles. */
type CommandsNotice = "copied" | "failed"

export type CommandsState = {
  readonly copy: CopyState<string>
  readonly notice: CommandsNotice | null
}

export type CommandsEvent =
  | { readonly type: "copy"; readonly command: string }
  | { readonly type: "noticeDismissed" }

type CommandsStep = {
  readonly state: CommandsState
  readonly effects: ReadonlyArray<{
    readonly seq: number
    readonly text: string
  }>
}

export const COMMANDS_IDLE: CommandsState = {
  copy: { kind: "idle", seq: 0, what: "" },
  notice: null,
}

/** The pure step. The clipboard's answer to a copy that isn't the one under way changes nothing. */
export function stepCommands(
  state: CommandsState,
  event: CommandsEvent | CopySignal
): CommandsStep {
  switch (event.type) {
    case "copy": {
      const copy = startCopy(state.copy, event.command)
      return {
        state: { copy, notice: null },
        effects: [{ seq: copy.seq, text: event.command }],
      }
    }
    case "copied":
    case "copyFailed": {
      const copy = settleCopy(state.copy, event)
      if (copy === state.copy) return { state, effects: [] }
      return {
        state: { copy, notice: copy.kind === "copied" ? "copied" : "failed" },
        effects: [],
      }
    }
    case "noticeDismissed": {
      return state.notice === null
        ? { state, effects: [] }
        : { state: { ...state, notice: null }, effects: [] }
    }
    default: {
      return assertNever(event)
    }
  }
}

export type CommandsRuntime = {
  readonly getSnapshot: () => CommandsState
  readonly subscribe: (listener: () => void) => () => void
  readonly dispatch: (event: CommandsEvent) => void
}

/** Runs the copies over `copy`, the phone's clipboard, which owns the wait. */
export function commandsRuntime(
  copy: (text: string) => Promise<void>
): CommandsRuntime {
  const listeners = createListeners()
  let state = COMMANDS_IDLE

  function send(event: CommandsEvent | CopySignal): void {
    const next = stepCommands(state, event)
    const changed = next.state !== state
    state = next.state
    for (const effect of next.effects) {
      runCopy(copy, effect.seq, effect.text, send)
    }
    if (changed) listeners.notify()
  }

  return {
    getSnapshot: () => state,
    subscribe: listeners.add,
    dispatch: send,
  }
}
