import { describe, expect, it } from "vitest"

import type { Dial, DialEvent } from "@/lib/clock/dial"
import {
  AT_PLACES,
  defaultStart,
  earliest,
  keptSpan,
  offers,
  settled,
  step,
} from "@/lib/clock/dial"
import type { Kept } from "@/lib/clock/dial-kept"
import {
  keptSince,
  lastEnd,
  mayTake,
  meets,
  startAfter,
} from "@/lib/clock/dial-kept"
import { fold } from "@/lib/clock/fold"
import type { Mode, Task } from "@/lib/clock/modes"
import {
  around,
  hueOf,
  isRoutine,
  isTask,
  KIND_OF,
  parentOf,
  placeOf,
  RING_MAX,
  ringOf,
  routineOf,
  taskOfPath,
} from "@/lib/clock/modes"
import type { ClockRecord, ModeBody } from "@/lib/clock/record"
import { isClockRecord } from "@/lib/clock/record"
import { ribbonOrder } from "@/lib/clock/ribbon"
import type { CheckIn } from "@/lib/clock/types"
import { DAY } from "@/lib/clock/types"

import { at, orderings, said, world } from "./world"

const AT = "2026-12-07T09:00:00.000Z"

/** Every ring of the tree: the places, then each node's. */
function rings(): ReadonlyArray<ReadonlyArray<Mode>> {
  const out: Array<ReadonlyArray<Mode>> = [ringOf(null)]
  const walk = (ring: ReadonlyArray<Mode>): void => {
    for (const m of ring) {
      const under = ringOf(m)
      if (under.length > 0) {
        out.push(under)
        walk(under)
      }
    }
  }
  walk(ringOf(null))
  return out
}

describe("MD1: the mode tree", () => {
  it("holds rings of at most twelve, neighbours differing in hue, wrapping", () => {
    for (const ring of rings()) {
      expect(ring.length).toBeLessThanOrEqual(RING_MAX)
      ring.forEach((m, i) => {
        const after = ring[(i + 1) % ring.length]
        if (after !== m)
          expect(hueOf(after), `${m} → ${after}`).not.toBe(hueOf(m))
      })
    }
  })

  it("turns clockwise to the usual next, the last back to the first, either way", () => {
    const home = ringOf("home")
    expect(around(home, "home/wind-down", 1)).toBe("home/sleep")
    expect(around(home, "home/sleep", 1)).toBe("home/wake")
    expect(around(home, "home/wake", -1)).toBe("home/sleep")
    expect(around(home, "home/wake", -2)).toBe("home/wind-down")
  })

  it("knows each task's place and parent, and the places by name", () => {
    expect(placeOf("home/study/topik")).toBe("home")
    expect(parentOf("home/study/topik")).toBe("home/study")
    expect(parentOf("car")).toBeNull()
    expect(isTask("car")).toBe(true)
    expect(isTask("home/study")).toBe(false)
    expect(isTask("home/nap")).toBe(false)
  })
})

const mode = (body: Record<string, unknown>): unknown => ({
  id: "m",
  kind: "mode",
  day: 0,
  recordedAt: AT,
  body: { from: 600, via: "dial", recordedAt: 600, seq: 0, ...body },
})

describe("MD2: a mode record reads back by its shape, never by today's tree", () => {
  it.each([
    ["open", { path: "car" }],
    ["closed", { path: "car", until: 660 }],
    ["a task the tree no longer has", { path: "home/nap" }],
    ["home sensed", { path: "home", via: "link", until: 660 }],
  ])("keeps %s", (_, body) => {
    expect(isClockRecord(mode(body))).toBe(true)
  })

  it.each([
    ["an end before its start", { path: "car", until: 600 }],
    ["an empty path", { path: "" }],
    ["a path longer than home keeps", { path: "x".repeat(65) }],
    ["another way of saying", { path: "car", via: "tap" }],
    ["home sensed without an end", { path: "home", via: "link" }],
    ["home sensed somewhere else", { path: "car", via: "link", until: 660 }],
  ])("refuses %s", (_, body) => {
    expect(isClockRecord(mode(body))).toBe(false)
  })
})

const rec = (id: string, body: ModeBody, recordedAt = AT): ClockRecord => ({
  id,
  kind: "mode",
  day: 0,
  recordedAt,
  body,
})

