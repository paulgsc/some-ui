/**
 * A day's timeline as Today draws it (#3706, CLK3): each stretch of the day
 * as one block, with what it was and where that came from. Before now a
 * block is what happened (`observed`): a session the app recorded, what the
 * owner said, or a fact. A stretch with none of those shows the plan's
 * guess, tagged as not said, unless a correction dropped that guess
 * (`droppedAt`): then it is just not said. From now on a block is the plan. Planned
 * practice the owner skipped shows as skipped, before now or after (CLK4).
 * Each block names the task of the dial's tree it is, where one is clear
 * (`taskOfCell`), so the Now face draws it with that task's glyph (#3845).
 * Pure.
 */
import { assertNever } from "@some-ui/core-utils"

import type { DayView } from "@/lib/clock/day"
import type { Task } from "@/lib/clock/modes"
import { taskOfPractice } from "@/lib/clock/modes"
import type { Observed } from "@/lib/clock/observed"
import { droppedAt, edgesIn } from "@/lib/clock/reckon"
import { reviewEvidence } from "@/lib/clock/reporting"
import type { Cell, Kind, Minute, Skip } from "@/lib/clock/types"
import { covers, DAY, STEP } from "@/lib/clock/types"
import type { Source } from "@/lib/clock/words"
import { CLOCK_WORDS } from "@/lib/clock/words"

export type Block = {
  readonly from: Minute
  readonly until: Minute
  readonly label: string
  /** What it was, for its colour; null for free time. */
  readonly kind: Kind | null
  /** The task of the dial's tree it is, or null where none is clear. */
  readonly task: Task | null
  readonly source: Source | "free"
  /** This activity had a reported start, but no reported end. */
  readonly endUnconfirmed?: true
  /** Before now: what happened, rather than the plan. */
  readonly past: boolean
}

type Step = Omit<Block, "from" | "until">

/**
 * The task a plan's cell is, where one is clear: a shift is working, its
 * drive driving, a game leisure at home, an event an appointment, planned
 * practice its own task, and each guess its predictor's (the night is
 * sleep, the hour after it getting up). Around an appointment is null: it
 * could be anything.
 */
export function taskOfCell(cell: Cell): Task | null {
  if (cell === null) return null
  switch (cell.k) {
    case "planned": {
      return taskOfPractice(cell.practice)
    }
    case "fact": {
      switch (cell.source) {
        case "schedule": {
          return "home/leisure"
        }
        case "event": {
          return "out/appointment"
        }
        case "alarm": {
          return cell.kind === "sleep"
            ? "home/sleep/asleep"
            : "home/wake/in-bed"
        }
        case "shift":
        case "timesheet":
        case "corrected": {
          return cell.kind === "drive" ? "car" : "work/working"
        }
        default: {
          return assertNever(cell.source)
        }
      }
    }
    case "guess": {
      switch (cell.predictor) {
        case "sleep": {
          return cell.kind === "sleep"
            ? "home/sleep/asleep"
            : "home/wake/in-bed"
        }
        case "windDown": {
          return "home/wind-down"
        }
        case "shows": {
          return "home/leisure"
        }
        case "around": {
          return cell.kind === "leisure" ? "home/leisure" : null
        }
        default: {
          return assertNever(cell.predictor)
        }
      }
    }
    default: {
      return assertNever(cell)
    }
  }
}

function ofCell(cell: Cell, past: boolean): Step {
  if (cell === null)
    return past
      ? {
          label: CLOCK_WORDS.source("not-said"),
          kind: null,
          task: null,
          source: "not-said",
          past,
        }
      : {
          label: CLOCK_WORDS.free,
          kind: null,
          task: null,
          source: "free",
          past,
        }
  const task = taskOfCell(cell)
  if (cell.k === "planned")
    return {
      label: CLOCK_WORDS.practice(cell.practice),
      kind: "practice",
      task,
      source: past ? "not-said" : "planned",
      past,
    }
  if (cell.k === "guess")
    return {
      label: cell.label,
      kind: cell.kind,
      task,
      source: past ? "not-said" : "guess",
      past,
    }
  return { label: cell.label, kind: cell.kind, task, source: cell.source, past }
}

