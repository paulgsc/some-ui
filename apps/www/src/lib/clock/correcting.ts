/**
 * Keeping a correction (#3707, CLK4): it reads the records as they stand,
 * makes the correction's records with this phone's clock (`correct.ts`) and
 * keeps each in turn. It answers "kept", or the refusal that stopped it; a
 * refusal leaves the records kept before it, as each is a whole record.
 */
import type { Answer, Planned } from "@/lib/clock/correct"
import {
  outcomeOf,
  recordsOf,
  skipRecords,
  undoRecords,
} from "@/lib/clock/correct"
import { fold } from "@/lib/clock/fold"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { clockRecords, keepClockRecord } from "@/lib/clock/records"
import { seasonGames } from "@/lib/clock/season-home"
import { stampNow } from "@/lib/clock/stamp"
import type { Day, Skip } from "@/lib/clock/types"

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
  beside: Beside
): Kept {
  const stamp = stampNow()
  const records = clockRecords()
  const known = fold(records, seasonGames())
  const world = {
    facts: known.facts,
    happened: known.happened,
    policy: CLOCK_POLICY,
    now: stamp.now,
  }
  const plan = beside === "as-previewed" ? known.planOn(day) : null
  const outcome = outcomeOf(answer, plan, world, shiftDay)
  return keepAll(recordsOf(outcome, answer, records, stamp))
}

/** Keeps a skip of each planned hour of `planned`. */
export const keepSkip = (planned: Planned, why: string): Kept =>
  keepAll(skipRecords(planned, why, stampNow()))

/** Keeps the undoing of each of `skips` (C1756). */
export const keepUndo = (skips: ReadonlyArray<Skip>): Kept =>
  keepAll(undoRecords(skips, stampNow()))
