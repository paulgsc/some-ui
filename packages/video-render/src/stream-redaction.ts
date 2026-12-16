/**
 * A livestream cut's redaction, failing closed (#3969; LSR1–LSR5 in
 * `docs/conversation-essays.md`, "A livestream as a source"). From what the
 * scan found on each sampled frame and in the words heard (`./stream-scan`),
 * it plans the covers and mutes, checks that the samples cover the whole
 * cut, and gives the cut's verdict: `cleared` only when every moment was
 * read and every find is covered. It also decides what the second read of
 * the written cut may forgive (`recheckFinds`).
 *
 * It is pure; `./stream-cli` samples, reads and cuts. Its bounds are
 * `STREAM_POLICY`'s.
 */

import { assertNever, lcsAlignment } from "@some-ui/core-utils"
import { z } from "zod"

import { STREAM_POLICY } from "./stream-policy"
import { tall, type StreamWord } from "./stream-read"
import {
  coveredShare,
  FIND_KINDS,
  findsInFrame,
  findsInWords,
  mostlyInside,
  normalized,
  overlapArea,
  overlaps,
  sameBox,
  union,
  wholly,
  type Box,
  type FindKind,
  type FrameFind,
  type OcrLine,
  type OcrWord,
  type PrivateTerms,
  type Regions,
} from "./stream-scan"

/** One sampled frame: when, and what OCR read; `read: false` when it could not. */
export type Sample =
  | {
      readonly atMs: number
      readonly read: true
      readonly lines: ReadonlyArray<OcrLine>
    }
  | { readonly atMs: number; readonly read: false }

/**
 * How a find is covered: what a pattern names (an address, a key, a number,
 * a private term) by an opaque fill, which no filter can undo; a screen or a
 * record, whose shape is part of the essay, by a heavy blur.
 */
const FILLED: ReadonlySet<FindKind> = new Set<FindKind>([
  "email",
  "token",
  "url-id",
  "ip",
  "phone-number",
  "env",
  "private",
])

/** A cover over a box of the frame, from `fromMs` to `toMs` of the cut. */
type Blur = {
  readonly fromMs: number
  readonly toMs: number
  readonly box: Box
  readonly why: FindKind
}

/** A mute of the cut's sound from `fromMs` to `toMs`. */
type Mute = {
  readonly fromMs: number
  readonly toMs: number
  readonly why: FindKind
}

/** A stretch of time, in ms. */
type Stretch = { readonly fromMs: number; readonly toMs: number }

/** Why a cut can't be cleared. */
export type Blocked =
  | { readonly why: "unread"; readonly atMs: number }
  | ({ readonly why: "gap" } & Stretch)

/** The cut to redact: a span of the recording, on its clock. */
export type CutSpan = Stretch

export type Redaction = {
  readonly span: CutSpan
  /** The recording's frame, which the covers' boxes are in. */
  readonly frame: Frame
  readonly blurs: ReadonlyArray<Blur>
  readonly mutes: ReadonlyArray<Mute>
  readonly blocked: ReadonlyArray<Blocked>
}

/** The source frame's size, in pixels. */
export type Frame = { readonly width: number; readonly height: number }

const grown = (b: Box, pad: number, frame: Frame): Box => {
  const x = Math.max(0, Math.floor(b.x - pad))
  const y = Math.max(0, Math.floor(b.y - pad))
  return {
    x,
    y,
    width: Math.min(frame.width, Math.ceil(b.x + b.width + pad)) - x,
    height: Math.min(frame.height, Math.ceil(b.y + b.height + pad)) - y,
  }
}

/** Blurs of one box and kind that meet or overlap in time, joined. */
function joined(blurs: ReadonlyArray<Blur>): ReadonlyArray<Blur> {
  const out: Array<Blur> = []
  const sorted = [...blurs].sort((a, b) => a.fromMs - b.fromMs)
  for (const b of sorted) {
    const i = out.findIndex(
      (o) => o.why === b.why && sameBox(o.box, b.box) && o.toMs >= b.fromMs
    )
    const o = out[i]
    if (o === undefined) out.push(b)
    else out[i] = { ...o, toMs: Math.max(o.toMs, b.toMs) }
  }
  return out
}

