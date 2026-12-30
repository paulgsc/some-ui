/**
 * @vitest-environment jsdom
 */
import type { HomeAnswer } from "@some-ui/core-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Pairing } from "@/lib/home-link/model"
import type { Asked } from "@/lib/home-link/while-busy"

const home: { next: Asked | null; asks: number } = vi.hoisted(() => ({
  next: null,
  asks: 0,
}))

vi.mock("@/lib/home-link/game-schedule", () => ({
  askGameSchedule: (): Promise<Asked> => {
    home.asks += 1
    return Promise.resolve(home.next ?? { kind: "unreachable" })
  },
}))
vi.mock("@/lib/home-link/index", () => ({
  pairing: (): Pairing => ({ kind: "paired", id: "p" }),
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

/** The app comes back to the front, and what that asks is answered. */
const comeBack = async (): Promise<void> => {
  document.dispatchEvent(new Event("visibilitychange"))
  await new Promise((resolve) => setTimeout(resolve, 0))
}

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  home.next = null
  home.asks = 0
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

  it("asks nothing as the app comes back moments after home gave it (#4572)", async () => {
    const season = await import("@/lib/clock/season-home")
    const stop = season.watchSeason()
    await comeBack()
    // Home gave nothing yet, so each return asks.
    await comeBack()
    expect(home.asks).toBe(3)
    home.next = answered(SEASON)
    await comeBack()
    await comeBack()
    await comeBack()
    expect(home.asks).toBe(4)
    stop()
    // A screen opening asks all the same, and again where one opens meanwhile.
    season.watchSeason()()
    expect(home.asks).toBe(5)
    const last = season.watchSeason()
    await comeBack()
    expect(home.asks).toBe(6)
    last()
  })

  it.each<[string, Asked]>([
    ["away from home", { kind: "unreachable" }],
    ["busy", { kind: "busy" }],
    ["not paired", { kind: "unpaired" }],
    ["refusing", { kind: "answered", answer: { status: 403, body: "{}" } }],
    [
      "answering with something that isn't a season",
      { kind: "answered", answer: { status: 200, body: '{"seasons":[]}' } },
    ],
  ])("leaves the last season when home is %s", async (_, asked) => {
    home.next = answered(SEASON)
    const season = await import("@/lib/clock/season-home")
    await season.refreshSeason()
    home.next = asked
    await season.refreshSeason()
    expect(season.seasonGames().map((g) => g.id)).toEqual(["401"])
  })

  it("tells no one when home says the same again", async () => {
    home.next = answered(SEASON)
    const season = await import("@/lib/clock/season-home")
    await season.refreshSeason()
    const before = season.seasonGames()
    let told = 0
    season.subscribeSeason(() => (told += 1))
    await season.refreshSeason()
    expect(told).toBe(0)
    expect(season.seasonGames()).toBe(before)
  })

  it("keeps the later ask's answer when an earlier one lands after it", async () => {
    let answerFirst: (a: Asked) => void = () => undefined
    const season = await import("@/lib/clock/season-home")
    const home2 = await import("@/lib/home-link/game-schedule")
    const ask = vi.spyOn(home2, "askGameSchedule")
    ask.mockImplementationOnce(
      () => new Promise<Asked>((resolve) => (answerFirst = resolve))
    )
    const first = season.refreshSeason()
    home.next = answered({ teams: [] })
    await season.refreshSeason()
    answerFirst(answered(SEASON))
    await first
    expect(season.seasonGames()).toEqual([])
  })

  it("places the games again when the phone's time zone changes", async () => {
    const zone = process.env.TZ
    try {
      process.env.TZ = "America/Los_Angeles"
      home.next = answered(SEASON)
      const season = await import("@/lib/clock/season-home")
      await season.refreshSeason()
      const west = season.seasonGames()[0]?.kickoff ?? 0
      process.env.TZ = "America/New_York"
      // 13:25 in Los Angeles is 16:25 in New York.
      expect(season.seasonGames()[0]?.kickoff).toBe(west + 3 * 60)
    } finally {
      if (zone === undefined) delete process.env.TZ
      else process.env.TZ = zone
    }
  })
})
