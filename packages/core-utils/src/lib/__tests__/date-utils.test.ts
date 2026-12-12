import {
  addDays,
  clockOf,
  dayOf,
  dayWords,
  formatDay,
  formatMonth,
  formatRelativeTime,
  formatWeekday,
  isoWeekMonday,
  isoWeekOf,
  isoWeeksIn,
  pacificDay,
  hourOfDay,
  pacificClock,
  pacificMinutes,
  timeOfDay,
  parseIsoWeek,
  weekAround,
  weekOf,
  weekOpenNow,
} from "@core-utils/lib/date-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const FIXED_NOW = new Date("2024-06-15T12:00:00.000Z")

function secondsAgo(n: number): Date {
  return new Date(FIXED_NOW.getTime() - n * 1000)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(FIXED_NOW)
})

afterEach(() => {
  vi.useRealTimers()
})

describe("formatRelativeTime - second/minute/hour/day/week/year boundaries", () => {
  it.each([
    ["4s ago -> just now (below the 5s floor)", secondsAgo(4), "just now"],
    ["5s ago -> crosses into seconds-ago", secondsAgo(5), "5 seconds ago"],
    ["59s ago -> still seconds-ago", secondsAgo(59), "59 seconds ago"],
    [
      "60s ago -> crosses into minutes-ago (singular)",
      secondsAgo(60),
      "1 minute ago",
    ],
    ["120s ago -> minutes-ago (plural)", secondsAgo(120), "2 minutes ago"],
    ["59 min ago -> still minutes-ago", secondsAgo(59 * 60), "59 minutes ago"],
    [
      "60 min ago -> crosses into hours-ago (singular)",
      secondsAgo(60 * 60),
      "1 hour ago",
    ],
    [
      "2 hours ago -> hours-ago (plural)",
      secondsAgo(2 * 60 * 60),
      "2 hours ago",
    ],
    [
      "23 hours ago -> still hours-ago",
      secondsAgo(23 * 60 * 60),
      "23 hours ago",
    ],
    [
      "24 hours ago -> crosses into days-ago (singular)",
      secondsAgo(24 * 60 * 60),
      "1 day ago",
    ],
    [
      "3 days ago -> days-ago (plural)",
      secondsAgo(3 * 24 * 60 * 60),
      "3 days ago",
    ],
    [
      "7 days ago -> still days-ago (upper bound)",
      secondsAgo(7 * 24 * 60 * 60),
      "7 days ago",
    ],
    [
      "8 days ago -> crosses into weeks-ago (singular)",
      secondsAgo(8 * 24 * 60 * 60),
      "1 week ago",
    ],
    [
      "14 days ago -> weeks-ago (plural)",
      secondsAgo(14 * 24 * 60 * 60),
      "2 weeks ago",
    ],
    [
      "400 days ago -> crosses into years-ago",
      secondsAgo(400 * 24 * 60 * 60),
      "1 year ago",
    ],
    [
      "800 days ago -> years-ago (plural)",
      secondsAgo(800 * 24 * 60 * 60),
      "2 years ago",
    ],
  ] as const)("%s", (_label, date, expected) => {
    expect(formatRelativeTime(date)).toBe(expected)
  })
})

describe("formatRelativeTime - future dates", () => {
  it("returns 'in the future' for a date after now", () => {
    const future = new Date(FIXED_NOW.getTime() + 60_000)
    expect(formatRelativeTime(future)).toBe("in the future")
  })
})

describe("formatRelativeTime - input types", () => {
  it("accepts an ISO string and a numeric timestamp identically to a Date", () => {
    const date = secondsAgo(120)
    expect(formatRelativeTime(date.toISOString())).toBe("2 minutes ago")
    expect(formatRelativeTime(date.getTime())).toBe("2 minutes ago")
  })
})

