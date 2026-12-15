/**
 * @vitest-environment jsdom
 *
 * Walkthrough D (#3933 scenarios 2 and 3; RD3b, #3948), over a fixture
 * clock: the offer as Clock keeps it, each way into TOPIK, and TOPIK's own
 * evidence carrying the way in by id, read back as sittings the way Clock
 * reads them. Opens, ways in and finished practice stay separate counts,
 * tied by id and never by time.
 */
import type { EngagementEvent, Sitting, SittingLeft } from "@some-ui/engagement"
import { checkEvent, PIPELINES, sittingsOf } from "@some-ui/engagement"
import { beforeEach, describe, expect, it } from "vitest"

import { keptOfferId } from "@/lib/clock/keeping"
import type { PracticeOffer } from "@/lib/clock/offer"
import { createOfferSlot } from "@/lib/clock/offer-slot"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import { clockRecords } from "@/lib/clock/records"
import { minuteOf } from "@/lib/clock/time"
import { createPracticeEntry } from "@/lib/practice-entry"

const T0 = Date.parse("2026-12-16T12:00:00.000Z")
const iso = (minutes: number): string =>
  new Date(T0 + minutes * 60_000).toISOString()

/** The fixture day: a break at work from 12:00 with room for TOPIK. */
const OFFER: PracticeOffer = {
  id: "reported-stop:topik:fixture",
  practice: "topik",
  window: {
    from: minuteOf(new Date(T0)),
    until: minuteOf(new Date(T0 + 30 * 60_000)),
  },
  because: { k: "reported-stop", task: "work/break" },
}

type World = {
  readonly sent: Array<EngagementEvent>
  /** The fixture clock, in minutes after 12:00. */
  readonly at: (minutes: number) => void
  readonly entry: ReturnType<typeof createPracticeEntry>
  readonly slot: ReturnType<typeof createOfferSlot>
  /** TOPIK's read-aloud set, from `from` to `until`, left at `place`. */
  readonly practise: (from: number, until: number, place: string) => void
}

function world(): World {
  const sent: Array<EngagementEvent> = []
  let minutes = 0
  const clock = (): Date => new Date(T0 + minutes * 60_000)
  let n = 0
  const entry = createPracticeEntry(
    (e) => sent.push(e),
    () => `entry-${String(++n)}`,
    clock
  )
  // What goes to home is what the sink stamps (lib/app-events).
  const toHome = (e: EngagementEvent): void => {
    sent.push(entry.stamp(e))
  }
  const slot = createOfferSlot({ clock, send: toHome, minute: () => 0 })
  return {
    sent,
    at: (m): void => {
      minutes = m
    },
    entry,
    slot,
    practise: (from, until, place): void => {
      const read = {
        pipeline: "topik",
        affordance: "routine-read-aloud",
        surface: "apk",
      } as const
      toHome({ ...read, kind: "taken", at: iso(from) })
      toHome({
        ...read,
        kind: "left",
        at: iso(until),
        startedAt: iso(from),
        place,
        next: "elsewhere",
      })
    },
  }
}

type Entered = Extract<EngagementEvent, { kind: "entered" }>

const entered = (sent: ReadonlyArray<EngagementEvent>): Array<Entered> =>
  sent.flatMap((e) => (e.kind === "entered" ? [e] : []))

/** The sittings home would serve back, as Clock reads them. */
const sittings = (
  sent: ReadonlyArray<EngagementEvent>
): ReadonlyArray<Sitting> =>
  sittingsOf(
    sent.flatMap((e): Array<SittingLeft> => {
      if (e.kind !== "left") return []
      const { kind: _kind, ...left } = e
      return [left]
    }),
    PIPELINES,
    CLOCK_POLICY.rejoinMinutes * 60_000
  )

/** The sittings that finished: TOPIK's own word for practice completed. */
const finished = (
  sent: ReadonlyArray<EngagementEvent>
): ReadonlyArray<Sitting> =>
  sittings(sent).filter((s) => s.ending === "finished")

beforeEach(() => {
  localStorage.clear()
})

