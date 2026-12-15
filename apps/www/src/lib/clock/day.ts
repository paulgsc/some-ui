/**
 * One day as Clock shows it (#3706, CLK3), and the records Today writes.
 * Pure: the records, the time and the policy in, the view out.
 *
 * - A day before today shows the plan kept for it, or none.
 * - Today shows its kept plan, kept the first time Clock opens the day
 *   (`planToKeep`, C1755). Until it is kept, Today shows the plan Clock would
 *   make now, as a day ahead does.
 * - A day after today shows the plan Clock would make now, which is kept
 *   only once that day comes.
 */
import { fold } from "@/lib/clock/fold"
import type { Known } from "@/lib/clock/fold"
import type { Task } from "@/lib/clock/modes"
import type { World } from "@/lib/clock/observed"
import { plan } from "@/lib/clock/plan"
import { freeze } from "@/lib/clock/plan-version"
import type { ClockPolicy } from "@/lib/clock/policy"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { runsOf } from "@/lib/clock/record"
import { SENSORS } from "@/lib/clock/sensors"
import type {
  Day,
  DayPlan,
  Game,
  Kind,
  Minute,
  PlanAnswer,
  PlanVersion,
  PracticeId,
  RemindProposal,
  SaidAt,
  Span,
  SplitProposal,
  StepMark,
  Via,
} from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"

export type DayView = {
  readonly day: Day
  readonly when: "past" | "today" | "future"
  /** The plan kept for the day, or null: none was made, or the day is ahead. */
  readonly kept: PlanVersion | null
  /** What the timeline shows: the kept plan, or the one Clock would make now (a day ahead, or today before it is kept). */
  readonly shown: DayPlan | null
  readonly world: World
}

export function dayView(
  day: Day,
  known: Known,
  now: Minute,
  policy: ClockPolicy
): DayView {
  const today = dayOf(now)
  const when = day < today ? "past" : day === today ? "today" : "future"
  const kept = when === "future" ? null : known.planOn(day)
  return {
    day,
    when,
    kept,
    shown:
      kept?.cells ??
      (when === "past"
        ? null
        : when === "today"
          ? freeze(day, known.facts, policy, now).cells
          : plan(day, known.facts, policy)),
    world: { facts: known.facts, happened: known.happened, policy, now },
  }
}

/** When and under which id a record is made: the caller's clock and ids. */
export type Stamp = {
  readonly id: string
  /** The moment, as an ISO 8601 instant. */
  readonly at: string
  /** The same moment as a Clock minute. */
  readonly now: Minute
}

/** Today's plan to keep, the first time Clock opens today; null once one is kept. */
export function planToKeep(
  records: ReadonlyArray<ClockRecord>,
  policy: ClockPolicy,
  stamp: Stamp,
  games: ReadonlyArray<Game> = [],
  heardSignals: ReadonlyArray<ClockRecord> = []
): ClockRecord | null {
  const day = dayOf(stamp.now)
  const known = fold(records, games, [], heardSignals)
  if (known.planOn(day) !== null) return null
  return planRecord(freeze(day, known.facts, policy, stamp.now), policy, stamp)
}

/** A plan version as the record that keeps it. */
export function planRecord(
  version: PlanVersion,
  policy: ClockPolicy,
  stamp: Stamp
): ClockRecord {
  return {
    id: stamp.id,
    kind: "plan",
    day: version.day,
    recordedAt: stamp.at,
    body: {
      v: version.v,
      madeAt: version.madeAt,
      policy: policy.version,
      cells: runsOf(version.cells),
    },
  }
}

/**
 * What the owner said they are doing, and since when: which practice, when it
 * is practice. With `until`, a span said afterwards ("What happened here?").
 */
export type Saying = (
  | { readonly kind: "practice"; readonly practice: PracticeId }
  | { readonly kind: Exclude<Kind, "practice"> }
) & {
  readonly since: Minute
  readonly until?: Minute
  readonly note: string
  readonly via: Via
}

/** After every check-in and task dialled kept so far: a tie of start goes to the later saved. */
const nextSeq = (records: ReadonlyArray<ClockRecord>): number =>
  Math.max(
    -1,
    ...records.map((r) =>
      r.kind === "check-in" ||
      r.kind === "mode" ||
      r.kind === "step" ||
      r.kind === "answer"
        ? r.body.seq
        : -1
    )
  ) + 1

