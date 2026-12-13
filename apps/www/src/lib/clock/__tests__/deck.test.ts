import { describe, expect, it } from "vitest"

import type { DayView } from "@/lib/clock/day"
import type { Card } from "@/lib/clock/deck"
import { deckDays, deckOf, piecesOf } from "@/lib/clock/deck"
import { deckDue, nextDeck, settledOnOpen } from "@/lib/clock/deck-timing"
import type { World } from "@/lib/clock/observed"
import { plan } from "@/lib/clock/plan"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { CheckIn, Happened, Recorded } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"

import { at, said, world } from "./world"

/** A Wednesday: a 09:00–17:00 shift, as the day before. */
const WED = 2 + 7 * 4
const TUE = WED - 1

function views(w: World): ReadonlyArray<DayView> {
  return deckDays(w).map((day) => ({
    day,
    when: day === dayOf(w.now) ? "today" : "past",
    kept: null,
    shown: plan(day, w.facts, w.policy),
    world: w,
  }))
}

const deckAt = (
  now: number,
  happened: Partial<Happened> = {}
): ReadonlyArray<Card> => deckOf(views(world(now, happened)))

const drove = (from: number): CheckIn =>
  said({ from, kind: "drive", via: "dial", mode: "car" })

describe("CLD1: the deck asks only what can still be recalled, a stuck check-in and then the newest first", () => {
  const now = at(WED, 20)
  const cards = deckAt(now)

  it("asks about today and yesterday only, never a stretch still open at now", () => {
    expect(cards.length).toBeGreaterThan(0)
    for (const c of cards) {
      expect(c.from).toBeGreaterThanOrEqual(TUE * 1440)
      expect(c.until).toBeLessThan(now)
      expect(c.until - c.from).toBeGreaterThanOrEqual(
        CLOCK_POLICY.deck.leastMinutes
      )
    }
  })

  it("puts the newest first, and asks no more than the policy's many", () => {
    expect(cards.length).toBeLessThanOrEqual(CLOCK_POLICY.deck.most)
    for (let i = 1; i < cards.length; i++)
      expect(cards[i - 1]?.from).toBeGreaterThan(cards[i]?.from ?? 0)
  })

  it("asks first about a check-in run to its cap, though older", () => {
    const first = deckAt(at(WED, 20), {
      checkIns: [drove(at(TUE, 17, 30))],
    })[0]
    expect(first).toMatchObject({ kind: "stuck", from: at(TUE, 17, 30) })
  })

  it("names Clock's guess where it had one", () => {
    // Yesterday's evening after the drive home: Clock guessed winding down.
    const evening = deckAt(at(WED, 2)).find(
      (c) => c.kind === "unsaid" && c.from === at(TUE, 17, 30)
    )
    expect(evening).toMatchObject({ guess: "home/wind-down" })
  })
})

describe("CLD8: a long stretch is asked in pieces one answer can cover", () => {
  it("cuts at the policy's longest from the start, a short tail joining the piece before", () => {
    expect(piecesOf({ from: 0, until: 540 }, 180, 15)).toEqual([
      { from: 0, until: 180 },
      { from: 180, until: 360 },
      { from: 360, until: 540 },
    ])
    expect(piecesOf({ from: 0, until: 190 }, 180, 15)).toEqual([
      { from: 0, until: 190 },
    ])
    expect(piecesOf({ from: 0, until: 60 }, 180, 15)).toEqual([
      { from: 0, until: 60 },
    ])
  })

  it("never deals a card longer than the policy's longest plus a short tail", () => {
    for (const c of deckAt(at(WED, 20)))
      if (c.kind === "unsaid")
        expect(c.until - c.from).toBeLessThan(
          CLOCK_POLICY.deck.longestMinutes + CLOCK_POLICY.deck.leastMinutes
        )
  })
})

describe("CLD2: an answer takes a card out of the deck, Don't remember included", () => {
  it("a gap said not remembered is not asked again", () => {
    const now = at(WED, 20)
    const first = deckAt(now).find((c) => c.kind === "unsaid")
    expect(first).toBeDefined()
    const forgot = said({
      from: first!.from,
      until: first!.until,
      kind: "unknown",
    })
    const after = deckAt(now, { checkIns: [forgot] })
    expect(after.some((c) => c.from === first!.from)).toBe(false)
  })
})

