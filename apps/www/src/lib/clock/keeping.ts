/**
 * Keeping what the owner tells Clock (CLK4, CLK5): a correction, a skip and
 * its undo, a shift or a day off, an appointment or errand and its removal,
 * the answer to a proposed move of a guess (CLK11), a row of a day said
 * aloud, once ticked (CLK9), a gap deck card's answer, a routine's
 * steps marked with no time of their own (#3845), a practice offer
 * (`keepOffer`, RD3b), and a version of the owner's tree of modes
 * (`keepModes`, #3965).
 * Each reads the records as they stand, makes its records with this phone's
 * clock (`correct.ts`, `facts.ts`) and keeps each in turn. It answers "kept",
 * or the refusal that stopped it; a refusal leaves the records kept before
 * it, as each is a whole record.
 */
import { assertNever, canonicalJson } from "@some-ui/core-utils"

import type { Answer, Planned } from "@/lib/clock/correct"
import {
  editRecord,
  outcomeOf,
  recordsOf,
  skipRecords,
  undoRecords,
} from "@/lib/clock/correct"
import type { Saying } from "@/lib/clock/day"
import {
  answerRecord,
  checkInRecord,
  modeRecord,
  stepRecord,
} from "@/lib/clock/day"
import type { DeckAnswer } from "@/lib/clock/deck"
import type { EventDraft, ShiftSaid } from "@/lib/clock/facts"
import {
  eventRecord,
  removalRecord,
  restoreRecord,
  shiftRecord,
} from "@/lib/clock/facts"
import type { Unread } from "@/lib/clock/fold"
import { fold, withHome } from "@/lib/clock/fold"
import type { Ready } from "@/lib/clock/heard-day"
import { homeRecords } from "@/lib/clock/home-records"
import type { TreeBody } from "@/lib/clock/mode-basket"
import type { Refusal } from "@/lib/clock/mode-schema"
import { versionRecord } from "@/lib/clock/mode-schema"
import type { Mode, Task } from "@/lib/clock/modes"
import { parentOf } from "@/lib/clock/modes"
import type { PracticeOffer } from "@/lib/clock/offer"
import { offerBody, offerRecord } from "@/lib/clock/offer"
import type { Proposal } from "@/lib/clock/propose"
import { tuneRecord } from "@/lib/clock/propose"
import type { ClockRecord } from "@/lib/clock/record"
import {
  clockRecords,
  clockRecordsAfresh,
  keepClockRecord,
} from "@/lib/clock/records"
import { seasonGames } from "@/lib/clock/season-home"
import { recordedPractice } from "@/lib/clock/sittings-home"
import { stampNow } from "@/lib/clock/stamp"
import { minuteOf } from "@/lib/clock/time"
import { policyOf } from "@/lib/clock/tune"
import type {
  CheckIn,
  ClockEvent,
  Day,
  Minute,
  PlanAnswer,
  Skip,
  StepMark,
} from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"

export type Kept = ReturnType<typeof keepClockRecord>

function keepAll(records: ReadonlyArray<ClockRecord>): Kept {
  for (const record of records) {
    const kept = keepClockRecord(record)
    if (kept !== "kept") return kept
  }
  return "kept"
}

/** How a span said afterwards meets Clock's guesses beside it. */
export type Beside =
  /** As What happened here? previews it: slivers taken in, same-kind guesses dropped (`around`). */
  | "as-previewed"
  /** Exactly the span given, nothing beside it touched: Fill in, which shows no preview. */
  | "span-only"

/** Keeps what the owner said happened over a span of `day`; Work over the shift of `shiftDay` corrects that shift. */
export function keepAnswer(
  answer: Answer,
  day: Day,
  shiftDay: Day | null,
  beside: Beside,
  /** What was said there that this edits (CLE1), saved in its place. */
  editing: CheckIn | null = null
): Kept {
  const stamp = stampNow()
  const own = clockRecords()
  const records = withHome(own, homeRecords())
  // The sessions the app recorded too, as the sheet's preview reads them, so
  // what is saved ends where the preview said it would.
  const known = fold(own, seasonGames(), recordedPractice(), homeRecords())
  const world = {
    facts: known.facts,
    happened: known.happened,
    policy: policyOf(known),
    now: stamp.now,
  }
  const plan = beside === "as-previewed" ? known.planOn(day) : null
  const outcome = outcomeOf(answer, plan, world, shiftDay, editing)
  return keepAll(recordsOf(outcome, answer, records, stamp))
}

/**
 * Every record Clock knows, this phone's and home's it lacks (TP1): what a
 * new saying counts its order on from, so it is past every saying this
 * phone has seen, another phone's included (`fold`'s `placeOf`).
 */
const knownRecords = (): ReadonlyArray<ClockRecord> =>
  withHome(clockRecords(), homeRecords())

/** Keeps a skip of each planned hour of `planned`. */
export const keepSkip = (planned: Planned, why: string): Kept =>
  keepAll(skipRecords(planned, why, stampNow()))

