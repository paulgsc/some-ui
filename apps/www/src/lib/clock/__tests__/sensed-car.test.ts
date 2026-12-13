/**
 * The car sensed from its Bluetooth's connections (#3907, C2240): stretches
 * from each connect to its disconnect, over every ordering of connect,
 * disconnect, the app opening and the app being put away or killed, then a
 * page opened afresh; the phone's queue drained only through what was kept;
 * and the family's reading of where the owner is now.
 */
import { describe, expect, it } from "vitest"

import type { CarRead } from "@/lib/car-link"
import { sensedRecord } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import { isClockRecord } from "@/lib/clock/record"
import { sensingFrom } from "@/lib/clock/sensed"
import { eventsOf } from "@/lib/clock/sensed-car"
import type { EdgeEvent, EdgeSensing } from "@/lib/clock/sensed-edges"
import {
  connectedNow,
  drainThrough,
  EDGES_START,
  edgeSpans,
  KEEP_EVERY,
  stepEdges,
} from "@/lib/clock/sensed-edges"
import { placeAt, sensedNow } from "@/lib/clock/sensed-places"
import { allSensed, elsewhere } from "@/lib/clock/sensors"
import { minuteOf } from "@/lib/clock/time"
import type { Span } from "@/lib/clock/types"

import { orderings } from "./world"

function run(
  events: ReadonlyArray<EdgeEvent>,
  from: EdgeSensing = EDGES_START
): { s: EdgeSensing; kept: Array<Span> } {
  const kept: Array<Span> = []
  let s = from
  for (const e of events) {
    const out = stepEdges(s, e)
    s = out.sensing
    kept.push(...out.keep)
  }
  return { s, kept }
}

/** What Clock reads of the kept records: the newest of each `from` holds. */
const held = (kept: ReadonlyArray<Span>): Array<Span> =>
  [...new Map(kept.map((k) => [k.from, k])).values()].sort(
    (a, b) => a.from - b.from
  )

const on = (at: number): EdgeEvent => ({ type: "on", at })
const off = (at: number): EdgeEvent => ({ type: "off", at })
const seen = (at: number, since: number | null): EdgeEvent => ({
  type: "seen",
  at,
  since,
})
const settle = (at: number): EdgeEvent => ({ type: "settle", at })

/**
 * The phone as it is: the car connects and disconnects when it does, and
 * the receiver queues each edge (unless it missed it). A page, while open,
 * hears each edge as it comes; it reads the queue and whether the device is
 * connected when it opens, and drains through what it kept. Put away, it
 * settles; killed, it is gone with whatever it hadn't kept. A fresh page
 * opens at the end and reads what is left.
 */
type Happening = "connect" | "disconnect" | "open" | "close"
type Phone = {
  queue: Array<{ on: boolean; at: number }>
  connectedSince: number | null
}

function live(
  order: ReadonlyArray<Happening>,
  how: { readonly close: "settle" | "kill"; readonly missOff?: boolean }
): { kept: Array<Span>; last: EdgeSensing } {
  const at = (h: Happening): number => 600 + 20 * order.indexOf(h)
  const phone: Phone = { queue: [], connectedSince: null }
  let page: EdgeSensing | null = null
  const kept: Array<Span> = []
  const step = (e: EdgeEvent): void => {
    if (page === null) return
    const out = stepEdges(page, e)
    page = out.sensing
    kept.push(...out.keep)
  }
  const read = (now: number): void => {
    const edges = [...phone.queue]
    for (const e of edges) step(e.on ? on(e.at) : off(e.at))
    step(seen(now, phone.connectedSince))
    const through = drainThrough(edges)
    if (through !== null)
      phone.queue = phone.queue.filter((e) => e.at > through)
  }
  for (const h of order) {
    const t = at(h)
    if (h === "connect") {
      phone.connectedSince = t
      phone.queue.push({ on: true, at: t })
      if (page !== null) read(t)
    } else if (h === "disconnect") {
      phone.connectedSince = null
      if (how.missOff !== true) phone.queue.push({ on: false, at: t })
      if (page !== null) read(t)
    } else if (h === "open") {
      page = EDGES_START
      read(t)
    } else {
      if (how.close === "settle") step(settle(t))
      page = null
    }
  }
  page = EDGES_START
  read(700)
  return { kept, last: page }
}

