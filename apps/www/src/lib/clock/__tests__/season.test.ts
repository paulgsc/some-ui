import { describe, expect, it } from "vitest"

import { CLOCK_POLICY } from "@/lib/clock/policy"
import { gamesOf } from "@/lib/clock/season"
import { minuteOf } from "@/lib/clock/time"

const game = (over: Record<string, unknown>): Record<string, unknown> => ({
  id: "401",
  kickoff: "2026-12-13T21:25:00Z",
  kickoffKnown: true,
  week: 15,
  seasonType: 2,
  home: "SF",
  away: "SEA",
  state: "pre",
  final: false,
  ...over,
})

const season = (games: ReadonlyArray<unknown>, team = "SF"): unknown => ({
  team,
  fetchedAt: "2026-12-07T06:00:00Z",
  season: 2026,
  seasonType: 2,
  byeWeek: 9,
  games,
})

describe("CLS1: Clock places each followed game once, and only once its kickoff is set", () => {
  it("reads a game's kickoff on the phone's wall clock, for the policy's length", () => {
    expect(gamesOf({ teams: [season([game({})])] }, CLOCK_POLICY)).toEqual([
      {
        id: "401",
        kickoff: minuteOf(new Date("2026-12-13T21:25:00Z")),
        minutes: CLOCK_POLICY.gameMinutes,
      },
    ])
  })

  it("leaves out a game whose time the league hasn't set", () => {
    expect(
      gamesOf(
        { teams: [season([game({ kickoffKnown: false })])] },
        CLOCK_POLICY
      )
    ).toEqual([])
  })

  it("counts two followed teams playing each other as one game, in kickoff order", () => {
    const later = game({ id: "402", kickoff: "2026-12-20T21:25:00Z" })
    const games = gamesOf(
      { teams: [season([later, game({})]), season([game({})], "SEA")] },
      CLOCK_POLICY
    )
    expect(games.map((g) => g.id)).toEqual(["401", "402"])
  })

  it.each([
    ["nothing", undefined],
    ["no teams", {}],
    ["a team that isn't one", { teams: ["SF"] }],
    [
      "a kickoff that isn't a time",
      { teams: [season([game({ kickoff: "soon" })])] },
    ],
    ["a game with no id", { teams: [season([game({ id: 401 })])] }],
  ])("reads %s as no games", (_, answer) => {
    expect(gamesOf(answer, CLOCK_POLICY)).toEqual([])
  })
})
