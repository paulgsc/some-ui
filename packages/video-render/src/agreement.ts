/**
 * A number a scene says agrees with the data card it shows (PDIP4, #3664).
 * In "Playoff Delta IP" three cards disagreed with their lines until they
 * were caught by hand; this catches it in the cut list instead.
 *
 * - **What a scene says** is its script (`spoken`) and its take's words,
 *   read as `heard.ts` reads them, so `21`, `twenty-one` and `21st` alike.
 * - **What a card holds** is every number in its params: a number, a number
 *   written in its words ("605 of 625"), and the sum of a list of numbers (a
 *   stacked bar's total). A key ending `Ms` is a time, not data.
 * - **Agrees** means equal at the precision said: `0.6` agrees with `0.62`,
 *   `0.62` doesn't with `0.6`. A number said as a percent agrees with a
 *   share too (`62 percent` with `0.62`).
 * - **What is checked** is policy (`AGREEMENT_POLICY`, C1676): a number
 *   with a fraction, any percent, and a whole number from ten up that is
 *   not a year. A small count and an ordinal are ways of speaking ("the
 *   third bet", "one of six"), never refused.
 *
 * Only a scene that shows a data card is checked; a chapter's card in
 * another scene is that scene's.
 */

import type { BurnIn, CutList, Shot } from "./cut-list"
import type { Token } from "./heard"
import { isOrdinal, tokenized } from "./heard"

/** The burn-in kinds that draw data the scene's lines may cite. */
const DATA_CARD_KINDS: ReadonlySet<string> = new Set(["bars"])

/** Which said numbers must agree with the card (C1676). */
const AGREEMENT_POLICY = {
  /** A whole number under this is a count of speech, not checked. */
  wholeFrom: 10,
  /** A whole number said in this span is read as a year, not checked. */
  years: { from: 1900, to: 2100 },
} as const

const PERCENT = /^percent$/u

/** One number said: its value, its decimal places, and whether it is a percent. */
type Said = {
  readonly value: number
  readonly places: number
  readonly percent: boolean
  readonly as: string
}

/** The decimal places a numeral is written to. */
const placesOf = (numeral: string): number => numeral.split(".")[1]?.length ?? 0

/** The numbers `text` says, as compared. */
function numbersIn(text: string): ReadonlyArray<Said> {
  const raw = text.split(/\s+/u).filter((w) => w !== "")
  const tokens: ReadonlyArray<Token> = tokenized(raw)
  return tokens.flatMap((t, i) => {
    if (!/^-?\d+(\.\d+)?$/u.test(t.word)) return []
    // An ordinal ends in its last word: `third`, `twenty-first`, `21st`.
    const last = (raw[t.last] ?? "").toLowerCase().split(/[-\u2013\u2014]/u)
    if (isOrdinal((last.at(-1) ?? "").replace(/[^\p{L}\p{N}]/gu, ""))) return []
    const percent =
      (raw[t.last] ?? "").includes("%") ||
      PERCENT.test(tokens[i + 1]?.word ?? "")
    return [
      {
        value: Number(t.word),
        places: placesOf(t.word),
        percent,
        as: raw.slice(t.first, t.last + 1).join(" "),
      },
    ]
  })
}

/** Whether `said` is checked against the card (`AGREEMENT_POLICY`). */
function checked(said: Said): boolean {
  if (said.places > 0 || said.percent) return true
  const { wholeFrom, years } = AGREEMENT_POLICY
  const n = Math.abs(said.value)
  return n >= wholeFrom && !(n >= years.from && n <= years.to)
}

/** Every number a burn-in's params hold (see the module's comment). */
function heldIn(value: unknown, key = ""): ReadonlyArray<number> {
  if (key.endsWith("Ms")) return []
  if (typeof value === "number") return [value]
  if (typeof value === "string") return numbersIn(value).map((s) => s.value)
  if (Array.isArray(value)) {
    const items: ReadonlyArray<unknown> = value
    const own = items.flatMap((v) => heldIn(v))
    const numbers = items.filter((v): v is number => typeof v === "number")
    const sum = numbers.length > 1 ? [numbers.reduce((a, b) => a + b, 0)] : []
    return [...own, ...sum]
  }
  if (typeof value === "object" && value !== null)
    return Object.entries(value).flatMap(([k, v]) => heldIn(v, k))
  return []
}

/** Equal at the precision `said` is written to. */
const agrees = (said: Said, held: number): boolean => {
  const scale = 10 ** said.places
  const at = (x: number): number => Math.round(x * scale)
  return (
    at(held) === at(said.value) ||
    (said.percent && at(held * 100) === at(said.value))
  )
}

/** What a scene says: its script and its take's words. */
function saidIn(shot: Shot): string {
  const spoken = shot.spoken
  const script =
    spoken === undefined
      ? []
      : spoken.role === "scene"
        ? [spoken.chapter ?? "", spoken.narration]
        : spoken.role === "walk"
          ? spoken.lines
          : spoken.role === "spoken"
            ? spoken.exchanges.flatMap((e) =>
                [e.ask, e.answer].flatMap((t) =>
                  t.voice === "kokoro" ? [t.said] : []
                )
              )
            : [spoken.said]
  const heard = (shot.take?.words ?? []).map((w) => w.text)
  return [...script, heard.join(" ")].join(" ")
}

const isDataCard = (b: BurnIn): boolean => DATA_CARD_KINDS.has(b.kind)

/**
 * Every number a scene of `cut` says that the data card it shows doesn't
 * hold, one line each, naming the scene and the number as said.
 */
export function agreementProblems(cut: CutList): Array<string> {
  return cut.shots.flatMap((shot) => {
    const cards = shot.burnIns.filter(isDataCard)
    if (cards.length === 0) return []
    const held = cards.flatMap((c) => heldIn(c.params))
    const unheld = new Set(
      numbersIn(saidIn(shot))
        .filter(checked)
        .filter((s) => !held.some((h) => agrees(s, h)))
        .map((s) => s.as)
    )
    return [...unheld].map(
      (as) =>
        `${shot.id}: it says "${as}", and its card holds no such number: say the card's number, or fix the card (PDIP4)`
    )
  })
}
