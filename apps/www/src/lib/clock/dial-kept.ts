/**
 * What the dial's time face reads of what is already kept (#3845, C2137):
 * the windows since yesterday began, each what `observed` says held there (a
 * session an app recorded, or what was said or dialled), and how a new window
 * meets them. A new window takes the overlap (the newest said wins over the
 * overlap only, `observed` rule 2, and the older record stays as it was), or
 * starts after it (`startAfter`). An app's own record always outranks a
 * window said (rule 1), so it is listed as staying, never offered to take.
 * Pure.
 */
import type { Observed, World } from "@/lib/clock/observed"
import { liveFacts, observed } from "@/lib/clock/observed"
import type { Minute, Span } from "@/lib/clock/types"
import { STEP } from "@/lib/clock/types"

/** A stretch the face shows as kept: what held there, and since when. */
export type Kept = Span & {
  readonly held: Extract<Observed, { src: "practice" | "said" }>
}

const heldOf = (o: Observed | null): Kept["held"] | null =>
  o !== null && (o.src === "practice" || o.src === "said") ? o : null

const sameHeld = (a: Kept["held"], b: Kept["held"]): boolean =>
  a.src === "practice"
    ? b.src === "practice" && a.recorded === b.recorded
    : b.src === "said" && a.checkIn === b.checkIn

/** What was kept between `from` and the world's now, in the plan's five-minute steps, as stretches. */
export function keptSince(world: World, from: Minute): ReadonlyArray<Kept> {
  const out: Array<{ from: Minute; until: Minute; held: Kept["held"] }> = []
  const factAt = liveFacts(world)
  for (let m = from; m < world.now; m += STEP) {
    const held = heldOf(observed(m, world, factAt))
    const last = out.at(-1)
    const end = Math.min(m + STEP, world.now)
    if (held === null) continue
    if (last?.until === m && sameHeld(last.held, held)) last.until = end
    else out.push({ from: m, until: end, held })
  }
  return out
}

/**
 * Where the last kept window ends, or null with nothing kept: where a new one
 * starts by default. A window said with an end, or a session an app
 * recorded, ends where it really ended, not at the five-minute step the
 * stretch was read in.
 */
export function lastEnd(kept: ReadonlyArray<Kept>): Minute | null {
  const last = kept.at(-1)
  if (last === undefined) return null
  const real =
    last.held.src === "said"
      ? last.held.checkIn.until
      : last.held.recorded.from + last.held.recorded.minutes
  return real !== undefined && real <= last.until ? real : last.until
}

/** The kept stretches a window from `from` to `until` would meet. */
export function meets(
  kept: ReadonlyArray<Kept>,
  from: Minute,
  until: Minute
): ReadonlyArray<Kept> {
  return kept.filter((k) => k.from < until && k.until > from)
}

/** Whether a window may take a stretch's overlap: never an app's own record. */
export const mayTake = (k: Kept): boolean => k.held.src === "said"

/**
 * The first minute at or after `from` that nothing kept covers, or null when
 * it reaches `until`: "Start this one after it" moves the start there.
 */
export function startAfter(
  kept: ReadonlyArray<Kept>,
  from: Minute,
  until: Minute
): Minute | null {
  let at = from
  for (const k of [...kept].sort((a, b) => a.from - b.from))
    if (k.from <= at && k.until > at) at = k.until
  return at < until ? at : null
}
