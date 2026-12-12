/**
 * What an overrun costs (#3845, C2202), so an alert says why or the face
 * stays calm (C2176): the planned slot today it pushes back, or the week's
 * practice it squeezes. It says why and proposes nothing. Pure: today's view
 * comes in.
 *
 * **Going on** is looked at `policy.cost.reachMinutes` ahead, or no further
 * than the task's own usual length or target: a five-minute step running
 * over looks five minutes ahead.
 *
 * **A slot** is a planned hour of one practice in the plan kept for today,
 * not skipped, of a practice not yet done today. It is pushed back when it
 * starts within that reach of now, or is under way, and what is under way
 * isn't that practice.
 *
 * **The week's room** is the practice hours the week still has: today's
 * re-planned from when what is under way ends, as a re-plan would place
 * them, and each day after's own plan. It is short when that is less than
 * what the plan's policy still asks for: practice today, its dose less the
 * practices already done, and each day after's. Going on squeezes the week
 * when ending at the reach leaves it shorter than ending now: a week already
 * short (an hour missed this morning) is not what going on costs. The
 * squeeze names the kind it is of.
 */
import type { DayView } from "@/lib/clock/day"
import { plan } from "@/lib/clock/plan"
import { replan } from "@/lib/clock/plan-version"
import { sessionsOn } from "@/lib/clock/reckon"
import type { Cell, Day, DayPlan, Minute, PracticeId } from "@/lib/clock/types"
import { covers, DAY, STEP } from "@/lib/clock/types"
import { weekStart } from "@/lib/clock/week"

/** A planned slot: a practice over a span of today. */
export type Slot = {
  readonly practice: PracticeId
  readonly from: Minute
  readonly until: Minute
}

/** What an overrun costs: the slot it reaches into, or the hours the week runs short. */
export type Cost =
  | { readonly k: "slot"; readonly slot: Slot }
  | { readonly k: "week"; readonly of: Owed; readonly short: number }

/**
 * What the week's plan asks for, by the policy: the kinds a squeeze can
 * name. Only practice has a dose today (`policy.dose`; interview is the job
 * search's); a kind joins when the policy asks for an amount of it.
 */
export type Owed = "practice"

const planned = (c: Cell): PracticeId | null =>
  c !== null && c.k === "planned" ? c.practice : null

/**
 * The planned slots of `cells`, a plan of `day`: each planned hour its own,
 * as the plan places practice and a skip names it, an hour at a time.
 */
export function slotsOf(cells: DayPlan, day: Day): ReadonlyArray<Slot> {
  const start = day * DAY
  const perHour = 60 / STEP
  const out: Array<Slot> = []
  for (let i = 0; i < cells.length; i++) {
    const p = planned(cells[i] ?? null)
    if (p === null) continue
    const last = out.at(-1)
    const from = start + i * STEP
    // Within the same hour as the run before it: the same slot.
    if (last?.practice === p && last.until === from && i % perHour !== 0)
      out[out.length - 1] = { ...last, until: from + STEP }
    else out.push({ practice: p, from, until: from + STEP })
  }
  return out
}

/**
 * Today's plan re-planned at `at`: the plan kept (or the one shown when none
 * is) re-planned at now, then again at `at` when that is later. Both instants
 * re-plan from the same plan at now, so they differ only by what going on
 * from now to `at` takes, never by how the kept plan was rotated.
 */
function replannedAt(view: DayView, at: Minute): DayPlan {
  const { world } = view
  const kept = view.kept ?? {
    day: view.day,
    v: 0,
    madeAt: world.now,
    cells: view.shown ?? [],
  }
  const atNow = replan(kept, world.facts, world.policy, world.now)
  return at > world.now
    ? replan(atNow, world.facts, world.policy, at).cells
    : atNow.cells
}

/**
 * Today's slots not yet over at `at` (now, unless given), from `cells` (the
 * plan kept, unless given): none skipped, and none of a practice already
 * done today, which its slot no longer waits on.
 */
export function slotsAhead(
  view: DayView,
  cells: DayPlan = view.shown ?? [],
  at: Minute = view.world.now,
  doing: PracticeId | null = null
): ReadonlyArray<Slot> {
  const done = doneToday(view, doing)
  return slotsOf(cells, view.day).filter(
    (s) => s.until > at && !done.has(s.practice) && !skipped(view, s)
  )
}

/** Whether the owner skipped `slot`'s hour. */
const skipped = (view: DayView, slot: Slot): boolean =>
  view.world.happened.skips.some(
    (k) => k.practice === slot.practice && covers(slot, k.hour)
  )

/** The practices done today, and the one under way, which going on does. */
function doneToday(view: DayView, doing: PracticeId | null): Set<PracticeId> {
  const done = new Set(sessionsOn(view.day, view.world).map((x) => x.practice))
  if (doing !== null) done.add(doing)
  return done
}

const hours = (slots: ReadonlyArray<Slot>): number =>
  slots.reduce((n, s) => n + (s.until - s.from) / 60, 0)

/**
 * How many practice hours the week would owe past its room were what is
 * under way to end at `at` (now, unless given); 0 when it has room. The room
 * is every hour planned for practice, not skipped, today re-planned at `at`
 * from then on, and each day after's own plan, whichever practice each names;
 * what is owed is today's dose less the practices done today (and `doing`,
 * the one under way), and each day after's.
 */
export function weekShort(
  view: DayView,
  at: Minute = view.world.now,
  doing: PracticeId | null = null
): number {
  const { world } = view
  const { perDay } = world.policy.dose
  const today = view.day
  const last = weekStart(today, 0) + 6
  let owed = Math.max(0, perDay - doneToday(view, doing).size)
  // An hour planned for one practice holds whichever is still owed: the
  // room is every hour planned from `at`, not skipped.
  let room = hours(
    slotsOf(replannedAt(view, at), today).filter(
      (s) => s.from >= at && !skipped(view, s)
    )
  )
  for (let d = today + 1; d <= last; d++) {
    owed += perDay
    room += hours(slotsOf(plan(d, world.facts, world.policy), d))
  }
  return Math.max(0, Math.floor(owed - room))
}

/**
 * What going on `reach` minutes more with what is under way costs: the slot
 * it pushes back, else the hours of the week it squeezes, against ending it
 * now; else nothing. A week already short by now is no cost of going on.
 * `practice` is what is under way, when it is practice: its own slot is no
 * cost.
 */
export function costOf(
  view: DayView,
  practice: PracticeId | null,
  reach: number = view.world.policy.cost.reachMinutes
): Cost | null {
  const { now } = view.world
  const slot = slotsAhead(view).find(
    (s) => s.practice !== practice && s.from <= now + reach
  )
  if (slot !== undefined) return { k: "slot", slot }
  const short =
    weekShort(view, now + reach, practice) - weekShort(view, now, practice)
  return short > 0 ? { k: "week", of: "practice", short } : null
}
