/**
 * What Today lists (#3939, CLOCK-RD RD2): what was said, what the app
 * recorded, the sensed place and Clock's guess, each apart.
 *
 * - **The record** is the day's blocks (`blocksOf`): before now only what
 *   was said, recorded or kept as a fact, and "Not said" where none of
 *   those is. A stretch not said shows no guess's name: runs of it read as
 *   one line, whatever Clock guessed across them.
 * - **Place lines** are each sensed stretch (C2133, C2240), interleaved by
 *   start: where the owner was, never what they did. The car is "in the
 *   car", never driving.
 * - **Unconfirmed time** is Clock's guess over each gap, split where the
 *   guess changes (`fillLines`): trimmed only by what was said or recorded,
 *   and each opens the gap review for just its own time.
 *
 * Pure.
 */
import type { Block } from "@/lib/clock/blocks"
import { blocksOf } from "@/lib/clock/blocks"
import type { FillLine } from "@/lib/clock/correct"
import { fillLines } from "@/lib/clock/correct"
import type { DayView } from "@/lib/clock/day"
import type { SensedSpan, SensedSpans } from "@/lib/clock/sensors"
import { allSensed } from "@/lib/clock/sensors"
import { DAY } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

/** A line of Fill in that carries a guess. */
export type Guessed = FillLine & {
  readonly guess: NonNullable<FillLine["guess"]>
}

export type Row =
  | { readonly k: "block"; readonly block: Block }
  | { readonly k: "place"; readonly place: SensedSpan }

export type Timesheet = {
  /** The record and the place lines, by start; a place line first at the same minute. */
  readonly rows: ReadonlyArray<Row>
  /** Clock's guess over each gap before now, a line per guess. */
  readonly unconfirmed: ReadonlyArray<Guessed>
}

/** Runs of not said before now as one block each, whatever was guessed under them. */
function recordOf(blocks: ReadonlyArray<Block>): ReadonlyArray<Block> {
  const out: Array<Block> = []
  for (const b of blocks) {
    const last = out.at(-1)
    if (!b.past || b.source !== "not-said") out.push(b)
    else if (last?.past === true && last.source === "not-said")
      out[out.length - 1] = { ...last, until: b.until }
    else
      out.push({
        ...b,
        label: CLOCK_WORDS.source("not-said"),
        kind: null,
        task: null,
      })
  }
  return out
}

/** Today's lists for `view`, with the stretches each place was sensed in. */
export function timesheetOf(view: DayView, sensed: SensedSpans): Timesheet {
  const start = view.day * DAY
  const end = Math.min(start + DAY, view.world.now)
  const places = allSensed(sensed)
    .filter((s) => s.until > start && s.from < end)
    .map((s): SensedSpan => ({
      ...s,
      from: Math.max(s.from, start),
      until: Math.min(s.until, end),
    }))
  const rows: Array<Row> = recordOf(blocksOf(view)).map((block) => ({
    k: "block",
    block,
  }))
  for (const place of places) {
    const i = rows.findIndex(
      (r) => (r.k === "block" ? r.block.from : r.place.from) >= place.from
    )
    const row: Row = { k: "place", place }
    if (i === -1) rows.push(row)
    else rows.splice(i, 0, row)
  }
  return {
    rows,
    unconfirmed: fillLines(view).filter((l): l is Guessed => l.guess !== null),
  }
}

/** What Clock guessed on a line, as Today names it. */
export const guessName = (line: Guessed): string =>
  line.guess.k === "planned"
    ? CLOCK_WORDS.fill.planned(CLOCK_WORDS.practice(line.guess.practice))
    : line.guess.label

/**
 * The block a review of `line` opens on: just its own time, not said, with
 * Clock's guess as what it starts as, so the gap review (CLRG1) saves no
 * more than the line and keeps no guess beside it.
 */
export const reviewBlock = (line: Guessed): Block => ({
  from: line.from,
  until: line.until,
  label: guessName(line),
  kind: line.guess.k === "planned" ? "practice" : line.guess.kind,
  task: null,
  source: "not-said",
  past: true,
})
