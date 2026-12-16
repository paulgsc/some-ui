/**
 * A livestream cut's redaction, failing closed (#3969; LSR1–LSR4 in
 * `docs/conversation-essays.md`, "A livestream as a source"). From what the
 * scan found on each sampled frame and in the words heard (`./stream-scan`),
 * it plans the blurs and mutes, checks that the samples cover the whole cut,
 * and gives the cut's verdict: `cleared` only when every moment was read and
 * every find is covered. Anything it could not read blocks the cut.
 *
 * The evidence it keeps (`stream.redaction/1`) holds what OCR read, so it
 * stays on the owner's computer beside the raw recording; only the cut leaves.
 *
 * It is pure; `./stream-cli` samples, reads and cuts.
 */

import { assertNever } from "@some-ui/core-utils"
import { z } from "zod"

import {
  FIND_KINDS,
  findsInFrame,
  findsInWords,
  type Box,
  type FindKind,
  type OcrLine,
  type PrivateTerms,
  type Regions,
} from "./stream-scan"

/**
 * How densely a cut is sampled and how wide its covers are. Policy, moved
 * with the story (C771); `sampleEveryMs` bounds how long a thing can show
 * unseen, so a find's blur reaches back to the sample before it and on to
 * the one after.
 */
export const STREAM_REDACTION_POLICY = {
  /** The longest gap between two read samples. */
  sampleEveryMs: 1000,
  /** Grown around a find's box on every side, in pixels. */
  padPx: 12,
  /** Heard around a muted word, before and after: Whisper's word times drift. */
  mutePadMs: 400,
  /** The longest cut that leaves, as the owner set an essay's length (#3969). */
  mostCutMs: 600_000,
} as const

/** One sampled frame: when, and what OCR read; `read: false` when it could not. */
export type Sample =
  | {
      readonly atMs: number
      readonly read: true
      readonly lines: ReadonlyArray<OcrLine>
    }
  | { readonly atMs: number; readonly read: false }

/** A blur over a box of the frame, from `fromMs` to `toMs` of the cut. */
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

/** Why a cut can't be cleared. */
export type Blocked =
  | { readonly why: "unread"; readonly atMs: number }
  | { readonly why: "gap"; readonly fromMs: number; readonly toMs: number }
  | { readonly why: "no-hearing" }

/** The cut to redact: a span of the recording, on its clock. */
export type CutSpan = { readonly fromMs: number; readonly toMs: number }

export type Redaction = {
  readonly span: CutSpan
  readonly blurs: ReadonlyArray<Blur>
  readonly mutes: ReadonlyArray<Mute>
  readonly blocked: ReadonlyArray<Blocked>
}

export type HeardWord = {
  readonly text: string
  readonly startMs: number
  readonly endMs: number
}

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

/** The source frame's size, in pixels. */
export type Frame = { readonly width: number; readonly height: number }

const sameBox = (a: Box, b: Box): boolean =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height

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
 * The redaction of a cut (LSR2): every sample in it checked, each find
 * blurred from the sample before it to the sample after (or the cut's
 * edge), each heard find muted, and every reason it can't be cleared. The
 * samples may leave no stretch of the cut wider than `sampleEveryMs`
 * unread, its edges included; an unread sample, a gap or a missing hearing
 * blocks it.
 */
