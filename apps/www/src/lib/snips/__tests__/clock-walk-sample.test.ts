/**
 * The Clock walk's story sample (#3937; `tests/walk/clock-morning.json`):
 * the file is what `clock-morning.ts` makes with the app's own record
 * builders, every record in it is one Clock reads, and the morning it
 * seeds is the one the walk's steps expect at the snips' frozen minute:
 * getting dressed said with no end, breakfast's habit behind it, and
 * nothing said since.
 */
import { clockMorning, clockWalkSample } from "@tests/walk/clock-morning"
import sample from "@tests/walk/clock-morning.json"
import { describe, expect, it } from "vitest"

import { fold } from "@/lib/clock/fold"
import { isClockRecord } from "@/lib/clock/record"
import { CLOCK_RECORDS_KEY } from "@/lib/clock/records"
import { minuteOf } from "@/lib/clock/time"
import { FROZEN_AT } from "@/lib/snips"

describe("the Clock walk's story sample", () => {
  it("is the generator's output, so a change to Clock's records shows here", () => {
    expect(sample).toEqual(clockWalkSample())
  })

  it("seeds only Clock's records, each one Clock reads", () => {
    expect(Object.keys(sample.storage)).toEqual([CLOCK_RECORDS_KEY])
    const kept: unknown = JSON.parse(sample.storage[CLOCK_RECORDS_KEY])
    expect(Array.isArray(kept)).toBe(true)
    const records: ReadonlyArray<unknown> = Array.isArray(kept) ? kept : []
    expect(records.every(isClockRecord)).toBe(true)
    expect(records).toHaveLength(clockMorning().length)
    expect(new Set(clockMorning().map((r) => r.id)).size).toBe(records.length)
  })

  it("leaves getting dressed open this morning, before the frozen minute", () => {
    const at = new Date(FROZEN_AT)
    const now = minuteOf(
      new Date(
        at.getUTCFullYear(),
        at.getUTCMonth(),
        at.getUTCDate(),
        at.getUTCHours(),
        at.getUTCMinutes()
      )
    )
    const records = clockMorning()
    const last = records.at(-1)
    expect(last?.kind).toBe("mode")
    if (last?.kind !== "mode") return
    expect(last.body.path).toBe("home/wake/dress")
    expect(last.body.until).toBeUndefined()
    expect(last.body.from).toBeLessThan(now)
    for (const record of records)
      if (record.kind === "mode") expect(record.body.from).toBeLessThan(now)
    // Folded as Clock folds them, so the walk's screen reads them all.
    expect(() => fold(records)).not.toThrow()
  })
})