/**
 * Each stretch of `span` that samples at `times` leave wider than `everyMs`
 * unread, its edges included: the one rule both reads of a cut are held to.
 */
export function unreadStretches(
  times: ReadonlyArray<number>,
  span: Stretch,
  everyMs: number
): ReadonlyArray<Stretch> {
  const inside = times.filter((t) => t >= span.fromMs && t <= span.toMs)
  const edges = [span.fromMs, ...[...inside].sort((a, b) => a - b), span.toMs]
  return edges.flatMap((t, i) => {
    const next = edges[i + 1]
    return next !== undefined && next - t > everyMs
      ? [{ fromMs: t, toMs: next }]
      : []
  })
}

/**
 * When a span is sampled (LSR2): every `everyMs` from `fromMs` up to `toMs`, offset by `phaseMs`, and the moment before `toMs`,
 * each sought on its own (`seekArgs`, `./stream-tools`).
 */
export function sampleTimes(
  fromMs: number,
  toMs: number,
  everyMs: number,
  phaseMs = 0
): ReadonlyArray<number> {
  const out: Array<number> = []
  for (let t = fromMs + phaseMs; t < toMs; t += everyMs) out.push(t)
  out.push(Math.max(fromMs, toMs - 50))
  return out
}

/** The words a sample read on `box`: what a neighbour shows where a find's line was. */
const wordsOn = (s: Sample, box: Box): ReadonlyArray<string> =>
  s.read
    ? s.lines.flatMap((l) =>
        l.words.filter((w) => overlaps(w.box, box)).map((w) => w.text)
      )
    : []

/**
 * The redaction of a cut (LSR2): every sample in it checked, each find
 * covered from the sample before the first that shows it to the sample after
 * the last, where a neighbouring sample that reads one of the same words on
 * the find's box still shows it (a neighbour may misread the rest), and each
 * heard find muted, the words heard `contextMs` either side read with the
 * cut's so a number its edge splits is found whole. The samples may leave
 * no stretch of the cut wider than `sampleEveryMs` unread, its edges
 * included; an unread sample or a gap blocks it.
 */
export function redact(
  span: CutSpan,
  samples: ReadonlyArray<Sample>,
  heard: ReadonlyArray<StreamWord>,
  regions: Regions,
  own: PrivateTerms,
  frame: Frame
): Redaction {
  const { sampleEveryMs, padPx, mutePadMs, contextMs } = STREAM_POLICY
  const sorted = [...samples].sort((a, b) => a.atMs - b.atMs)
  const within = sorted.filter(
    (s, i) =>
      (s.atMs >= span.fromMs && s.atMs <= span.toMs) ||
      // The sample just outside each edge covers the edge.
      (s.atMs < span.fromMs &&
        (sorted[i + 1]?.atMs ?? Infinity) > span.fromMs) ||
      (s.atMs > span.toMs && (sorted[i - 1]?.atMs ?? -Infinity) < span.toMs)
  )
  const blocked: Array<Blocked> = unreadStretches(
    within.map((s) => s.atMs),
    span,
    sampleEveryMs
  ).map((g) => ({ why: "gap", ...g }))
  const clip = (ms: number): number =>
    Math.min(span.toMs, Math.max(span.fromMs, ms)) - span.fromMs
  // A neighbour still shows a find when it reads, where the find's line
  // was, a word alike one of that line's: the find itself misread there
  // ("example" as "exarnple") or the words around it. Only the find's own
  // line counts, so a cover over the whole phone does not ride on the app's
  // unchanging chrome.
  const still = (
    k: number,
    box: Box,
    words: ReadonlyArray<string>
  ): boolean => {
    const s = within[k]
    return (
      s !== undefined &&
      wordsOn(s, box).some((w) =>
        words.some((x) => likeness(w, x) >= STREAM_POLICY.alikeShare)
      )
    )
  }
  const blurs: Array<Blur> = []
  within.forEach((s, i) => {
    if (!s.read) {
      blocked.push({ why: "unread", atMs: s.atMs })
      return
    }
    for (const line of s.lines) {
      const lineBox = union(line.words.map((w) => w.box))
      if (lineBox === null) continue
      const words = line.words.map((w) => w.text)
      for (const f of findsInFrame([line], regions, own)) {
        let first = i
        while (still(first - 1, lineBox, words)) first -= 1
        let last = i
        while (still(last + 1, lineBox, words)) last += 1
        blurs.push({
          fromMs: clip(within[first - 1]?.atMs ?? span.fromMs),
          toMs: clip(within[last + 1]?.atMs ?? span.toMs),
          box: grown(f.box, padPx, frame),
          why: f.kind,
        })
      }
    }
  })
  const mutes = findsInWords(
    heard.filter(
      (w) =>
        w.endMs >= span.fromMs - contextMs && w.startMs <= span.toMs + contextMs
    ),
    own
  ).map((f) => ({
    fromMs: clip(f.startMs - mutePadMs),
    toMs: clip(f.endMs + mutePadMs),
    why: f.kind,
  }))
  return {
    span,
    frame,
    blurs: joined(blurs).filter((b) => b.toMs > b.fromMs),
    mutes: mutes.filter((m) => m.toMs > m.fromMs),
    blocked,
  }
}