describe("ENT3: walkthrough D, each way into TOPIK tied to its practice by id", () => {
  it("an offer-route open and zero completions: the offer kept, one way in, no practice", () => {
    const w = world()
    w.entry.feed({ k: "began", launch: "warm", mark: null })
    w.entry.feed({ k: "at", path: "/clock" })
    w.slot.showing(OFFER, 0)
    w.at(2)
    w.slot.open(OFFER)
    w.entry.feed({
      k: "mark",
      mark: {
        practice: "topik",
        way: { route: "clock-offer", offer: keptOfferId(OFFER) },
      },
    })
    w.entry.feed({ k: "at", path: "/practice" })
    // Left before any exercise.
    w.at(3)
    w.entry.feed({ k: "at", path: "/clock" })

    // Kept as made, under an id of its own, once on screen.
    expect(keptOfferId(OFFER)).toMatch(/^[0-9a-f-]{36}$/)
    expect(clockRecords()).toEqual([
      expect.objectContaining({
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        kind: "offer",
        body: {
          practice: "topik",
          from: iso(0),
          until: iso(30),
          because: "reported-stop",
        },
      }),
    ])
    expect(entered(w.sent)).toEqual([
      {
        pipeline: "topik",
        affordance: "practice-entry",
        surface: "apk",
        at: iso(2),
        kind: "entered",
        entry: expect.stringMatching(/^entry-/),
        route: "clock-offer",
        launch: "warm",
        offer: keptOfferId(OFFER),
      },
    ])
    // The open is the offer's own taken, on Clock's affordance, unstamped.
    expect(
      w.sent.filter((e) => e.kind === "taken").map((e) => e.affordance)
    ).toEqual(["practice-offer"])
    expect(sittings(w.sent)).toEqual([])
    // Every event is one home takes.
    for (const e of w.sent) expect(checkEvent(e, PIPELINES).ok).toBe(true)
  })

  it("a direct finish is attributed to the direct way in", () => {
    const w = world()
    w.entry.feed({ k: "began", launch: "cold", mark: null })
    w.entry.feed({ k: "at", path: "/foyer" })
    w.at(5)
    w.entry.feed({ k: "at", path: "/practice" })
    w.entry.feed({ k: "at", path: "/sessions/s1" })
    w.practise(6, 20, "summary")

    const [way] = entered(w.sent)
    expect(way).toMatchObject({ route: "direct", launch: "cold" })
    expect(finished(w.sent)).toEqual([
      expect.objectContaining({
        entry: way.entry,
        from: iso(6),
        until: iso(20),
      }),
    ])
  })

  it("a direct path after ignoring the offer stays direct, and the offer stays what it was", () => {
    const w = world()
    w.entry.feed({ k: "began", launch: "cold", mark: null })
    w.entry.feed({ k: "at", path: "/clock" })
    w.slot.showing(OFFER, 0)
    w.at(1)
    w.slot.notNow(OFFER)
    w.slot.showing(null, 1)
    // Later, reached directly and finished, inside the offer's window.
    w.at(10)
    w.entry.feed({ k: "at", path: "/foyer" })
    w.entry.feed({ k: "at", path: "/practice" })
    w.practise(11, 25, "summary")

    const ways = entered(w.sent)
    expect(ways.map((e) => [e.route, e.offer])).toEqual([["direct", undefined]])
    // An ignored offer and a later direct completion stay distinct: the
    // practice names the direct way in, never the offer near it in time.
    expect(finished(w.sent).map((s) => s.entry)).toEqual([ways[0]?.entry])
    expect(
      w.sent.some((e) => e.kind === "passed-over" && e.ending === "put-away")
    ).toBe(true)
    expect(clockRecords().map((r) => r.kind)).toEqual(["offer"])
  })

  it("a cold launch from a Clock link is still Clock's suggestion, launched cold", () => {
    const w = world()
    // Clock's icon started the app; the offer was opened from it.
    w.entry.feed({
      k: "began",
      launch: "cold",
      mark: { practice: null, way: { route: "direct" } },
    })
    w.entry.feed({ k: "at", path: "/clock" })
    w.slot.showing(OFFER, 0)
    w.slot.open(OFFER)
    w.entry.feed({
      k: "mark",
      mark: {
        practice: "topik",
        way: { route: "clock-offer", offer: keptOfferId(OFFER) },
      },
    })
    w.entry.feed({ k: "at", path: "/practice" })
    w.practise(1, 15, "summary")

    expect(entered(w.sent)).toEqual([
      expect.objectContaining({
        route: "clock-offer",
        launch: "cold",
        offer: keptOfferId(OFFER),
      }),
    ])
    expect(finished(w.sent).map((s) => s.entry)).toEqual([
      entered(w.sent)[0]?.entry,
    ])
  })
})
