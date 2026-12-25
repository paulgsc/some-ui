// @vitest-environment node
/**
 * PO1 (#3157): while the phone hasn't read whether it is paired with home,
 * nothing here says what it would of no pairing: `pairedOf` keeps not
 * known, a take whose home isn't known is still being checked, and what is
 * said once one is set aside names this phone alone.
 */
import type { HomeReach } from "@voice-capture/lib/bundle"
import { pairedOf } from "@voice-capture/lib/bundle"
import { placeOfTake } from "@voice-capture/lib/take-pattern"
import { TAKE_WORDS } from "@voice-capture/lib/take-words"
import { describe, expect, it } from "vitest"

describe("not known yet (PO1)", () => {
  it("keeps not known apart from unpaired, and away from home as paired", () => {
    const of: Record<HomeReach, string> = {
      near: pairedOf("near"),
      away: pairedOf("away"),
      unpaired: pairedOf("unpaired"),
      unknown: pairedOf("unknown"),
    }
    expect(of).toEqual({
      near: "paired",
      away: "paired",
      unpaired: "unpaired",
      unknown: "unknown",
    })
  })

  it("says a take of unknown place is being checked, and nothing of home or of staying", () => {
    expect(
      placeOfTake({
        id: "t1",
        answers: "card",
        durationMs: 1_000,
        recordedAt: "2026-11-01T09:00:00.000Z",
        standing: "current",
        kept: { place: "unknown" },
      })
    ).toEqual({ at: "checking" })
    const line = TAKE_WORDS.setAside.unknown
    expect(line).toMatch(/on this phone/i)
    expect(line).not.toMatch(/home|stays|only|kept/i)
    expect(TAKE_WORDS.setAside.unknown).not.toBe(TAKE_WORDS.setAside.phone)
  })
})
