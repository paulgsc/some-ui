import { BADGE_TIMING } from "@video-render/badges"
import { chapterSteps, journeySteps } from "@video-render/marked-steps"
import type { MarkedStep } from "@video-render/marked-steps"
import { describe, expect, it } from "vitest"

/** When each step appears: its own time, else one gap after the one before. */
function times(steps: ReadonlyArray<MarkedStep>): ReadonlyArray<number> {
  const at: Array<number> = []
  for (const step of steps) {
    const before = at.at(-1)
    at.push(
      step.atMs ??
        (before === undefined
          ? BADGE_TIMING.leadMs
          : before + BADGE_TIMING.gapMs)
    )
  }
  return at
}

const SECOND = BADGE_TIMING.leadMs + BADGE_TIMING.gapMs

describe("a flow card's marked step (CHC1)", () => {
  it.each(Array.from({ length: 19 }, (_, k) => k + 2))(
    "is the chapter a turn opens, seen first or second, for each of %i",
    (count) => {
      const chapters = Array.from({ length: count }, (_, k) => ({
        title: `Chapter ${String(k + 1)}`,
        sub: `about ${String(k + 1)}`,
      }))
      for (const [i, chapter] of chapters.entries()) {
        const steps = chapterSteps(chapters, i)
        const marked = steps.flatMap((s, k) => (s.note === "now" ? [k] : []))
        expect(marked).toEqual([i === 0 ? 0 : 1])
        const [now = -1] = marked
        expect(steps[now]?.label).toBe(`${String(i + 1)}. ${chapter.title}`)
        expect(times(steps)[now]).toBeLessThanOrEqual(SECOND)
        // What a flow card holds.
        expect(steps.length).toBeGreaterThanOrEqual(2)
        expect(steps.length).toBeLessThanOrEqual(5)
      }
    }
  )

  it.each([2, 3, 4, 5])(
    "is the stop a turn is at, seen first or second, for each of %i",
    (count) => {
      const nodes = Array.from({ length: count }, (_, k) => `Stop ${String(k)}`)
      for (const stage of nodes.keys()) {
        const steps = journeySteps(nodes, stage)
        expect(steps.map((s) => s.label)).toEqual(nodes)
        expect(
          steps.flatMap((s, k) => (s.note === "this stop" ? [k] : []))
        ).toEqual([stage])
        const at = times(steps)
        expect(at[stage]).toBe(stage === 0 ? BADGE_TIMING.leadMs : SECOND)
        // No stop appears before one it follows.
        expect(at).toEqual([...at].sort((a, b) => a - b))
      }
    }
  )

  it("leaves a journey with no stop to its card's own order", () => {
    expect(journeySteps(["a", "b"], undefined)).toEqual([
      { label: "a" },
      { label: "b" },
    ])
  })
})
