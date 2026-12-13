/**
 * Where the owner is, from a device's connections (#3907, C2240): the car is
 * sensed while its Bluetooth radio adapter is connected. Unlike home's answers
 * (`./sensed`), which come in bursts, a connection has edges: it starts and
 * it ends. The phone hears each edge even while the app is closed
 * (C2242), queues it, and the page reads the queue when it opens:
 *
 * - **A stretch in the car** runs from a connect to its disconnect. One that
 *   lasts under a minute is no stretch.
 * - **An edge missed** shows as a connect while a stretch is open, after its
 *   last known minute: that stretch ended where it was last known to be
 *   connected, and a new one starts. A connect at or before it is the same
 *   edge read again, and changes nothing.
 * - **A look** (`seen`) is what the phone says now, on each open: connected
 *   since a minute, or not. Connected since the open stretch's start carries
 *   it to now; since another minute, the open one ended at its last known
 *   minute and one starts then. Not connected ends the open stretch there.
 * - **A disconnect after the stretch kept last** carries it to the
 *   disconnect: the page kept it while connected and was put away, and the
 *   car stayed connected. Were the connect between them missed (the app
 *   force-stopped), this reads the gap as in the car; the phone can't tell
 *   the two apart.
 * - **A stretch is kept** when it ends, or when the page is put away and its
 *   end has moved `KEEP_EVERY` since last kept, as home's is. The next page
 *   starts from the stretch kept last and reads on from there.
 *
 * Pure; `./sensed-car` feeds it.
 */
import { assertNever } from "@some-ui/core-utils"

import type { Minute, Span } from "@/lib/clock/types"

/** How far an open stretch's end moves before putting the page away keeps it again. Policy (C2240). */
export const KEEP_EVERY = 20

export type EdgeSensing = {
  /** The stretch under way, or the one kept last, which a look may close. */
  readonly open: Span | null
  /** The end of `open` as last kept, or null when it isn't kept yet. */
  readonly keptUntil: Minute | null
  /** Whether the device is connected now, as last read: null before the first. */
  readonly connected: boolean | null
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

/** Sensing that goes on from the stretch kept last, if `last` is one. */
export const edgesFrom = (last: Span | null): EdgeSensing => ({
  open: last,
  keptUntil: last?.until ?? null,
  connected: null,
})

/** `open` ended: what is owed of it, and the sensing with none open. */
function close(s: EdgeSensing, until: Minute): EdgeSensed {
  const st = s.open
  const sensing: EdgeSensing = { open: null, keptUntil: null, connected: false }
  if (st === null) return { sensing, keep: [] }
  const ended = { from: st.from, until: Math.max(st.until, until) }
  const owed = ended.until > ended.from && ended.until !== s.keptUntil
  return { sensing, keep: owed ? [ended] : [] }
}

/** A stretch starts at `at`, after whatever was open ended at its last known minute. */
function start(s: EdgeSensing, at: Minute, now: Minute): EdgeSensed {
  const ended = s.open === null ? null : close(s, s.open.until)
  return {
    sensing: {
      open: { from: at, until: Math.max(at, now) },
      keptUntil: null,
      connected: true,
    },
    keep: ended?.keep ?? [],
  }
}

export function stepEdges(s: EdgeSensing, event: EdgeEvent): EdgeSensed {
  const st = s.open
  switch (event.type) {
    case "on": {
      if (st !== null && event.at <= st.until)
        return { sensing: { ...s, connected: true }, keep: [] }
      return start(s, event.at, event.at)
    }
    case "off": {
      if (st === null || event.at < st.from) return { sensing: s, keep: [] }
      return close(s, event.at)
    }
    case "seen": {
      const { at, since } = event
      if (since === null)
        return st === null
          ? { sensing: { ...s, connected: false }, keep: [] }
          : close(s, st.until)
      if (st !== null && st.from === since)
        return {
          sensing: { ...s, open: spanTo(st, at), connected: true },
          keep: [],
        }
      // Never before what was already known of the stretch it replaces.
      const from = Math.min(Math.max(since, st?.until ?? since), at)
      return start(s, from, at)
    }
    case "settle": {
      if (st === null) return { sensing: s, keep: [] }
      const open = s.connected === true ? spanTo(st, event.at) : st
      const moved = open === st ? s : { ...s, open }
      if (open.until <= open.from) return { sensing: moved, keep: [] }
      const owed =
        open.until !== s.keptUntil &&
        (s.keptUntil === null || open.until - s.keptUntil >= KEEP_EVERY)
      return owed
        ? { sensing: { ...moved, keptUntil: open.until }, keep: [open] }
        : { sensing: moved, keep: [] }
    }
    default: {
      return assertNever(event)
    }
  }
}

/** `st` carried on to `at`, or itself when `at` is no later. */
const spanTo = (st: Span, at: Minute): Span =>
  at > st.until ? { from: st.from, until: at } : st

/** Whether the device is connected now, as last read. */
export const connectedNow = (s: EdgeSensing): boolean => s.connected === true

/** The stretches sensed by `now`: those kept, and the open one, carried to `now` while connected. */
export function edgeSpans(
  kept: ReadonlyArray<Span>,
  s: EdgeSensing,
  now: Minute
): ReadonlyArray<Span> {
  const st = s.open
  if (st === null) return kept
  const open = s.connected === true ? spanTo(st, now) : st
  if (open.until <= open.from) return kept
  return [...kept.filter((k) => k.from !== open.from), open]
}