/** Whether a redaction clears its cut to leave the owner's computer (LSR2). */
export const cleared = (r: Redaction): boolean => r.blocked.length === 0

/** The finds the recheck may forgive as a cover's noise: never a pattern's, a private term's or a phone screen's. */
const NOISE_KINDS: ReadonlySet<FindKind> = new Set<FindKind>([
  "record",
  "doubtful",
])

/** How alike two words read: the share of the longer's letters they have in order. */
function likeness(a: string, b: string): number {
  const x = [...normalized(a)]
  const y = [...normalized(b)]
  const longest = Math.max(x.length, y.length)
  if (longest === 0) return 0
  const both = lcsAlignment(x, y).filter((step) => step.kind === "both")
  return both.length / longest
}

/**
 * What the second read of a written cut finds on one of its frames that
 * refuses the cut (LSR3). Every find counts but two kinds of noise, each
 * judged against what was already judged (C2423, moving C2422):
 *
 * - a record or doubtful find whose every word was read below
 *   `glyphConfidence` and lies wholly inside a cover there at `atMs`, or is
 *   taller than `tallestWordShare` of the frame, touches a cover, and lies
 *   mostly inside the phone or mostly under the covers together: the
 *   covered pixels read as glyphs. A pattern's find (an address, a key, a number, a private
 *   term) or a phone screen's is never forgiven: read through a cover at
 *   all, the cover failed;
 * - a doubtful word, not mostly under the blurs, that is the very letters
 *   of a clear word the first read saw on that spot within a sample either
 *   side, or of those words in order ("mail me" reread as "mailme"); or,
 *   lying against a cover or stretched over an opaque fill (under which
 *   nothing can be read), that reads alike them (`alikeShare`) with no more
 *   letters. Clear words are read with confidence and touch no find of their
 *   own sample, so a reread of a find itself is never forgiven.
 *
 * Text changed in place, a line scrolled in, or anything read with
 * confidence under a cover is something the first read never saw. `atMs`
 * and the covers are on the cut's clock; the first read's samples on the
 * recording's, the cut starting at `fromMs`.
 */
