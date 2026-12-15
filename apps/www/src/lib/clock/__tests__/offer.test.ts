/**
 * Practice that fits now (#3933, RD3a): the offer family over a fixture
 * clock. Every case of `OfferReason` and every `NoOffer` is reached here.
 */
import { describe, expect, it } from "vitest"

import type { DayView } from "@/lib/clock/day"
import { KIND_OF } from "@/lib/clock/modes"
import type { NowRead } from "@/lib/clock/now-say"
import { nowOf } from "@/lib/clock/now-say"
import type { World } from "@/lib/clock/observed"
import type { NoOffer, OfferRead } from "@/lib/clock/offer"
import { offerOf } from "@/lib/clock/offer"
import { plan } from "@/lib/clock/plan"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { SensedPlace } from "@/lib/clock/sensors"
import { instantOf } from "@/lib/clock/time"
import type { CheckIn, Happened, Minute, PracticeId } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"
import type { ClockDay } from "@/lib/study-nudge"

import { at, said, world } from "./world"

/** A Wednesday: a 09:00–17:00 shift. */
const WED = 2 + 7 * 4

function read(t: Minute, happened: Partial<Happened> = {}): NowRead {
  const w: World = world(t, happened)
  const day = dayOf(t)
  const view: DayView = {
    day,
    when: "today",
    kept: null,
    shown: plan(day, w.facts, w.policy),
    world: w,
  }
  return nowOf(view, null)
}

const dial = (
  mode: NonNullable<CheckIn["mode"]>,
  from: Minute,
  until?: Minute
): CheckIn =>
  said({
    from,
    kind: KIND_OF[mode],
    via: "dial",
    mode,
    ...(until === undefined ? {} : { until }),
  })

/** Three earlier breaks of 45 minutes: enough for Clock to expect one's length. */
const BREAKS: ReadonlyArray<CheckIn> = [1, 2, 3].map((back) =>
  dial("work/break", at(WED - back, 12), at(WED - back, 12, 45))
)

/** Today's planned hours, as the reminder's day lists them. */
const day = (
  hours: ReadonlyArray<{ h: number; practice: PracticeId; done?: boolean }>
): ClockDay => ({
  planned: hours.map(({ h, practice, done }) => ({
    at: instantOf(at(WED, h)),
    practice,
    done: done ?? false,
  })),
  asleep: [],
})

const offerAt = (
  t: Minute,
  happened: Partial<Happened>,
  d: ClockDay,
  placeNow: SensedPlace | null = null,
  aside: ReadonlySet<string> = new Set()
): OfferRead => offerOf(read(t, happened), d, t, placeNow, CLOCK_POLICY, aside)

const why = (r: OfferRead): NoOffer | null => (r.k === "none" ? r.why : null)

describe("OF1: practice today's plan holds for now, with nothing said over it", () => {
  // Wednesday's plan: TOPIK from 19:00, Interview from 20:00, an hour each.
  const none_ = day([])

  it("offers the plan's practice for the rest of its run, as Now guesses it", () => {
    expect(offerAt(at(WED, 19, 10), {}, none_)).toEqual({
      k: "offer",
      offer: {
        id: `planned-hour:topik:${String(at(WED, 19))}:${String(at(WED, 20))}`,
        practice: "topik",
        window: { from: at(WED, 19), until: at(WED, 20) },
        because: { k: "planned-hour" },
      },
    })
    const next = offerAt(at(WED, 20, 10), {}, none_)
    expect(next.k === "offer" && next.offer.practice).toBe("interview")
  })

  it("is the same offer on every minute of the run", () => {
    const a = offerAt(at(WED, 19, 5), {}, none_)
    const b = offerAt(at(WED, 19, 40), {}, none_)
    expect(
      a.k === "offer" && b.k === "offer" && a.offer.id === b.offer.id
    ).toBe(true)
  })

  it("stops once less is left than the practice takes", () => {
    // TOPIK takes five: at 19:56 four are left. An interview takes fifteen.
    expect(why(offerAt(at(WED, 19, 55), {}, none_))).toBeNull()
    expect(why(offerAt(at(WED, 19, 56), {}, none_))).toBe("too-short")
    expect(why(offerAt(at(WED, 20, 45), {}, none_))).toBeNull()
    expect(why(offerAt(at(WED, 20, 46), {}, none_))).toBe("too-short")
  })

  it("says no practice is planned for now before and after the plan's hours", () => {
    expect(why(offerAt(at(WED, 18), {}, none_))).toBe("no-hour-now")
    expect(why(offerAt(at(WED, 21, 10), {}, none_))).toBe("no-hour-now")
  })

  it("offers nothing for a practice done today, or an hour skipped", () => {
    const done = {
      recorded: [
        {
          practice: "topik" as const,
          from: at(WED, 7),
          minutes: 20,
          reached: "finished" as const,
        },
      ],
    }
    expect(why(offerAt(at(WED, 19, 10), done, none_))).toBe("no-hour-now")
    const skipped = {
      skips: [{ hour: at(WED, 19), practice: "topik" as const, why: "out" }],
    }
    expect(why(offerAt(at(WED, 19, 10), skipped, none_))).toBe("no-hour-now")
  })

  it("offers the plan's practice past a report gone quiet, as Now proposes it", () => {
    // A break said at 18:00, expected for 45 minutes: quiet since 18:45.
    const quiet = { checkIns: [...BREAKS, dial("work/break", at(WED, 18))] }
    const topik = day([{ h: 19, practice: "topik" }])
    const r = offerAt(at(WED, 19, 10), quiet, topik)
    expect(r.k === "offer" && r.offer.practice).toBe("topik")
    expect(r.k === "offer" && r.offer.window).toEqual({
      from: at(WED, 19),
      until: at(WED, 20),
    })
    // One offer for the run, whatever the minute.
    const later = offerAt(at(WED, 19, 30), quiet, topik)
    expect(r.k === "offer" && later.k === "offer" && r.offer.id).toBe(
      later.k === "offer" ? later.offer.id : null
    )
    // Done today, by the reminder's day: nothing waits.
    const done = day([{ h: 19, practice: "topik", done: true }])
    expect(why(offerAt(at(WED, 19, 10), quiet, done))).toBe("no-hour-now")
  })

  it("offers nothing while something else is under way", () => {
    const tv = dial("home/leisure", at(WED, 19))
    expect(why(offerAt(at(WED, 19, 10), { checkIns: [tv] }, none_))).toBe(
      "under-way"
    )
  })

  it("offers nothing in the car: the car sensed is never parked or safe", () => {
    expect(why(offerAt(at(WED, 19, 10), {}, none_, "car"))).toBe("in-the-car")
  })

  it("offers nothing while driving is said", () => {
    const drive = dial("car", at(WED, 19))
    expect(why(offerAt(at(WED, 19, 10), { checkIns: [drive] }, none_))).toBe(
      "driving"
    )
  })

  it("waits out a drive with no end said until something else is reported", () => {
    // Said at 18:00, expected for half an hour, and nothing said since.
    const drive = dial("car", at(WED, 18))
    expect(why(offerAt(at(WED, 19, 10), { checkIns: [drive] }, none_))).toBe(
      "drive-unended"
    )
    // Something else reported as it happens: the drive is behind it.
    const tv = dial("home/leisure", at(WED, 18, 40))
    expect(
      why(offerAt(at(WED, 19, 10), { checkIns: [drive, tv] }, none_))
    ).toBe("under-way")
  })
})

