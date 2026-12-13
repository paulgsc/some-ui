/**
 * Where the owner is, from a device's connections (#3907, C2240): the car is
 * sensed while its Bluetooth radio adapter is connected. Unlike home's answers
 * (`./sensed`), which come in bursts, a connection has edges: it starts and
 * it ends. The phone hears each edge even while the app is closed (C2242)
 * and queues it, and the page reads the queue when it opens:
 *
 * - **The queue holds every stretch still open.** The page drains it only
 *   through the last disconnect it read and kept (`drainThrough`), so the
 *   connect of a stretch not yet ended is read again by every page, and a
 *   page that dies before keeping anything loses nothing. So each page
 *   starts from nothing (`EDGES_START`), never from a kept record.
 * - **A stretch in the car** runs from a connect to its disconnect, exactly.
 *   One that lasts under a minute is no stretch.
 * - **An edge missed** shows as a connect while a stretch is open, after its
 *   last known minute: that stretch ended where it was last known to be
 *   connected, and a new one starts. A connect at or before it, or before
 *   the last disconnect read, is an edge read again, and changes nothing.
 * - **A look** (`seen`) is what the phone says now, on each read: connected
 *   since a minute, or not. Connected since the open stretch's start carries
 *   it to now; since another minute, the open one ended at its last known
 *   minute and one starts then (a device chosen while connected has no
 *   connect queued). Not connected ends the open stretch there: a missed
 *   disconnect ends at the last minute known.
 * - **A stretch is kept** when it ends, or when the page is put away and its
 *   end has moved `KEEP_EVERY` since last kept, as home's is. A stretch read
 *   again on the next page keeps the same start, so its newest record holds.
 *
 * Pure; `./sensed-car` feeds it.
 */
import { assertNever } from "@some-ui/core-utils"

import type { Minute, Span } from "@/lib/clock/types"

/** How far an open stretch's end moves before putting the page away keeps it again. Policy (C2240). */
export const KEEP_EVERY = 20

export type EdgeSensing = {
  /** The stretch under way, or the one ended last until another starts. */
  readonly open: Span | null
  /** The end of `open` as last kept, or null when it isn't kept yet. */
  readonly keptUntil: Minute | null
  /** Whether the device is connected now, as last read: null before the first. */
  readonly connected: boolean | null
  /** The last disconnect read: an edge before it was read already. */
  readonly through: Minute | null
}

export type EdgeEvent =
  /** The device connected at `at`. */
  | { readonly type: "on"; readonly at: Minute }
  /** The device disconnected at `at`. */
  | { readonly type: "off"; readonly at: Minute }
  /** The phone looked at `at`: connected since `since`, or not (`since` null). */
  | {
      readonly type: "seen"
      readonly at: Minute
      readonly since: Minute | null
    }
  /** The page was put away at `at`: keep what the stretch owes, connected to then if it still is. */
  | { readonly type: "settle"; readonly at: Minute }

export type EdgeSensed = {
  readonly sensing: EdgeSensing
  /** The stretches to keep now, oldest first. */
  readonly keep: ReadonlyArray<Span>
}

export const EDGES_START: EdgeSensing = {
  open: null,
  keptUntil: null,
  connected: null,
  through: null,
}

/** `open` ended at `until`: what is owed of it, and the sensing with none open. */
function close(s: EdgeSensing, until: Minute): EdgeSensed {
  const st = s.open
  const sensing: EdgeSensing = {
    ...s,
    open: null,
    keptUntil: null,
    connected: false,
  }
  if (st === null) return { sensing, keep: [] }
  const ended = { from: st.from, until }
  const owed = ended.until > ended.from && ended.until !== s.keptUntil
  return { sensing, keep: owed ? [ended] : [] }
}

/** A stretch starts at `at`, after whatever was open ended at its last known minute. */
function start(s: EdgeSensing, at: Minute, now: Minute): EdgeSensed {
  const ended = s.open === null ? null : close(s, s.open.until)
  return {
    sensing: {
      ...s,
      open: { from: at, until: Math.max(at, now) },
      keptUntil: null,
      connected: true,
    },
    keep: ended?.keep ?? [],
  }
}

const same = (s: EdgeSensing): EdgeSensed => ({ sensing: s, keep: [] })

export function stepEdges(s: EdgeSensing, event: EdgeEvent): EdgeSensed {
  const st = s.open
  switch (event.type) {
    case "on": {
      if (s.through !== null && event.at < s.through) return same(s)
      if (st !== null && s.connected === true && event.at <= st.until)
        return same(s)
      return start(s, event.at, event.at)
    }
    case "off": {
      const read = { ...s, through: Math.max(s.through ?? event.at, event.at) }
      if (st === null || s.connected !== true || event.at < st.from)
        return same(read)
      // Exactly at the disconnect: a put-away may have carried the stretch past it.
      return close(read, event.at)
    }
    case "seen": {
      const { at, since } = event
      if (since === null)
        return st === null || s.connected !== true
          ? same({ ...s, connected: false })
          : close(s, st.until)
      if (st !== null && s.connected === true && st.from === since)
        return same({ ...s, open: spanTo(st, at), connected: true })
      // Never before what was already known of the stretch it replaces.
      const known = st !== null && s.connected === true ? st.until : since
      return start(s, Math.min(Math.max(since, known), at), at)
    }
    case "settle": {
      if (st === null || s.connected !== true) return same(s)
      const open = spanTo(st, event.at)
      const moved = open === st ? s : { ...s, open }
      if (open.until <= open.from) return same(moved)
      const owed =
        open.until !== s.keptUntil &&
        (s.keptUntil === null || open.until - s.keptUntil >= KEEP_EVERY)
      return owed
        ? { sensing: { ...moved, keptUntil: open.until }, keep: [open] }
        : same(moved)
    }
    default: {
      return assertNever(event)
    }
  }
}

/**
 * How far the phone's queue may be drained once `edges` (epoch ms, in any
 * order) were read and what they owed was kept: through the last disconnect,
 * never past a connect after it, whose stretch is still open. Null: nothing.
 */
export function drainThrough(
  edges: ReadonlyArray<{ readonly on: boolean; readonly at: number }>
): number | null {
  const offs = edges.filter((e) => !e.on).map((e) => e.at)
  return offs.length === 0 ? null : Math.max(...offs)
}

/** `st` carried on to `at`, or itself when `at` is no later. */
const spanTo = (st: Span, at: Minute): Span =>
  at > st.until ? { from: st.from, until: at } : st

/** Whether the device is connected now, as last read. */
export const connectedNow = (s: EdgeSensing): boolean => s.connected === true

/** The stretches sensed by `now`: those kept, and the one under way, carried to `now`. */
export function edgeSpans(
  kept: ReadonlyArray<Span>,
  s: EdgeSensing,
  now: Minute
): ReadonlyArray<Span> {
  const st = s.open
  if (st === null || s.connected !== true) return kept
  const open = spanTo(st, now)
  if (open.until <= open.from) return kept
  return [...kept.filter((k) => k.from !== open.from), open]
}
