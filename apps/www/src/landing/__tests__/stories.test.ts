import { describe, expect, it } from "vitest"

import { leadWithLatest, PORTFOLIO_STORIES } from "@/landing/stories"

/** Stories by id, each with the day it dropped, if any. */
const of = (
  ...days: ReadonlyArray<`${number}-${number}-${number}` | undefined>
): ReadonlyArray<{ id: number; dropped?: `${number}-${number}-${number}` }> =>
  days.map((dropped, id) => (dropped === undefined ? { id } : { id, dropped }))

describe("leadWithLatest (C2370)", () => {
  it("puts the newest drop first and keeps the rest in their order", () => {
    const { order, latest } = leadWithLatest(
      of(undefined, "2026-11-01", undefined, "2026-12-15", "2026-12-01")
    )
    expect(order.map((s) => s.id)).toEqual([3, 0, 1, 2, 4])
    expect(latest?.id).toBe(3)
  })

  it("keeps the curated order, and badges nothing, when no story has dropped", () => {
    const stories = of(undefined, undefined, undefined)
    expect(leadWithLatest(stories)).toEqual({ order: stories, latest: null })
  })

  it("takes the first of two that dropped the same day", () => {
    const { latest } = leadWithLatest(of("2026-12-15", "2026-12-15"))
    expect(latest?.id).toBe(0)
  })

  it("reads every story's day as YYYY-MM-DD, so days compare as text", () => {
    for (const story of PORTFOLIO_STORIES)
      if (story.dropped !== undefined)
        expect(story.dropped).toMatch(
          /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
        )
  })

  it("makes the redesigned Clock the landing's latest drop", () => {
    const { order, latest } = leadWithLatest(PORTFOLIO_STORIES)
    expect(latest?.walk).toBe("clock")
    expect(order[0]).toBe(latest)
    expect(order).toHaveLength(PORTFOLIO_STORIES.length)
  })
})
