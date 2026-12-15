/**
 * @vitest-environment jsdom
 *
 * Now's practice slot as engagement events (#3933, RD3a): shown is
 * `offered`, Open is `taken`, Not now and a withdrawn offer are
 * `passed-over` with their own endings, and an offer never seen sends
 * nothing.
 */
import type { EngagementEvent } from "@some-ui/engagement"
import { describe, expect, it } from "vitest"

import type { PracticeOffer } from "@/lib/clock/offer"
import { createOfferSlot, setAside, watchSlot } from "@/lib/clock/offer-slot"

const offer = (id: string): PracticeOffer => ({
  id,
  practice: "topik",
  window: { from: 0, until: 60 },
  because: { k: "planned-hour" },
})

function harness(startsAway = false): {
  events: Array<EngagementEvent>
  kept: Array<string>
  slot: ReturnType<typeof createOfferSlot>
} {
  const events: Array<EngagementEvent> = []
  const kept: Array<string> = []
  const slot = createOfferSlot({
    startsAway,
    clock: () => new Date("2026-12-16T18:10:00Z"),
    send: (e) => events.push(e),
    minute: () => 0,
    keep: (o) => kept.push(o.id),
  })
  return { events, kept, slot }
}

/** A slot at minute `m()`, its events into `events`, keeping nothing. */
const slotAt = (
  events: Array<EngagementEvent>,
  m: () => number
): ReturnType<typeof createOfferSlot> =>
  createOfferSlot({ send: (e) => events.push(e), minute: m, keep: () => {} })

const kinds = (events: ReadonlyArray<EngagementEvent>): Array<string> =>
  events.map((e) =>
    e.kind === "passed-over" ? `passed-over:${e.ending}` : e.kind
  )

describe("OFS1: the slot's offer is the practice-offer affordance's visit", () => {
  it("shown is offered once, on the CLOCK pipeline's practice-offer", () => {
    const { events, slot } = harness()
    slot.showing(offer("a"), 0)
    slot.showing(offer("a"), 0)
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
    const { events, slot } = harness()
    slot.showing(offer("a"), 0)
    slot.open(offer("a"))
    slot.end("moved-on")
    expect(kinds(events)).toEqual(["offered", "taken"])
  })

  it("Not now is put away, and the offer is set aside", () => {
    const { events, slot } = harness()
    slot.showing(offer("b"), 0)
    slot.notNow(offer("b"))
    slot.showing(null, 0)
    expect(kinds(events)).toEqual(["offered", "passed-over:put-away"])
    expect(setAside().has("b")).toBe(true)
  })

  it("a shown offer withdrawn is the app taking it back", () => {
    const { events, slot } = harness()
    slot.showing(offer("c"), 0)
    slot.showing(null, 0)
    expect(kinds(events)).toEqual(["offered", "passed-over:offer-changed"])
  })

  it("a new window withdraws the old offer and offers the new", () => {
    const { events, slot } = harness()
    slot.showing(offer("d"), 0)
    slot.showing(offer("e"), 0)
    expect(kinds(events)).toEqual([
      "offered",
      "passed-over:offer-changed",
      "offered",
    ])
  })

  it("the same offer drawn again after a visit ends is offered again", () => {
    const { events, slot } = harness()
    slot.showing(offer("h"), 0)
    slot.end("moved-on")
    slot.showing(offer("h"), 0)
    expect(kinds(events)).toEqual([
      "offered",
      "passed-over:moved-on",
      "offered",
    ])
  })

  it("back in the same minute, what was shown is offered again at once", () => {
    const events: Array<EngagementEvent> = []
    const slot = slotAt(events, () => 100)
    slot.showing(offer("i"), 100)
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
    const slot = slotAt(events, () => m)
    slot.showing(offer("j"), m)
    slot.away()
    m = 140
    slot.back()
    // Now draws afresh: the offer is gone.
    slot.showing(null, m)
    expect(kinds(events)).toEqual(["offered", "passed-over:left-the-app"])
  })

  it("back a minute later, what Now draws afresh is offered once", () => {
    let m = 100
    const events: Array<EngagementEvent> = []
    const slot = slotAt(events, () => m)
    slot.showing(offer("k"), m)
    slot.away()
    m = 101
    slot.back()
    expect(kinds(events)).toEqual(["offered", "passed-over:left-the-app"])
    slot.showing(offer("k"), m)
    expect(kinds(events)).toEqual([
      "offered",
      "passed-over:left-the-app",
      "offered",
    ])
  })

  it("an offer that comes and goes unseen sends nothing", () => {
    const { events, slot } = harness(true)
    slot.showing(offer("f"), 0)
    slot.showing(null, 0)
    expect(events).toEqual([])
  })

  it("an offer held while the app was away is offered once it comes back", () => {
    const { events, slot } = harness(true)
    slot.showing(offer("g"), 0)
    slot.back()
    expect(kinds(events)).toEqual(["offered"])
  })
})

describe("OFS2: an offer is kept as made the first time it is on screen (RD3b)", () => {
  it("keeps the offer each time it is offered, which keepOffer holds once", () => {
    const { kept, slot } = harness()
    slot.showing(offer("m"), 0)
    slot.showing(offer("m"), 0)
    slot.end("moved-on")
    slot.showing(offer("m"), 0)
    expect(kept).toEqual(["m", "m"])
  })

  it("keeps nothing of an offer never seen, and keeps it once it is", () => {
    const { kept, slot } = harness(true)
    slot.showing(offer("n"), 0)
    expect(kept).toEqual([])
    slot.back()
    expect(kept).toEqual(["n"])
  })

  it("keeps a new window's offer as its own, and nothing for Not now", () => {
    const { kept, slot } = harness()
    slot.showing(offer("p"), 0)
    slot.showing(offer("q"), 0)
    slot.notNow(offer("q"))
    slot.showing(null, 0)
    expect(kept).toEqual(["p", "q"])
  })
})

describe("OFS1: watchSlot holds the slot's visit to the page", () => {
  it("goes away and back with the page, and ends the visit as Now closes", () => {
    let state: DocumentVisibilityState = "visible"
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => state,
    })
    const turn = (to: DocumentVisibilityState): void => {
      state = to
      document.dispatchEvent(new Event("visibilitychange"))
    }
    const events: Array<EngagementEvent> = []
    const slot = slotAt(events, () => 7)
    const stop = watchSlot(slot, document)
    slot.showing(offer("w"), 7)
    turn("hidden")
    turn("visible")
    stop()
    // Stopped: the page's turns reach the slot no more, so coming back
    // offers nothing.
    turn("hidden")
    turn("visible")
    // As every test of the page should: the document's own state again.
    Reflect.deleteProperty(document, "visibilityState")
    expect(kinds(events)).toEqual([
      "offered",
      "passed-over:left-the-app",
      "offered",
      "passed-over:moved-on",
    ])
  })
})