describe("MD3: the fold reads a task dialled as a check-in", () => {
  it("as the task's kind and practice, open or closed", () => {
    const { happened } = fold([
      rec("a", {
        path: "home/study/topik",
        from: 600,
        via: "dial",
        recordedAt: 600,
        seq: 0,
      }),
      rec("b", {
        path: "home/sleep",
        from: 0,
        until: 420,
        via: "dial",
        recordedAt: 600,
        seq: 1,
      }),
      rec("c", {
        path: "home/nap",
        from: 700,
        via: "dial",
        recordedAt: 700,
        seq: 2,
      }),
    ])
    expect(happened.checkIns).toEqual([
      {
        from: 600,
        kind: "practice",
        practice: "topik",
        via: "dial",
        recordedAt: 600,
        seq: 0,
        mode: "home/study/topik",
      },
      {
        from: 0,
        until: 420,
        kind: "sleep",
        via: "dial",
        recordedAt: 600,
        seq: 1,
        // A record kept before sleep grew its steps reads as the step it meant (C2184).
        mode: "home/sleep/asleep",
      },
      { from: 700, kind: "other", via: "dial", recordedAt: 700, seq: 2 },
    ])
  })

  it("home sensed: the newest record of a stretch's start holds its end, and is never a check-in", () => {
    const link = (id: string, until: number, recordedAt: string): ClockRecord =>
      rec(
        id,
        {
          path: "home",
          from: 600,
          until,
          via: "link",
          recordedAt: until,
          seq: 0,
        },
        recordedAt
      )
    const { happened } = fold([
      link("x", 700, "2026-12-07T09:00:00.000Z"),
      link("y", 760, "2026-12-07T10:00:00.000Z"),
    ])
    expect(happened.sensed.home).toEqual([{ from: 600, until: 760 }])
    expect(happened.checkIns).toEqual([])
  })
})

const NOW = at(1, 21, 7)

describe("MD4: the dial's chain, and the window's three cases (C2137)", () => {
  it("drills place → mode → task, and the hub at a task's face goes back up", () => {
    let d: Dial = AT_PLACES
    d = step(d, { type: "hub", defaultStart: NOW })
    expect(d).toEqual({ at: "ring", under: "home", marked: "home/wake" })
    d = step(d, { type: "turn", mode: "home/study" })
    d = step(d, { type: "hub", defaultStart: NOW })
    d = step(d, { type: "turn", mode: "home/study/rust-rounds" })
    d = step(d, { type: "hub", defaultStart: at(1, 20) })
    expect(d).toEqual({
      at: "time",
      task: "home/study/rust-rounds",
      window: { case: "open", hand: at(1, 20) },
    })
    d = step(d, { type: "hub", defaultStart: NOW })
    expect(d).toEqual({
      at: "ring",
      under: "home/study",
      marked: "home/study/rust-rounds",
    })
  })

  it("refuses a task away from home while home is sensed now (C2133)", () => {
    expect(
      step(AT_PLACES, {
        type: "task",
        task: "car",
        defaultStart: NOW,
        placeNow: "home",
      })
    ).toBe(AT_PLACES)
    const onCar: Dial = { at: "ring", under: null, marked: "car" }
    expect(
      step(onCar, { type: "hub", defaultStart: NOW, placeNow: "home" })
    ).toBe(onCar)
    expect(
      step(AT_PLACES, {
        type: "task",
        task: "home/sleep/asleep",
        defaultStart: NOW,
        placeNow: "home",
      }).at
    ).toBe("time")
    expect(step(onCar, { type: "hub", defaultStart: NOW }).at).toBe("time")
  })

  it("turns only to a mode on the ring shown", () => {
    expect(step(AT_PLACES, { type: "turn", mode: "home/sleep" })).toBe(
      AT_PLACES
    )
  })

  it("settles on a quarter hour, or on now when nearer, never past the bounds", () => {
    expect(settled(at(1, 20, 8), NOW)).toBe(at(1, 20, 15))
    expect(settled(at(1, 21, 5), NOW)).toBe(NOW)
    expect(settled(at(-3, 0), NOW)).toBe(earliest(NOW))
    expect(earliest(NOW)).toBe(at(0, 0))
    expect(defaultStart(null, NOW)).toBe(at(1, 20))
    expect(defaultStart(at(1, 19, 40), NOW)).toBe(at(1, 19, 45))
    // Never inside the window it follows, and never past now.
    expect(defaultStart(at(1, 20, 20), NOW)).toBe(at(1, 20, 30))
    expect(defaultStart(at(1, 20, 15), NOW)).toBe(at(1, 20, 15))
    expect(defaultStart(NOW, NOW)).toBe(NOW)
  })

  const face: Dial = {
    at: "time",
    task: "home/sleep/asleep",
    window: { case: "open", hand: at(1, 20) },
  }
  const moves: ReadonlyArray<DialEvent> = [
    { type: "drag", minutes: -95, now: NOW },
    { type: "drag", minutes: 3 * DAY, now: NOW },
    { type: "drag", minutes: -3 * DAY, now: NOW },
    { type: "settle", now: NOW },
    { type: "pinStart" },
    { type: "pinEnd" },
    { type: "clear", defaultStart: at(1, 20) },
  ]

  it("holds from < until, from ≥ yesterday's start and until ≤ now over every ordering of moves, pins and Clear", () => {
    for (const order of orderings(moves)) {
      let d: Dial = face
      for (const e of order) {
        d = step(d, e)
        if (d.at !== "time") throw new Error("left the face")
        const w = d.window
        const span = keptSpan(w)
        const marks =
          w.case === "closed"
            ? [w.start, w.end]
            : w.case === "pinned"
              ? [w.start, w.hand]
              : [w.hand]
        for (const m of marks) {
          expect(m).toBeGreaterThanOrEqual(earliest(NOW))
          expect(m).toBeLessThanOrEqual(NOW)
        }
        if (span?.until !== undefined)
          expect(span.from).toBeLessThan(span.until)
      }
    }
  })

  it("keeps an open window as still going, a closed one with its end, and nothing while a pin waits", () => {
    expect(keptSpan({ case: "open", hand: 5 })).toEqual({ from: 5 })
    expect(keptSpan({ case: "pinned", start: 5, hand: 9 })).toBeNull()
    expect(keptSpan({ case: "closed", start: 5, end: 9 })).toEqual({
      from: 5,
      until: 9,
    })
  })

  it("pins the end before the start the right way round, and never a window of no length", () => {
    let d: Dial = step(face, { type: "pinStart" })
    expect(offers(d.at === "time" ? d.window : face.window)).toEqual(["clear"])
    expect(step(d, { type: "pinEnd" })).toBe(d)
    d = step(d, { type: "drag", minutes: -60, now: NOW })
    d = step(d, { type: "pinEnd" })
    expect(d.at === "time" && d.window).toEqual({
      case: "closed",
      start: at(1, 19),
      end: at(1, 20),
    })
  })
})

