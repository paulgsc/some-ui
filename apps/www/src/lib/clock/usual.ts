/**
 * How long a task usually runs, and what it is meant to take, by the kind of
 * day (#3845, C2203). A routine's step has a target, the owner's; any other
 * task an expectation Clock learns from what was said and recorded
 * (`policy.usual`). A context the owner made its own case (`policy.cases`,
 * from an accepted split) sets either on the days it holds, with the number
 * they named. Pure.
 *
 * **A split** is proposed when, for a task, the days of one context ran
 * clearly unlike the rest: each side seen `policy.split.least` times or
 * more, their usual lengths apart by `split.leastMinutes` and by `split.ratio`
 * or more. It carries what it saw, so an answer keeps what it answered. One
 * the owner declined is not asked again over the days Clock reads
 * (`usual.days`); one accepted is a case, and asks no more.
 */
import type { Context } from "@/lib/clock/day-kind"
import { CONTEXTS, dayKindOf, isIn } from "@/lib/clock/day-kind"
import type { Task } from "@/lib/clock/modes"
import { practiceOf, routineOf } from "@/lib/clock/modes"
import type { Observed, World } from "@/lib/clock/observed"
import { checkInEnd, liveFacts, saidUntil } from "@/lib/clock/observed"
import type { Case } from "@/lib/clock/policy"
import type { Minute, PlanAnswer, SplitProposal } from "@/lib/clock/types"
import { DAY, dayOf, STEP } from "@/lib/clock/types"

/** The middle of `xs`, the lower of the two on an even count. */
function median(xs: ReadonlyArray<number>): number {
  const sorted = [...xs].sort((a, b) => a - b)
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0
}

/** `minutes` on the plan's step, never less than one. */
const onStep = (minutes: number): number =>
  Math.max(STEP, Math.round(minutes / STEP) * STEP)

/** One time a task ran: from when, and how long. */
type Ran = { readonly from: Minute; readonly minutes: number }

/**
 * Each time `task` ran before `before`, over the policy's days. A check-in
 * runs as the timeline reads it (`checkInEnd`); a practice dialled and then
 * recorded by its app counts once, as the app recorded it.
 */
function ranOf(
  task: Task,
  world: World,
  before: Minute,
  factAt: (m: Minute) => Observed = liveFacts(world)
): ReadonlyArray<Ran> {
  const since = before - world.policy.usual.days * DAY
  const within = (m: Minute): boolean => m >= since && m < before
  const practice = practiceOf(task)
  const sittings =
    practice === null
      ? []
      : world.happened.recorded.filter(
          (r) => r.practice === practice && r.running !== true && within(r.from)
        )
  const ran: Array<Ran> = sittings.map(({ from, minutes }) => ({
    from,
    minutes,
  }))
  for (const c of world.happened.checkIns) {
    if (c.mode !== task || !within(c.from)) continue
    // The app's own record of the same sitting is the one counted: one
    // that starts inside the check-in's own span, before what else ends it.
    const own = c.until ?? saidUntil(c, world, factAt)
    if (sittings.some((r) => r.from >= c.from && r.from < own)) continue
    ran.push({ from: c.from, minutes: checkInEnd(c, world, factAt) - c.from })
  }
  return ran.filter((r) => r.minutes > 0)
}

/** The case the owner made for `task` that holds on the day of `at`, as `as`; the newest made holds. */
function caseOn(
  task: Task,
  at: Minute,
  world: World,
  as: Case["as"],
  factAt: (m: Minute) => Observed = liveFacts(world)
): Case | null {
  const kind = dayKindOf(dayOf(at), world, factAt)
  return (
    [...world.policy.cases]
      .reverse()
      .find((c) => c.task === task && c.as === as && isIn(kind, c.context)) ??
    null
  )
}

/**
 * How long `task` usually runs on the day of `before`: a case's expectation
 * where one holds that day; otherwise the middle length it ran over the
 * policy's days, leaving out the days a case of it holds, on the plan's step;
 * null until it ran `policy.usual.least` times.
 */
