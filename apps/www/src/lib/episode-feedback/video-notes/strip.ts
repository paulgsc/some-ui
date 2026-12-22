/**
 * The strip along a file's timeline, a video's or audio's (the owner,
 * 2026-12-03: "a histogram over time … the chart's height is fixed, so
 * whether there's one note or twenty it shows them by relation … colour by
 * the type of feedback"): the notes binned over the file's length, each
 * bin's bar stacked by kind and scaled to the fullest bin.
 *
 * A note's kind is where its tags send it (`destinationsOf`, the grouping
 * episode feedback already uses), or `untagged`. A note of two kinds counts
 * half to each, so a bar's height is still its count of notes. Pure.
 */
import { DESTINATIONS } from "@some-ui/video-render/feedback"

import type { Destination } from "@/lib/episode-feedback/model"
import { destinationsOf } from "@/lib/episode-feedback/model"

import type { FileNote } from "./model"

export const STRIP_KINDS = [...DESTINATIONS, "untagged"] as const

export type StripKind = (typeof STRIP_KINDS)[number]

/** How many bars the strip draws, whatever the file's length. */
const STRIP_BINS = 30

export type Bin = {
  /** Each kind's share of the bin, in notes. */
  readonly kinds: Readonly<Record<StripKind, number>>
  /** How many notes the bin holds. */
  readonly count: number
  /** The earliest note's moment, where a tap on the bar goes; null when empty. */
  readonly firstAtMs: number | null
}

const none = (): Record<StripKind, number> => ({
  nextFill: 0,
  template: 0,
  defect: 0,
  untagged: 0,
})

const kindsOf = (note: FileNote): ReadonlyArray<StripKind> => {
  const reached: ReadonlyArray<Destination> = destinationsOf(note.tags)
  return reached.length === 0 ? ["untagged"] : reached
}

/**
 * The bins over `durationMs`, `bins` of them. A note past the end (a length
 * read short) falls in the last bin; with no length known, every note does.
 */
export function strip(
  notes: ReadonlyArray<FileNote>,
  durationMs: number,
  bins: number = STRIP_BINS
): ReadonlyArray<Bin> {
  const made = Array.from(
    { length: bins },
    (): {
      kinds: Record<StripKind, number>
      count: number
      firstAtMs: number | null
    } => ({
      kinds: none(),
      count: 0,
      firstAtMs: null,
    })
  )
  for (const note of notes) {
    const at =
      durationMs > 0 ? Math.floor((note.atMs / durationMs) * bins) : bins - 1
    const bin = made[Math.min(bins - 1, Math.max(0, at))]
    const kinds = kindsOf(note)
    for (const kind of kinds) bin.kinds[kind] += 1 / kinds.length
    bin.count += 1
    if (bin.firstAtMs === null || note.atMs < bin.firstAtMs)
      bin.firstAtMs = note.atMs
  }
  return made
}

/** The fullest bin's count: the strip's full height. At least 1. */
export const fullest = (bins: ReadonlyArray<Bin>): number =>
  Math.max(1, ...bins.map((bin) => bin.count))
