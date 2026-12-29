/**
 * Handing work to a model the owner chooses (RR35, paulgsc/some-ui#4057):
 * one family, `HandOff`, with four cases, each a text or files the owner
 * carries by hand (the clipboard or Android's share sheet) to whichever chat
 * they pick. Nothing here sends anything anywhere.
 *
 * - **tutor:** Rust Rounds' card-era log, for a chat to write the next round
 *   (`copyForTutor`, `@some-ui/rust-rounds`' `lib/tutor-copy`).
 * - **agent:** the study app's history, for an agent to read and advise on
 *   (`shareAgentExport`, apps/www `lib/agent-export`).
 * - **partner:** one Rust Rounds ticket, for a chat to work through with
 *   the owner, questioning them and answering nothing until they commit
 *   (`copyForPartner`, `@some-ui/rust-rounds`' `lib/partner-copy`).
 * - **card:** one Quickfire card, for a chat to say at once whether the
 *   owner's pick was right, which the phone never does (`copyForChat`,
 *   `@some-ui/interview-week`'s `lib/quickfire/copy`).
 *
 * What the cases share, and what they don't:
 *
 * - **Shared by all four:** the union itself, so a fifth case is a new
 *   member every `switch` over `purpose` must meet, and the title each opens
 *   with (`handOffTitle`).
 * - **Shared by the three copied by clipboard** (tutor, partner and card): the copy
 *   step (`CopyState`, `startCopy`, `settleCopy`, `runCopy`), which numbers
 *   each copy so a late answer from an older one is stale, and `fenced`,
 *   the one way a copy quotes text a chat must read verbatim (with
 *   `@some-ui/shared`'s `CopyFallback`, where a refused copy is selected). The agent's is
 *   files on the share sheet, whose wait is `shareFiles`'.
 * - **Not shared: the return.** Each case's return is a different fact,
 *   asked where its case lives. The tutor's is the chat's reply, pasted
 *   back and taken as the next round. The agent's is the owner saying the
 *   files arrived, which marks the reflections in them shared. The
 *   partner's is which model, if any, the owner worked it through with
 *   (`CameBack`), kept as how they worked. A card asks for none. One return type would be a union
 *   of three facts no reader reads together.
 *
 * Where each case is built stays with the data it reads: the tutor's and the
 * partner's in Rust Rounds, a card's in the interview week, the agent's in apps/www, which alone reaches the
 * phone's history.
 *
 * Dependency-free, so both workspaces read it without reaching each other.
 */
import { assertNever } from "./assert-never"

/** One hand-off: what it is for, and for a partner, the ticket it carries. */
export type HandOff =
  | { readonly purpose: "tutor" }
  | { readonly purpose: "agent" }
  | {
      readonly purpose: "partner"
      /** The ticket worked through: `QM-311`. */
      readonly ticket: string
    }
  | {
      readonly purpose: "card"
      /** What the card is about: `TypeScript`. */
      readonly about: string
    }

/**
 * What a hand-off says it is, first thing the chat reads: its title, one
 * per case, so a new case can't go without one.
 */
export function handOffTitle(handOff: HandOff): string {
  switch (handOff.purpose) {
    case "tutor": {
      return "Rust Rounds: the log, for a tutor"
    }
    case "agent": {
      return "Study context for an agent"
    }
    case "partner": {
      return `Rust Rounds: ${handOff.ticket}, to work through together`
    }
    case "card": {
      return `Quickfire: a question about ${handOff.about}`
    }
    default: {
      return assertNever(handOff)
    }
  }
}

/**
 * What the owner says they worked it through with, asked on return: a model
 * they name, another, or none (they copied it and worked alone).
 */
export const CAME_BACK_WITH = [
  "claude",
  "chatgpt",
  "gemini",
  "other",
  "none",
] as const

export type CameBackWith = (typeof CAME_BACK_WITH)[number]

/** The return from a hand-off: with what, and when the owner said so, ISO. */
export type CameBack = {
  readonly with: CameBackWith
  readonly at: string
}

/**
 * `text` in a fence longer than any run of backticks in it, so nothing in it
 * closes the block; `language` names its grammar (`rust`, `text`, `json`).
 */
export function fenced(text: string, language: string): string {
  const longest = Math.max(
    0,
    ...[...text.matchAll(/`+/g)].map((run) => run[0].length)
  )
  const fence = "`".repeat(Math.max(3, longest + 1))
  return [fence + language, text.replace(/\n$/, ""), fence].join("\n")
}

/**
 * A copy to the clipboard, by attempt: `seq` numbers each one, so the
 * answer of an older copy lands as stale. `what` says what the copy holds
 * (the tutor's log or its fix, a partner's ticket); a refused copy keeps its
 * `text`, to be selected by hand.
 */
export type CopyState<W> =
  | {
      readonly kind: "idle" | "copying" | "copied"
      readonly seq: number
      readonly what: W
    }
  | {
      readonly kind: "failed"
      readonly seq: number
      readonly what: W
      readonly text: string
    }

/** What the clipboard answered for copy `seq`. */
export type CopySignal =
  | { readonly type: "copied"; readonly seq: number }
  | { readonly type: "copyFailed"; readonly seq: number; readonly text: string }

/** A new copy of `what` under way, numbered after `copy`. */
export const startCopy = <W>(copy: CopyState<W>, what: W): CopyState<W> => ({
  kind: "copying",
  seq: copy.seq + 1,
  what,
})

/**
 * `copy` once the clipboard answered `signal`: copied, or failed with its
 * text. `copy` itself, unchanged, when the answer is stale (not the copy
 * under way).
 */
export function settleCopy<W>(
  copy: CopyState<W>,
  signal: CopySignal
): CopyState<W> {
  if (copy.kind !== "copying" || copy.seq !== signal.seq) return copy
  return signal.type === "copied"
    ? { ...copy, kind: "copied" }
    : { ...copy, kind: "failed", text: signal.text }
}

/**
 * Puts `text` on the clipboard through `write` and tells `settle` what it
 * answered, as a signal for copy `seq`: the one wait every copied case makes.
 */
export function runCopy(
  write: (text: string) => Promise<void>,
  seq: number,
  text: string,
  settle: (signal: CopySignal) => void
): void {
  write(text).then(
    () => settle({ type: "copied", seq }),
    () => settle({ type: "copyFailed", seq, text })
  )
}
