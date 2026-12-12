/**
 * Where the owner is, from home's answers (#3845, C2133): a stretch of
 * answers no further apart than `SENSED_GAP` is one stretch at home, from its
 * first answer to its last. An answer means home; a silence only ends the
 * inference (AW1 can't tell off the network from home being down), so a
 * stretch never runs past its last answer. A stretch is kept when it can no
 * longer grow without a new record (a new one starts) or when the page is put
 * away (`settle`), each time only if its end moved since it was last kept, so
 * a day at home is a handful of records. Pure; `./sensed-home` feeds it.
 */
import type { Minute, Span } from "@/lib/clock/types"

/** Answers further apart than this start a new stretch. Policy (C2133). */
export const SENSED_GAP = 20

export type Sensing = {
  /** The stretch under way, or null before the first answer. */
  readonly stretch: Span | null
  /** The end of the stretch as last kept, or null when it isn't kept yet. */
  readonly keptUntil: Minute | null
}

export type SensingEvent =
  /** Home answered at `at`. */
  | { readonly type: "answered"; readonly at: Minute }
  /** The page was put away: keep what the stretch holds. */
  | { readonly type: "settle" }

export type Sensed = {
  readonly sensing: Sensing
  /** The stretch to keep now, if one is owed. */
  readonly keep: Span | null
}

/** Sensing that goes on from the stretch kept last, if `last` is one. */
export const sensingFrom = (last: Span | null): Sensing => ({
  stretch: last,
  keptUntil: last?.until ?? null,
})

/** What is owed of `s` now: its stretch, when it has length and its end moved. */
function owed(s: Sensing): Span | null {
  const st = s.stretch
  return st !== null && st.until > st.from && st.until !== s.keptUntil
    ? st
    : null
}

export function stepSensed(s: Sensing, event: SensingEvent): Sensed {
  if (event.type === "settle") {
    const keep = owed(s)
    return {
      sensing: keep === null ? s : { ...s, keptUntil: keep.until },
      keep,
    }
  }
  const { at } = event
  const st = s.stretch
  if (st !== null && at <= st.until) return { sensing: s, keep: null }
  if (st !== null && at - st.until <= SENSED_GAP)
    return {
      sensing: { ...s, stretch: { from: st.from, until: at } },
      keep: null,
    }
  return {
    sensing: { stretch: { from: at, until: at }, keptUntil: null },
    keep: owed(s),
  }
}

/** Whether the phone is at home at `now`: home answered within the gap. */
export const homeAt = (s: Sensing, now: Minute): boolean =>
  s.stretch !== null &&
  now >= s.stretch.until &&
  now - s.stretch.until <= SENSED_GAP

/** The stretches home was sensed in: those kept, and the one under way. */
export function sensedSpans(
  kept: ReadonlyArray<Span>,
  s: Sensing
): ReadonlyArray<Span> {
  const st = s.stretch
  if (st === null || st.until <= st.from) return kept
  return [...kept.filter((k) => k.from !== st.from), st]
}
