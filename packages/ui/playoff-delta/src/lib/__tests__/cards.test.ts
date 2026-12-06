import { countdownCard, ladderCard, polesCard } from "@playoff-delta/lib/cards"
import { SAMPLE_SEASON } from "@playoff-delta/lib/sample"
import type { StoryWeek } from "@playoff-delta/lib/story"
import { describe, expect, it } from "vitest"

const weekOf = (n: number): StoryWeek => {
  const week = SAMPLE_SEASON.weeks.find((w) => w.week === n)
  if (week === undefined) throw new Error(`the sample season has no week ${n}`)
  return week
}

const valuesOf = (week: StoryWeek): Array<[string, number]> =>
  polesCard(week, "division").params.rows.map((r) => [r.label, r.values[0]])

type Said = { title: string; values: Array<string> } | null

const statsOf = (card: ReturnType<typeof countdownCard>): Said =>
  card === null
    ? null
    : {
        title: card.params.title,
        values: card.params.stats.map((s) => s.value),
      }

describe("the season's cards, on the 2025 season", () => {
  it("pairs each rival's number with the finish of ours it holds beside", () => {
    expect(valuesOf(weekOf(1))).toEqual([
      ["Us, winning out", 17],
      ["Best rival, held to", 3],
      ["Us, losing out", 1],
      ["Most a rival can reach", 17],
    ])
    expect(valuesOf(weekOf(18))).toEqual([
      ["Us, winning out", 12],
      ["Best rival, held to", 14],
      ["Us, losing out", 12],
      ["Most a rival can reach", 14],
    ])
  })

  it("counts down an objective in our hands or needing help", () => {
    expect(statsOf(countdownCard(weekOf(1), "division"))).toEqual({
      title: "In our hands",
      values: ["16", "14"],
    })
    expect(statsOf(countdownCard(weekOf(10), "division"))).toEqual({
      title: "Needs help",
      values: ["9", "5"],
    })
  })

  it("counts nothing once an objective is out of reach", () => {
    expect(countdownCard(weekOf(18), "division")).toBeNull()
    expect(countdownCard(weekOf(18), "conference")).toBeNull()
  })

  it("names the best seed open and the worst already ours, or none", () => {
    expect(statsOf(ladderCard(weekOf(1)))).toEqual({
      title: "At best, the top seed",
      values: ["#1", "None"],
    })
    expect(statsOf(ladderCard(weekOf(17)))).toEqual({
      title: "At best, the top seed",
      values: ["#1", "#5"],
    })
    expect(statsOf(ladderCard(weekOf(18)))).toEqual({
      title: "At best, a wild card",
      values: ["#5", "#5"],
    })
  })
})
