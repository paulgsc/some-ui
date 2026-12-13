/**
 * The car sensed from its Bluetooth's connections (#3907, C2240): stretches
 * from each connect to its disconnect, over every ordering of connect,
 * disconnect, the app opening and the app being put away, and the read that
 * turns what the phone queued into events.
 */
import { describe, expect, it } from "vitest"

import type { CarRead } from "@/lib/car-link"
import { eventsOf } from "@/lib/clock/sensed-car"
import type { EdgeEvent, EdgeSensing } from "@/lib/clock/sensed-edges"
import {
  connectedNow,
  edgeSpans,
  edgesFrom,
  KEEP_EVERY,
  stepEdges,
} from "@/lib/clock/sensed-edges"
import { minuteOf } from "@/lib/clock/time"
import type { Span } from "@/lib/clock/types"

import { orderings } from "./world"

function run(
  events: ReadonlyArray<EdgeEvent>,
  from: EdgeSensing = edgesFrom(null)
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

describe("SC1: a stretch in the car runs from a connect to its disconnect", () => {
  /**
   * The phone as it is: the car connects and disconnects when it does, and
   * queues each edge; the app, when open, hears each edge as it comes, and
   * reads the queue and whether it is connected when it opens. Put away, it
   * settles. Opened once more at the end, it reads what was left.
   */
  type Happening = "connect" | "disconnect" | "open" | "close"
  const ALL: ReadonlyArray<Happening> = [
    "connect",
    "disconnect",
    "open",
    "close",
  ]
  const valid = (order: ReadonlyArray<Happening>): boolean =>
    order.indexOf("connect") < order.indexOf("disconnect") &&
    order.indexOf("open") < order.indexOf("close")

  function live(order: ReadonlyArray<Happening>): Array<Span> {
    const at = (h: Happening): number => 600 + 20 * order.indexOf(h)
    let queue: Array<EdgeEvent> = []
    let since: number | null = null
    let open = false
    const events: Array<EdgeEvent> = []
    const read = (now: number): void => {
      events.push(...queue, seen(now, since))
      queue = []
    }
    for (const h of order) {
      const t = at(h)
      if (h === "connect" || h === "disconnect") {
        since = h === "connect" ? t : null
        queue.push(h === "connect" ? on(t) : off(t))
        if (open) read(t)
      } else if (h === "open") {
        open = true
        read(t)
      } else {
        open = false
        events.push(settle(t))
      }
    }
    read(700)
    return held(run(events).kept)
  }

  const valids = orderings(ALL).filter(valid)

  it("covers each of the six orderings", () => {
    expect(valids).toHaveLength(6)
  })

  for (const order of valids)
    it(`keeps exactly the drive: ${order.join(", ")}`, () => {
      const at = (h: Happening): number => 600 + 20 * order.indexOf(h)
      expect(live(order)).toEqual([
        { from: at("connect"), until: at("disconnect") },
      ])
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
  it("an edge read again after a failed drain changes nothing", () => {
    const once = run([on(600), off(640), seen(650, null)])
    const twice = run([
      on(600),
      off(640),
      seen(650, null),
      on(600),
      off(640),
      seen(660, null),
    ])
    expect(held(twice.kept)).toEqual(held(once.kept))
    expect(twice.s.open).toBeNull()
  })

  it("a connect after a missed disconnect ends the stretch where it was last known", () => {
    const { kept, s } = run([on(600), seen(620, 600), on(700), seen(710, 700)])
    expect(held(kept)).toEqual([{ from: 600, until: 620 }])
    expect(s.open).toEqual({ from: 700, until: 710 })
  })

  it("not connected on opening ends the stretch where it was last known", () => {
    const { kept, s } = run([on(600), seen(630, 600), seen(900, null)])
    expect(held(kept)).toEqual([{ from: 600, until: 630 }])
    expect(connectedNow(s)).toBe(false)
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
})

describe("SC3: kept across page loads", () => {
  it("goes on from the stretch kept last while still connected", () => {
    const first = run([on(600), seen(610, 600), settle(640)])
    expect(first.kept).toEqual([{ from: 600, until: 640 }])
    const next = run(
      [seen(700, 600), off(730)],
      edgesFrom({ from: 600, until: 640 })
    )
    expect(held([...first.kept, ...next.kept])).toEqual([
      { from: 600, until: 730 },
    ])
  })

  it("a stretch kept closed is not kept again, nor carried on, when the phone is not connected", () => {
    const { kept, s } = run(
      [seen(900, null)],
      edgesFrom({ from: 600, until: 640 })
    )
    expect(kept).toEqual([])
    expect(s.open).toBeNull()
  })

  it("a new drive after one kept closed starts its own stretch", () => {
    const { kept } = run(
      [on(700), off(740), seen(750, null)],
      edgesFrom({ from: 600, until: 640 })
    )
    expect(held(kept)).toEqual([{ from: 700, until: 740 }])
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

  it("draws the open stretch to now while connected, and only what was known once not", () => {
    const connected = run([on(600), seen(610, 600)]).s
    expect(edgeSpans([], connected, 650)).toEqual([{ from: 600, until: 650 }])
    const last = edgesFrom({ from: 600, until: 640 })
    expect(edgeSpans([{ from: 600, until: 640 }], last, 900)).toEqual([
      { from: 600, until: 640 },
    ])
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