export function recheckFinds(
  lines: ReadonlyArray<OcrLine>,
  atMs: number,
  r: Redaction,
  first: ReadonlyArray<Sample>,
  regions: Regions,
  own: PrivateTerms
): ReadonlyArray<FrameFind> {
  const {
    sampleEveryMs,
    glyphConfidence,
    alikeShare,
    minConfidence,
    mostlyShare,
    padPx,
  } = STREAM_POLICY
  const lying = r.blurs.filter((b) => b.fromMs <= atMs && atMs <= b.toMs)
  const covers = lying.map((b) => b.box)
  const blurred = lying.filter((b) => !FILLED.has(b.why)).map((b) => b.box)
  // The clear words the first read saw nearby: read with confidence, and
  // touching no find of their own sample.
  const seen = first
    .filter((s) => Math.abs(s.atMs - r.span.fromMs - atMs) <= sampleEveryMs)
    .flatMap((s) => {
      if (!s.read) return []
      const finds = findsInFrame(s.lines, regions, own).map((f) => f.box)
      return s.lines
        .flatMap((l) => l.words)
        .filter(
          (w) =>
            w.conf >= minConfidence &&
            !finds.some((box) => overlaps(w.box, box))
        )
    })
  // How much of a box the blurs overlap, each counted: a refusal, so a
  // blur over a blur only refuses sooner.
  const underBlurs = (box: Box): number =>
    blurred.reduce((sum, b) => sum + overlapArea(box, b), 0) /
    Math.max(1, box.width * box.height)
  // A picture region read as one tall glyph (a blurred phone): forgiven
  // over a cover only where a cover could make it, mostly inside the phone
  // or mostly under the covers.
  const tallGlyph = (w: OcrWord): boolean =>
    tall(w, r.frame.height) &&
    covers.some((box) => overlaps(w.box, box)) &&
    ((regions.phone !== undefined && mostlyInside(w.box, regions.phone)) ||
      coveredShare(w.box, covers) >= mostlyShare)
  return lines.flatMap((line) =>
    findsInFrame([line], regions, own).filter((f) => {
      const words = line.words.filter((w) => mostlyInside(w.box, f.box))
      const glyphs =
        NOISE_KINDS.has(f.kind) &&
        words.length > 0 &&
        words.every(
          (w) =>
            w.conf < glyphConfidence &&
            (covers.some((box) => wholly(w.box, box)) || tallGlyph(w))
        )
      if (glyphs) return false
      if (f.kind !== "doubtful") return true
      // Under the blurs a word may be what they failed to hide; under an
      // opaque fill nothing can be read, so a word stretched over one is
      // read from its visible part.
      if (underBlurs(f.box) >= mostlyShare) return true
      const beside = covers.some((box) =>
        overlaps(f.box, {
          x: box.x - padPx,
          y: box.y - padPx,
          width: box.width + 2 * padPx,
          height: box.height + 2 * padPx,
        })
      )
      // A doubtful find is one word's, on that word's own box.
      const text = line.words.find((w) => sameBox(w.box, f.box))?.text ?? ""
      // Each clear word once: two passes and two samples read the same.
      const there = seen
        .filter((w) => overlaps(w.box, f.box))
        .sort((a, b) => a.box.x - b.box.x)
        .filter(
          (w, i, all) =>
            all.findIndex((x) => normalized(x.text) === normalized(w.text)) ===
            i
        )
      const clear = [
        ...there.map((w) => w.text),
        ...(there.length > 1 ? [there.map((w) => w.text).join("")] : []),
      ]
      // The very letters of clear words seen there ("mail me" reread as
      // "mailme") show nothing new, anywhere; beside a cover, a reread alike
      // them, with no more letters (a letter more came from somewhere).
      const same = clear.some(
        (c) => normalized(c) !== "" && normalized(c) === normalized(text)
      )
      const alike =
        beside &&
        clear.some(
          (c) =>
            normalized(text).length <= normalized(c).length &&
            likeness(c, text) >= alikeShare
        )
      return !(same || alike)
    })
  )
}

/**
 * Each window of a cut, `windowMs` long, where the first hearing heard
 * unmuted words and the second heard fewer than `share` as many there: a
 * stretch the second hearing missed (LSR3). Only the second hearing's words
 * outside every mute count, so words invented in a muted silence make up for
 * nothing. Every time is on the cut's clock.
 */
export function unheardStretches(
  unmuted: ReadonlyArray<StreamWord>,
  heardAgain: ReadonlyArray<StreamWord>,
  mutes: ReadonlyArray<Stretch>,
  lengthMs: number
): ReadonlyArray<Stretch> {
  const { windowMs, share } = STREAM_POLICY.secondHearing
  const muted = (w: StreamWord): boolean =>
    mutes.some((m) => w.startMs < m.toMs && w.endMs > m.fromMs)
  const counted = heardAgain.filter((w) => !muted(w))
  const out: Array<Stretch> = []
  for (let from = 0; from < lengthMs; from += windowMs) {
    const to = Math.min(lengthMs, from + windowMs)
    const inWindow = (w: StreamWord): boolean =>
      w.startMs >= from && w.startMs < to
    const said = unmuted.filter(inWindow).length
    if (said > 0 && counted.filter(inWindow).length < said * share)
      out.push({ fromMs: from, toMs: to })
  }
  return out
}

