import { describe, expect, it } from "vitest"

import {
  clockTime,
  HEARTBEAT_MS,
  progressLine,
  roughly,
  startProgress,
} from "@core-utils/lib/progress"

/** A clock that only moves when told, calling back what is due. */
function fakeClock(): {
  clock: Parameters<typeof startProgress>[1]
  advance: (ms: number) => void
} {
  let now = 0
  let timer: { at: number; then: () => void } | null = null
  return {
    clock: {
      now: () => now,
      after: (ms, then) => {
        const mine = { at: now + ms, then }
        timer = mine
        return (): void => {
          if (timer === mine) timer = null
        }
      },
    },
    advance: (ms): void => {
      const end = now + ms
      while (timer !== null && timer.at <= end) {
        const due = timer
        timer = null
        now = due.at
        due.then()
      }
      now = end
    },
  }
}

describe("roughly and clockTime", () => {
  it("say a time left roughly and a span on a clock face", () => {
    expect(roughly(30)).toBe("about a minute")
    expect(roughly(600)).toBe("about 10 minutes")
    expect(roughly(5400)).toBe("about 2 hours")
    expect(clockTime(65_000)).toBe("1:05")
    expect(clockTime(3_723_000)).toBe("1:02:03")
  })
})

describe("progressLine", () => {
  const at = {
    label: "motion prove",
    step: { name: "run", of: { index: 2, total: 2 }, expectedMs: 340_000 },
    elapsedMs: 400_000,
    stepMs: 60_000,
  }

  it("names the step of how many, the time so far, and an estimate said as one", () => {
    expect(progressLine(at, { kind: "working" })).toBe(
      "[motion prove] run 2 of 2: still working, 1:00 on this step, 6:40 so far · about 5 minutes left, an estimate from the run before"
    )
    expect(progressLine({ ...at, stepMs: 400_000 }, { kind: "step" })).toBe(
      "[motion prove] run 2 of 2: started, 6:40 so far · taking longer than the run before"
    )
  })

  it("says why it waits, and the total when done", () => {
    expect(progressLine(at, { kind: "waiting", why: "for the lane" })).toBe(
      "[motion prove] run 2 of 2: waiting, for the lane"
    )
    expect(progressLine(at, { kind: "finished" })).toBe(
      "[motion prove] done in 6:40"
    )
  })
})

describe("startProgress", () => {
  it("never lets a long step go silent past the heartbeat", () => {
    const { clock, advance } = fakeClock()
    const said: Array<{ at: number; line: string }> = []
    const progress = startProgress("motion prove", clock, (line) =>
      said.push({ at: clock.now(), line })
    )
    // Reading and walking before the first step is work too.
    advance(40_000)
    progress.step({ name: "run", of: { index: 1, total: 2 } })
    advance(332_000)
    progress.step({
      name: "run",
      of: { index: 2, total: 2 },
      expectedMs: 332_000,
    })
    advance(340_000)
    progress.finish()
    // Measured from the start, so a quiet stretch before the first step fails too.
    const gaps = said.map(
      (s, i) => s.at - (i === 0 ? 0 : (said[i - 1]?.at ?? 0))
    )
    expect(Math.max(...gaps)).toBeLessThanOrEqual(HEARTBEAT_MS)
    expect(said[0]?.line).toBe("[motion prove] still working, 0:15 so far")
    expect(said.at(-1)?.line).toBe("[motion prove] done in 11:52")
    expect(said.some((s) => s.line.includes("an estimate"))).toBe(true)
  })

  it("stops when finished, and a new step restarts the wait", () => {
    const { clock, advance } = fakeClock()
    const said: Array<string> = []
    const progress = startProgress("x", clock, (line) => said.push(line), 1000)
    progress.step({ name: "a" })
    advance(500)
    progress.step({ name: "b" })
    advance(999)
    expect(said).toHaveLength(2)
    progress.finish()
    advance(10_000)
    expect(said).toHaveLength(3)
  })

  it("stops the clock armed at the start, before any step", () => {
    const { clock, advance } = fakeClock()
    const said: Array<string> = []
    const progress = startProgress("x", clock, (line) => said.push(line), 1000)
    progress.stop()
    advance(10_000)
    expect(said).toEqual([])
  })

  it("stops with no line when the work ends in a refusal", () => {
    const { clock, advance } = fakeClock()
    const said: Array<string> = []
    const progress = startProgress("x", clock, (line) => said.push(line), 1000)
    progress.step({ name: "a" })
    progress.stop()
    advance(10_000)
    progress.finish()
    expect(said).toHaveLength(1)
  })
})
