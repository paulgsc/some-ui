/**
 * Why the Quickfire routine's answer to something the owner said is refused
 * (README, "What a put must satisfy"; paulgsc/some-ui#4697), past its schema:
 * one file for each thing said, which says whether a reading was asked for in
 * it and what came of that, with the reading itself when one was written.
 * Home reads and keeps it, and shows it.
 *
 * What was said stays out of it: `about` is a few words on what was asked for.
 * That `about` quotes nothing, and that the reading's programs did what it
 * says, is the routine's to hold before it puts one.
 *
 * - MB2: loosening the refusal is a change to what a folder takes (full
 *   text: README.md, "Gray-area invariants").
 */
import {
  isInstant,
  isPlainlyWritten,
  isLine,
  isRecord,
  LINE_BREAK,
  NOTE_REF,
  shapeRefusal,
} from "./shape-checks"

const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"

/** Named for the note it answers, whose id is the phone's `crypto.randomUUID()`. */
export const READING_NAME = new RegExp(`^reading-(${UUID})\\.json$`)

/** The longest line about a reading, in characters. */
const LINE_MAX = 200

const isShort = (value: unknown): boolean =>
  isLine(value, LINE_MAX) && !LINE_BREAK.test(value) && value.isWellFormed()

/** What each outcome carries beside the note, and nothing else. */
const CARRIES: Readonly<Record<string, ReadonlyArray<string>>> = {
  written: ["about", "page"],
  /** One was asked for, and can't be made. */
  refused: ["about", "why"],
  none: [],
}

const KEYS: ReadonlySet<string> = new Set([
  "schema",
  "note",
  "ref",
  "at",
  "outcome",
  "about",
  "why",
  "page",
])
const PAGE_KEYS: ReadonlySet<string> = new Set(["title", "covers", "blocks"])

/** Each kind of block and the texts it holds, all of them. */
const BLOCKS: Readonly<Record<string, ReadonlyArray<string>>> = {
  heading: ["text"],
  text: ["text"],
  item: ["text"],
  definition: ["term", "text"],
  law: ["text"],
  code: ["language", "text", "outcome", "output"],
  source: ["url", "version", "says"],
}

const NO_AUDIO =
  "a reading carries no audio, no data: address, and no run of 256 or more letters, digits or +/=_-, line breaks aside"
const NO_DRIVE = "a reading carries no Drive link"

/** Half an emoji is no text to the reader at home, which would lose the whole file. */
const isText = (value: unknown): boolean =>
  typeof value === "string" && value.isWellFormed()

function blockRefusal(block: unknown): string | null {
  if (!isRecord(block)) return "each block must be an object"
  const { kind, ...texts } = block
  const fields =
    typeof kind === "string" && Object.hasOwn(BLOCKS, kind)
      ? BLOCKS[kind]
      : undefined
  if (fields === undefined) return "a block's kind must be one a reading has"
  return Object.keys(texts).length === fields.length &&
    fields.every((field) => isText(texts[field]))
    ? null
    : "a block holds its kind's texts, all of them, whole, and nothing more"
}

function pageRefusal(page: unknown): string | null {
  if (!isRecord(page) || Object.keys(page).some((key) => !PAGE_KEYS.has(key))) {
    return "page must be its title, covers and blocks, nothing more"
  }
  if (!isShort(page.title) || !isShort(page.covers)) {
    return "title and covers must each be one line of at most 200 characters"
  }
  if (!Array.isArray(page.blocks) || page.blocks.length === 0) {
    return "blocks must be a list of at least one"
  }
  return page.blocks.map(blockRefusal).find((why) => why !== null) ?? null
}

/** The answer to one note (`some-ui.reading/1`), named `reading-<note>.json`. */
export function readingRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(body, text, KEYS, NO_AUDIO, NO_DRIVE, "reading")
  if (shape !== null) return shape
  if (!isPlainlyWritten(text, body)) {
    return "a reading is written as JSON.stringify writes it"
  }
  if (body.note !== READING_NAME.exec(name)?.[1]) {
    return "the name must carry the note's id"
  }
  if (typeof body.ref !== "string" || !NOTE_REF.test(body.ref)) {
    return "ref must name what the note was said for"
  }
  if (!isInstant(body.at)) return "at must be when the routine answered"
  const { outcome } = body
  const carries =
    typeof outcome === "string" && Object.hasOwn(CARRIES, outcome)
      ? CARRIES[outcome]
      : undefined
  if (carries === undefined) {
    return "outcome must be written, refused or none"
  }
  for (const key of ["about", "why", "page"]) {
    if ((body[key] !== undefined) !== carries.includes(key)) {
      return "a written one carries about and page, a refused one about and why, and none neither"
    }
  }
  if (
    ["about", "why"].some((key) => carries.includes(key) && !isShort(body[key]))
  ) {
    return "about and why must each be one line of at most 200 characters"
  }
  return carries.includes("page") ? pageRefusal(body.page) : null
}
