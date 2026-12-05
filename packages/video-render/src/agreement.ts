/**
 * A number a scene says agrees with the data card it shows (PDIP4, #3664).
 *
 * - **What a scene says** is its script (`spoken`) and its take's words,
 *   each clause read on its own as `heard.ts` reads words (`2.4`, `two
 *   point four`, `.500`), so no number runs across two.
 * - **What a card holds** is read from its params by its kind's own shape
 *   (`DATA_CARDS`): for bars, each row's values and their total, and every
 *   number written in its words (kicker, title, series, labels, notes).
 * - **What is checked** is C1676's policy: a fraction, a percent, a ratio
 *   (`three plays in four`, `seventeenth of twenty-eight`, `19 for 20`), and
 *   a whole number from ten up that is not a year (`2025`, `twenty
 *   twenty-five`, `2025-26`, `'98`) or a clock time (`12:30`).
 * - **Agrees** means equal at the precision said, half a unit of its last
 *   place either way: `2.4` agrees with `2.4167`, `2.5` doesn't. A percent
 *   agrees with a share too, and a ratio with a share (as a fraction or in
 *   percent) at its denominator's precision, or with both its numbers held.
 */

import { z } from "zod"

import type { BurnIn, CutList, Shot } from "./cut-list"
import { isOrdinal, NUMERAL, SCALE, tokenized } from "./heard"

/** The years a whole number said may be read as, not checked (C1676). */
const YEARS = { from: 1900, to: 2100 } as const

/** A lone whole number under this is a count of speech, not checked (C1676). */
const WHOLE_FROM = 10

/** How many words may sit either side of a ratio's joint: `one dropback in ten`, `five of the last six`. */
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

/** A number a card holds, and whether its words mark it a percent. */
type Held = { readonly value: number; readonly percent: boolean }

/** The numbers each data card kind holds, read from its params' own shape. */
const DATA_CARDS: Readonly<
  Record<DataCardKind, (params: unknown) => ReadonlyArray<Held>>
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
      ...p.data.rows
        .flatMap((r) => [...r.values, r.values.reduce((a, b) => a + b, 0)])
        .map((value) => ({ value, percent: false })),
      ...numbersIn(words.join("; "), true).map(({ value, percent }) => ({
        value,
        percent,
      })),
    ]
  },
}

const isDataCard = (b: BurnIn): b is BurnIn & { readonly kind: DataCardKind } =>
  Object.hasOwn(DATA_CARDS, b.kind)

/** A number as said: its value, its decimal places, and whether it is a percent. */
type Number_ = {
  readonly value: number
  readonly places: number
  readonly percent: boolean
  /** Its value before a scale word (`2.4` of `2.4 million`), if it had one. */
  readonly unscaled: number | null
  /** Its words as said, for the problem line. */
  readonly as: string
}

/** One number said, or a ratio of two (`n in m`, `n of m`, `n for m`). */
type Said = Number_ & { readonly of: Number_ | null }

/** The words a ratio's two numbers are joined by; `for` only with nothing beside it. */
const JOINTS: ReadonlySet<string> = new Set(["in", "of", "for"])

/** `text` with the characters `drop` matches taken off its end, by a loop: no pattern backtracks. */
function trimmedEnd(text: string, drop: (c: string) => boolean): string {
  let end = text.length
  while (end > 0 && drop(text.charAt(end - 1))) end -= 1
  return text.slice(0, end)
}

/** A raw word lower-cased, punctuation off its ends (a `%` kept). */
const bare = (w: string): string =>
  trimmedEnd(
    w.toLowerCase().replace(/^[^\p{L}\p{N}%-]+/u, ""),
    (c) => !/[\p{L}\p{N}%]/u.test(c)
  )

/**
 * Clauses, cut where a stop is followed by a space (never inside `2.4`),
 * and at a dash between words, so no number runs across two.
 */
const clausesOf = (text: string): ReadonlyArray<string> =>
  text.split(/(?<=[.?!;])\s+|\u2014/u).map((clause) => clause.trim())

