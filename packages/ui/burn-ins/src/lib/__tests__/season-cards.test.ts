/** @vitest-environment node */
import { prepare } from "@burn-ins/lib/burn-in"
import { LANDSCAPE, PORTRAIT } from "@burn-ins/lib/geometry"
import {
  countdownCard,
  ladderCard,
  polesCard,
  SAMPLE_SEASON,
} from "@some-ui/playoff-delta"
import { describe, expect, it } from "vitest"

const STAMP = { sources: ["paulgsc/some-ui@7a3dc3f"], date: "2026-12-06" }

describe("Playoff Delta's season cards (C1740)", () => {
  it("prepares every card of every week, in both frames' cards layout", () => {
    const refused: Array<string> = []
    for (const week of SAMPLE_SEASON.weeks) {
      const cards = [
        polesCard(week, "division"),
        polesCard(week, "conference"),
        countdownCard(week, "division"),
        countdownCard(week, "conference"),
        ladderCard(week),
      ]
      for (const card of cards)
        for (const frame of [PORTRAIT, LANDSCAPE]) {
          if (card === null) continue
          const p = prepare(
            { ...card, params: { ...card.params, stamp: STAMP } },
            frame
          )
          if (!p.ok)
            refused.push(
              `week ${String(week.week)} ${card.kind}: ${p.problems.join("; ")}`
            )
        }
    }
    expect(refused).toEqual([])
  })
})
