/**
 * Where the owner is, from home's answers (#3845, C2133). Home's name answers
 * only on the home network (AW1), and the link hears an answer only when it
 * asks, so answers at home come in bursts with silences between them:
 *
 * - **A stretch at home** is answers no further apart than `SENSED_GAP`, from
 *   the first to the last. A short trip out between two answers falls inside
 *   it, so a stretch is evidence, never proof: Keep this? warns over one,
 *   and the owner may keep their window anyway.
 * - **Home now** is narrower: an answer heard on this page in the last
 *   `HOME_NOW` minutes. Clock opening asks home for its season and sittings,
 *   so the dial at home hears one at once. Only then does the dial refuse a
 *   place away from home.
 * - **A stretch is kept** when it ends (a new one starts), or when the page is
 *   put away and its end has moved `KEEP_EVERY` since it was last kept, so a
 *   day at home is a few records against Clock's cap (C1752): at most about
 *   three an hour at home, when the page is put away often. A page put away
 *   and then reclaimed loses less than `KEEP_EVERY` of the stretch's end; one
 *   that crashes in front, or hears answers while hidden and is then
 *   reclaimed, loses all since the last keep. The next page goes on from the
 *   stretch kept last.
 *
 * Pure; `./sensed-home` feeds it.
 */
import type { Minute, Span } from "@/lib/clock/types"

/** Answers further apart than this start a new stretch. Policy (C2140). */
export const SENSED_GAP = 20

/** How recent an answer says the phone is at home now. Policy (C2140). */
export const HOME_NOW = 2

/** How far a stretch's end moves before putting the page away keeps it again: the most a reclaimed page loses. Policy (C2140). */
const KEEP_EVERY = SENSED_GAP

export type Sensing = {
  /** The stretch under way, or null before the first answer. */
  readonly stretch: Span | null
  /** The end of the stretch as last kept, or null when it isn't kept yet. */
  readonly keptUntil: Minute | null
  /** The last answer heard on this page, or null before one. */
  readonly heard: Minute | null
}

export type SensingEvent =
  /** Home answered at `at`. */
  | { readonly type: "answered"; readonly at: Minute }
  /** The page was put away: keep what the stretch owes. */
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
  heard: null,
})

/** Whether `st` has an end not yet kept. */
const unkept = (st: Span | null, keptUntil: Minute | null): st is Span =>
  st !== null && st.until > st.from && st.until !== keptUntil

export function stepSensed(s: Sensing, event: SensingEvent): Sensed {
  const st = s.stretch
  if (event.type === "settle") {
    const owed =
      unkept(st, s.keptUntil) &&
      (s.keptUntil === null || st.until - s.keptUntil >= KEEP_EVERY)
    return owed
      ? { sensing: { ...s, keptUntil: st.until }, keep: st }
      : { sensing: s, keep: null }
  }
  const { at } = event
  const heard = s.heard === null || at > s.heard ? at : s.heard
  if (st !== null && at <= st.until)
    return { sensing: heard === s.heard ? s : { ...s, heard }, keep: null }
  if (st !== null && at - st.until <= SENSED_GAP)
    return {
      sensing: { ...s, stretch: { from: st.from, until: at }, heard },
      keep: null,
    }
  return {
    sensing: { stretch: { from: at, until: at }, keptUntil: null, heard },
    keep: unkept(st, s.keptUntil) ? st : null,
  }
}

/** Whether the phone is at home at `now`: home answered on this page within `HOME_NOW`. */
export const homeAt = (s: Sensing, now: Minute): boolean =>
  s.heard !== null && s.heard - now <= 1 && now - s.heard <= HOME_NOW

/** The stretches home was sensed in: those kept, and the one under way. */
export function sensedSpans(
  kept: ReadonlyArray<Span>,
  s: Sensing
): ReadonlyArray<Span> {
  const st = s.stretch
  if (st === null || st.until <= st.from) return kept
  return [...kept.filter((k) => k.from !== st.from), st]
}
