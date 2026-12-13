/**
 * The car sensed from its Bluetooth's connections (#3907, C2240): stretches
 * from each connect to its disconnect, over every ordering of connect,
 * disconnect, the app opening and the app being put away (and coming back)
 * or killed, with a keep that fails and an edge the phone missed; and the
 * family's reading of where the owner is now.
 *
 * The phone here follows `CarEdges` and `CarLinkPlugin.read` (held by
 * `CarEdgesTest`): it holds every ended stretch until the app lets it go; a
 * connect while one is open drops the open one; a disconnect with none open
 * ends nothing; and a read asks the audio profiles whether it is connected,
 * which come up `LAG` after a connect, dropping an open stretch they deny
 * past `GRACE` and opening one they confirm the phone didn't hear. An edge is
 * missed only while the app is force-stopped, so never with a page alive.
 */
import { describe, expect, it } from "vitest"

import type { CarRead } from "@/lib/car-link"
import { sensedRecord } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import { isClockRecord } from "@/lib/clock/record"
import { sensingFrom } from "@/lib/clock/sensed"
import { minutesOf } from "@/lib/clock/sensed-car"
import { placeAt, sensedNow } from "@/lib/clock/sensed-places"
import type { StretchSensing } from "@/lib/clock/sensed-stretches"
import {
  connectedNow,
  drainThrough,
  KEEP_EVERY,
  keptTo,
  readStretches,
  settleStretch,
  STRETCHES_START,
  stretchSpans,
} from "@/lib/clock/sensed-stretches"
import { allSensed, elsewhere, sensedElsewhere } from "@/lib/clock/sensors"
import type { Span } from "@/lib/clock/types"

import { orderings } from "./world"

/** The newest record of each `from` holds. */
const held = (kept: ReadonlyArray<Span>): Array<Span> =>
  [...new Map(kept.map((k) => [k.from, k])).values()].sort(
    (a, b) => a.from - b.from
  )

const LAG = 1
const GRACE = 2

type Phone = {
  open: number | null
  ended: Array<Span>
  /** Whether the device is connected, and since when: what its profiles answer `LAG` on. */
  connected: number | null
}

/** `CarLinkPlugin.read`, in minutes: what it holds after its look at `now`. */
function look(phone: Phone, now: number): StretchRead {
  const up = phone.connected !== null && now - phone.connected >= LAG
  if (up && phone.open === null) phone.open = now
  if (!up && phone.open !== null && now - phone.open > GRACE) phone.open = null
  return { ended: [...phone.ended], open: phone.open }
}
type StretchRead = { ended: Array<Span>; open: number | null }

type Happening = "connect" | "disconnect" | "open" | "close"
type How = {
  readonly close: "away" | "kill" | "back"
  /** The first keep fails (the record full, or unwritable). */
  readonly failFirst?: boolean
  /** The app was force-stopped: edges with no page alive are missed. */
  readonly stopped?: boolean
}

function live(order: ReadonlyArray<Happening>, how: How): Array<Span> {
  const at = (h: Happening): number => 600 + 20 * order.indexOf(h)
  const phone: Phone = { open: null, ended: [], connected: null }
  const records: Array<Span> = []
  let fails = how.failFirst === true ? 1 : 0
  const keep = (span: Span): boolean => {
    if (fails > 0) {
      fails -= 1
      return false
    }
    records.push(span)
    return true
  }
  let page: StretchSensing | null = null
  const read = (now: number): void => {
    if (page === null) return
    const got = look(phone, now)
    const out = readStretches(page, got)
    page = out.sensing
    const kept = out.keep.map(keep).every(Boolean)
    const through = drainThrough(got.ended)
    if (kept && through !== null)
      phone.ended = phone.ended.filter((e) => e.until > through)
  }
  for (const h of order) {
    const t = at(h)
    const missed = how.stopped === true && page === null
    if (h === "connect") {
      phone.connected = t
      if (!missed) phone.open = t
      read(t)
    } else if (h === "disconnect") {
      phone.connected = null
      if (!missed && phone.open !== null) {
        phone.ended.push({ from: phone.open, until: t })
        phone.open = null
      } else if (!missed) phone.open = null
      read(t)
    } else if (h === "open") {
      page = STRETCHES_START
      read(t)
    } else {
      if (how.close !== "kill" && page !== null) {
        const owed = settleStretch(page, t)
        if (owed !== null && keep(owed)) page = keptTo(page, owed.until)
      }
      if (how.close !== "back") page = null
    }
  }
  page ??= STRETCHES_START
  read(700)
  read(705)
  return records
}

const ALL: ReadonlyArray<Happening> = ["connect", "disconnect", "open", "close"]
const VALID = orderings(ALL).filter(
  (o) =>
    o.indexOf("connect") < o.indexOf("disconnect") &&
    o.indexOf("open") < o.indexOf("close")
)
const CLOSES = ["away", "kill", "back"] as const

