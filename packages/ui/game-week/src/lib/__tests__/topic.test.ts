import { gameOfTopic } from "@game-week/lib/topic"
import { describe, expect, it } from "vitest"

describe("the game a Takes topic is", () => {
  it("names a game's id, and none for another topic or a day's (GWB22)", () => {
    expect(gameOfTopic("game:401772")).toBe("401772")
    expect(gameOfTopic("game:day:2026-12-07")).toBeNull()
    expect(gameOfTopic("game:")).toBeNull()
    expect(gameOfTopic("jobs:2026-12-07:acme")).toBeNull()
    expect(gameOfTopic(undefined)).toBeNull()
  })
})
