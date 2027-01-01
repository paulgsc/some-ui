/**
 * A note said with Speak (paulgsc/some-ui#4724), as home heard it: what the
 * `spoken` folder takes (README, "What a put must satisfy"). Who it is for is
 * in `stays.ts`.
 *
 * - MB2: `SPOKEN_WINGS`, `refuses` and `isTakenBack` say which words may leave
 *   home (README, "Gray-area invariants").
 */

import type { HeardRules } from "./shapes"
import { heardRefusal, TRANSCRIPT_KEYS } from "./shapes"

/**
 * The wings a note may name first in its `ref`, and whether one begun there is
 * for a routine as it is. Begun in Self, in Clock, on the start page or in
 * Settings, it is for one only once the owner said it is about the app
 * (C3205). A soundbite from before Speak names none of them (`direct`), so it
 * is for none.
 */
const SPOKEN_WINGS: ReadonlyMap<string, "routine" | "app-only"> = new Map([
  ["practice", "routine"],
  ["studio", "routine"],
  ["jobs", "routine"],
  ["cast", "routine"],
  ["self", "app-only"],
  ["clock", "app-only"],
  ["start", "app-only"],
  ["settings", "app-only"],
])

type Note = Parameters<HeardRules["refuses"]>[0]

const goesFrom = ({ ref }: Note): "routine" | "app-only" | undefined =>
  SPOKEN_WINGS.get(ref.split(":")[0] ?? "")

/**
 * Whether a note is one taken back: begun where its words stay home, filed
 * once as about the app, and said since not to be. It says only that, with no
 * words and no verdict, so the run drops what it was told.
 */
const isTakenBack = (note: Note): boolean =>
  goesFrom(note) === "app-only" &&
  note.about === "this" &&
  note.text === "" &&
  note.verdict === null

function refuses(note: Note): string | null {
  const { of, about } = note
  if (of !== "soundbite") return "of must be soundbite"
  if (about !== undefined && about !== "this" && about !== "app")
    return "about must be this or app, or left out while nobody said"
  const goes = goesFrom(note)
  if (goes === undefined) return "ref must start with the note's wing"
  return goes === "app-only" && about !== "app" && !isTakenBack(note)
    ? "a note said there stays home, unless it is about the app"
    : null
}

/**
 * One home found silent or couldn't hear is for nobody, so it is refused for
 * having no text, and stays home.
 */
export const spokenRefusal = heardRefusal({
  what: "spoken note",
  prefix: "spoken",
  keys: new Set([...TRANSCRIPT_KEYS, "about"]),
  refuses,
  isWordless: isTakenBack,
})
