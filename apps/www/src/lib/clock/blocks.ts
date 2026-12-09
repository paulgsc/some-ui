/**
 * A day's timeline as Today draws it (#3706, CLK3): each stretch of the day
 * as one block, with what it was and where that came from. Before now a
 * block is what happened (`observed`): a session the app recorded, what the
 * owner said, or a fact. A stretch with none of those shows the plan's
 * guess, tagged as not said, unless a correction dropped that guess
 * (`droppedAt`): then it is just not said. From now on a block is the plan. Planned
 * practice the owner skipped shows as skipped, before now or after (CLK4).
 * Pure.
 */
import { assertNever } from "@some-ui/core-utils"

import type { DayView } from "@/lib/clock/day"
import type { Observed } from "@/lib/clock/observed"
import { liveFacts, observed } from "@/lib/clock/observed"
import { droppedAt } from "@/lib/clock/reckon"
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
  readonly source: Source | "free"
  /** Before now: what happened, rather than the plan. */
  readonly past: boolean
}

type Step = Omit<Block, "from" | "until">

function ofCell(cell: Cell, past: boolean): Step {
  if (cell === null)
    return past
      ? {
          label: CLOCK_WORDS.source("not-said"),
          kind: null,
          source: "not-said",
          past,
        }
      : { label: CLOCK_WORDS.free, kind: null, source: "free", past }
  if (cell.k === "planned")
    return {
      label: CLOCK_WORDS.practice(cell.practice),
      kind: "practice",
      source: past ? "not-said" : "planned",
      past,
    }
  if (cell.k === "guess")
    return {
      label: cell.label,
      kind: cell.kind,
      source: past ? "not-said" : "guess",
      past,
    }
  return { label: cell.label, kind: cell.kind, source: cell.source, past }
}

function ofObserved(o: Observed, cell: Cell): Step {
  switch (o.src) {
    case "practice": {
      return {
        label: CLOCK_WORDS.practice(o.recorded.practice),
        kind: "practice",
        source: "recorded",
        past: true,
      }
    }
    case "said": {
      const { kind, practice, note } = o.checkIn
      const what =
        practice === undefined
          ? CLOCK_WORDS.kind(kind)
          : CLOCK_WORDS.practice(practice)
      return {
        label: note === undefined ? what : `${what} · ${note}`,
        kind,
        source: "said",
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
    source: "skipped",
    past,
  }
}

const same = (a: Step, b: Step): boolean =>
  a.label === b.label &&
  a.kind === b.kind &&
  a.source === b.source &&
  a.past === b.past

/** The day's blocks, in order, covering the whole day. */
export function blocksOf(view: DayView): ReadonlyArray<Block> {
  const { world } = view
  const factAt = liveFacts(world)
  const start = view.day * DAY
  const out: Array<{ -readonly [K in keyof Block]: Block[K] }> = []
  for (let i = 0; start + i * STEP < start + DAY; i++) {
    const m = start + i * STEP
    const shown = view.shown?.[i] ?? null
    // A guess a correction contradicted is no longer Clock's guess.
    const cell = shown?.k === "guess" && droppedAt(world, m) ? null : shown
    const o = view.when === "future" ? null : observed(m, world, factAt)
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
          : ofObserved(o, cell)
    const last = out.at(-1)
    if (last !== undefined && same(last, step)) last.until = m + STEP
    else out.push({ ...step, from: m, until: m + STEP })
  }
  return out
}
