import { describe, expect, it } from "vitest"

import {
  clockTime,
  HEARTBEAT_MS,
  manualClock,
  progressLine,
  roughly,
  startProgress,
} from "@core-utils/lib/progress"

describe("roughly and clockTime", () => {
  it("say a time left roughly and a span on a clock face", () => {
    expect(roughly(30)).toBe("about a minute")
    expect(roughly(600)).toBe("about 10 minutes")
    expect(roughly(5400)).toBe("about 2 hours")
    expect(clockTime(0)).toBe("0:00")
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
    const { clock, advance } = manualClock()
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

  it("says a part beside its step, which keeps its count and its time left", () => {
    const { clock, advance } = manualClock()
    const said: Array<string> = []
    const progress = startProgress("motion prove", clock, (line) =>
      said.push(line)
    )
    const run = (index: number, expectedMs?: number): void =>
      progress.step({
        name: "run",
        of: { index, total: 2 },
        ...(expectedMs === undefined ? {} : { expectedMs }),
      })
    run(2, 340_000)
    advance(10_000)
    progress.part({ name: "scene", of: { index: 1, total: 3 } })
    advance(HEARTBEAT_MS)
    run(1)
    expect(said.slice(1)).toEqual([
      "[motion prove] run 2 of 2, scene 1 of 3: started, 0:10 so far · about 6 minutes left, an estimate from the run before",
      "[motion prove] run 2 of 2, scene 1 of 3: still working, 0:15 on this step, 0:25 so far · about 5 minutes left, an estimate from the run before",
      "[motion prove] run 1 of 2: started, 0:25 so far",
    ])
  })

  it("says a part alone where no step was named", () => {
    const { clock, advance } = manualClock()
    const said: Array<string> = []
    const progress = startProgress("render", clock, (line) => said.push(line))
    progress.part({ name: "scene", of: { index: 1, total: 3 } })
    advance(HEARTBEAT_MS)
    expect(said).toEqual([
      "[render] scene 1 of 3: started, 0:00 so far",
      "[render] scene 1 of 3: still working, 0:15 on this step, 0:15 so far",
    ])
  })

  it("stops when finished, and a new step restarts the wait", () => {
    const { clock, advance } = manualClock()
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
    const { clock, advance } = manualClock()
    const said: Array<string> = []
    const progress = startProgress("x", clock, (line) => said.push(line), 1000)
    progress.stop()
    advance(10_000)
    expect(said).toEqual([])
  })

  it("stops with no line when the work ends in a refusal", () => {
    const { clock, advance } = manualClock()
    const said: Array<string> = []
    const progress = startProgress("x", clock, (line) => said.push(line), 1000)
    progress.step({ name: "a" })
    progress.stop()
    advance(10_000)
    progress.finish()
    expect(said).toHaveLength(1)
  })
})
