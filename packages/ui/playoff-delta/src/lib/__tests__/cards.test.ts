import { countdownCard, ladderCard, polesCard } from "@playoff-delta/lib/cards"
import { greensOf, redsOf } from "@playoff-delta/lib/clinch"
import { SAMPLE_SEASON } from "@playoff-delta/lib/sample"
import type { StoryWeek } from "@playoff-delta/lib/story"
import { BurnInSchema } from "@some-ui/video-render"
import { describe, expect, it } from "vitest"

const weeks = SAMPLE_SEASON.weeks
const lastWeek = (): StoryWeek => {
  const week = weeks.at(-1)
  if (week === undefined) throw new Error("the sample season has no weeks")
  return week
}
const last = lastWeek()

describe("the season's cards", () => {
  it("are burn-ins a cut list takes, with no stamp of their own", () => {
    for (const week of weeks)
      for (const card of [
        polesCard(week, "division"),
        polesCard(week, "conference"),
        countdownCard(week, "division"),
        countdownCard(week, "conference"),
        ladderCard(week),
      ]) {
        expect(BurnInSchema.safeParse(card).success).toBe(true)
        expect("stamp" in card.params).toBe(false)
      }
  })

  it("draws a group's poles from the engine's numbers, ours highlighted", () => {
    const { us, division } = last.poles.after
    const { rows } = polesCard(last, "division").params
    expect(rows.map((r) => r.values[0])).toEqual([
      us.high,
      us.low,
      division.floor,
      division.ceiling.lose,
    ])
    expect(rows.filter((r) => r.highlight)).toHaveLength(1)
    expect(rows[0]?.highlight).toBe(true)
  })

  it("counts down to an objective, never below none to spare", () => {
    for (const week of weeks) {
      const poles = week.poles.after
      const { stats } = countdownCard(week, "conference").params
      expect(stats.map((s) => s.value)).toEqual([
        String(greensOf(poles, "conference")),
        String(Math.max(0, redsOf(poles, "conference"))),
      ])
      expect(stats.filter((s) => s.highlight)).toHaveLength(1)
    }
  })

  it("names the ladder's seeds, or none left", () => {
    const at = (best: number | null, worst: number | null): StoryWeek => ({
      ...last,
      poles: {
        ...last.poles,
        after: { ...last.poles.after, seeds: { best, worst } },
      },
    })
    const said = (week: StoryWeek): [string, Array<string>] => {
      const { title, stats } = ladderCard(week).params
      return [title, stats.map((s) => s.value)]
    }
    expect(said(at(1, 5))).toEqual(["At best, the top seed", ["#1", "#5"]])
    expect(said(at(5, null))).toEqual(["At best, a wild card", ["#5", "Out"]])
    expect(said(at(null, null))).toEqual([
      "Out of the playoffs",
      ["Out", "Out"],
    ])
  })
})