const kept = (
  from: number,
  until: number,
  src: "said" | "practice" = "said"
): Kept => ({
  from,
  until,
  held:
    src === "said"
      ? { src, checkIn: said({ from, until, kind: "rest" }) }
      : {
          src,
          recorded: {
            from,
            minutes: until - from,
            practice: "topik",
            reached: "exercised",
          },
        },
})

describe("MD5: a new window and what is kept (C2137)", () => {
  const blocks = [kept(60, 120), kept(120, 150), kept(200, 260, "practice")]

  it.each([
    ["before everything", 0, 300, 0],
    ["inside one", 70, 300, 150],
    ["spanning two that touch", 60, 300, 150],
    ["in a gap", 160, 300, 160],
    ["inside the last", 210, 300, 260],
    ["with no room after", 210, 260, null],
    ["after everything", 270, 300, 270],
  ])("starts after: %s", (_, from, until, want) => {
    expect(startAfter(blocks, from, until)).toBe(want)
  })

  it("names what a window meets, and never offers to take an app's own record", () => {
    expect(meets(blocks, 100, 210).map((k) => k.from)).toEqual([60, 120, 200])
    expect(blocks.map(mayTake)).toEqual([true, true, false])
  })

  it("starts a new window where a said one really ended, not at its five-minute step", () => {
    const c = said({ from: at(1, 18), until: at(1, 19, 2), kind: "rest" })
    const w = world(at(1, 20), { checkIns: [c] })
    expect(lastEnd(keptSince(w, at(1, 0)))).toBe(at(1, 19, 2))
    expect(lastEnd([])).toBeNull()
  })

  it("reads what was kept since yesterday as stretches", () => {
    const c = said({ from: at(1, 18), until: at(1, 19), kind: "rest" })
    const w = world(at(1, 20), { checkIns: [c] })
    const out = keptSince(w, at(1, 0))
    expect(out.map(({ from, until }) => ({ from, until }))).toEqual([
      { from: at(1, 18), until: at(1, 19) },
    ])
  })
})

describe("MD6: the ribbon (C2136)", () => {
  it("puts practice first, then the rest by how often dialled lately, ties in the tree's order", () => {
    const now = at(30, 12)
    const dialled = (mode: Task, from: number): CheckIn =>
      said({ from, kind: KIND_OF[mode], mode, via: "dial" })
    const order = ribbonOrder(
      [
        dialled("out/errand", now - 60),
        dialled("out/errand", now - 120),
        dialled("car", now - 180),
        dialled("home/clean", now - 40 * DAY),
      ],
      now
    )
    expect(order.slice(0, 5)).toEqual([
      "home/study/topik",
      "home/study/rust-rounds",
      "home/study/interview",
      "out/errand",
      "car",
    ])
  })
})

describe("MD7: routines are steps in order, and paths the tree grew under still read (C2184)", () => {
  it("holds getting up and getting ready for bed as routines of their steps", () => {
    expect(isRoutine("home/wake")).toBe(true)
    expect(ringOf("home/wake")).toEqual([
      "home/wake/in-bed",
      "home/wake/wash",
      "home/wake/dress",
    ])
    expect(routineOf("home/sleep/prepare/teeth")).toBe("home/sleep/prepare")
    expect(routineOf("home/sleep/asleep")).toBeNull()
    expect(isRoutine("home/sleep")).toBe(false)
  })

  it("reads a record kept as getting up or sleep as the step it meant, and nothing else", () => {
    expect(taskOfPath("home/wake")).toBe("home/wake/in-bed")
    expect(taskOfPath("home/sleep")).toBe("home/sleep/asleep")
    expect(taskOfPath("home/study/topik")).toBe("home/study/topik")
    expect(taskOfPath("home/study")).toBeNull()
    expect(taskOfPath("home/nap")).toBeNull()
  })
})
