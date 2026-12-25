/** @vitest-environment node */
import { describe, expect, it } from "vitest"

import type { MoveRefused, TakeStation } from "@/lib/take-conveyor/model"
import { TAKE_STATIONS } from "@/lib/take-conveyor/model"
import { TAKE_CONVEYOR_WORDS } from "@/lib/take-conveyor/words"

/**
 * What the person must never be told in: how it works, not what it does
 * (CLAUDE.md, "State in the person's terms"), with the conveyor's own
 * machinery: its station ids, the move's id, the queue it waits in.
 */
const MACHINERY =
  /\b(grant|consent|scope|sync\w*|server|request|response|status|error|api|https?|token|queue\w*|retry|null|undefined|database|store|ref|id|state|owed|stale|picked-up|in-the-oven|ready-for-pickup|uuid|404|409|422)\b/i

const AT = "2026-11-13T09:00:00.000Z"

/** Every word the table says: each fixed one, and each a maker makes. */
function everyWord(): Array<string> {
  const { stations, means, standing, refused, page, ...fixed } =
    TAKE_CONVEYOR_WORDS
  const { moveTo, moved, ...pageFixed } = page
  return [
    ...Object.values(fixed),
    ...Object.values(pageFixed),
    ...TAKE_STATIONS.flatMap((station) => [moveTo(station), moved(station)]),
    ...Object.values(stations),
    ...Object.values(means),
    ...Object.values(refused),
    ...TAKE_STATIONS.flatMap((station) => [
      standing({ station, at: null, seq: 0, going: false, missed: null }),
      standing({ station, at: AT, seq: 0, going: false, missed: null }),
      standing({ station, at: AT, seq: 0, going: true, missed: null }),
      standing({
        station,
        at: AT,
        seq: 0,
        going: false,
        missed: null,
        unpicked: true,
      }),
      standing({
        station,
        at: AT,
        seq: 0,
        going: false,
        missed: { to: station, why: "stale" },
      }),
      standing({
        station,
        at: null,
        seq: 0,
        going: false,
        missed: { to: station, why: "refused" },
      }),
      standing({
        station,
        at: null,
        seq: 0,
        going: false,
        missed: { to: station, why: "off" },
      }),
    ]),
  ]
}

describe("TAKE_CONVEYOR_WORDS", () => {
  it("names each station with the owner's pizza names (ask #2876)", () => {
    expect(TAKE_CONVEYOR_WORDS.stations).toEqual({
      "in-the-oven": "In the oven",
      cooking: "Cooking",
      "ready-for-pickup": "Ready for pickup",
      "picked-up": "Picked up",
      canned: "Canned",
    } satisfies Record<TakeStation, string>)
  })

  it.each(everyWord())("says %j in the person's terms", (words) => {
    expect(words).not.toMatch(MACHINERY)
    expect(words.trim()).not.toBe("")
  })

  it("says since when a take stands where it is, when home hasn't heard, and a move it didn't keep", () => {
    const { standing } = TAKE_CONVEYOR_WORDS
    const none = { seq: 0, going: false, missed: null }
    expect(standing({ station: "in-the-oven", at: null, ...none })).toBe(
      "In the oven"
    )
    expect(standing({ station: "cooking", at: AT, ...none })).toMatch(
      /^Cooking since /
    )
    expect(
      standing({
        station: "ready-for-pickup",
        at: AT,
        seq: 0,
        going: true,
        missed: null,
      })
    ).toBe("Ready for pickup. Home hasn't taken this move yet.")
    // The page's notice for a move says it as the row does until home takes it.
    for (const station of TAKE_STATIONS) {
      expect(TAKE_CONVEYOR_WORDS.page.moved(station)).toBe(
        `Moved to ${standing({ station, at: AT, seq: 0, going: true, missed: null })}`
      )
    }
    expect(
      standing({
        station: "in-the-oven",
        at: null,
        seq: 0,
        going: false,
        missed: { to: "ready-for-pickup", why: "stale" },
      })
    ).toBe(
      "In the oven. Your move to Ready for pickup wasn't made: it had already moved on."
    )
  })

  it("says a take no pickup took is back, why, and how to try again", () => {
    expect(
      TAKE_CONVEYOR_WORDS.standing({
        station: "cooking",
        at: AT,
        seq: 3,
        going: false,
        missed: null,
        unpicked: true,
      })
    ).toMatch(
      /^Cooking since .*\. It was ready for 30 days and no pickup took it, so home put it back\. Move it to Ready for pickup to try again\.$/
    )
  })

  it("says why each refused move wasn't made", () => {
    const why: ReadonlyArray<MoveRefused> = [
      "here",
      "pickup",
      "final",
      "oven",
      "labels",
      "comment",
    ]
    for (const reason of why) {
      expect(TAKE_CONVEYOR_WORDS.refused[reason]).toMatch(/\.$/)
    }
  })
})
