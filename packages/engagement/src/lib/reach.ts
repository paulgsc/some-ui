/**
 * How far a sitting of an affordance got (CLK6, #3709), read from its events
 * and its flow: the four steps Clock reads a practice session by.
 *
 * - `finished`: it was left at a place its flow ends at;
 * - `exercised`: it was left at a place where one of its exercises was done;
 * - `stayed`: it ran at least as long as the reader asks of a session;
 * - `opened`: it was taken, and no more.
 *
 * Pure. The minutes a session asks are the reader's (Clock's policy), not the
 * registry's.
 */
import type { EngagementEvent } from "@engagement/lib/events"
import type { Affordance } from "@engagement/lib/registry"

export type Reach = "opened" | "stayed" | "exercised" | "finished"

/** The minutes from `from` to `until`, both ISO 8601 instants. */
const minutesBetween = (from: string, until: string): number =>
  (Date.parse(until) - Date.parse(from)) / 60_000

/** How far a sitting got once it was left, as `left` says and `affordance`'s flow reads it. */
export function reachOf(
  left: Extract<EngagementEvent, { kind: "left" }>,
  affordance: Pick<Affordance, "flow">,
  stayMinutes: number
): Reach {
  const { flow } = affordance
  if (flow?.finishedAt.includes(left.place) === true) return "finished"
  if (flow?.exercisedAt.includes(left.place) === true) return "exercised"
  return minutesBetween(left.startedAt, left.at) >= stayMinutes
    ? "stayed"
    : "opened"
}

/** How far a sitting taken at `takenAt` and not yet left has got by `now`. */
export const reachSoFar = (
  takenAt: string,
  now: string,
  stayMinutes: number
): Reach => (minutesBetween(takenAt, now) >= stayMinutes ? "stayed" : "opened")