/** Milliseconds as ffmpeg's seconds. */
export const seconds = (ms: number): string => (ms / 1000).toFixed(3)

/**
 * The ffmpeg filter graph that applies a redaction to the cut's own clock
 * (its input trimmed to the span): each cover, while it lasts, an opaque
 * fill or a crop blurred and laid back (`FILLED`), each mute the sound
 * silenced. Its sound is read from `audio` (a stream, or a label a mix
 * wrote); its video comes out as `[v]`, its sound as `[a]`.
 */
export function redactionFilter(r: Redaction, audio = "0:a"): string {
  const parts: Array<string> = []
  let v = "0:v"
  r.blurs.forEach((b, i) => {
    const { x, y, width, height } = b.box
    const on = `between(t,${seconds(b.fromMs)},${seconds(b.toMs)})`
    if (FILLED.has(b.why))
      parts.push(
        `[${v}]drawbox=x=${String(x)}:y=${String(y)}:w=${String(width)}:h=${String(height)}:color=black:t=fill:enable='${on}'[v${String(i)}]`
      )
    else
      parts.push(
        `[${v}]split=2[base${String(i)}][src${String(i)}]`,
        `[src${String(i)}]crop=${String(width)}:${String(height)}:${String(x)}:${String(y)},boxblur=luma_radius=min(w\\,h)/4:luma_power=3[blur${String(i)}]`,
        `[base${String(i)}][blur${String(i)}]overlay=${String(x)}:${String(y)}:enable='${on}'[v${String(i)}]`
      )
    v = `v${String(i)}`
  })
  parts.push(`[${v}]null[v]`)
  const silenced = r.mutes.map(
    (m) =>
      `volume=0:enable='between(t,${seconds(m.fromMs)},${seconds(m.toMs)})'`
  )
  parts.push(
    `[${audio}]${silenced.length === 0 ? "anull" : silenced.join(",")}[a]`
  )
  return parts.join(";\n")
}

/** A box in a file the owner writes or the runner keeps. */
export const BoxSchema = z.strictObject({
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
})

/** The evidence an essay keeps of one cut (#3969). */
export const STREAM_EVIDENCE_SCHEMA = "stream.redaction/1"

const StreamEvidenceSchema = z.strictObject({
  schema: z.literal(STREAM_EVIDENCE_SCHEMA),
  // By its sha256 alone: a file's name can carry a name or a date.
  recording: z.strictObject({ sha256: z.string() }),
  span: z.strictObject({
    fromMs: z.number().int().nonnegative(),
    toMs: z.number().int().positive(),
  }),
  /**
   * Each sample's time and what OCR read off it, line by line, with every
   * find replaced by its kind (`redactedLines`): a session may read it (LSR3).
   */
  samples: z.array(
    z.strictObject({
      atMs: z.number().int().nonnegative(),
      read: z.boolean(),
      lines: z.array(z.string()),
    })
  ),
  blurs: z.array(
    z.strictObject({
      fromMs: z.number().nonnegative(),
      toMs: z.number().nonnegative(),
      box: BoxSchema,
      why: z.enum(FIND_KINDS),
    })
  ),
  mutes: z.array(
    z.strictObject({
      fromMs: z.number().nonnegative(),
      toMs: z.number().nonnegative(),
      why: z.enum(FIND_KINDS),
    })
  ),
  blocked: z.array(z.string()),
  cleared: z.boolean(),
  /** What a read of the redacted cut found again: empty, or the cut is refused (LSR3). */
  recheck: z.array(z.string()),
})

export type StreamEvidence = z.infer<typeof StreamEvidenceSchema>

/** The evidence as the text written beside the cut, checked against its schema first. */
export const evidenceText = (e: StreamEvidence): string =>
  `${JSON.stringify(StreamEvidenceSchema.parse(e), null, 2)}\n`

/** A blocked reason in plain words, for the evidence and the owner's log. */
export function blockedText(b: Blocked): string {
  switch (b.why) {
    case "unread": {
      return `the frame at ${seconds(b.atMs)} s could not be read`
    }
    case "gap": {
      return `nothing was read from ${seconds(b.fromMs)} s to ${seconds(b.toMs)} s`
    }
    default: {
      return assertNever(b)
    }
  }
}
