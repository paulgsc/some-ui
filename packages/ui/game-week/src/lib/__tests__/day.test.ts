import {
  dayRef,
  GAME_OVER_AFTER_MS,
  gameOfTopic,
  isDayRef,
  weekOver,
  zoneAt,
} from "@game-week/lib/day"
import type { Game } from "@game-week/lib/feed"
import { describe, expect, it } from "vitest"

const at = (iso: string): number => Date.parse(iso)

const game = (kickoff: string): Game => ({
  id: kickoff,
  label: "SF vs SEA",
  want: "SF win",
  kickoff,
})

describe("a game today (GWB22)", () => {
  it("names the day on the phone's calendar, either side of UTC midnight", () => {
    const late = at("2026-12-07T23:30:00Z")
    expect(dayRef(late, 0)).toBe("day:2026-12-07")
    expect(dayRef(late, 60)).toBe("day:2026-12-08")
    expect(dayRef(at("2026-12-07T02:00:00Z"), -480)).toBe("day:2026-12-06")
    // Year and month roll over as the calendar does.
    expect(dayRef(at("2026-12-31T20:00:00Z"), 840)).toBe("day:2027-01-01")
    expect(dayRef(at("2027-01-01T05:00:00Z"), -720)).toBe("day:2026-12-31")
    expect(isDayRef(dayRef(late, 0))).toBe(true)
    expect(isDayRef("401772981")).toBe(false)
  })

  it("reads the offset in minutes east, never -0", () => {
    const zone = zoneAt(at("2026-12-07T12:00:00Z"))
    expect(Number.isInteger(zone)).toBe(true)
    expect(Object.is(zone, -0)).toBe(false)
    expect(zone).toBe(
      -new Date(at("2026-12-07T12:00:00Z")).getTimezoneOffset() || 0
    )
  })

  it("names the game a Takes topic is, and none for another topic or a day's", () => {
    expect(gameOfTopic("game:401772")).toBe("401772")
    expect(gameOfTopic("game:day:2026-12-07")).toBeNull()
    expect(gameOfTopic("game:")).toBeNull()
    expect(gameOfTopic("jobs:2026-12-07:acme")).toBeNull()
    expect(gameOfTopic(undefined)).toBeNull()
  })

  it("calls a week over once every game is past its span, and an empty one never", () => {
    const sunday = [game("2026-12-06T18:00:00Z"), game("2026-12-07T01:15:00Z")]
    const lastOver = at("2026-12-07T01:15:00Z") + GAME_OVER_AFTER_MS
    expect(weekOver(sunday, lastOver - 1)).toBe(false)
    expect(weekOver(sunday, lastOver)).toBe(true)
    expect(weekOver([], lastOver)).toBe(false)
    // A kickoff that doesn't read never holds a week open.
    expect(weekOver([game("not a time")], lastOver)).toBe(true)
  })
})