function ofObserved(o: Observed, cell: Cell, endUnconfirmed: boolean): Step {
  switch (o.src) {
    case "practice": {
      return {
        label: CLOCK_WORDS.practice(o.recorded.practice),
        kind: "practice",
        task: taskOfPractice(o.recorded.practice),
        source: "recorded",
        past: true,
      }
    }
    case "said": {
      const { kind, practice, note, mode } = o.checkIn
      // A task dialled is named as the dial and the Now face name it.
      const what =
        mode !== undefined
          ? CLOCK_WORDS.dial.mode(mode)
          : practice === undefined
            ? CLOCK_WORDS.kind(kind)
            : CLOCK_WORDS.practice(practice)
      return {
        label: note === undefined ? what : `${what} · ${note}`,
        kind,
        task:
          o.checkIn.mode ??
          (practice === undefined ? null : taskOfPractice(practice)),
        source: "said",
        ...(endUnconfirmed ? { endUnconfirmed: true } : {}),
        past: true,
      }
    }
    case "fact": {
      return ofCell(o.cell, true)
    }
    case "none": {
      return ofCell(cell, true)
    }
    default: {
      return assertNever(o)
    }
  }
}

function ofSkip(skip: Skip, past: boolean): Step {
  return {
    label: CLOCK_WORDS.skipped(CLOCK_WORDS.practice(skip.practice), skip.why),
    kind: null,
    task: null,
    source: "skipped",
    past,
  }
}

const same = (a: Step, b: Step): boolean =>
  a.label === b.label &&
  a.kind === b.kind &&
  a.task === b.task &&
  a.source === b.source &&
  a.endUnconfirmed === b.endUnconfirmed &&
  a.past === b.past

/**
 * The day's blocks, in order, covering the whole day. A block ends where
 * the plan's step does, or where a saying, a recorded session or a stale
 * report's cutoff ends or starts inside it (`edgesIn`, #3935): a drive
 * reported until 7:04 reads to 7:04, not to the step's 7:05.
 */
export function blocksOf(view: DayView): ReadonlyArray<Block> {
  const { world } = view
  const evidence = reviewEvidence(world)
  const start = view.day * DAY
  const day = { from: start, until: start + DAY }
  const cuts = new Set<Minute>(
    view.when === "future" ? [] : edgesIn(day, world)
  )
  if (view.when !== "future")
    for (const c of world.happened.checkIns) {
      const end = evidence.cutoff(c)
      if (end !== null && end > day.from && end < day.until) cuts.add(end)
    }
  for (let m = start; m < day.until; m += STEP) cuts.add(m)
  const points = [...cuts].sort((a, b) => a - b)
  const out: Array<{ -readonly [K in keyof Block]: Block[K] }> = []
  points.forEach((m, j) => {
    const until = points[j + 1] ?? day.until
    const shown = view.shown?.[Math.floor((m - start) / STEP)] ?? null
    // A guess a correction contradicted is no longer Clock's guess.
    const cell = shown?.k === "guess" && droppedAt(world, m) ? null : shown
    const o = view.when === "future" ? null : evidence.at(m)
    const skip =
      cell?.k === "planned" && (o === null || o.src === "none")
        ? world.happened.skips.find(
            (k) =>
              k.practice === cell.practice &&
              covers({ from: k.hour, until: k.hour + 60 }, m)
          )
        : undefined
    const step =
      skip !== undefined
        ? ofSkip(skip, o !== null)
        : o === null
          ? ofCell(cell, false)
          : ofObserved(
              o,
              cell,
              o.src === "said" && evidence.cutoff(o.checkIn) !== null
            )
    const last = out.at(-1)
    if (last !== undefined && same(last, step)) last.until = until
    else out.push({ ...step, from: m, until })
  })
  return out
}
