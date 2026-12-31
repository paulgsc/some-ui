/** @vitest-environment node */
import { TAKE_KINDS } from "@soundbites/lib/library/compartments"
import type { TakeNames } from "@soundbites/lib/library/kinds"
import {
  ABOUT_PORTS,
  KIND_OF,
  NO_NAMES,
  portAbout,
  TAKE_OFS,
} from "@soundbites/lib/library/kinds"
import { ABOUT_WORDS, LIBRARY_WORDS } from "@soundbites/lib/library/words"
import { describe, expect, it } from "vitest"

const NAMES: TakeNames = {
  game: (id) => (id === "401772" ? "49ers vs Rams" : null),
  scenario: (id) => (id === "fourth-down" ? "Fourth down" : null),
  question: (week, q) =>
    week === "2026-w47" && q === "time" ? "Tell me about a time" : null,
}

const line = (
  of: Parameters<typeof portAbout>[0],
  ref: string,
  fields?: Record<string, string>
): string => {
  const about = portAbout(of, { ref, fields }, NAMES, ABOUT_WORDS)
  if (about === null) return "studio"
  return [LIBRARY_WORDS.subject(about), LIBRARY_WORDS.detail(about)]
    .filter((part) => part !== null)
    .join(" · ")
}

describe("every kind of take home keeps has its place", () => {
  it("gives each kind but Studio's a compartment of its own and a port", () => {
    for (const of of TAKE_OFS) {
      if (of === "studio") continue
      expect(TAKE_KINDS).toContain(KIND_OF[of])
      expect(ABOUT_PORTS[of]({ ref: "x" }, NO_NAMES, ABOUT_WORDS).kind).toBe(
        KIND_OF[of]
      )
    }
    // Each port's kind is its own: no two kinds share a compartment.
    expect(new Set(Object.values(KIND_OF)).size).toBe(TAKE_OFS.length - 1)
  })

  it("shows a kind this phone doesn't know yet, as another kind", () => {
    expect(portAbout("unknown", { ref: "x" }, NAMES, ABOUT_WORDS)?.kind).toBe(
      "other"
    )
  })
})

