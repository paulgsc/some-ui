import type { Feed } from "@game-week/lib/feed"
import { FIXTURE_DRIVE, fixtureFeed } from "@game-week/lib/fixture-feed"
import { isScenarioId } from "@some-ui/game-scenarios"
import { describe, expect, it } from "vitest"

describe("the made-up Sunday (GWB24)", () => {
  it("opens on the drive's first beat, and each advance tells the next, offered then, until halftime", () => {
    let at = Date.UTC(2026, 10, 1, 21)
    const feed = fixtureFeed(() => at)
    const heard: Array<Feed> = []
    const stop = feed.watch((each) => heard.push(each))
    expect(heard.map(({ offer }) => offer?.strip)).toEqual([
      FIXTURE_DRIVE[0].strip,
    ])
    at += 60_000
    while (feed.advance()) at += 60_000
    const offers = heard.map(({ offer }) => offer)
    expect(offers.map((offer) => offer?.strip)).toEqual(
      FIXTURE_DRIVE.map(({ strip }) => strip)
    )
    // A later offer has a larger number, and what just happened is timed
    // from when it was told.
    expect(offers.map((offer) => offer?.seq)).toEqual([41, 42, 43, 44, 45])
    expect(offers[1]?.justHappened[0]?.at).toBe(
      new Date(Date.UTC(2026, 10, 1, 21, 0, 45)).toISOString()
    )
    expect(feed.advance()).toBe(false)
    stop()
    expect(heard).toHaveLength(FIXTURE_DRIVE.length)
  })

  it("tells every watcher each beat, and none once it stops watching", () => {
    const feed = fixtureFeed(() => Date.UTC(2026, 10, 1, 21))
    const first: Array<Feed> = []
    const second: Array<Feed> = []
    const stopFirst = feed.watch((each) => first.push(each))
    feed.watch((each) => second.push(each))
    feed.advance()
    stopFirst()
    feed.advance()
    expect(first.map(({ offer }) => offer?.seq)).toEqual([41, 42])
    expect(second.map(({ offer }) => offer?.seq)).toEqual([41, 42, 43])
  })

  it("names only scenarios the catalog has", () => {
    const named = FIXTURE_DRIVE.flatMap(({ cards, happened }) => [
      ...cards.map(([scenario]) => scenario),
      ...happened.map(({ scenario }) => scenario),
    ])
    expect(named.filter((id) => !isScenarioId(id))).toEqual([])
  })
})