const ALL: ReadonlyArray<Happening> = ["connect", "disconnect", "open", "close"]
const VALID = orderings(ALL).filter(
  (o) =>
    o.indexOf("connect") < o.indexOf("disconnect") &&
    o.indexOf("open") < o.indexOf("close")
)

describe("SC1: a stretch in the car runs from a connect to its disconnect", () => {
  it("covers each of the six orderings", () => {
    expect(VALID).toHaveLength(6)
  })

  for (const close of ["settle", "kill"] as const)
    for (const order of VALID)
      it(`keeps exactly the drive, the page ${close === "kill" ? "killed" : "put away"}: ${order.join(", ")}`, () => {
        const at = (h: Happening): number => 600 + 20 * order.indexOf(h)
        const { kept, last } = live(order, { close })
        expect(held(kept)).toEqual([
          { from: at("connect"), until: at("disconnect") },
        ])
        // Never kept twice to the same end: no record repeats.
        expect(new Set(kept.map((k) => `${k.from}-${k.until}`)).size).toBe(
          kept.length
        )
        expect(connectedNow(last)).toBe(false)
      })

  it("a connect under a minute long is no stretch", () => {
    expect(run([on(600), off(600), seen(601, null)]).kept).toEqual([])
  })

  it("two drives are two stretches", () => {
    const { kept } = run([
      on(600),
      off(630),
      on(700),
      off(745),
      seen(750, null),
    ])
    expect(held(kept)).toEqual([
      { from: 600, until: 630 },
      { from: 700, until: 745 },
    ])
  })
})

describe("SC2: an edge read twice, missed, or never queued", () => {
  it("edges read again after a failed drain keep nothing more", () => {
    const once = run([on(600), off(640), seen(650, null)])
    const twice = run([
      on(600),
      off(640),
      seen(650, null),
      on(600),
      off(640),
      seen(660, null),
    ])
    expect(twice.kept).toEqual(once.kept)
    expect(twice.s.open).toBeNull()
  })

  for (const order of VALID)
    it(`a disconnect the phone missed ends the stretch where it was last known: ${order.join(", ")}`, () => {
      const at = (h: Happening): number => 600 + 20 * order.indexOf(h)
      const { kept, last } = live(order, { close: "settle", missOff: true })
      // Never past the disconnect, and never a stretch from before the connect.
      for (const k of held(kept)) {
        expect(k.from).toBe(at("connect"))
        expect(k.until).toBeLessThanOrEqual(at("disconnect"))
      }
      expect(connectedNow(last)).toBe(false)
    })

  it("a connect after a missed disconnect ends the stretch where it was last known", () => {
    const { kept, s } = run([on(600), seen(620, 600), on(700), seen(710, 700)])
    expect(held(kept)).toEqual([{ from: 600, until: 620 }])
    expect(s.open).toEqual({ from: 700, until: 710 })
  })

  it("connected with no edge queued (chosen in the car) starts where the phone says", () => {
    const { s } = run([seen(640, 610)])
    expect(s.open).toEqual({ from: 610, until: 640 })
    expect(connectedNow(s)).toBe(true)
  })

  it("never starts a stretch before the one it replaces was last known", () => {
    const { s } = run([on(600), seen(650, 600), seen(660, 620)])
    expect(s.open?.from).toBe(650)
  })

  it("a disconnect read after a put-away carried the stretch past it ends it at the disconnect", () => {
    const { kept } = run([on(600), seen(610, 600), settle(650), off(640)])
    expect(held(kept)).toEqual([{ from: 600, until: 640 }])
  })
})

