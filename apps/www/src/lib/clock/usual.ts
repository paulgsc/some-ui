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
import { practiceOf } from "@/lib/clock/modes"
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
function ranOf(task: Task, world: World, before: Minute): ReadonlyArray<Ran> {
  const since = before - world.policy.usual.days * DAY
  const within = (m: Minute): boolean => m >= since && m < before
  const { sittings, said } = runsOf(task, world)
  const ran: Array<Ran> = sittings.filter((r) => within(r.from))
  // The app's own record of the same sitting is the one counted: one that
  // starts inside the check-in's own span, before what else ends it.
  for (const c of said)
    if (within(c.from) && !(c.sitting !== null && c.sitting < before))
      ran.push({ from: c.from, minutes: c.minutes })
  return ran.filter((r) => r.minutes > 0)
}

/**
 * Every run of `task` in `world`, whatever the window: the sittings its app
 * recorded, and each time it was said, with how long the timeline reads it
 * and where the first sitting recorded inside its own span starts, if any.
 * Read once per world, since Today reads a task's usual length at each
 * report of it (#3946).
 */
function runsOf(
  task: Task,
  world: World
): {
  readonly sittings: ReadonlyArray<Ran>
  readonly said: ReadonlyArray<Ran & { readonly sitting: Minute | null }>
} {
  const cached = runs.get(world)?.get(task)
  if (cached !== undefined) return cached
  const practice = practiceOf(task)
  const sittings =
    practice === null
      ? []
      : world.happened.recorded.filter(
          (r) => r.practice === practice && r.running !== true
        )
  const said = world.happened.checkIns
    .filter((c) => c.mode === task)
    .map((c) => {
      const own = c.until ?? saidUntil(c, world)
      let first: Minute | null = null
      for (const r of sittings)
        if (
          r.from >= c.from &&
          r.from < own &&
          (first === null || r.from < first)
        )
          first = r.from
      return {
        from: c.from,
        minutes: checkInEnd(c, world) - c.from,
        sitting: first,
      }
    })
  const out = {
    sittings: sittings.map(({ from, minutes }) => ({ from, minutes })),
    said,
  }
  const byTask: Map<Task, ReturnType<typeof runsOf>> = runs.get(world) ??
  new Map()
  runs.set(world, byTask.set(task, out))
  return out
}

const runs = new WeakMap<World, Map<Task, ReturnType<typeof runsOf>>>()

/** The case the owner made for `task` that holds on the day of `at`, as `as`; the newest made holds. */
function caseOn(
  task: Task,
  at: Minute,
  world: World,
  as: Case["as"],
  factAt: (m: Minute) => Observed = liveFacts(world)
): Case | null {
  const cases = world.policy.cases.filter((c) => c.task === task && c.as === as)
  // The kind of day is read only where a case could hold on it.
  if (cases.length === 0) return null
  const kind = dayKindOf(dayOf(at), world, factAt)
  return cases.reverse().find((c) => isIn(kind, c.context)) ?? null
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
  // Each run's kind of day is read only where a case of the task holds.
  const counted = ranOf(task, world, before)
    .filter((r) => {
      if (cased.length === 0) return true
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
  if (world.policy.modes.routineOf(task) === null) return null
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
  const as =
    world.policy.modes.routineOf(task) === null ? "expectation" : "target"
  const cased = world.policy.cases.filter((c) => c.task === task)
  // One sample a day: its middle run, as a case is applied to each run. Only
  // runs over before today count, so a sample never grows under the question.
  const today = dayOf(world.now) * DAY
  const byDay = new Map<number, Array<number>>()
  for (const r of ranOf(task, world, today)) {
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
