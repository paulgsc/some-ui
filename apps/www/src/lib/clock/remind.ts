/**
 * A routine step left undone, pointed out on the dial (#3845, C2205): the
 * prototype's "Brush teeth was left unticked on 3 of the last 6 nights you
 * got ready for bed. Point it out on the dial each time you start getting
 * ready for bed?". Pure: what was said and the owner's answers come in.
 *
 * **A run** of a routine, read back, is its steps dialled one after another,
 * each within `policy.routineGapMinutes` of where the one before ended; it
 * starts at the first. As on the Now face, a saying a later one took over
 * in full is no part of it, and a task outside the routine kept between two
 * steps left it (C2188), so a return starts a new run. A step is done in a
 * run when it was dialled in it or marked done there (`StepMark.routine`
 * inside the run); otherwise, skipped or never said, it was left undone.
 * Only runs over before today are read, so the count holds all day.
 *
 * **A reminder** is proposed for a step left undone on `policy.remind.least`
 * or more of its routine's last `policy.remind.runs` runs. One the owner
 * accepted is in the policy (`policyOf`) and asks no more; one declined is
 * not asked again over the days Clock reads (`usual.days`).
 */
import type { Mode, Task } from "@/lib/clock/modes"
import type { Observed, World } from "@/lib/clock/observed"
import {
  checkInEnd,
  holdsIn,
  liveFacts,
  saidBefore,
} from "@/lib/clock/observed"
import type {
  CheckIn,
  Minute,
  PlanAnswer,
  RemindProposal,
} from "@/lib/clock/types"
import { DAY, dayOf } from "@/lib/clock/types"

/** A run of a routine as read back: when it started, and the steps done in it. */
type PastRun = { readonly start: Minute; readonly done: ReadonlySet<Mode> }

/**
 * The runs of `routine` that started over the days Clock reads, before
 * today, oldest first. Each step runs to where the timeline ends it
 * (`checkInEnd`), as the Now face reads a run, so a long step doesn't split
 * one; a run that crosses midnight is read whole.
 */
export function runsOf(
  routine: Mode,
  world: World,
  factAt: (m: Minute) => Observed = liveFacts(world)
): ReadonlyArray<PastRun> {
  // Hidden steps too: one said is still in the run, never what left it.
  const ring = world.policy.modes.stepsOf(routine)
  const today = dayOf(world.now) * DAY
  const since = today - world.policy.usual.days * DAY
  const said = world.happened.checkIns
    .filter(
      (c): c is CheckIn & { readonly mode: Mode } =>
        c.via === "dial" &&
        c.mode !== undefined &&
        ring.includes(c.mode) &&
        c.from >= since - DAY &&
        c.from < world.now
    )
    .sort((a, b) => a.from - b.from)
  // A task outside the routine kept, still going, between two of its
  // steps, said after the one and before the next: it left the routine.
  const left = (a: CheckIn, b: CheckIn): boolean =>
    world.happened.checkIns.some(
      (o) =>
        o.via === "dial" &&
        o.mode !== undefined &&
        !ring.includes(o.mode) &&
        o.until === undefined &&
        o.from >= a.from &&
        o.from <= b.from &&
        saidBefore(a, o) &&
        saidBefore(o, b)
    )
  const runs: Array<{
    start: Minute
    last: Minute
    lastSaid: CheckIn
    done: Set<Mode>
  }> = []
  for (const c of said) {
    const end = checkInEnd(c, world)
    if (!holdsIn(c, end, world, factAt)) continue
    const run = runs.at(-1)
    if (
      run !== undefined &&
      c.from - run.last <= world.policy.routineGapMinutes &&
      !left(run.lastSaid, c)
    ) {
      run.done.add(c.mode)
      run.last = Math.max(run.last, end)
      run.lastSaid = c
    } else
      runs.push({
        start: c.from,
        last: end,
        lastSaid: c,
        done: new Set([c.mode]),
      })
  }
  return runs
    .filter((r) => r.start >= since && r.last <= today)
    .map(({ start, last, done }) => {
      const marked = new Map<Mode, { at: Minute; seq: number; done: boolean }>()
      for (const m of world.happened.marks) {
        if (!ring.includes(m.task) || m.routine < start || m.routine > last)
          continue
        const was = marked.get(m.task)
        if (
          was === undefined ||
          m.recordedAt > was.at ||
          (m.recordedAt === was.at && m.seq > was.seq)
        )
          marked.set(m.task, {
            at: m.recordedAt,
            seq: m.seq,
            done: m.mark === "done",
          })
      }
      const all = new Set(done)
      for (const [task, m] of marked) if (m.done) all.add(task)
      return { start, done: all }
    })
}

/** The steps the owner asked to be pointed out: the newest answer to each, when accepted. */
export function remindersOf(
  answers: ReadonlyArray<PlanAnswer>
): ReadonlyArray<Task> {
  const newest = new Map<Task, PlanAnswer["decision"]>()
  for (const a of answers) if (a.of === "remind") newest.set(a.task, a.decision)
  return [...newest].filter(([, d]) => d === "accepted").map(([task]) => task)
}

/** The reminder Clock proposes for `task`, or null. */
export function remindOf(
  task: Task,
  world: World,
  answers: ReadonlyArray<PlanAnswer>
): RemindProposal | null {
  const routine = world.policy.modes.routineOf(task)
  if (routine === null || world.policy.reminders.includes(task)) return null
  const said = [...answers]
    .reverse()
    .find((a) => a.of === "remind" && a.task === task)
  if (
    said?.decision === "declined" &&
    said.recordedAt > world.now - world.policy.usual.days * DAY
  )
    return null
  const { least } = world.policy.remind
  const p = leftUndone(task, world)
  return p !== null && p.ofRuns >= least && p.missed >= least ? p : null
}

/**
 * How often `task` was left undone over its routine's last runs, as a
 * reminder's answer counts it: what the owner saw, when proposed, and what
 * there is when they stop one already accepted.
 */
export function leftUndone(task: Task, world: World): RemindProposal | null {
  const routine = world.policy.modes.routineOf(task)
  if (routine === null) return null
  const last = runsOf(routine, world).slice(-world.policy.remind.runs)
  const missed = last.filter((r) => !r.done.has(task)).length
  return { of: "remind", task, missed, ofRuns: last.length }
}