describe("SC3: what the queue keeps, and what a put-away keeps", () => {
  it("drains through the last disconnect, never past a connect still open", () => {
    expect(drainThrough([])).toBeNull()
    expect(drainThrough([{ on: true, at: 5 }])).toBeNull()
    expect(
      drainThrough([
        { on: true, at: 1 },
        { on: false, at: 3 },
        { on: true, at: 7 },
      ])
    ).toBe(3)
  })

  it("putting the page away keeps it again only once its end moved the policy's minutes", () => {
    const { kept } = run([
      on(600),
      seen(610, 600),
      settle(620),
      settle(620 + KEEP_EVERY - 1),
      settle(620 + KEEP_EVERY),
    ])
    expect(kept).toEqual([
      { from: 600, until: 620 },
      { from: 600, until: 620 + KEEP_EVERY },
    ])
  })

  it("draws the stretch under way to now, and nothing more once it ended", () => {
    const connected = run([on(600), seen(610, 600)]).s
    expect(edgeSpans([], connected, 650)).toEqual([{ from: 600, until: 650 }])
    const ended = run([on(600), off(640)]).s
    expect(edgeSpans([{ from: 600, until: 640 }], ended, 900)).toEqual([
      { from: 600, until: 640 },
    ])
  })
})

describe("the sensed places together", () => {
  const inCar = run([on(600), seen(610, 600)]).s
  const homeAnswered = { ...sensingFrom(null), heard: 615 }

  it("the car wins over home when both are sensed (C2241)", () => {
    expect(placeAt({ home: homeAnswered, car: inCar }, 615)).toBe("car")
    expect(placeAt({ home: homeAnswered, car: EDGES_START }, 615)).toBe("home")
    expect(
      placeAt({ home: sensingFrom(null), car: EDGES_START }, 615)
    ).toBeNull()
  })

  it("a task at another place than the one sensed is elsewhere", () => {
    expect(elsewhere("home/leisure", "car")).toBe(true)
    expect(elsewhere("car", "car")).toBe(false)
    expect(elsewhere("car", "home")).toBe(true)
    expect(elsewhere("car", null)).toBe(false)
  })

  it("each place's stretches, tagged and in order", () => {
    const spans = sensedNow(
      { car: [{ from: 500, until: 540 }], home: [{ from: 400, until: 480 }] },
      { home: sensingFrom(null), car: inCar },
      620
    )
    expect(allSensed(spans)).toEqual([
      { place: "home", from: 400, until: 480 },
      { place: "car", from: 500, until: 540 },
      { place: "car", from: 600, until: 620 },
    ])
  })

  it("a car stretch is kept as a mode record and read back as the car's", () => {
    const stamp = { id: "r1", at: "2026-12-13T10:00:00.000Z", now: 700 }
    const record = sensedRecord(
      "bluetooth",
      { from: 600, until: 640 },
      [],
      stamp
    )
    expect(record.body).toMatchObject({ path: "car", via: "bluetooth" })
    expect(isClockRecord(record)).toBe(true)
    expect(
      isClockRecord({ ...record, body: { ...record.body, path: "home" } })
    ).toBe(false)
    const { sensed } = fold([record]).happened
    expect(sensed.car).toEqual([{ from: 600, until: 640 }])
    expect(sensed.home).toEqual([])
  })
})

describe("the phone's read as events", () => {
  it("edges in time order, then the look", () => {
    const t = (h: number, m: number): number =>
      new Date(2026, 11, 13, h, m).getTime()
    const read: CarRead = {
      edges: [
        { on: false, at: t(9, 30) },
        { on: true, at: t(9, 0) },
      ],
      since: null,
    }
    const minute = (ms: number): number => minuteOf(new Date(ms))
    expect(eventsOf(read, minute(t(10, 0)))).toEqual([
      on(minute(t(9, 0))),
      off(minute(t(9, 30))),
      seen(minute(t(10, 0)), null),
    ])
  })
})
