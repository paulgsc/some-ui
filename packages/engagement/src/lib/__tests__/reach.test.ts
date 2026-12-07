import type { EngagementEvent } from "@engagement/lib/events"
import { reachOf, reachSoFar } from "@engagement/lib/reach"
import { describe, expect, it } from "vitest"

const FLOW = {
  flow: {
    finishedAt: ["summary"],
    exercisedAt: ["echo"],
    partWayAt: ["letters"],
  },
} as const

const left = (
  place: string,
  minutes: number
): Extract<EngagementEvent, { kind: "left" }> => ({
  kind: "left",
  pipeline: "topik",
  affordance: "routine-read-aloud",
  surface: "apk",
  startedAt: "2026-12-07T19:00:00.000Z",
  at: new Date(
    Date.parse("2026-12-07T19:00:00.000Z") + minutes * 60_000
  ).toISOString(),
  place,
})

describe("ENG13: how far a sitting got, from where it was left and how long it ran", () => {
  it("left at its end is finished, at an exercise is exercised, however short", () => {
    expect(reachOf(left("summary", 2), FLOW, 30)).toBe("finished")
    expect(reachOf(left("echo", 2), FLOW, 30)).toBe("exercised")
  })
  it("left part-way, or at a place in no list, is stayed once it ran the minutes asked, else opened", () => {
    expect(reachOf(left("letters", 31), FLOW, 30)).toBe("stayed")
    expect(reachOf(left("letters", 29), FLOW, 30)).toBe("opened")
    expect(reachOf(left("meaning", 30), FLOW, 30)).toBe("stayed")
  })
  it("an affordance with no flow reads only how long", () => {
    expect(reachOf(left("summary", 5), {}, 30)).toBe("opened")
  })
  it("a sitting not yet left has stayed once it has run the minutes asked", () => {
    expect(
      reachSoFar("2026-12-07T19:00:00.000Z", "2026-12-07T19:29:00.000Z", 30)
    ).toBe("opened")
    expect(
      reachSoFar("2026-12-07T19:00:00.000Z", "2026-12-07T19:30:00.000Z", 30)
    ).toBe("stayed")
  })
})
