import { describeContext } from "@soundbites/lib/format"
import { describe, expect, it } from "vitest"

describe("describeContext", () => {
  const recordedAt = "2026-10-04T12:00:00.000Z"

  it("says what the app noted, in plain words", () => {
    expect(
      describeContext(
        {
          source: "reminder",
          lastSessionAt: "2026-10-01T09:00:00.000Z",
          openSessions: 2,
        },
        recordedAt
      )
    ).toBe("From a reminder · 3 days since a session · 2 open")
  })

  it("covers no sessions at all, and one the same day", () => {
    const base = { source: "direct", openSessions: 0, timeZone: "UTC" } as const
    expect(describeContext({ ...base, lastSessionAt: null }, recordedAt)).toBe(
      "No sessions yet"
    )
    expect(
      describeContext(
        { ...base, lastSessionAt: "2026-10-04T08:00:00.000Z" },
        recordedAt
      )
    ).toBe("Under a day since a session")
    expect(
      describeContext(
        { ...base, lastSessionAt: "2026-10-03T08:00:00.000Z" },
        recordedAt
      )
    ).toBe("1 day since a session")
  })
})
