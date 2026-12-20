import { deliverySignal, measuredCallout } from "@video-render/delivery"
import type { DeliveryWord } from "@video-render/delivery"
import { describe, expect, it } from "vitest"

const NAMES = ["alpha", "bravo", "delta", "echo", "golf", "hotel", "india"]

/** `n` owner words, one every `everyMs`, in one run. */
const steady = (n: number, everyMs: number, from = 0): Array<DeliveryWord> =>
  Array.from({ length: n }, (_, i) => ({
    text: NAMES[i % NAMES.length] ?? "word",
    startMs: from + i * everyMs,
    endMs: from + i * everyMs + 300,
    owner: true,
    run: 0,
  }))

describe("the delivery signal", () => {
  it("gives the same retention for the same words", () => {
    const words = steady(40, 400)
    expect(deliverySignal(words, 20000)).toEqual(deliverySignal(words, 20000))
  })

  it("keeps a steady speaker's audience", () => {
    const s = deliverySignal(steady(60, 350), 21000)
    expect(Math.min(...s.retention)).toBeGreaterThan(0.95)
  })

  it("loses listeners over long pauses, and wins them back after", () => {
    const halting = steady(10, 1800)
    const after = steady(40, 350, 20000)
    const s = deliverySignal([...halting, ...after], 40000)
    const low = Math.min(...s.retention.slice(0, 80))
    expect(low).toBeLessThan(0.5)
    expect(s.retention.at(-1)).toBeGreaterThan(0.8)
  })

  it("measures no pause across a joint between two runs", () => {
    const a = steady(10, 350).map((w) => ({
      ...w,
      said: { startMs: w.startMs, endMs: w.endMs },
    }))
    const b = steady(10, 350, 3500).map((w) => ({
      ...w,
      run: 1,
      said: { startMs: w.startMs + 60000, endMs: w.endMs + 60000 },
    }))
    const s = deliverySignal([...a, ...b], 8000)
    expect(s.measures.every((m) => m.pauseMs === 0)).toBe(true)
  })

  it("words a call-out from what it measured", () => {
    expect(
      measuredCallout({
        atMs: 0,
        pauseMs: 2500,
        fillers: 0,
        restarts: 1,
        wordsPerSecond: 1.3,
      })
    ).toBe("2.5 s of pauses, 1 restart, 1.3 words a second, in the last 6 s")
  })
})
