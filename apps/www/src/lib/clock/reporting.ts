/**
 * A report records a start, not how long an open activity really lasted.
 * Today only questions the tail when a later report or a recorded session
 * closes it well past its expected end. Now and the learning model still read the live record.
 */
import type { Observed, World } from "@/lib/clock/observed"
import {
  checkInEnd,
  liveFacts,
  observed,
  spanEnd,
  vouchedUntil,
} from "@/lib/clock/observed"
import type { CheckIn, Minute } from "@/lib/clock/types"
import { targetOf, usualOf } from "@/lib/clock/usual"

function expectedEndOf(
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

/** Today and its editors share a projection; its cutoff never closes a saved record. */
export function reviewEvidence(
  world: World,
  factAt: (m: Minute) => Observed = liveFacts(world)
): {
  readonly at: (m: Minute) => Observed | null
  readonly cutoff: (report: CheckIn) => Minute | null
} {
  const ends = new Map<CheckIn, Minute | null>()
  const cutoff = (report: CheckIn): Minute | null => {
    const cached = ends.get(report)
    if (cached !== undefined) return cached
    let end: Minute | null = null
    if (report.until === undefined) {
      // Ended, by a later report or a session the app recorded: not live,
      // and not run out to its own span's end, which the deck's stuck card
      // asks about (`deck.ts`).
      const closed = checkInEnd(report, world)
      if (closed <= world.now && closed !== spanEnd(report, world)) {
        // A target, a usual length or a shift that vouches for it: any one
        // is an expectation, and the latest of them is the boundary.
        const expectations = [
          expectedEndOf(report, world, factAt),
          vouchedUntil(report, world),
        ].filter((m): m is Minute => m !== null)
        if (expectations.length > 0) {
          const boundary = Math.max(...expectations)
          if (closed > boundary + world.policy.reviewGraceMinutes)
            end = boundary
        }
      }
    }
    ends.set(report, end)
    return end
  }
  return {
    cutoff,
    at: (m: Minute): Observed | null => {
      const at = observed(m, world, factAt)
      if (at?.src !== "said") return at
      const end = cutoff(at.checkIn)
      return end !== null && end <= m ? factAt(m) : at
    },
  }
}
