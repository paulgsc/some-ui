/**
 * @vitest-environment node
 *
 * Everything Studio's feed videos say is in the person's terms (CLAUDE.md, "State
 * in the person's terms"): none of it names the machinery behind it, and an
 * episode is named by its days or its season and week, never its key's code.
 */
import { CUTS } from "@some-ui/video-render"
import { describe, expect, it } from "vitest"

import type { Feed } from "@/lib/call-videos/model"
import { FEEDS } from "@/lib/call-videos/model"
import {
  ASSET_WORDS,
  CUT_WORDS,
  cutTitle,
  episodeName,
  FEED_WORDS,
  holdsVoice,
  share,
  VIDEOS_WORDS,
} from "@/lib/call-videos/words"
import { MACHINERY } from "@/lib/home-link/__tests__/machinery"

function strings(value: unknown): Array<string> {
  if (typeof value === "string") return [value]
  if (typeof value === "object" && value !== null)
    return Object.values(value).flatMap(strings)
  return []
}

/** Each feed's keys as home makes them. */
const KEYS: Record<Feed, ReadonlyArray<string>> = {
  call: ["2026-10-30", "2026-12-28"],
  "cards-essay": ["zfs-2026-11-02", "rust-scratchpad-2026-11-14"],
  "interview-essay": ["2026-w46", "2027-w01"],
  "playoff-delta": ["2026-SF-08", "2026-SF-00", "2026-SF-17"],
  report: ["2026-W46", "2027-W01", "2026-W53"],
  "rust-essay": ["2026-w46", "2027-w01"],
}

/** Keys a feed can't read: another feed's, and none of home's. */
const UNREAD: Record<Feed, ReadonlyArray<string>> = {
  call: ["2026-SF-08", "week-44", ""],
  "cards-essay": ["2026-w46", "zfs-2026-02-31", "zfs", ""],
  "interview-essay": ["2026-10-30", "2026-w4", "2026-w00", ""],
  "playoff-delta": ["2026-10-30", "2026-SF-8", ""],
  report: [
    "2026-10-30",
    "2026-w46",
    "2026-W4",
    "2026-W00",
    "2026-W54",
    "2027-W53",
    "",
  ],
  "rust-essay": ["2026-10-30", "2026-W46", "2026-w4", "2026-w00", ""],
}

/** All a feed says of an episode by its key. */
const named = (feed: Feed, key: string): Array<string> => [
  FEED_WORDS[feed].label(key),
  FEED_WORDS[feed].shareTitle(key),
]

describe("cutTitle (PDG2 d3)", () => {
  it("names the cut a shared video is, and nothing for an episode of one", () => {
    expect(cutTitle("Playoff Delta", "landscape")).toBe(
      "Playoff Delta (sideways)"
    )
    expect(cutTitle("Playoff Delta", null)).toBe("Playoff Delta")
  })
})

