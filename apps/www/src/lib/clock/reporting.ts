import type { Task } from "@/lib/clock/modes"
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
import type { CheckIn, Kind, Minute } from "@/lib/clock/types"
import { targetOf, usualOf } from "@/lib/clock/usual"

/**
 * How long something said is expected to run, from `from`: a routine step's
 * target, else its usual length, else the policy's drive for a drive; null
 * with none. Today questions a tail past it (`reviewEvidence`), and Now
 * shows it as an estimate, never an end (#3938).
 */
export function expectedMinutes(
  task: Task | undefined,
  kind: Kind,
  world: World,
  from: Minute,
  factAt: (m: Minute) => Observed = liveFacts(world)
): number | null {
  return (
    (task === undefined
      ? null
      : (targetOf(task, world, from) ?? usualOf(task, world, from, factAt))) ??
    (kind === "drive" ? world.policy.driveMinutes : null)
  )
}

/** Where an open report is expected to end, or null: closed, or nothing to expect. */
export function expectedEndOf(
  report: CheckIn,
  world: World,
  factAt: (m: Minute) => Observed = liveFacts(world)
): Minute | null {
  if (report.until !== undefined) return null
  const minutes = expectedMinutes(
    report.mode,
    report.kind,
    world,
    report.from,
    factAt
  )
  return minutes === null ? null : report.from + minutes
}

/**
 * Where an open report's expectation ends: a target, a usual length or a
 * shift that vouches for it, any one an expectation, the latest of them the
 * boundary; null with none. Today cuts a report closed well past it there
 * (`reviewEvidence`), and Now's preview says the same before saving.
 */
export function reviewBoundary(
  report: CheckIn,
  world: World,
  factAt: (m: Minute) => Observed = liveFacts(world)
): Minute | null {
  const expectations = [
    expectedEndOf(report, world, factAt),
    vouchedUntil(report, world),
  ].filter((m): m is Minute => m !== null)
  return expectations.length > 0 ? Math.max(...expectations) : null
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
        const boundary = reviewBoundary(report, world, factAt)
        if (
          boundary !== null &&
          closed > boundary + world.policy.reviewGraceMinutes
        )
          end = boundary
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