describe("CLD3: a check-in nothing ended, run to its cap, is asked about once its cap is behind now", () => {
  it("asks: driving since yesterday at 5:30 PM, four hours", () => {
    const now = at(WED, 8)
    const stuck = deckAt(now, { checkIns: [drove(at(TUE, 17, 30))] }).find(
      (c) => c.kind === "stuck"
    )
    expect(stuck).toMatchObject({
      kind: "stuck",
      task: "car",
      from: at(TUE, 17, 30),
      until: at(TUE, 17, 30) + CLOCK_POLICY.checkInCap.other,
      endGuess: at(TUE, 18, 30),
    })
  })

  it("is not asked when the fact of its kind it was said in ran to its cap (C2210)", () => {
    // Work said at 13:00 in the 9–17 shift: its cap and the shift's end meet at 17:00.
    const work = said({
      from: at(TUE, 13),
      kind: "work",
      via: "dial",
      mode: "work/working",
    })
    const cards = deckAt(at(WED, 8), { checkIns: [work] })
    expect(cards.some((c) => c.kind === "stuck")).toBe(false)
  })

  it("opens its hand where it ran into a fact of another kind: the drive into the shift (#3900)", () => {
    const now = at(TUE, 18)
    const stuck = deckAt(now, { checkIns: [drove(at(TUE, 8, 35))] }).find(
      (c) => c.kind === "stuck"
    )
    expect(stuck).toMatchObject({ from: at(TUE, 8, 35), endGuess: at(TUE, 9) })
  })

  it("opens where work ran into the drive home, never at the drive in: that agrees with it", () => {
    const work = said({
      from: at(TUE, 8, 25),
      kind: "work",
      via: "dial",
      mode: "work/working",
    })
    const stuck = deckAt(at(WED, 8), { checkIns: [work] }).find(
      (c) => c.kind === "stuck"
    )
    expect(stuck).toMatchObject({
      from: at(TUE, 8, 25),
      endGuess: at(TUE, 9, 25),
    })
    const late = said({
      from: at(TUE, 13, 5),
      kind: "work",
      via: "dial",
      mode: "work/working",
    })
    const past = deckAt(at(WED, 8), { checkIns: [late] }).find(
      (c) => c.kind === "stuck"
    )
    expect(past).toMatchObject({ from: at(TUE, 13, 5), endGuess: at(TUE, 17) })
  })

  it("is not asked while still running inside its cap", () => {
    const cards = deckAt(at(TUE, 19), { checkIns: [drove(at(TUE, 17, 30))] })
    expect(cards.some((c) => c.kind === "stuck")).toBe(false)
  })

  it("is not asked once something is said over its tail", () => {
    const after = said({
      from: at(TUE, 18),
      until: at(TUE, 21, 30),
      kind: "leisure",
      via: "dial",
      mode: "home/leisure",
    })
    const cards = deckAt(at(WED, 8), {
      checkIns: [drove(at(TUE, 17, 30)), after],
    })
    expect(cards.some((c) => c.kind === "stuck")).toBe(false)
  })

  it("is not asked when something else ended it before its cap", () => {
    const home = said({
      from: at(TUE, 18),
      kind: "other",
      via: "dial",
      mode: "home/eat",
    })
    const cards = deckAt(at(WED, 8), {
      checkIns: [drove(at(TUE, 17, 30)), home],
    })
    // The drive ended at 6 PM; eating, said then and never ended, is its own card.
    const stuck = cards.filter((c) => c.kind === "stuck").map((c) => c.from)
    expect(stuck).toEqual([at(TUE, 18)])
  })
})

describe("CLD4: the deck comes back at a random moment, never sooner than the policy's apart", () => {
  const { apartMinutes, spreadMinutes } = CLOCK_POLICY.deck

  it("waits the apart, and at most the spread more, on the plan's step", () => {
    const shown = at(WED, 12)
    for (const draw of [0, 0.25, 0.5, 0.999, 1, -1]) {
      const next = nextDeck(shown, draw, CLOCK_POLICY)
      expect(next - shown).toBeGreaterThanOrEqual(apartMinutes)
      expect(next - shown).toBeLessThan(apartMinutes + spreadMinutes)
      expect(next % 5).toBe(0)
    }
  })

  it("is due on a phone that never showed it, and once its moment is reached", () => {
    expect(deckDue(null, at(WED, 12))).toBe(true)
    expect(deckDue(at(WED, 14), at(WED, 13, 55))).toBe(false)
    expect(deckDue(at(WED, 14), at(WED, 14))).toBe(true)
  })
})

