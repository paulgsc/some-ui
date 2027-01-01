/**
 * What of the Jobs log (`./model`) has gone out: the shares made and which
 * arrived, how much of the log they cover, and the events home does not hold
 * yet.
 */
import type { JobEvent, JobsState, ShareKind } from "./model"
import { fromMail } from "./model"

/**
 * The last share of `kind` recorded arrived: filed with home, or, before
 * HF2, confirmed. A sheet's share nobody confirmed counts for nothing, so
 * what it carried is filed again; nor does one the record made before it
 * read home's whole copy (`home.unvouched`, JR1), whose cover no longer
 * matches the log: what home's copy brought back is filed again.
 */
export function lastDelivered(
  state: JobsState,
  kind: ShareKind
): (JobEvent & { type: "shared" }) | null {
  const unvouched = new Set(state.home.unvouched)
  const found = state.log
    .filter(
      (e): e is JobEvent & { type: "shared" } =>
        e.type === "shared" &&
        e.kind === kind &&
        hasArrived(state, e.id) &&
        !unvouched.has(e.id)
    )
    .at(-1)
  return found ?? null
}

/**
 * How much of the log the last share of `kind` that arrived covers: its
 * `through`, but never past its own place. A log home restored (`home-record`)
 * lacks the events home refused, so a share in it sits earlier than it did.
 */
export function deliveredThrough(state: JobsState, kind: ShareKind): number {
  const share = lastDelivered(state, kind)
  if (share === null) return 0
  return coveredBy(share, state.log.indexOf(share))
}

/** How much of the log a share at `index` covers: its `through`, never past itself. */
export function coveredBy(share: { through: number }, index: number): number {
  return Math.min(share.through, index)
}

/** How many shares of `kind` went out on `day`, confirmed or not. */
export function sharesOn(
  state: JobsState,
  kind: ShareKind,
  day: string
): number {
  return state.log.filter(
    (e) => e.type === "shared" && e.kind === kind && e.day === day
  ).length
}

/**
 * The days `share`'s file said were left untouched: this phone's note, or what
 * the share says itself, another phone's or one restored from home (#4395).
 * Undefined where neither does.
 */
export const daysSaid = (
  state: JobsState,
  share: JobEvent & { type: "shared" }
): ReadonlyArray<string> | undefined =>
  Object.hasOwn(state.untouched, share.id)
    ? state.untouched[share.id]
    : share.untouched

/**
 * Whether a decisions share that arrived already reported `day`'s untouched
 * picks: one whose file said so; or, of a share whose days aren't known (an
 * earlier build's, one filed while home didn't take them, or one of more than
 * `UNTOUCHED_MAX`), one made after that digest was first opened, on a later
 * day.
 */
export function untouchedReported(state: JobsState, day: string): boolean {
  const opened = state.firstOpened[day] ?? ""
  return state.log.some(
    (e) =>
      e.type === "shared" &&
      e.kind === "decisions" &&
      (daysSaid(state, e)?.includes(day) ?? (e.day > day && e.at >= opened)) &&
      hasArrived(state, e.id)
  )
}

/**
 * How many of the phone's own events home holds: not those home read from
 * mail, nor another phone's a read took in (TP1).
 */
export function heldSent(state: JobsState): number {
  const notSent = new Set([
    ...state.log.flatMap((e) => (fromMail(e) ? [e.id] : [])),
    ...state.home.received,
  ])
  return state.home.held.filter((id) => !notSent.has(id)).length
}

/** The events home does not hold yet and has not refused, in log order. */
export function homeOutbox(state: JobsState): ReadonlyArray<JobEvent> {
  const held = new Set(state.home.held)
  const refused = new Set(state.home.refused.map((r) => r.id))
  return state.log.filter((e) => !held.has(e.id) && !refused.has(e.id))
}

/**
 * When home had a decisions file with the event `id` in it, which is where the
 * daily run reads it, or null while it has none. This phone's file has it by
 * its place in the log; another phone's can't be matched so, and is taken to
 * have what came from home and was recorded before it.
 */
export function filedAt(state: JobsState, id: string): string | null {
  const at = state.log.findIndex((e) => e.id === id)
  if (at === -1) return null
  const received = new Set(state.home.received)
  const recorded = Date.parse(state.log[at]?.at ?? "")
  const unvouched = new Set(state.home.unvouched)
  const arrived = new Map(
    state.log.flatMap((e) => (e.type === "arrived" ? [[e.shareId, e.at]] : []))
  )
  for (const [index, e] of state.log.entries()) {
    if (e.type !== "shared" || e.kind !== "decisions") continue
    const when = arrived.get(e.id)
    const hasIt = received.has(e.id)
      ? received.has(id) && Date.parse(e.at) >= recorded
      : !unvouched.has(e.id) && at < coveredBy(e, index)
    if (when !== undefined && hasIt) return when
  }
  return null
}

/** Whether the files of share `shareId` were said to have arrived. */
function hasArrived(state: JobsState, shareId: string): boolean {
  return state.log.some((e) => e.type === "arrived" && e.shareId === shareId)
}

/** How many files were filed with home: each recorded shared and arrived at one instant (`./journey`). */
export function filedShares(state: JobsState): number {
  const arrived = new Map(
    state.log.flatMap((e) => (e.type === "arrived" ? [[e.shareId, e.at]] : []))
  )
  return state.log.filter(
    (e) => e.type === "shared" && arrived.get(e.id) === e.at
  ).length
}