describe("VIDEOS_WORDS and FEED_WORDS", () => {
  it("name no machinery, in any line they can say", () => {
    const said = [
      ...strings(VIDEOS_WORDS),
      ...strings(ASSET_WORDS),
      ...strings(FEED_WORDS),
      ...FEEDS.flatMap((feed) =>
        [...KEYS[feed], ...UNREAD[feed]].flatMap((key) => named(feed, key))
      ),
      ...[0, 1, 50, 99, 100].map((done) => VIDEOS_WORDS.bringing(done, 100)),
      ...CUTS.flatMap((cut) => [
        VIDEOS_WORDS.playing(cut),
        VIDEOS_WORDS.bringCut(cut),
        cutTitle("Playoff Delta", cut),
        CUT_WORDS[cut],
      ]),
    ]
    for (const line of said) expect(line).not.toMatch(MACHINERY)
  })

  it("names a week of the call by its seven days, across a month's end", () => {
    expect(FEED_WORDS.call.label("2026-10-30")).toBe("2026-10-30 to 2026-11-05")
    expect(FEED_WORDS.call.label("2026-12-28")).toBe("2026-12-28 to 2027-01-03")
    expect(FEED_WORDS.call.shareTitle("2026-10-30")).toBe(
      "The weekly call, the week of 2026-10-30"
    )
  })

  it("names an essay's and a report's ISO week, each in its own spelling, and no week 53 a year lacks", () => {
    expect(FEED_WORDS.report.label("2026-W46")).toBe("2026, week 46")
    expect(FEED_WORDS["rust-essay"].label("2026-w46")).toBe("2026, week 46")
    expect(FEED_WORDS["interview-essay"].label("2026-w46")).toBe(
      "2026, week 46"
    )
    expect(FEED_WORDS.report.label("2026-W53")).toBe("2026, week 53")
    // 2027 has 52 weeks.
    expect(FEED_WORDS.report.week("2027-W53")).toBeNull()
    expect(FEED_WORDS.report.label("2027-W53")).toBe("This report")
    expect(FEED_WORDS["rust-essay"].week("2027-w53")).toBeNull()
    expect(FEED_WORDS["rust-essay"].label("2027-w53")).toBe("This essay")
    // Each feed reads only its own spelling, as home keys it.
    expect(FEED_WORDS.report.week("2026-w46")).toBeNull()
    expect(FEED_WORDS["rust-essay"].week("2026-W46")).toBeNull()
  })

  it("names a week of Playoff Delta by its season and week, the legend for week 00, and no team code", () => {
    expect(FEED_WORDS["playoff-delta"].label("2026-SF-08")).toBe("2026, week 8")
    expect(FEED_WORDS["playoff-delta"].label("2026-SF-00")).toBe(
      "2026, the legend"
    )
    expect(FEED_WORDS["playoff-delta"].label("2026-SF-17")).toBe(
      "2026, week 17"
    )
    expect(FEED_WORDS["playoff-delta"].shareTitle("2026-SF-08")).toBe(
      "Playoff Delta, 2026, week 8"
    )
  })

  it("marks an episode legacy by the origin home gives it, never by its key (C1722 retired)", () => {
    expect(FEED_WORDS["playoff-delta"].legacy("weekly-legacy")).toMatch(
      /^Legacy: /
    )
    for (const origin of ["conversation", "cut-list", undefined] as const)
      expect(FEED_WORDS["playoff-delta"].legacy(origin)).toBeNull()
    for (const feed of FEEDS.filter((f) => f !== "playoff-delta"))
      expect(FEED_WORDS[feed].legacy("weekly-legacy")).toBeNull()
  })

  it("says a conversation's episode holds the owner's voice, on any feed", () => {
    expect(holdsVoice("playoff-delta", { origin: "conversation" })).toBe(true)
    expect(holdsVoice("cards-essay", { origin: "conversation" })).toBe(true)
    expect(holdsVoice("playoff-delta", { origin: "weekly-legacy" })).toBe(false)
    expect(holdsVoice("cards-essay", { origin: "cut-list" })).toBe(false)
    expect(holdsVoice("rust-essay", {})).toBe(true)
  })

  it("names a Rust Rounds essay by its year and week", () => {
    expect(FEED_WORDS["rust-essay"].label("2026-w46")).toBe("2026, week 46")
    expect(FEED_WORDS["rust-essay"].label("2027-w01")).toBe("2027, week 1")
    expect(FEED_WORDS["rust-essay"].shareTitle("2026-w46")).toBe(
      "Rust Rounds, 2026, week 46"
    )
  })

  it("names a cards essay by its title, else by its subject and the day it was checked", () => {
    expect(FEED_WORDS["cards-essay"].label("zfs-2026-11-02")).toBe(
      "Zfs, as of Monday, November 2"
    )
    expect(FEED_WORDS["cards-essay"].shareTitle("zfs-2026-11-02")).toBe(
      "A cards essay: Zfs, as of Monday, November 2"
    )
    const essay = { key: "zfs-2026-11-02" }
    expect(
      episodeName("cards-essay", { ...essay, title: "How ZFS snapshots" })
    ).toBe("How ZFS snapshots")
    for (const title of [null, undefined, "", "  "])
      expect(episodeName("cards-essay", { ...essay, title })).toBe(
        "Zfs, as of Monday, November 2"
      )
    // Home's key for a week of Quickfire's holds when home received it, which
    // is said nowhere; another essay's digits are its own name's.
    for (const key of [
      "quickfire-2027-w02-20270118160000123-2027-01-18",
      "quickfire-2027-w02-2027-01-18",
    ])
      expect(FEED_WORDS["cards-essay"].label(key)).toBe(
        "Quickfire 2027 w02, as of Monday, January 18"
      )
    expect(
      FEED_WORDS["cards-essay"].label("zfs-20270118160000123-2027-01-18")
    ).toBe("Zfs 20270118160000123, as of Monday, January 18")
    // The other feeds have no title: their label, as before.
    expect(episodeName("call", { key: "2026-10-30", title: null })).toBe(
      "2026-10-30 to 2026-11-05"
    )
  })

  it("names a part of the call's week by its week and which part, never its key", () => {
    const week = { title: null, week: "2026-11-06", of: 3 }
    expect(episodeName("call", { ...week, key: "2026-11-06", part: 1 })).toBe(
      "2026-11-06 to 2026-11-12, part 1 of 3"
    )
    expect(
      episodeName("call", { ...week, key: "2026-11-06-p2", part: 2 })
    ).toBe("2026-11-06 to 2026-11-12, part 2 of 3")
    // A week of one video is named as before.
    expect(
      episodeName("call", { ...week, key: "2026-11-06", part: 1, of: 1 })
    ).toBe("2026-11-06 to 2026-11-12")
  })

  it("names an episode whose key it can't read by a plain word, never the key", () => {
    expect(FEED_WORDS.call.label("week-44")).toBe("This week")
    expect(FEED_WORDS.call.shareTitle("week-44")).toBe("The weekly call")
    expect(FEED_WORDS["playoff-delta"].label("2026-10-30")).toBe("This episode")
    expect(FEED_WORDS["playoff-delta"].shareTitle("2026-10-30")).toBe(
      "Playoff Delta"
    )
    for (const feed of FEEDS) {
      for (const key of UNREAD[feed].filter((key) => key !== "")) {
        for (const line of named(feed, key)) expect(line).not.toContain(key)
      }
    }
  })

  it("says a share below a hundred until the video is whole", () => {
    expect([share(0, 10), share(5, 10), share(10, 10), share(1, 0)]).toEqual([
      0, 50, 99, 0,
    ])
  })
})
