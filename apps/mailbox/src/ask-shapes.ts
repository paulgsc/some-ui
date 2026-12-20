/**
 * The asks for a routine beside the drama prompt (C2561, RR36 #4058, RR34
 * #4056): a member of the `prompt` folder's family, put by home when the
 * phone asks a routine for something, and read by the routine it is for.
 * Today the one such member is the Rust Rounds ask (`rust-<stamp>.prompt.json`,
 * `some-ui.rust-ask/1`): what the owner wants of the routine (`ask`), when it
 * is due, and the id of the record home keeps that it is about. It carries no
 * copy of that record: the routine reads home's record by its id.
 *
 * - MB2: loosening the refusal is a change to what a folder takes (full
 *   text: README.md, "Gray-area invariants").
 */

import { isInstant, NOTE_REF, shapeRefusal } from "./shape-checks"

/** `rust-` and the moment it was asked, to the millisecond, as a drama prompt's stamp is. */
export const RUST_ASK_NAME = /^rust-\d{8}T\d{9}Z\.prompt\.json$/

/**
 * What a Rust Rounds ask asks of the routine: commands to test each guess a
 * chat brought back (RR36), or a focus folded into the week (RR34).
 */
const RUST_ASKS: ReadonlySet<unknown> = new Set(["try", "focus"])

const RUST_ASK_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "prompt",
  "ask",
  "due",
  "ref",
])

const ONLY = "a Rust Rounds ask names the record it is about, nothing more"

/**
 * README, "What a put must satisfy": a Rust Rounds ask is its stamp, what it
 * asks, when it is due and the id of the record it is about; nothing else.
 */
export function rustAskRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    RUST_ASK_KEYS,
    ONLY,
    ONLY,
    "Rust Rounds ask"
  )
  if (shape !== null) return shape
  if (typeof body.prompt !== "string") {
    return "prompt must be the ask's stamp"
  }
  if (name !== `${body.prompt}.prompt.json`) {
    return "the name must carry the ask's stamp"
  }
  if (!RUST_ASKS.has(body.ask)) return "ask must be try or focus"
  if (!isInstant(body.due)) return "due must be when the routine should answer"
  if (typeof body.ref !== "string" || !NOTE_REF.test(body.ref)) {
    return "ref must be the id of the record it is about, 1 to 200 letters, digits or _.:-"
  }
  return null
}