describe("LT2: the deck never comes up as Clock opens, so a drag down lands on the page (C2204)", () => {
  const { settleMinutes } = CLOCK_POLICY.deck
  const opened = at(WED, 12)

  it("moves a moment come by the open, a first one included, to the settle after it", () => {
    for (const next of [null, at(WED, 9), opened]) {
      const settled = settledOnOpen(next, opened, CLOCK_POLICY)
      expect(settled).toBe(opened + settleMinutes)
      expect(deckDue(settled, opened)).toBe(false)
      expect(deckDue(settled, opened + settleMinutes)).toBe(true)
    }
  })

  it("keeps a moment still ahead", () => {
    expect(settledOnOpen(at(WED, 14), opened, CLOCK_POLICY)).toBe(at(WED, 14))
  })
})

describe("CLD9: a place sensed whose end went unheard is asked when they left (C2243)", () => {
  const now = at(WED, 20)
  const left = {
    from: at(WED, 17, 40),
    until: at(WED, 18, 10),
    unended: true as const,
  }
  const sensed = { car: [left], home: [] }

  it("asks it first, from the last minute it was known, up to the cap or now", () => {
    const first = deckAt(now, { sensed }).at(0)
    expect(first).toMatchObject({
      kind: "unended",
      place: "car",
      task: "car",
      from: left.from,
      known: left.until,
      until: Math.min(now, left.until + CLOCK_POLICY.checkInCap.other),
    })
  })

  it("never reaches over what was said or recorded after its last known minute", () => {
    const cooking = said({
      from: at(WED, 18, 30),
      kind: "leisure",
      via: "dial",
      mode: "home/leisure",
    })
    const card = deckAt(now, { sensed, checkIns: [cooking] }).find(
      (c) => c.kind === "unended"
    )
    expect(card?.until).toBe(at(WED, 18, 30))
  })

  it("is not asked while something said runs on past its last known minute", () => {
    const cooking = said({
      from: at(WED, 18, 5),
      kind: "leisure",
      via: "dial",
      mode: "home/leisure",
    })
    expect(
      deckAt(now, { sensed, checkIns: [cooking] }).some(
        (c) => c.kind === "unended"
      )
    ).toBe(false)
  })

  it("is not asked over a session recorded across it, and stops at one recorded after", () => {
    const session = (from: number, minutes: number): Recorded => ({
      from,
      minutes,
      practice: "topik" as const,
      reached: "finished" as const,
    })
    expect(
      deckAt(now, { sensed, recorded: [session(at(WED, 18), 40)] }).some(
        (c) => c.kind === "unended"
      )
    ).toBe(false)
    const card = deckAt(now, {
      sensed,
      recorded: [session(at(WED, 18, 45), 30)],
    }).find((c) => c.kind === "unended")
    expect(card?.until).toBe(at(WED, 18, 45))
  })

  it("stops where another place was sensed", () => {
    const home = { from: at(WED, 18, 50), until: at(WED, 19, 30) }
    const card = deckAt(now, { sensed: { car: [left], home: [home] } }).find(
      (c) => c.kind === "unended"
    )
    expect(card?.until).toBe(home.from)
  })

  it("is still asked over a check-in said before the car, which the drive overtook", () => {
    const before = said({
      from: at(WED, 15),
      kind: "leisure",
      via: "dial",
      mode: "home/leisure",
    })
    expect(
      deckAt(now, { sensed, checkIns: [before] }).some(
        (c) => c.kind === "unended"
      )
    ).toBe(true)
  })

  it("asks of a long drive too, the cap counted from the last known minute", () => {
    const trip = {
      from: at(TUE, 17, 40),
      until: at(TUE, 21, 50),
      unended: true as const,
    }
    const card = deckAt(now, { sensed: { car: [trip], home: [] } }).find(
      (c) => c.kind === "unended"
    )
    expect(card).toMatchObject({
      known: trip.until,
      until: trip.until + CLOCK_POLICY.checkInCap.other,
    })
  })

  it("stops at the place's next stretch", () => {
    const next = { from: at(WED, 19), until: at(WED, 19, 30) }
    const card = deckAt(now, { sensed: { car: [left, next], home: [] } }).find(
      (c) => c.kind === "unended"
    )
    expect(card?.until).toBe(next.from)
  })

  it("leaves once something said runs past its last known minute", () => {
    const answered = said({
      from: left.from,
      until: at(WED, 18, 30),
      kind: "drive",
      via: "dial",
      mode: "car",
    })
    expect(
      deckAt(now, { sensed, checkIns: [answered] }).some(
        (c) => c.kind === "unended"
      )
    ).toBe(false)
  })

  it("is never asked of a stretch that ended where it was heard", () => {
    const heard = { from: left.from, until: left.until }
    expect(
      deckAt(now, { sensed: { car: [heard], home: [] } }).some(
        (c) => c.kind === "unended"
      )
    ).toBe(false)
  })
})
