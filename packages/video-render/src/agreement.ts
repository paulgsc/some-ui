/**
 * A number a scene says agrees with the data card it shows (PDIP4, #3664).
 *
 * - **What a scene says** is its script (`spoken`) and its take's words, each
 *   sentence read on its own as `heard.ts` reads words (`2.4`, `two point
 *   four` and `24th` alike), so no number runs across two sentences.
 * - **What a card holds** is read from its params by its kind's own shape
 *   (`DATA_CARDS`): for bars, each row's values and their total, and every
 *   number written in its words (kicker, title, series, labels, notes).
 * - **Agrees** means equal at the precision said, half a unit of its last
 *   place either way: `2.4` agrees with `2.4167`, `2.5` doesn't. A percent
 *   (`62 percent`, `62%`, `12 percentage points`) agrees with a share too,
 *   and a ratio (`three plays in four`, `one in forty`) with a share at the
 *   denominator's precision, or with both its numbers held.
 * - **What is checked** is C1676's policy: every number but a year (`2025`,
 *   `twenty twenty-five`, `2025-26`) and a clock time (`12:30`).
 */

import { z } from "zod"

import type { BurnIn, CutList, Shot } from "./cut-list"
import { tokenized } from "./heard"

/** The years a whole number said may be read as, not checked (C1676). */
const YEARS = { from: 1900, to: 2100 } as const

/** How many words may sit between a ratio's numerator and its `in` or `of`: `one dropback in ten`. */
const RATIO_GAP_WORDS = 2

const BarsHeldSchema = z.object({
  kicker: z.string().optional(),
  title: z.string().optional(),
  series: z.array(z.string()).default([]),
  rows: z.array(
    z.object({
      label: z.string(),
      values: z.array(z.number()),
      note: z.string().optional(),
    })
  ),
})

type DataCardKind = "bars"

/** The numbers each data card kind holds, read from its params' own shape. */
const DATA_CARDS: Readonly<
  Record<DataCardKind, (params: unknown) => ReadonlyArray<number>>
> = {
  bars: (params) => {
    const p = BarsHeldSchema.safeParse(params)
    if (!p.success) return []
    const words = [
      p.data.kicker ?? "",
      p.data.title ?? "",
      ...p.data.series,
      ...p.data.rows.flatMap((r) => [r.label, r.note ?? ""]),
    ]
    return [
      ...p.data.rows.flatMap((r) => [
        ...r.values,
        r.values.reduce((a, b) => a + b, 0),
      ]),
      ...words.flatMap((w) =>
        numbersIn(w).flatMap((n) => [n.value, ...(n.of ? [n.of.value] : [])])
      ),
    ]
  },
}

const isDataCard = (b: BurnIn): b is BurnIn & { readonly kind: DataCardKind } =>
  Object.hasOwn(DATA_CARDS, b.kind)

/** One number said, as read. */
type Said = {
  readonly value: number
  /** Its decimal places as written or spoken. */
  readonly places: number
  readonly percent: boolean
  /** Its value before a scale word (`2.4` of `2.4 million`), if it had one. */
  readonly unscaled: number | null
  /** The ratio's denominator, when it is said as `n in m` or `n of m`. */
  readonly of: Said | null
  /** Its words as said, for the problem line. */
  readonly as: string
}

const NUMERIC = /^-?\d+(\.\d+)?$/u
const SCALES: Readonly<Record<string, number>> = {
  thousand: 1e3,
  million: 1e6,
  billion: 1e9,
}

/** A raw word lower-cased, punctuation off its ends (a `%` kept). */
const bare = (w: string): string =>
  w.toLowerCase().replace(/^[^\p{L}\p{N}%-]+|[^\p{L}\p{N}%]+$/gu, "")

/** Sentences, cut where a stop is followed by a space: never inside `2.4`. */
const sentencesOf = (text: string): ReadonlyArray<string> =>
  text.split(/(?<=[.?!;])\s+/u)

const isYear = (n: number): boolean =>
  Number.isInteger(n) && n >= YEARS.from && n <= YEARS.to

/**
 * The numbers one sentence says, as compared. Hyphens between words are
 * split first, so each raw piece is one word: `21st-ranked` is `21st` and
 * `ranked`.
 */
