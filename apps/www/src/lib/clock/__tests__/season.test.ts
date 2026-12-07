import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { CLOCK_POLICY } from "@/lib/clock/policy"
import { clockGames, seasonOf } from "@/lib/clock/season"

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
  fetchedAt: "2026-12-07T06:00:00.000Z",
  season: 2026,
  seasonType: 2,
  byeWeek: 9,
  games,
})

describe("CLS1: Clock places each followed game once, and only once its kickoff is set", () => {
  // The owner's zone: 21:25 UTC is 13:25 on the wall in December.
  const zone = process.env.TZ
  beforeAll(() => {
    process.env.TZ = "America/Los_Angeles"
  })
  afterAll(() => {
    if (zone === undefined) delete process.env.TZ
    else process.env.TZ = zone
  })

  it("places a game on the phone's wall clock, named by its sides, for the policy's length", () => {
    const read = seasonOf({ teams: [season([game({})])] })
    // 13 December 2026, 13:25: day 1077 from Monday 1 January 2024.
    expect(clockGames(read ?? [], CLOCK_POLICY)).toEqual([
      {
        id: "401",
        label: "SEA at SF",
        kickoff: 1077 * 1440 + 13 * 60 + 25,
        minutes: CLOCK_POLICY.gameMinutes,
      },
    ])
  })

  it("leaves out a game whose time the league hasn't set", () => {
    expect(
      seasonOf({ teams: [season([game({ kickoffKnown: false })])] })
    ).toEqual([])
  })

  it("counts two followed teams playing each other as one game, in kickoff order", () => {
    const later = game({ id: "402", kickoff: "2026-12-20T21:25:00Z" })
    const read = seasonOf({
      teams: [season([later, game({})]), season([game({})], "SEA")],
    })
    expect(read?.map((g) => g.id)).toEqual(["401", "402"])
  })

  it("follows no team: no games", () => {
    expect(seasonOf({ teams: [] })).toEqual([])
  })

  it.each([
    ["nothing", undefined],
    ["no teams", {}],
    ["a team that isn't one", { teams: ["SF"] }],
    ["a game with no id", { teams: [season([game({ id: 401 })])] }],
  ])("reads %s as no season at all, not as no games", (_, answer) => {
    expect(seasonOf(answer)).toBeNull()
  })
})