const isYear = (n: number): boolean =>
  Number.isInteger(n) && n >= YEARS.from && n <= YEARS.to

/** A clause's words, each hyphened piece its own, marked when joined to the one before. */
type Piece = { readonly text: string; readonly joined: boolean }

function piecesOf(clause: string): ReadonlyArray<Piece> {
  const cleared = clause
    // A clock time, a season and a year said `'98` are no data.
    .replace(/\b\d{1,2}:\d{2}\b/gu, " ")
    .replace(/\b\d{4}[-\u2013]\d{2}\b/gu, " ")
    .replace(/(^|\s)['\u2019]\d{2}\b/gu, "$1")
    // `.500` is `0.500`; an en dash or a minus sign before a numeral is a sign.
    .replace(/(^|[\s(])\.(?=\d)/gu, "$10.")
    .replace(/(^|[\s(])[\u2013\u2212](?=\d)/gu, "$1-")
  return cleared
    .split(/\s+/u)
    .map((w) => w.replace(/^[([{"'\u201c\u2018]+/u, ""))
    .flatMap((w) =>
      w
        .split(/(?<=[\p{L}\p{N}])[-\u2013](?=[\p{L}\p{N}])/u)
        .map((text, k) => ({ text, joined: k > 0 }))
    )
    .filter((p) => p.text !== "")
}

/**
 * The numbers one clause says that C1676 checks: a fraction, a percent, a
 * ratio, and a whole number from `WHOLE_FROM` up that is not a year. A lone
 * ordinal (`third down`) and a small count (`one of them`) are ways of
 * speaking; an ordinal or a count in a ratio (`seventeenth of twenty-eight`,
 * `three plays in four`) is data.
 */
function clauseNumbers(clause: string, every = false): Array<Said> {
  const pieces = piecesOf(clause)
  const raw = pieces.map((p) => p.text)
  const tokens = tokenized(raw)
  type Found = Number_ & {
    readonly at: number
    readonly first: number
    readonly last: number
    readonly spoken: boolean
    readonly comma: boolean
  }
  const found: Array<Found> = []
  tokens.forEach((t, i) => {
    if (!NUMERAL.test(t.word.replace(/^-/u, ""))) return
    let value = Number(t.word)
    const words = raw.slice(t.first, t.last + 1)
    // `twenty-second`: heard.ts keeps `second` a word (a unit of time).
    const after = tokens[i + 1]
    const next = pieces[t.last + 1]
    if (
      after?.first === t.last + 1 &&
      next?.joined === true &&
      bare(next.text) === "second" &&
      value >= 20 &&
      value < 100 &&
      value % 10 === 0
    )
      value += 2
    const following = (k: number): string => bare(raw[t.last + k] ?? "")
    const percent =
      words.some((w) => w.includes("%")) ||
      following(1) === "%" ||
      following(1) === "percent" ||
      following(1) === "percentage" ||
      (following(1) === "per" && following(2) === "cent")
    const scale = words
      .map((w) => SCALE[bare(w)])
      .find((s) => s !== undefined && s >= 1_000)
    found.push({
      value,
      places: t.word.split(".")[1]?.length ?? 0,
      percent,
      unscaled: scale === undefined ? null : value / scale,
      as: trimmedEnd(words.join(" "), (c) => '.,;:!?)]"\u201d'.includes(c)),
      at: i,
      first: t.first,
      last: t.last,
      spoken: words.every((w) => !/\d/u.test(w)),
      comma: words.some((w) => /\d,\d/u.test(w)),
    })
  })
  const strip = ({
    at: _a,
    first: _f,
    last: _l,
    spoken: _s,
    comma: _c,
    ...n
  }: Found): Number_ => n
  // A card's own words hold every number they write.
  if (every) return found.map((s) => ({ ...strip(s), of: null }))
  const years = new Set<number>()
  found.forEach((s, k) => {
    if (isYear(s.value) && !s.comma && s.places === 0) years.add(k)
    // `twenty twenty-five`, `nineteen ninety`: two numbers said as one year,
    // in words, apart, and not joined to what follows (`twenty-yard`).
    const after = found[k + 1]
    if (
      after !== undefined &&
      (s.value === 19 || s.value === 20) &&
      s.spoken &&
      after.spoken &&
      after.at === s.at + 1 &&
      pieces[after.first]?.joined === false &&
      pieces[after.last + 1]?.joined !== true &&
      Number.isInteger(after.value) &&
      after.value >= 10 &&
      after.value < 100
    ) {
      years.add(k)
      years.add(k + 1)
    }
  })
  // A ratio: `n`, a joint among at most RATIO_GAP_WORDS words either side of it, then `m`.
  const ratios = new Map<number, number>()
  found.forEach((s, k) => {
    const m = found[k + 1]
    if (m === undefined || years.has(k) || years.has(k + 1)) return
    const between = tokens.slice(s.at + 1, m.at).map((t) => t.word)
    const joint = between.findIndex((w) => JOINTS.has(w))
    // `for` joins only `19 for 20` and `one for every ten`: `7 passes for
    // 112 yards` is no ratio.
    const every = between[joint + 1] === "every"
    if (between[joint] === "for" && !every && between.length !== 1) return
    if (
      joint >= 0 &&
      joint <= RATIO_GAP_WORDS &&
      between.length - joint - (every ? 2 : 1) <= RATIO_GAP_WORDS &&
      m.value >= s.value
    )
      ratios.set(k, k + 1)
  })
  const denominators = new Set(ratios.values())
  const ordinal = (s: Found): boolean => {
    const last = raw[s.last] ?? ""
    return (
      isOrdinal(bare(last)) ||
      (pieces[s.last + 1]?.joined === true &&
        bare(raw[s.last + 1] ?? "") === "second")
    )
  }
  const checked = (s: Found): boolean =>
    s.places > 0 ||
    s.percent ||
    (!ordinal(s) && Math.abs(s.value) >= WHOLE_FROM)
  return found.flatMap((s, k): Array<Said> => {
    if (years.has(k) || denominators.has(k)) return []
    const d = ratios.get(k)
    const ratio = d === undefined ? undefined : found[d]
    if (ratio !== undefined)
      return [{ ...strip(s), of: strip(ratio), as: `${s.as} … ${ratio.as}` }]
    return checked(s) ? [{ ...strip(s), of: null }] : []
  })
}

const numbersIn = (text: string, every = false): ReadonlyArray<Said> =>
  clausesOf(text).flatMap((c) => clauseNumbers(c, every))

/** Equal to `value` at `places`, half a unit of the last place either way. */
const near = (held: number, value: number, places: number): boolean =>
  Math.abs(held - value) <= 0.5 * 10 ** -places + 1e-9

function agrees(said: Said, held: ReadonlyArray<Held>): boolean {
  const one = (s: Number_): boolean =>
    held.some(
      ({ value: h }) =>
        near(h, s.value, s.places) ||
        (s.percent && near(h * 100, s.value, s.places)) ||
        (s.unscaled !== null && near(h, s.unscaled, s.places))
    )
  const ratio = said.of
  if (ratio === null) return one(said)
  // A share, as a fraction, or in percent where the card's words say so.
  const share = (h: Held): number | null =>
    h.percent ? h.value / 100 : h.value > 0 && h.value <= 1 ? h.value : null
  return (
    (one(said) && one(ratio)) ||
    held.some((h) => {
      const s = share(h)
      return s !== null && near(s * ratio.value, said.value, 0)
    })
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
      .flatMap((text) => numbersIn(text))
      .filter((s) => !agrees(s, held))
      .flatMap((s) => {
        const key = `${String(s.value)}${s.percent ? "%" : ""}/${String(s.of?.value ?? "")}`
        if (told.has(key)) return []
        told.add(key)
        return [
          `${shot.id}: it says "${s.as}", and its card holds no such number: say the card's number, or fix the card (PDIP4)`,
        ]
      })
  })
}
