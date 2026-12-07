/**
 * @vitest-environment jsdom
 */
import type { HomeAnswer } from "@some-ui/core-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Asked } from "@/lib/home-link/while-busy"

const home: { next: Asked | null } = vi.hoisted(() => ({ next: null }))

vi.mock("@/lib/home-link/game-schedule", () => ({
  askGameSchedule: (): Promise<Asked> =>
    Promise.resolve(home.next ?? { kind: "unreachable" }),
}))

const answered = (body: unknown): Asked => {
  const answer: HomeAnswer = { status: 200, body: JSON.stringify(body) }
  return { kind: "answered", answer }
}

const SEASON = {
  teams: [
    {
      team: "SF",
      fetchedAt: "2026-12-07T06:00:00Z",
      season: 2026,
      seasonType: 2,
      byeWeek: 9,
      games: [
        {
          id: "401",
          kickoff: "2026-12-13T21:25:00Z",
          kickoffKnown: true,
          week: 15,
          seasonType: 2,
          home: "SF",
          away: "SEA",
          state: "pre",
          final: false,
        },
      ],
    },
  ],
}

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  home.next = null
})

describe("CLS2: Clock keeps the last season home gave, and keeps it when home doesn't answer", () => {
  it("keeps the games home answers with, for the next time Clock opens", async () => {
    home.next = answered(SEASON)
    const season = await import("@/lib/clock/season-home")
    await season.refreshSeason()
    expect(season.seasonGames().map((g) => g.id)).toEqual(["401"])
    vi.resetModules()
    const reopened = await import("@/lib/clock/season-home")
    expect(reopened.seasonGames().map((g) => g.id)).toEqual(["401"])
  })

  it.each<[string, Asked]>([
    ["away from home", { kind: "unreachable" }],
    ["busy", { kind: "busy" }],
    ["not paired", { kind: "unpaired" }],
    ["a refusal", { kind: "answered", answer: { status: 403, body: "{}" } }],
  ])("leaves the last season when home is %s", async (_, asked) => {
    home.next = answered(SEASON)
    const season = await import("@/lib/clock/season-home")
    await season.refreshSeason()
    home.next = asked
    await season.refreshSeason()
    expect(season.seasonGames().map((g) => g.id)).toEqual(["401"])
  })
})
