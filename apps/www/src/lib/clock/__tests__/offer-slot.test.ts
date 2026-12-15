/**
 * Now's practice slot as engagement events (#3933, RD3a): shown is
 * `offered`, Open is `taken`, Not now and a withdrawn offer are
 * `passed-over` with their own endings, and an offer never seen sends
 * nothing.
 */
import type { EngagementEvent } from "@some-ui/engagement"
import { createVisit } from "@some-ui/engagement"
import { describe, expect, it } from "vitest"

import type { PracticeOffer } from "@/lib/clock/offer"
import { createOfferSlot, setAside } from "@/lib/clock/offer-slot"

const offer = (id: string): PracticeOffer => ({
  id,
  practice: "topik",
  window: { from: 0, until: 60 },
  because: { k: "planned-hour" },
})

function harness(startsAway = false): {
  events: Array<EngagementEvent>
  slot: ReturnType<typeof createOfferSlot>
  visit: ReturnType<typeof createVisit>
} {
  const events: Array<EngagementEvent> = []
  const visit = createVisit(
    () => new Date("2026-12-16T18:10:00Z"),
    (e) => events.push(e),
    startsAway
  )
  return { events, slot: createOfferSlot(visit), visit }
}

const kinds = (events: ReadonlyArray<EngagementEvent>): Array<string> =>
  events.map((e) =>
    e.kind === "passed-over" ? `passed-over:${e.ending}` : e.kind
  )

describe("OFS1: the slot's offer is the practice-offer affordance's visit", () => {
  it("shown is offered once, on the CLOCK pipeline's practice-offer", () => {
    const { events, slot } = harness()
    slot.showing(offer("a"))
    slot.showing(offer("a"))
    expect(events).toEqual([
      {
        pipeline: "clock",
        affordance: "practice-offer",
        surface: "apk",
        at: "2026-12-16T18:10:00.000Z",
        kind: "offered",
      },
    ])
  })

  it("Open is taken, and the offer is never passed over after", () => {
    const { events, slot, visit } = harness()
    slot.showing(offer("a"))
    slot.open(offer("a"))
    visit.end("moved-on")
    expect(kinds(events)).toEqual(["offered", "taken"])
  })

  it("Not now is put away, and the offer is set aside", () => {
    const { events, slot } = harness()
    slot.showing(offer("b"))
    slot.notNow(offer("b"))
    slot.showing(null)
    expect(kinds(events)).toEqual(["offered", "passed-over:put-away"])
    expect(setAside().has("b")).toBe(true)
  })

  it("a shown offer withdrawn is the app taking it back", () => {
    const { events, slot } = harness()
    slot.showing(offer("c"))
    slot.showing(null)
    expect(kinds(events)).toEqual(["offered", "passed-over:offer-changed"])
  })

  it("a new window withdraws the old offer and offers the new", () => {
    const { events, slot } = harness()
    slot.showing(offer("d"))
    slot.showing(offer("e"))
    expect(kinds(events)).toEqual([
      "offered",
      "passed-over:offer-changed",
      "offered",
    ])
  })

  it("the same offer drawn again after a visit ends is offered again", () => {
    const { events, slot, visit } = harness()
    slot.showing(offer("h"))
    visit.end("moved-on")
    slot.showing(offer("h"))
    expect(kinds(events)).toEqual([
      "offered",
      "passed-over:moved-on",
      "offered",
    ])
  })

  it("back in the same minute, what was shown is offered again at once", () => {
    const events: Array<EngagementEvent> = []
    const visit = createVisit(undefined, (e) => events.push(e))
    const slot = createOfferSlot(visit, () => 100)
    slot.showing(offer("i"))
    slot.away()
    slot.back()
    expect(kinds(events)).toEqual([
      "offered",
      "passed-over:left-the-app",
      "offered",
    ])
  })

  it("back a minute later, an offer that ran out meanwhile is never offered", () => {
    let m = 100
    const events: Array<EngagementEvent> = []
    const visit = createVisit(undefined, (e) => events.push(e))
    const slot = createOfferSlot(visit, () => m)
    slot.showing(offer("j"))
    slot.away()
    m = 140
    slot.back()
    // Now draws afresh: the offer is gone.
    slot.showing(null)
    expect(kinds(events)).toEqual(["offered", "passed-over:left-the-app"])
  })

  it("back a minute later, what Now draws afresh is offered once", () => {
    let m = 100
    const events: Array<EngagementEvent> = []
    const visit = createVisit(undefined, (e) => events.push(e))
    const slot = createOfferSlot(visit, () => m)
    slot.showing(offer("k"))
    slot.away()
    m = 101
    slot.back()
    expect(kinds(events)).toEqual(["offered", "passed-over:left-the-app"])
    slot.showing(offer("k"))
    expect(kinds(events)).toEqual([
      "offered",
      "passed-over:left-the-app",
      "offered",
    ])
  })

  it("an offer that comes and goes unseen sends nothing", () => {
    const { events, slot } = harness(true)
    slot.showing(offer("f"))
    slot.showing(null)
    expect(events).toEqual([])
  })

  it("an offer held while the app was away is offered once it comes back", () => {
    const { events, slot, visit } = harness(true)
    slot.showing(offer("g"))
    visit.appear()
    expect(kinds(events)).toEqual(["offered"])
  })
})