/** Keeps the undoing of each of `skips` (C1756). */
export const keepUndo = (skips: ReadonlyArray<Skip>): Kept =>
  keepAll(undoRecords(skips, stampNow()))

/**
 * The id of the record that keeps `offer` on this phone, if one does: the
 * record of the same practice, window and reason, whatever its own id.
 */
export function keptOfferId(offer: PracticeOffer): string | undefined {
  const body = offerBody(offer)
  return clockRecords().find(
    (r) =>
      r.kind === "offer" &&
      r.body.practice === body.practice &&
      r.body.from === body.from &&
      r.body.until === body.until &&
      r.body.because === body.because
  )?.id
}

/**
 * Keeps `offer` as it was made, the first time it is on screen (the slot's
 * `offered`, `offer-slot`), so it can be read after it has passed, and a
 * later edit changes what is offered, never an offer kept. It takes a new id
 * of its own (C2394): home holds one record per id and refuses another
 * under it, and two phones, or this one after its storage is cleared, each
 * keep the offer it showed. Shown again, it keeps nothing new.
 */
export function keepOffer(offer: PracticeOffer): Kept {
  if (keptOfferId(offer) !== undefined) return "kept"
  const stamp = stampNow()
  return keepAll([offerRecord(offer, stamp.id, stamp.at)])
}

/** Keeps `day`'s shift as the owner gives it, or the day as off (CLK5, CLK12). */
export const keepShift = (day: Day, said: ShiftSaid): Kept =>
  keepAll([shiftRecord(day, said, stampNow())])

/**
 * Keeps `next` as the owner's tree of modes after `prev`, the tree they see
 * (`policy.modes.body`), or says why it can't be (#3965): one whole version,
 * which the fold holds from then on. Read afresh, as another tab may have
 * saved one since: nothing while a version kept before is unread (`unread`,
 * C2400), as every version after it is held to it, and nothing made from a
 * tree that is no longer the one read (`moved`), so each version is read
 * after the one it was made from. Saved no earlier than the newest version
 * kept, since the fold reads them in the order saved: a phone clock behind
 * never puts an edit before the one it was made from.
 */
export function keepModes(
  prev: TreeBody,
  next: TreeBody
):
  | Kept
  | { readonly refused: ReadonlyArray<Refusal> }
  | { readonly unread: Unread }
  | { readonly moved: true } {
  const records = clockRecordsAfresh()
  // The tree another phone saved is the one this edit follows (TP1).
  const known = fold(records, [], [], homeRecords())
  const unread = known.unread.at(0)
  if (unread !== undefined) return { unread }
  if (canonicalJson(known.modes.body) !== canonicalJson(prev))
    return { moved: true }
  const stamp = stampNow()
  const newest = Math.max(
    ...records
      .filter((r) => r.kind === "modes")
      .map((r) => Date.parse(r.recordedAt))
  )
  // The latest instant a date holds: past it, a save ties the newest kept.
  const floor = Math.min(newest + 1, 8.64e15)
  const at = new Date(Math.max(Date.parse(stamp.at), floor))
  // Its day the instant's, as home orders records by day first.
  const made = versionRecord(prev, next, {
    id: stamp.id,
    at: at.toISOString(),
    now: minuteOf(at),
  })
  return made.k === "refused"
    ? { refused: made.refusals }
    : keepClockRecord(made.record)
}

/** Keeps a new appointment or errand. */
export const keepEvent = (draft: EventDraft): Kept =>
  keepAll([eventRecord(draft, stampNow())])

/** Keeps the removal of `event` (C1757): a newer record of it, `removed`. */
export const keepRemoval = (event: ClockEvent): Kept =>
  keepAll([removalRecord(event, stampNow())])

/** Keeps `event` back as it was, after its removal: a newer record of it. */
export const keepRestore = (event: ClockEvent): Kept =>
  keepAll([restoreRecord(event, stampNow())])

/**
 * Keeps the owner's answer to anything Clock proposed (C2201), one path for
 * the whole family: a tune its own record (CLK11), a split or a reminder an
 * answer record (C2203). An accepted split is a case from then on
 * (`policyOf`); nothing else is written.
 */
export function keepAnswerTo(
  proposal: Proposal,
  decision: PlanAnswer["decision"]
): Kept {
  const stamp = stampNow()
  return keepAll([
    proposal.of === "tune"
      ? tuneRecord(proposal, decision, stamp)
      : answerRecord(proposal, decision, knownRecords(), stamp),
  ])
}

/**
 * Keeps a ticked row of a day said aloud (CLK9): a span as Fill in keeps one
 * (exactly the span, nothing beside it touched), the day's shift as
 * corrected, or a check-in said now.
 */
export function keepHeard(ready: Ready): Kept {
  switch (ready.k) {
    case "span": {
      return keepAnswer(
        ready.answer,
        dayOf(ready.answer.since),
        null,
        "span-only"
      )
    }
    case "shift": {
      return keepShift(ready.day, { k: "shift", span: ready.span })
    }
    case "now": {
      return keepAll([checkInRecord(ready.saying, knownRecords(), stampNow())])
    }
    default: {
      return assertNever(ready)
    }
  }
}