export function redact(
  span: CutSpan,
  samples: ReadonlyArray<Sample>,
  heard: ReadonlyArray<HeardWord> | null,
  regions: Regions,
  own: PrivateTerms,
  frame: Frame
): Redaction {
  const { sampleEveryMs, padPx, mutePadMs } = STREAM_REDACTION_POLICY
  const sorted = [...samples].sort((a, b) => a.atMs - b.atMs)
  const within = sorted.filter(
    (s, i) =>
      (s.atMs >= span.fromMs && s.atMs <= span.toMs) ||
      // The sample just outside each edge covers the edge.
      (s.atMs < span.fromMs &&
        (sorted[i + 1]?.atMs ?? Infinity) > span.fromMs) ||
      (s.atMs > span.toMs && (sorted[i - 1]?.atMs ?? -Infinity) < span.toMs)
  )
  const blocked: Array<Blocked> = []
  const first = within[0]
  const last = within.at(-1)
  if (first === undefined || last === undefined)
    blocked.push({ why: "gap", fromMs: span.fromMs, toMs: span.toMs })
  else {
    if (first.atMs - span.fromMs > sampleEveryMs)
      blocked.push({ why: "gap", fromMs: span.fromMs, toMs: first.atMs })
    if (span.toMs - last.atMs > sampleEveryMs)
      blocked.push({ why: "gap", fromMs: last.atMs, toMs: span.toMs })
    for (let i = 1; i < within.length; i++) {
      const a = within[i - 1]
      const b = within[i]
      if (a !== undefined && b !== undefined && b.atMs - a.atMs > sampleEveryMs)
        blocked.push({ why: "gap", fromMs: a.atMs, toMs: b.atMs })
    }
  }
  const clip = (ms: number): number =>
    Math.min(span.toMs, Math.max(span.fromMs, ms)) - span.fromMs
  const blurs: Array<Blur> = []
  within.forEach((s, i) => {
    if (!s.read) {
      blocked.push({ why: "unread", atMs: s.atMs })
      return
    }
    const before = within[i - 1]?.atMs ?? span.fromMs
    const after = within[i + 1]?.atMs ?? span.toMs
    for (const f of findsInFrame(s.lines, regions, own))
      blurs.push({
        fromMs: clip(before),
        toMs: clip(after),
        box: grown(f.box, padPx, frame),
        why: f.kind,
      })
  })
  if (heard === null) blocked.push({ why: "no-hearing" })
  const mutes = (
    heard === null
      ? []
      : findsInWords(
          heard.filter((w) => w.endMs >= span.fromMs && w.startMs <= span.toMs),
          own
        )
  ).map((f) => ({
    fromMs: clip(f.startMs - mutePadMs),
    toMs: clip(f.endMs + mutePadMs),
    why: f.kind,
  }))
  return {
    span,
    blurs: joined(blurs).filter((b) => b.toMs > b.fromMs),
    mutes: mutes.filter((m) => m.toMs > m.fromMs),
    blocked,
  }
}

/** Whether a redaction clears its cut to leave the owner's computer (LSR2). */
export const cleared = (r: Redaction): boolean => r.blocked.length === 0

const seconds = (ms: number): string => (ms / 1000).toFixed(3)

/**
 * The ffmpeg filter graph that applies a redaction to the cut's own clock
 * (its input trimmed to the span): each blur a crop of the frame, blurred
 * and laid back over its box while it lasts, each mute the sound silenced.
 * Its sound is read from `audio` (a stream, or a label a mix wrote); its
 * video comes out as `[v]`, its sound as `[a]`.
 */
export function redactionFilter(r: Redaction, audio = "0:a"): string {
  const parts: Array<string> = []
  let v = "0:v"
  r.blurs.forEach((b, i) => {
    const { x, y, width, height } = b.box
    const on = `between(t,${seconds(b.fromMs)},${seconds(b.toMs)})`
    parts.push(
      `[${v}]split=2[base${i}][src${i}]`,
      `[src${i}]crop=${width}:${height}:${x}:${y},boxblur=luma_radius=min(w\\,h)/4:luma_power=3[blur${i}]`,
      `[base${i}][blur${i}]overlay=${x}:${y}:enable='${on}'[v${i}]`
    )
    v = `v${i}`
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

const BoxSchema = z.strictObject({
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
})

/** The evidence an essay keeps of one cut (#3969): on the owner's computer only. */
export const STREAM_EVIDENCE_SCHEMA = "stream.redaction/1"

const StreamEvidenceSchema = z.strictObject({
  schema: z.literal(STREAM_EVIDENCE_SCHEMA),
  recording: z.strictObject({ file: z.string().min(1), sha256: z.string() }),
  span: z.strictObject({
    fromMs: z.number().int().nonnegative(),
    toMs: z.number().int().positive(),
  }),
  /** Each sample's time and the text OCR read off it, line by line. */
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

/** A blocked reason in plain words, for the evidence and the owner's log. */
export function blockedText(b: Blocked): string {
  switch (b.why) {
    case "unread": {
      return `the frame at ${seconds(b.atMs)} s could not be read`
    }
    case "gap": {
      return `nothing was read from ${seconds(b.fromMs)} s to ${seconds(b.toMs)} s`
    }
    case "no-hearing": {
      return "the cut's words were not heard, so nothing said could be checked"
    }
    default: {
      return assertNever(b)
    }
  }
}