describe("OF2: a stop said with an end Clock expects", () => {
  const later = day([
    { h: 7, practice: "interview" },
    { h: 18, practice: "topik" },
  ])
  const lunch = dial("work/break", at(WED, 12))
  const happened = { checkIns: [...BREAKS, lunch] }

  it("offers today's next practice for the stop, until its expected end", () => {
    const r = offerAt(at(WED, 12, 10), happened, later)
    expect(r.k).toBe("offer")
    if (r.k !== "offer") return
    expect(r.offer.because).toEqual({ k: "reported-stop", task: "work/break" })
    expect(r.offer.window).toEqual({
      from: at(WED, 12),
      until: at(WED, 12, 45),
    })
    // The hour to come before the hour gone by.
    expect(r.offer.practice).toBe("topik")
  })

  it("offers a practice that fits the time left, and none once nothing does", () => {
    const morning = day([{ h: 7, practice: "interview" }])
    // An interview takes fifteen: at 12:25 twenty are left, at 12:35 ten.
    const early = offerAt(at(WED, 12, 25), happened, morning)
    expect(early.k === "offer" && early.offer.practice).toBe("interview")
    expect(why(offerAt(at(WED, 12, 35), happened, morning))).toBe("too-short")
    // TOPIK takes five, so it still fits at 12:35.
    const both = day([
      { h: 7, practice: "interview" },
      { h: 8, practice: "topik" },
    ])
    const late = offerAt(at(WED, 12, 35), happened, both)
    expect(late.k === "offer" && late.offer.practice).toBe("topik")
  })

  it("is offered with the car sensed: a stop said is what says the car has stopped", () => {
    expect(offerAt(at(WED, 12, 10), happened, later, "car").k).toBe("offer")
  })

  it("offers nothing for a stop with no end Clock expects", () => {
    expect(why(offerAt(at(WED, 12, 10), { checkIns: [lunch] }, later))).toBe(
      "no-expected-end"
    )
  })

  it("offers nothing planned is done, and nothing with nothing planned", () => {
    const done = day([{ h: 18, practice: "topik", done: true }])
    expect(why(offerAt(at(WED, 12, 10), happened, done))).toBe(
      "nothing-planned"
    )
    expect(why(offerAt(at(WED, 12, 10), happened, day([])))).toBe(
      "nothing-planned"
    )
  })

  it("a practice planned twice is one candidate", () => {
    const twice = day([
      { h: 7, practice: "topik" },
      { h: 18, practice: "topik" },
    ])
    const r = offerAt(at(WED, 12, 10), happened, twice)
    expect(r.k === "offer" && r.offer.practice).toBe("topik")
  })
})

describe("OF3: Not now sets one offer aside, never its successor", () => {
  const evening = day([])

  it("an offer set aside is not offered again", () => {
    const r = offerAt(at(WED, 19, 10), {}, evening)
    if (r.k !== "offer") throw new Error("expected an offer")
    const aside = new Set([r.offer.id])
    expect(why(offerAt(at(WED, 19, 20), {}, evening, null, aside))).toBe(
      "set-aside"
    )
  })

  it("a stop whose window moves is a new offer, not the old one rewritten", () => {
    const stopDay = day([{ h: 18, practice: "topik" }])
    const lunch = dial("work/break", at(WED, 12))
    const moved = dial("work/break", at(WED, 12, 5))
    const first = offerAt(
      at(WED, 12, 10),
      {
        checkIns: [...BREAKS, lunch],
      },
      stopDay
    )
    if (first.k !== "offer") throw new Error("expected an offer")
    const aside = new Set([first.offer.id])
    const second = offerAt(
      at(WED, 12, 10),
      { checkIns: [...BREAKS, moved] },
      stopDay,
      null,
      aside
    )
    expect(second.k).toBe("offer")
    expect(second.k === "offer" && second.offer.id).not.toBe(first.offer.id)
  })
})