/**
 * Keeps a gap deck card's answer: the task picked, said afterwards over its
 * span, or "Don't remember" as the `unknown` check-in over it (C2180), which
 * Clock counts as forgotten and never asks about again.
 */
export function keepDeckAnswer(answer: DeckAnswer): Kept {
  const span = {
    since: answer.from,
    until: answer.until,
    note: "",
    via: "tap",
  } as const
  switch (answer.case) {
    case "task": {
      return keepClockRecord(
        modeRecord(
          answer.task,
          { from: answer.from, until: answer.until },
          knownRecords(),
          stampNow()
        )
      )
    }
    case "really": {
      const { kind, practice } = answer.checkIn
      const saying: Saying =
        kind === "practice" && practice !== undefined
          ? { kind, practice, ...span }
          : { kind: kind === "practice" ? "other" : kind, ...span }
      return keepClockRecord(checkInRecord(saying, knownRecords(), stampNow()))
    }
    case "unrecalled": {
      return keepClockRecord(
        checkInRecord({ kind: "unknown", ...span }, knownRecords(), stampNow())
      )
    }
    default: {
      return assertNever(answer)
    }
  }
}

/**
 * Keeps routine steps marked with no time of their own (C2187), each in the
 * run that started at `routine`: one done or skipped on the dial, or every
 * step left undone when the owner leaves the routine (C2188).
 */
export function keepStepMarks(
  marks: ReadonlyArray<{
    readonly task: Task
    readonly mark: StepMark["mark"]
  }>,
  routine: Minute
): Kept {
  for (const { task, mark } of marks) {
    const kept = keepClockRecord(
      stepRecord(task, routine, mark, knownRecords(), stampNow())
    )
    if (kept !== "kept") return kept
  }
  return "kept"
}

/** A routine's run under way, as leaving it finishes it (C2188): its start, and the steps still to do. */
export type Leaving = {
  readonly routine: Mode
  readonly start: Minute
  readonly undone: ReadonlyArray<Task>
}

/** What a start said on Now kept: the task, and the routine it finished, if it left one. */
export type Started = {
  readonly kept: Kept
  /** The routine left, and how many of its steps were left undone, now skipped. */
  readonly finished: {
    readonly routine: Mode
    readonly skipped: number
    readonly kept: Kept
  } | null
}

/**
 * Keeps a task said on Now (#3938), from `from` and still going: Clock's
 * guess confirmed, or a switch. What ran before it ends there in the
 * timeline, never by a record written for it. Saying a task outside a
 * routine whose run is under way finishes that run (C2188), its steps still
 * to do marked skipped.
 */
export function keepStart(
  task: Task,
  from: Minute,
  leaving: Leaving | null
): Started {
  const kept = keepClockRecord(
    modeRecord(task, { from }, knownRecords(), stampNow())
  )
  if (
    kept !== "kept" ||
    leaving === null ||
    // `leaving.routine` is a routine, so this is the task being its step.
    parentOf(task) === leaving.routine
  )
    return { kept, finished: null }
  return {
    kept,
    finished: {
      routine: leaving.routine,
      skipped: leaving.undone.length,
      kept: keepStepMarks(
        leaving.undone.map((t) => ({ task: t, mark: "skipped" as const })),
        leaving.start
      ),
    },
  }
}

/** Keeps `checkIn` edited in its place (CLE1) to `span`, as the correction sheet's edit keeps one (`editRecord`). */
function keepEdit(
  checkIn: CheckIn,
  span: { readonly from: Minute; readonly until?: Minute }
): Kept {
  const said = {
    since: span.from,
    ...(span.until === undefined ? {} : { until: span.until }),
    note: checkIn.note ?? "",
    via: checkIn.via === "dial" ? ("tap" as const) : checkIn.via,
  }
  const saying: Saying =
    checkIn.kind === "practice" && checkIn.practice !== undefined
      ? { kind: "practice", practice: checkIn.practice, ...said }
      : { kind: checkIn.kind === "practice" ? "other" : checkIn.kind, ...said }
  // A task dialled stays that task.
  return keepClockRecord(
    editRecord(saying, checkIn, knownRecords(), stampNow())
  )
}

/**
 * Keeps a new start for something said (#3938), in its place (CLE1): the
 * same task, or the same saying, from `from`, its end as it was. Counted
 * once, and what was still going stays so. With `keepEndOf`, the open
 * report before it, which ran up to its old start, keeps that end: the
 * owner leaves the time between unsaid on purpose, said as its own edit.
 */
export function keepStartEdit(
  checkIn: CheckIn,
  from: Minute,
  keepEndOf: CheckIn | null = null
): Kept {
  const kept = keepEdit(checkIn, {
    from,
    ...(checkIn.until === undefined ? {} : { until: checkIn.until }),
  })
  if (kept !== "kept" || keepEndOf === null) return kept
  return keepEdit(keepEndOf, { from: keepEndOf.from, until: checkIn.from })
}
