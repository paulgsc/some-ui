/**
 * A report records a start, not how long an open activity really lasted.
 * The review surfaces stop extending it at a known expected boundary. The
 * records, app evidence and independent facts are unchanged.
 */
import type { Observed, World } from "@/lib/clock/observed"
import { liveFacts, observed } from "@/lib/clock/observed"
import type { CheckIn, Minute } from "@/lib/clock/types"
import { targetOf, usualOf } from "@/lib/clock/usual"

export function expectedEndOf(
  report: CheckIn,
  world: World,
  factAt: (m: Minute) => Observed
): Minute | null {
  if (report.until !== undefined) return null
  const task = report.mode
  const minutes =
    (task === undefined
      ? null
      : (targetOf(task, world, report.from) ??
        usualOf(task, world, report.from, factAt))) ??
    (report.kind === "drive" ? world.policy.driveMinutes : null)
  return minutes === null ? null : report.from + minutes
}

/** Reuse each report's expectation across all the minutes a day draws. */
export function reviewEvidence(
  world: World,
  factAt: (m: Minute) => Observed = liveFacts(world)
): (m: Minute) => Observed | null {
  const ends = new Map<CheckIn, Minute | null>()
  return (m) => {
    const at = observed(m, world, factAt)
    if (at?.src !== "said" || at.checkIn.until !== undefined) return at
    const report = at.checkIn
    if (!ends.has(report))
      ends.set(report, expectedEndOf(report, world, factAt))
    const end = ends.get(report)
    return end != null && end <= m ? factAt(m) : at
  }
}