/**
 * A task dialled (#3845, C2132): open, still going, without `until`; a
 * closed window with it. Ordered after everything said before it, as a
 * check-in is.
 */
export function modeRecord(
  task: Task,
  span: { readonly from: Minute; readonly until?: Minute },
  records: ReadonlyArray<ClockRecord>,
  stamp: Stamp,
  /** The saying this one corrects (CLE1), when it edits one. */
  replaces?: SaidAt
): ClockRecord {
  return {
    id: stamp.id,
    kind: "mode",
    day: dayOf(span.from),
    recordedAt: stamp.at,
    body: {
      path: task,
      from: span.from,
      ...(span.until === undefined ? {} : { until: span.until }),
      via: "dial",
      recordedAt: stamp.now,
      seq: nextSeq(records),
      ...(replaces === undefined ? {} : { replaces }),
    },
  }
}

/** A routine step marked with no time of its own (C2187): done or skipped, in the run started at `routine`. */
export function stepRecord(
  task: Task,
  routine: Minute,
  mark: StepMark["mark"],
  records: ReadonlyArray<ClockRecord>,
  stamp: Stamp
): ClockRecord {
  return {
    id: stamp.id,
    kind: "step",
    day: dayOf(routine),
    recordedAt: stamp.at,
    body: {
      path: task,
      routine,
      mark,
      recordedAt: stamp.now,
      seq: nextSeq(records),
    },
  }
}

/**
 * The owner's answer to a split or a reminder (C2203), about the day it was
 * said on. The task goes as its path, as a step record's does.
 */
export function answerRecord(
  proposal: SplitProposal | RemindProposal,
  decision: PlanAnswer["decision"],
  records: ReadonlyArray<ClockRecord>,
  stamp: Stamp
): ClockRecord {
  const common = {
    decision,
    policy: CLOCK_POLICY.version,
    recordedAt: stamp.now,
    seq: nextSeq(records),
  }
  const { task, ...rest } = proposal
  return {
    id: stamp.id,
    kind: "answer",
    day: dayOf(stamp.now),
    recordedAt: stamp.at,
    body: { ...rest, path: task, ...common },
  }
}

/** A stretch a sensor sensed its place in, as kept: one that can end unheard may leave its end out (C2243). */
type SensedKept =
  | { readonly sensor: "link"; readonly span: Span }
  | {
      readonly sensor: "bluetooth"
      readonly span: { readonly from: Minute; readonly until?: Minute }
    }

/** A stretch a sensor sensed its place in (C2133, C2240), as kept: the newest record of its `from` holds. With no `until`, it ended unheard (C2243). */
export function sensedRecord(
  sensed: SensedKept,
  records: ReadonlyArray<ClockRecord>,
  stamp: Stamp
): ClockRecord {
  const meta = { recordedAt: stamp.now, seq: nextSeq(records) }
  const { span } = sensed
  return {
    id: stamp.id,
    kind: "mode",
    day: dayOf(span.from),
    recordedAt: stamp.at,
    body:
      sensed.sensor === "link"
        ? {
            path: SENSORS.link,
            via: "link",
            from: span.from,
            until: sensed.span.until,
            ...meta,
          }
        : {
            path: SENSORS.bluetooth,
            via: "bluetooth",
            from: span.from,
            ...(sensed.span.until === undefined
              ? {}
              : { until: sensed.span.until }),
            ...meta,
          },
  }
}

/**
 * A check-in, as said now: live, or a span said afterwards when `until` is
 * set. `seq` orders it after every check-in kept before it, so of two that
 * start at the same minute the later saved holds (`observed` breaks a tie of
 * start by `seq`), whichever minutes they were saved in.
 */
export function checkInRecord(
  saying: Saying,
  records: ReadonlyArray<ClockRecord>,
  stamp: Stamp,
  /** The saying this one corrects (CLE1), when it edits one. */
  replaces?: SaidAt
): ClockRecord {
  const seq = nextSeq(records)
  const note = saying.note.trim()
  return {
    id: stamp.id,
    kind: "check-in",
    day: dayOf(saying.since),
    recordedAt: stamp.at,
    body: {
      from: saying.since,
      ...(saying.until === undefined ? {} : { until: saying.until }),
      kind: saying.kind,
      ...(saying.kind === "practice" ? { practice: saying.practice } : {}),
      ...(note === "" ? {} : { note }),
      via: saying.via,
      recordedAt: stamp.now,
      seq,
      ...(replaces === undefined ? {} : { replaces }),
    },
  }
}