describe("what each kind's take is about, through its port", () => {
  it("says a bite's game, its moment and its scenario", () => {
    const fields = {
      strip: "Q3 4:12 · SF 17, LAR 13 · 4th & 2 at the LAR 38",
      scenario: "fourth-down",
      started: "2026-11-16T21:00:00Z",
    }
    expect(line("game", "401772", fields)).toBe(
      "49ers vs Rams · Q3 4:12 · Fourth down"
    )
    // A game the phone can't name is named by the day it was played.
    expect(line("game", "999", fields)).toMatch(/^A game on .+ · Q3 4:12/)
    expect(line("game", "999", {})).toBe("A game")
  })

  it("says a bite about a game today by the game home placed it in, or why it couldn't (GWB22)", () => {
    const started = "2026-11-16T21:00:00Z"
    expect(
      line("game", "day:2026-11-16", {
        started,
        placedFrom: "day:2026-11-16",
        placedGame: "401772",
        matchedBy: "unmatched",
      })
    ).toBe(
      `49ers vs Rams · ${ABOUT_WORDS.placedByTime} · ${ABOUT_WORDS.noPlay}`
    )
    const unplaced = (reason?: string): string =>
      line("game", "day:2026-11-16", {
        started,
        matchedBy: "unplaced",
        ...(reason === undefined ? {} : { matchReason: reason }),
      })
    expect(unplaced("no_game_in_play")).toMatch(
      /^A game on .+ · No game was on when it was said$/
    )
    expect(unplaced("several_in_play")).toMatch(
      /· Several games were on when it was said$/
    )
    // Not placed, on this phone or on home: the line says only that, true
    // whether or not home places day bites yet.
    expect(line("game", "day:2026-11-16", { started })).toMatch(
      /^A game on [^·]+ · Not placed in a game yet$/
    )
    expect(
      line("game", "day:2026-11-16", {
        started,
        placedFrom: "day:2026-11-16",
      })
    ).toMatch(/^A game on [^·]+ · Not placed in a game yet$/)
    // A way of matching this phone doesn't know reads as not matched yet.
    expect(
      line("game", "day:2026-11-16", { started, matchedBy: "later" })
    ).toMatch(/^A game on [^·]+ · Not placed in a game yet$/)
    // Home's day, sent beside an unplaced bite, never says it was placed.
    expect(
      line("game", "day:2026-11-16", {
        started,
        placedFrom: "day:2026-11-16",
        matchedBy: "unplaced",
        matchReason: "several_in_play",
      })
    ).toMatch(/^A game on [^·]+ · Several games were on when it was said$/)
    // A reason this phone doesn't know, or none, says only that.
    expect(unplaced("later")).toMatch(/· Not placed in a game$/)
    expect(unplaced()).toMatch(/· Not placed in a game$/)
  })

  it("says the half a bite was in, and the unit it is about (#3049)", () => {
    const named: TakeNames = {
      ...NAMES,
      unit: (unit, side) =>
        unit === "defense" ? `${side ?? "No one's"} defense` : null,
      half: (half) => (half === "second" ? "2nd half" : null),
    }
    const said = (fields: Record<string, string>): string => {
      const about = portAbout(
        "game",
        { ref: "401772", fields },
        named,
        ABOUT_WORDS
      )
      return about === null
        ? "studio"
        : [LIBRARY_WORDS.subject(about), LIBRARY_WORDS.detail(about)]
            .filter((part) => part !== null)
            .join(" · ")
    }
    const fields = {
      strip: "Q3 4:12 · SF 17, LAR 13",
      scenario: "fourth-down",
      unit: "defense",
      unitSide: "LAR",
      half: "second",
    }
    expect(said(fields)).toBe(
      "49ers vs Rams · 2nd half · Q3 4:12 · Fourth down · LAR defense"
    )
    // A matched play's quarter says the half already.
    expect(
      said({ ...fields, matchedBy: "next", playPeriod: "3", playClock: "4:05" })
    ).toBe("49ers vs Rams · Q3 4:05 · Fourth down · LAR defense")
    // What this phone can't name is left out, never guessed.
    expect(said({ ...fields, unit: "goalposts", half: "third" })).toBe(
      "49ers vs Rams · Q3 4:12 · Fourth down"
    )
    // A build that names neither says neither.
    expect(line("game", "401772", fields)).toBe(
      "49ers vs Rams · Q3 4:12 · Fourth down"
    )
  })

  it("says the play home matched a bite to, or that it found none (GWB14)", () => {
    const fields = {
      strip: "Q3 4:12 · SF 17, LAR 13 · 4th & 2 at the LAR 38",
      scenario: "fourth-down",
    }
    const matched = (more: Record<string, string>): string =>
      line("game", "401772", { ...fields, ...more })
    expect(
      matched({ matchedBy: "next", playPeriod: "3", playClock: "4:05" })
    ).toBe("49ers vs Rams · Q3 4:05 · Fourth down")
    expect(
      matched({ matchedBy: "nearest", playPeriod: "5", playClock: "8:00" })
    ).toBe("49ers vs Rams · OT 8:00 · Fourth down")
    expect(matched({ matchedBy: "nearest", playPeriod: "2" })).toBe(
      "49ers vs Rams · Q2 · Fourth down"
    )
    // A clock with no quarter is no play to name: the clock it was said at.
    expect(matched({ matchedBy: "next", playClock: "2:00" })).toBe(
      "49ers vs Rams · Q3 4:12 · Fourth down"
    )
    expect(matched({ matchedBy: "unmatched" })).toBe(
      "49ers vs Rams · Not matched to a play · Fourth down"
    )
    // About a stretch of the game, nothing to match it under, or a way this
    // phone doesn't know: the clock it was said at.
    for (const why of ["not-a-play", "no-scenario", "a-way-not-known-yet"]) {
      expect(matched({ matchedBy: why })).toBe(
        "49ers vs Rams · Q3 4:12 · Fourth down"
      )
    }
  })

  it("says an interview take's week and its question, or what was read", () => {
    expect(line("interview", "2026-w47:time")).toBe(
      "Week 47 · Tell me about a time"
    )
    expect(line("interview", "2026-w47:conflict")).toBe("Week 47 · conflict")
    expect(line("interview", "2026-w47:read:intro")).toBe(
      "Week 47 · Read aloud · intro"
    )
  })

  it("says a Quickfire reason's round, whichever of the week's it is, and a look back on one as that", () => {
    const reason = line("quickfire", "2027-w02-react:q1")
    expect(line("quickfire", "2027-w02-react-2:q10")).toBe(reason)
    expect(line("quickfire", "2027-w02-react-2:reflection")).toBe(
      `${reason} · Looking back on the round`
    )
  })

  it("says a Rust Rounds take's week and ticket, or its round and card", () => {
    expect(line("rust-round", "2026-w46:QM-311")).toBe("Week 46 · QM-311")
    expect(line("rust-round", "indexing-01:c3")).toBe("indexing 01 · c3")
  })

  it("says the rest from what home was told", () => {
    expect(line("leetype", "two-sum:screen-2")).toBe("two sum · screen 2")
    expect(line("lens", "I-ate-rice")).toBe("I ate rice")
    expect(line("jobs", "2026-11-12:acme_staff")).toBe(
      "acme staff · 2026-11-12"
    )
    expect(line("soundbite", "direct")).toBe("Recorded on Soundbites")
    expect(line("reflection", "s1")).toBe("")
    expect(line("studio", "idea:i1:what")).toBe("studio")
  })
})
