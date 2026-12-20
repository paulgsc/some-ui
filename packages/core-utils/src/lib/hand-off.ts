/**
 * Handing work to a model the owner chooses (RR35, paulgsc/some-ui#4057):
 * one family, `HandOff`, with three cases, each a text or files the owner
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
 *
 * What the cases share lives here: the union itself, so a fourth is a new
 * member every `switch` over `purpose` must meet; what a case comes back
 * with (`CameBack`), since the app can't see another app and asks on return;
 * and `fenced`, the one way a copy quotes text a chat must read verbatim.
 * Where each case is built stays with the data it reads: the tutor's and the
 * partner's in Rust Rounds, the agent's in apps/www, which alone reaches the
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
      /** The week's id: `2026-w52`. */
      readonly week: string
      /** The ticket worked through: `QM-311`. */
      readonly ticket: string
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