describe("calendar days", () => {
  it("dayOf reads the local calendar day, padded", () => {
    expect(dayOf(new Date(2026, 0, 5))).toBe("2026-01-05")
    expect(dayOf(new Date(2026, 11, 31))).toBe("2026-12-31")
    expect(dayOf(new Date(2026, 8, 5, 23, 59))).toBe("2026-09-05")
  })

  it.each([
    ["2026-10-03", 1, "2026-10-04"],
    ["2026-10-03", -6, "2026-09-27"],
    ["2026-10-31", 1, "2026-11-01"],
    ["2026-12-31", 1, "2027-01-01"],
    ["2028-02-28", 1, "2028-02-29"],
    ["2027-02-28", 1, "2027-03-01"],
    ["2026-10-03", 0, "2026-10-03"],
    ["2026-10-03", -179, "2026-04-07"],
  ])("addDays(%s, %i) is %s", (day, n, expected) => {
    expect(addDays(day, n)).toBe(expected)
  })

  it("formats a day as the month and date, or the weekday", () => {
    expect(formatDay("2026-10-02")).toBe("Oct 2")
    expect(formatWeekday("2026-10-02")).toBe("Fri")
    expect(formatMonth("2026-10")).toBe("Oct 2026")
  })

  it("starts a week on its Monday", () => {
    expect(weekOf("2026-10-30")).toBe("2026-10-26")
    expect(weekOf("2026-10-26")).toBe("2026-10-26")
    expect(weekOf("2026-11-01")).toBe("2026-10-26")
  })

  it("says a date beside today as a person does", () => {
    // Noon on each day keeps every timezone on that local day.
    const today = "2026-10-21"
    expect(dayWords("2026-10-21T12:00:00", today)).toBe("today")
    expect(dayWords("2026-10-20T12:00:00", today)).toBe("yesterday")
    expect(dayWords("2026-10-05T12:00:00", today)).toBe("Oct 5")
    expect(dayWords("2025-12-31T12:00:00", today)).toBe("Dec 31, 2025")
    expect(dayWords("2026-09-30T12:00:00", "2026-10-01")).toBe("yesterday")
  })
})

describe("calendar days across a daylight-saving change", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  // Not UTC, where none of this could fail. The rows that matter are the
  // fall-back crossings (the day is 25 hours long): adding `n * 24h` to a local
  // midnight there lands at 23:00 on the day before the one it should, so a day
  // count built on milliseconds is a day short. The spring-forward rows and the
  // backward one pass for that implementation too; they guard the rest.
  it.each([
    // [zone, its offset in July (what getTimezoneOffset says), day, days to add, expected]
    ["America/New_York", 240, "2026-10-31", 2, "2026-11-02"],
    ["America/New_York", 240, "2026-11-01", 1, "2026-11-02"],
    ["America/New_York", 240, "2026-10-30", 3, "2026-11-02"],
    ["America/New_York", 240, "2026-03-07", 2, "2026-03-09"],
    ["America/New_York", 240, "2026-11-02", -2, "2026-10-31"],
    ["Australia/Sydney", -600, "2026-04-04", 2, "2026-04-06"],
    ["Australia/Sydney", -600, "2026-04-05", 1, "2026-04-06"],
    ["Australia/Sydney", -600, "2026-10-03", 2, "2026-10-05"],
  ])(
    "%s (offset %i): addDays(%s, %i) is %s",
    (zone, offset, day, n, expected) => {
      vi.stubEnv("TZ", zone)
      // The stub only means something if the runtime took exactly this zone.
      expect(new Date(2026, 6, 1, 12).getTimezoneOffset()).toBe(offset)
      expect(addDays(day, n)).toBe(expected)
    }
  )
})

describe("pacificDay", () => {
  it("reads the Pacific day across both offsets", () => {
    expect(pacificDay(new Date("2026-10-22T06:59:00Z"))).toBe("2026-10-21")
    expect(pacificDay(new Date("2026-10-22T07:00:00Z"))).toBe("2026-10-22")
    expect(pacificDay(new Date("2026-12-01T07:59:00Z"))).toBe("2026-11-30")
    expect(pacificDay(new Date("2026-12-01T08:00:00Z"))).toBe("2026-12-01")
  })
})

describe("pacificMinutes", () => {
  it("reads the Pacific clock across both offsets, midnight as 0", () => {
    expect(pacificMinutes(new Date("2026-10-22T14:52:00Z"))).toBe(7 * 60 + 52)
    expect(pacificMinutes(new Date("2026-12-01T15:52:00Z"))).toBe(7 * 60 + 52)
    expect(pacificMinutes(new Date("2026-10-22T07:00:00Z"))).toBe(0)
    expect(pacificMinutes(new Date("2026-10-22T06:59:00Z"))).toBe(23 * 60 + 59)
  })
})