export function usualOf(
  task: Task,
  world: World,
  before: Minute,
  factAt: (m: Minute) => Observed = liveFacts(world)
): number | null {
  const own = caseOn(task, before, world, "expectation", factAt)
  if (own !== null) return own.minutes
  const cased = world.policy.cases.filter(
    (c) => c.task === task && c.as === "expectation"
  )
  const counted = ranOf(task, world, before, factAt)
    .filter((r) => {
      const kind = dayKindOf(dayOf(r.from), world, factAt)
      return !cased.some((c) => isIn(kind, c.context))
    })
    .map((r) => r.minutes)
  if (counted.length < world.policy.usual.least) return null
  return onStep(median(counted))
}

/**
 * A routine step's target on the day of `at` (now, unless given): a case's
 * where one holds that day, else the owner's; null for a task that isn't a
 * step or has none. A step started before midnight keeps its own day's.
 */
export function targetOf(
  task: Task,
  world: World,
  at: Minute = world.now
): number | null {
  if (routineOf(task) === null) return null
  return (
    caseOn(task, at, world, "target")?.minutes ??
    world.policy.targets[task] ??
    null
  )
}

/** Whether the owner's newest answer to `task`'s split in `context` declined it within the days Clock reads. */
function declinedLately(
  task: Task,
  context: Context,
  world: World,
  answers: ReadonlyArray<PlanAnswer>
): boolean {
  const said = [...answers]
    .reverse()
    .find((a) => a.of === "split" && a.task === task && a.context === context)
  return (
    said?.decision === "declined" &&
    said.recordedAt > world.now - world.policy.usual.days * DAY
  )
}

/**
 * The split Clock proposes for `task`, or null: the context whose days ran
 * most unlike the rest, past the policy's bounds, that is not a case of it
 * already and was not declined lately. Read at the day's start: the days
 * before today, each one sample (its middle run, since a case is applied to
 * each run), from runs over by then. The days a case of the task already
 * holds are left out of both sides, as `usualOf` leaves them out.
 */
export function splitOf(
  task: Task,
  world: World,
  answers: ReadonlyArray<PlanAnswer>,
  factAt: (m: Minute) => Observed = liveFacts(world)
): SplitProposal | null {
  const { least, leastMinutes, ratio } = world.policy.split
  const as = routineOf(task) === null ? "expectation" : "target"
  const cased = world.policy.cases.filter((c) => c.task === task)
  // One sample a day: its middle run, as a case is applied to each run. Only
  // runs over before today count, so a sample never grows under the question.
  const today = dayOf(world.now) * DAY
  const byDay = new Map<number, Array<number>>()
  for (const r of ranOf(task, world, today, factAt)) {
    if (r.from + r.minutes > today) continue
    const day = dayOf(r.from)
    byDay.set(day, [...(byDay.get(day) ?? []), r.minutes])
  }
  const days = [...byDay]
    .map(([day, runs]) => ({
      minutes: median(runs),
      kind: dayKindOf(day, world, factAt),
    }))
    .filter((d) => !cased.some((c) => isIn(d.kind, c.context)))
  let best: SplitProposal | null = null
  for (const context of CONTEXTS) {
    if (declinedLately(task, context, world, answers)) continue
    const inside = days
      .filter((d) => isIn(d.kind, context))
      .map((d) => d.minutes)
    const outside = days
      .filter((d) => !isIn(d.kind, context))
      .map((d) => d.minutes)
    if (inside.length < least || outside.length < least) continue
    const usual = onStep(median(inside))
    const otherwise = onStep(median(outside))
    const apart = Math.abs(usual - otherwise)
    if (
      apart < leastMinutes ||
      Math.max(usual, otherwise) < ratio * Math.min(usual, otherwise)
    )
      continue
    if (best === null || apart > Math.abs(best.usual - best.otherwise))
      best = {
        of: "split",
        task,
        context,
        as,
        minutes: usual,
        usual,
        otherwise,
        // The days of the context that ran nearer its own usual than the rest's.
        seen: inside.filter(
          (m) => Math.abs(m - usual) < Math.abs(m - otherwise)
        ).length,
        ofDays: inside.length,
      }
  }
  return best
}