function sentenceNumbers(sentence: string): Array<Said> {
  const raw = sentence
    .replace(/\b\d{1,2}:\d{2}\b/gu, " ")
    .replace(/\b\d{4}[-–]\d{2}\b/gu, " ")
    .split(/\s+/u)
    .flatMap((w) => w.split(/(?<=[\p{L}\p{N}])[-–—](?=[\p{L}\p{N}])/u))
    .filter((w) => w !== "")
  const tokens = tokenized(raw)
  const found: Array<Said & { readonly at: number }> = []
  tokens.forEach((t, i) => {
    if (!NUMERIC.test(t.word)) return
    let value = Number(t.word)
    const pieces = raw.slice(t.first, t.last + 1).map(bare)
    // `twenty-second`: heard.ts keeps `second` a word (a unit of time).
    const after = tokens[i + 1]
    if (
      after?.word === "second" &&
      after.first === t.last + 1 &&
      value >= 20 &&
      value < 100 &&
      value % 10 === 0
    )
      value += 2
    const next = (k: number): string => bare(raw[t.last + k] ?? "")
    const percent =
      pieces.some((p) => p.endsWith("%")) ||
      next(1) === "%" ||
      next(1) === "percent" ||
      next(1) === "percentage" ||
      (next(1) === "per" && next(2) === "cent")
    const scale = pieces.map((p) => SCALES[p]).find((s) => s !== undefined)
    found.push({
      value,
      places: t.word.split(".")[1]?.length ?? 0,
      percent,
      unscaled: scale === undefined ? null : value / scale,
      of: null,
      as: raw
        .slice(t.first, t.last + 1)
        .join(" ")
        .replace(/[.,;:!?]+$/u, ""),
      at: i,
    })
  })
  const years = new Set<number>()
  found.forEach((s, k) => {
    if (isYear(s.value)) years.add(k)
    // `twenty twenty-five`, `nineteen ninety`: two numbers said as one year.
    const after = found[k + 1]
    if (
      (s.value === 19 || s.value === 20) &&
      after?.at === s.at + 1 &&
      Number.isInteger(after.value) &&
      after.value >= 10 &&
      after.value < 100
    ) {
      years.add(k)
      years.add(k + 1)
    }
  })
  // A ratio: `n`, at most RATIO_GAP_WORDS words, `in` or `of`, then `m`.
  const ratios = new Map<number, number>()
  found.forEach((s, k) => {
    const m = found[k + 1]
    if (m === undefined || years.has(k) || years.has(k + 1)) return
    const between = tokens.slice(s.at + 1, m.at).map((t) => t.word)
    const joint = between.at(-1)
    if (
      (joint === "in" || joint === "of") &&
      between.length - 1 <= RATIO_GAP_WORDS &&
      m.value > s.value
    )
      ratios.set(k, k + 1)
  })
  const denominators = new Set(ratios.values())
  return found.flatMap(({ at: _at, ...s }, k) => {
    if (years.has(k) || denominators.has(k)) return []
    const d = ratios.get(k)
    const ratio = d === undefined ? undefined : found[d]
    if (ratio === undefined) return [s]
    const { at: _of, ...of } = ratio
    return [{ ...s, of, as: `${s.as} … ${of.as}` }]
  })
}

const numbersIn = (text: string): ReadonlyArray<Said> =>
  sentencesOf(text).flatMap(sentenceNumbers)

/** Equal to `value` at `places`, half a unit of the last place either way. */
const near = (held: number, value: number, places: number): boolean =>
  Math.abs(held - value) <= 0.5 * 10 ** -places + 1e-9

function agrees(said: Said, held: ReadonlyArray<number>): boolean {
  const one = (s: Said): boolean =>
    held.some(
      (h) =>
        near(h, s.value, s.places) ||
        (s.percent && near(h * 100, s.value, s.places)) ||
        (s.unscaled !== null && near(h, s.unscaled, s.places))
    )
  const ratio = said.of
  if (ratio === null) return one(said)
  return (
    (one(said) && one(ratio)) ||
    held.some((h) => h > 0 && h < 1 && near(h * ratio.value, said.value, 0))
  )
}

/** What a scene says: its script's lines and its take's words, each apart. */
function saidIn(shot: Shot): ReadonlyArray<string> {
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
  const heard = (shot.take?.words ?? []).map((w) => w.text).join(" ")
  return [...script, heard]
}

/**
 * Every number a scene of `cut` says that the data card it shows doesn't
 * hold, one line for each, naming the scene and the number as said.
 */
export function agreementProblems(cut: CutList): Array<string> {
  return cut.shots.flatMap((shot) => {
    const cards = shot.burnIns.filter(isDataCard)
    if (cards.length === 0) return []
    const held = cards.flatMap((c) => DATA_CARDS[c.kind](c.params))
    const told = new Set<string>()
    return saidIn(shot)
      .flatMap(numbersIn)
      .filter((s) => !agrees(s, held))
      .flatMap((s) => {
        const key = `${String(s.value)}/${String(s.of?.value ?? "")}`
        if (told.has(key)) return []
        told.add(key)
        return [
          `${shot.id}: it says "${s.as}", and its card holds no such number: say the card's number, or fix the card (PDIP4)`,
        ]
      })
  })
}
