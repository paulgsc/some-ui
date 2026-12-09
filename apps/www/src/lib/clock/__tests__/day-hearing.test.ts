/**
 * Home's hearing of a day said, as Today waits on it (CLK9): one wait per
 * take, its state in one snapshot, asked again only once a wait ended
 * without the rows, and nothing landing after `stop` (`day-hearing.ts`).
 */
import { describe, expect, it } from "vitest"

import type { DayRead } from "@/lib/clock/day-hearing"
import { asksAgain, createDayHearing, settled } from "@/lib/clock/day-hearing"
import type { Hearing } from "@/lib/home-hearing"

/** A port whose waits the test settles by hand. */
function port(): {
  hear: Parameters<typeof createDayHearing>[0]["hear"]
  asked: Array<{ id: string; now: number | null }>
  settle: (i: number, hearing: Hearing<DayRead> | Error) => Promise<void>
} {
  const asked: Array<{ id: string; now: number | null }> = []
  const ends: Array<(hearing: Hearing<DayRead> | Error) => void> = []
  return {
    hear: (id, _day, now): Promise<Hearing<DayRead>> => {
      asked.push({ id, now })
      return new Promise((resolve, reject) => {
        ends.push((h) => (h instanceof Error ? reject(h) : resolve(h)))
      })
    },
    asked,
    settle: async (i, hearing): Promise<void> => {
      ends[i]?.(hearing)
      await Promise.resolve()
      await Promise.resolve()
    },
  }
}

const ROWS: DayRead = { k: "rows", offers: [], unread: ["napped from two"] }

describe("CLK9: one wait per take, its state in the snapshot", () => {
  it("waits, then holds home's rows; asking again while waiting or heard asks nothing", async () => {
    const p = port()
    const run = createDayHearing({ hear: p.hear })
    run.hear("d1", 1, 1290)
    expect(run.getSnapshot().get("d1")).toEqual({ k: "waiting" })
    run.hear("d1", 1, 1290)
    expect(p.asked).toEqual([{ id: "d1", now: 1290 }])
    await p.settle(0, { kind: "heard", value: ROWS })
    expect(run.getSnapshot().get("d1")).toEqual({
      k: "heard",
      offers: [],
      unread: ["napped from two"],
    })
    run.hear("d1", 1, 1290)
    expect(p.asked).toHaveLength(1)
  })

  it("a wait that ran out, or failed, may be asked again", async () => {
    const p = port()
    const run = createDayHearing({ hear: p.hear })
    run.hear("d1", 1, null)
    await p.settle(0, { kind: "held" })
    expect(run.getSnapshot().get("d1")).toEqual({ k: "held" })
    run.hear("d1", 1, null)
    await p.settle(1, new Error("home couldn't give it"))
    expect(run.getSnapshot().get("d1")).toEqual({ k: "failed" })
    run.hear("d1", 1, null)
    expect(p.asked).toHaveLength(3)
  })

  it("tells its readers when a state moves, and nothing lands once stopped", async () => {
    const p = port()
    const run = createDayHearing({ hear: p.hear })
    let told = 0
    run.subscribe(() => (told += 1))
    run.hear("d1", 1, null)
    expect(told).toBe(1)
    run.stop()
    await p.settle(0, { kind: "heard", value: ROWS })
    expect(run.getSnapshot().get("d1")).toEqual({ k: "waiting" })
    run.hear("d2", 1, null)
    expect(p.asked).toHaveLength(1)
  })
})

describe("CLK9: how a wait's end reads", () => {
  it("rows, unheard, held and going", () => {
    expect(settled({ kind: "heard", value: { k: "unheard" } })).toEqual({
      k: "unheard",
    })
    expect(settled({ kind: "going" })).toEqual({ k: "going" })
    expect(asksAgain(undefined)).toBe(true)
    expect(asksAgain({ k: "unheard" })).toBe(false)
  })
})