describe("SC1: a stretch in the car runs from a connect to its disconnect", () => {
  it("covers each of the six orderings", () => {
    expect(VALID).toHaveLength(6)
  })

  for (const close of CLOSES)
    for (const failFirst of [false, true])
      for (const order of VALID)
        it(`keeps exactly the drive (${close}${failFirst ? ", first keep fails" : ""}): ${order.join(", ")}`, () => {
          const at = (h: Happening): number => 600 + 20 * order.indexOf(h)
          const records = live(order, { close, failFirst })
          expect(held(records)).toEqual([
            { from: at("connect"), until: at("disconnect") },
          ])
          // Never kept twice to the same end.
          expect(new Set(records.map((k) => `${k.from}-${k.until}`)).size).toBe(
            records.length
          )
        })

  for (const order of VALID)
    it(`with edges missed while force-stopped, never claims the car outside the drive: ${order.join(", ")}`, () => {
      const at = (h: Happening): number => 600 + 20 * order.indexOf(h)
      const kept = held(live(order, { close: "kill", stopped: true }))
      // With a page alive across the whole drive nothing is missed.
      if (
        order.indexOf("open") < order.indexOf("connect") &&
        order.indexOf("disconnect") < order.indexOf("close")
      )
        expect(kept).toEqual([{ from: at("connect"), until: at("disconnect") }])
      for (const k of kept) {
        expect(k.from).toBeGreaterThanOrEqual(at("connect"))
        expect(k.until).toBeLessThanOrEqual(at("disconnect"))
        expect(k.until).toBeGreaterThan(k.from)
      }
    })
})

describe("SC2: what the phone holds, read", () => {
  it("keeps each ended stretch, and none under a minute", () => {
    const out = readStretches(STRETCHES_START, {
      ended: [
        { from: 600, until: 600 },
        { from: 610, until: 650 },
      ],
      open: null,
    })
    expect(out.keep).toEqual([{ from: 610, until: 650 }])
  })

  it("lets the phone go of what was read only through the last one's end", () => {
    expect(drainThrough([])).toBeNull()
    expect(drainThrough([{ until: 5 }, { until: 9 }, { until: 7 }])).toBe(9)
  })

  it("a new stretch under way starts its keeping afresh", () => {
    const first = keptTo({ open: 600, keptUntil: null }, 640)
    expect(readStretches(first, { ended: [], open: 600 }).sensing).toBe(first)
    expect(readStretches(first, { ended: [], open: 700 }).sensing).toEqual({
      open: 700,
      keptUntil: null,
    })
  })

  it("putting the page away keeps it again only once its end moved the policy's minutes", () => {
    const s = keptTo({ open: 600, keptUntil: null }, 620)
    expect(settleStretch({ open: 600, keptUntil: null }, 620)).toEqual({
      from: 600,
      until: 620,
    })
    expect(settleStretch(s, 620 + KEEP_EVERY - 1)).toBeNull()
    expect(settleStretch(s, 620 + KEEP_EVERY)).toEqual({
      from: 600,
      until: 620 + KEEP_EVERY,
    })
    expect(settleStretch({ open: 600, keptUntil: null }, 600)).toBeNull()
    expect(settleStretch(STRETCHES_START, 600)).toBeNull()
  })

  it("draws the stretch under way to now, and nothing more once it ended", () => {
    expect(stretchSpans([], { open: 600, keptUntil: null }, 650)).toEqual([
      { from: 600, until: 650 },
    ])
    expect(
      stretchSpans([{ from: 600, until: 640 }], STRETCHES_START, 900)
    ).toEqual([{ from: 600, until: 640 }])
    expect(connectedNow({ open: 600, keptUntil: null })).toBe(true)
    expect(connectedNow(STRETCHES_START)).toBe(false)
  })

  it("reads the phone's epoch times as minutes", () => {
    const t = (h: number, m: number): number =>
      new Date(2026, 11, 13, h, m).getTime()
    const read: CarRead = {
      ended: [{ from: t(9, 0), until: t(9, 30) }],
      open: t(10, 0),
    }
    const { ended, open } = minutesOf(read)
    const [first] = ended
    expect(first.until - first.from).toBe(30)
    expect(open === null ? null : open - first.from).toBe(60)
  })
})

describe("the sensed places together", () => {
  const inCar = { open: 600, keptUntil: null }
  const homeAnswered = { ...sensingFrom(null), heard: 615 }

  it("the car wins over home when both are sensed (C2241)", () => {
    expect(placeAt({ home: homeAnswered, car: inCar }, 615)).toBe("car")
    expect(placeAt({ home: homeAnswered, car: STRETCHES_START }, 615)).toBe(
      "home"
    )
    expect(
      placeAt({ home: sensingFrom(null), car: STRETCHES_START }, 615)
    ).toBeNull()
  })

  it("a task at another place than the one sensed is elsewhere", () => {
    expect(elsewhere("home/leisure", "car")).toBe(true)
    expect(elsewhere("car", "car")).toBe(false)
    expect(elsewhere("car", "home")).toBe(true)
    expect(elsewhere("car", null)).toBe(false)
  })

  it("warns of a stretch elsewhere only over the part of the window its own place doesn't cover", () => {
    const home = { place: "home" as const, from: 540, until: 600 }
    const car = { place: "car" as const, from: 595, until: 630 }
    // A car window 09:30–10:30 over home 09:00–10:00 and the car 09:55–10:30:
    // 09:30–09:55 was home alone.
    expect(sensedElsewhere([home, car], "car", 570, 630)).toEqual(home)
    // Only the five minutes both were sensed: no warning.
    expect(sensedElsewhere([home, car], "car", 595, 630)).toBeUndefined()
    expect(sensedElsewhere([home, car], "home", 540, 600)).toBeUndefined()
    expect(sensedElsewhere([home, car], "home/leisure", 540, 630)).toEqual(car)
    expect(sensedElsewhere([], "car", 0, 10)).toBeUndefined()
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
