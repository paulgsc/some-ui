/**
 * Where the owner is, from a device's connections (#3907, C2240): the car is
 * sensed while its Bluetooth radio adapter is connected. The phone itself
 * turns each connect and disconnect into stretches, even while the app is
 * closed (C2242), and holds every ended one until the app has kept it, so
 * this model only reads what the phone holds:
 *
 * - **An ended stretch** is kept as read, and the phone is told to let it go
 *   only once every one read was kept (`drainThrough`). One under a minute
 *   is no stretch. Read again (a let-go that failed), it is kept again to
 *   the same end, and its newest record holds.
 * - **The stretch under way** (`open`) is what the phone says is connected
 *   now, from when. It is drawn to now, and kept, as home's is, when the
 *   page is put away and its end has moved `KEEP_EVERY` since last kept;
 *   the end moves on only once that keep succeeds (`keptTo`). When it ends,
 *   its ended stretch (the same start) is the newest record and holds.
 * - **A stretch that ended unheard** (a disconnect the phone missed, or one
 *   it can no longer vouch for) is kept with no end: it holds to the end
 *   last kept, and the gap deck asks the owner when they left (the owner's
 *   ruling, C2243). It is never dropped.
 *
 * Pure; `./sensed-car` feeds it.
 */
import type { Minute, Span } from "@/lib/clock/types"

/** How far the stretch under way moves before putting the page away keeps it again. Policy (C2240). */
export const KEEP_EVERY = 20

export type StretchSensing = {
  /** Since when the device is connected, as last read; null: it isn't, or not read yet. */
  readonly open: Minute | null
  /** The end of the stretch under way as last kept, or null when not yet. */
  readonly keptUntil: Minute | null
}

export const STRETCHES_START: StretchSensing = { open: null, keptUntil: null }

/** An ended stretch read: its end, or null when it ended unheard (C2243). */
type EndedStretch = {
  readonly from: Minute
  readonly until: Minute | null
}

/** A stretch to keep: with no `until`, its end is unknown. */
export type Owed = { readonly from: Minute; readonly until?: Minute }

/** A read of what the phone holds, in minutes. */
export type StretchRead = {
  readonly ended: ReadonlyArray<EndedStretch>
  readonly open: Minute | null
}

/**
 * The sensing after a read, and the ended stretches it owes: each with its
 * end, but one under a minute; and each that ended unheard, with none, so
 * the owner is asked for it (the owner's ruling, C2243).
 */
export function readStretches(
  s: StretchSensing,
  read: StretchRead
): { readonly sensing: StretchSensing; readonly keep: ReadonlyArray<Owed> } {
  const sensing =
    read.open === s.open ? s : { open: read.open, keptUntil: null }
  const keep = read.ended.flatMap((e): ReadonlyArray<Owed> =>
    e.until === null
      ? [{ from: e.from }]
      : e.until > e.from
        ? [{ from: e.from, until: e.until }]
        : []
  )
  return { sensing, keep }
}

/** The stretch under way to keep on putting the page away at `now`, if it owes one. */
export function settleStretch(s: StretchSensing, now: Minute): Span | null {
  if (s.open === null || now <= s.open) return null
  if (s.keptUntil !== null && now - s.keptUntil < KEEP_EVERY) return null
  return { from: s.open, until: now }
}

/** The stretch under way kept to `until`. */
export const keptTo = (s: StretchSensing, until: Minute): StretchSensing => ({
  ...s,
  keptUntil: until,
})

/**
 * How far the phone may let go of the ended stretches read (epoch ms),
 * once all of them were kept: through the last one's end. Null: none read.
 */
export function drainThrough(
  ended: ReadonlyArray<{ readonly until: number }>
): number | null {
  return ended.length === 0 ? null : Math.max(...ended.map((e) => e.until))
}

/** Whether the device is connected now, as last read. */
export const connectedNow = (s: StretchSensing): boolean => s.open !== null

/** The stretches sensed by `now`: those kept, and the one under way, drawn to `now`. */
export function stretchSpans(
  kept: ReadonlyArray<Span>,
  s: StretchSensing,
  now: Minute
): ReadonlyArray<Span> {
  if (s.open === null || now <= s.open) return kept
  const open = { from: s.open, until: now }
  return [...kept.filter((k) => k.from !== open.from), open]
}