describe("a time of day as the phone shows it (C2170)", () => {
  it("is the 12-hour clock with AM or PM, never the 24-hour clock, at every minute of the day", () => {
    for (let m = 0; m < 1440; m++)
      expect(timeOfDay(m)).toMatch(/^(1[0-2]|[1-9]):[0-5]\d (AM|PM)$/)
  })

  it("puts midnight and noon at 12, and wraps a minute past the day", () => {
    expect(timeOfDay(0)).toBe("12:00 AM")
    expect(timeOfDay(5)).toBe("12:05 AM")
    expect(timeOfDay(12 * 60)).toBe("12:00 PM")
    expect(timeOfDay(20 * 60 + 30)).toBe("8:30 PM")
    expect(timeOfDay(23 * 60 + 59)).toBe("11:59 PM")
    expect(timeOfDay(1440 + 60)).toBe("1:00 AM")
    expect(timeOfDay(-1)).toBe("11:59 PM")
  })

  it("marks a whole hour without its minutes", () => {
    expect([0, 3, 12, 15, 21].map(hourOfDay)).toEqual([
      "12 AM",
      "3 AM",
      "12 PM",
      "3 PM",
      "9 PM",
    ])
  })

  it("reads the owner's clock in Los Angeles, whatever the offset", () => {
    expect(pacificClock("2026-11-22T23:59:00-08:00")).toBe("11:59 PM")
    expect(pacificClock("2026-10-22T14:52:00Z")).toBe("7:52 AM")
  })
})

describe("ISO weeks", () => {
  it("numbers a day's week in its Thursday's year", () => {
    expect(isoWeekOf("2026-11-13")).toBe("2026-W46")
    expect(isoWeekOf("2026-01-01")).toBe("2026-W01")
    expect(isoWeekOf("2025-12-29")).toBe("2026-W01")
    expect(isoWeekOf("2027-01-03")).toBe("2026-W53")
    expect(isoWeekOf("2021-01-03")).toBe("2020-W53")
  })

  it("knows which years have a week 53", () => {
    expect(isoWeeksIn(2020)).toBe(53)
    expect(isoWeeksIn(2025)).toBe(52)
    expect(isoWeeksIn(2026)).toBe(53)
  })

  it("starts a week on its Monday, and refuses a week that is not one", () => {
    expect(isoWeekMonday("2026-W46")).toBe("2026-11-09")
    expect(isoWeekMonday("2026-W01")).toBe("2025-12-29")
    expect(isoWeekMonday("2026-W53")).toBe("2026-12-28")
    expect(isoWeekMonday("2027-W01")).toBe("2027-01-04")
    expect(() => isoWeekMonday("2025-W53")).toThrow(RangeError)
    expect(() => isoWeekMonday("2026-46")).toThrow(RangeError)
    expect(parseIsoWeek("2026-W53")).toEqual({ year: 2026, week: 53 })
  })
})

describe("weekAround", () => {
  it("opens the owner's week Monday 00:00 and makes it due Sunday 23:59, across a change of offset", () => {
    expect(weekAround(new Date("2026-11-16T11:41:00Z"))).toEqual({
      id: "2026-w47",
      monday: "2026-11-16",
      sunday: "2026-11-22",
      opens: "2026-11-16T00:00:00-08:00",
      due: "2026-11-22T23:59:00-08:00",
    })
    // Sunday 1 November 2026 is the day daylight saving ends.
    expect(weekAround(new Date("2026-10-26T10:41:00Z"))).toMatchObject({
      id: "2026-w44",
      opens: "2026-10-26T00:00:00-07:00",
      due: "2026-11-01T23:59:00-08:00",
    })
  })
})

describe("weekOpenNow", () => {
  const weeks = [
    { id: "w47", opens: "2026-11-16T08:00:00Z" },
    { id: "w48", opens: "2026-11-23T08:00:00Z" },
  ]
  const opensOf = ({ opens }: { opens: string }): string => opens

  it("plays the newest week that has opened", () => {
    expect(
      weekOpenNow(weeks, opensOf, Date.parse("2026-11-24T00:00:00Z"))?.id
    ).toBe("w48")
    expect(
      weekOpenNow(weeks, opensOf, Date.parse("2026-11-17T00:00:00Z"))?.id
    ).toBe("w47")
  })

  it("before any has opened, the one that opens first; none for none", () => {
    expect(
      weekOpenNow(weeks, opensOf, Date.parse("2026-11-01T00:00:00Z"))?.id
    ).toBe("w47")
    expect(weekOpenNow([], opensOf, 0)).toBeNull()
  })
})

describe("clockOf", () => {
  it("says a moment in Unix seconds as a weekday and a clock time", () => {
    // 2026-11-22T23:05:00Z
    expect(clockOf(1795388700, "UTC")).toBe("Sun 11:05 PM")
  })
})
