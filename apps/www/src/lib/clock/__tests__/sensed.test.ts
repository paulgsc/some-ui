/**
 * @vitest-environment jsdom
 *
 * Home sensed from its answers (C2133): stretches, when one is kept, and the
 * runtime that keeps them as Clock records.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { fold } from "@/lib/clock/fold"
import { clockRecords } from "@/lib/clock/records"
import type { Sensing, SensingEvent } from "@/lib/clock/sensed"
import {
  HOME_NOW,
  homeAt,
  SENSED_GAP,
  sensedSpans,
  sensingFrom,
  stepSensed,
} from "@/lib/clock/sensed"
import { startSensingHome } from "@/lib/clock/sensed-home"
import { noteAnswer } from "@/lib/home-link/answered"

import { orderings } from "./world"

const FRESH = sensingFrom(null)

function run(
  events: ReadonlyArray<SensingEvent>,
  from: Sensing = FRESH
): { s: Sensing; kept: Array<{ from: number; until: number }> } {
  const kept: Array<{ from: number; until: number }> = []
  let s = from
  for (const e of events) {
    const out = stepSensed(s, e)
    s = out.sensing
    if (out.keep !== null) kept.push(out.keep)
  }
  return { s, kept }
}

const answered = (at: number): SensingEvent => ({ type: "answered", at })
const SETTLE: SensingEvent = { type: "settle" }

describe("SH1: a stretch at home runs from its first answer to its last", () => {
  it("answers within the gap are one stretch, kept once on settling", () => {
    const { s, kept } = run([
      answered(600),
      answered(610),
      answered(625),
      SETTLE,
      SETTLE,
    ])
    expect(s.stretch).toEqual({ from: 600, until: 625 })
    expect(kept).toEqual([{ from: 600, until: 625 }])
  })

  it("a silence past the gap keeps the stretch and starts another", () => {
    const { s, kept } = run([
      answered(600),
      answered(615),
      answered(615 + SENSED_GAP + 1),
    ])
    expect(kept).toEqual([{ from: 600, until: 615 }])
    expect(s.stretch).toEqual({ from: 636, until: 636 })
  })

  it("a lone answer is no stretch to keep, and an old answer changes nothing", () => {
    expect(run([answered(600), SETTLE]).kept).toEqual([])
    expect(
      run([answered(600), answered(610), answered(605)]).s.stretch
    ).toEqual({ from: 600, until: 610 })
  })

  it("putting the page away keeps it again only once its end moved twenty minutes", () => {
    const { kept } = run([
      answered(590),
      answered(600),
      SETTLE,
      answered(610),
      SETTLE,
      answered(620),
      SETTLE,
    ])
    expect(kept).toEqual([
      { from: 590, until: 600 },
      { from: 590, until: 620 },
    ])
  })

  it("goes on from the stretch kept last, and keeps it whole when it ends", () => {
    const { kept } = run(
      [answered(710), SETTLE, answered(800)],
      sensingFrom({ from: 600, until: 700 })
    )
    expect(kept).toEqual([{ from: 600, until: 710 }])
  })

  it("is home now only on an answer this page heard, within two minutes", () => {
    const { s } = run([answered(600), answered(610)])
    expect(homeAt(s, 610 + HOME_NOW)).toBe(true)
    expect(homeAt(s, 611 + HOME_NOW)).toBe(false)
    expect(homeAt(s, 609)).toBe(true)
    expect(homeAt(sensingFrom({ from: 600, until: 610 }), 611)).toBe(false)
    expect(homeAt(FRESH, 600)).toBe(false)
    expect(sensedSpans([{ from: 600, until: 605 }], s)).toEqual([
      { from: 600, until: 610 },
    ])
  })

  it("never keeps a stretch of no length or twice the same end, over every ordering", () => {
    for (const order of orderings([
      answered(600),
      answered(610),
      answered(700),
      SETTLE,
      SETTLE,
    ])) {
      const { kept } = run(order)
      for (const k of kept) expect(k.until).toBeGreaterThan(k.from)
      expect(
        new Set(kept.map((k) => `${String(k.from)} ${String(k.until)}`)).size
      ).toBe(kept.length)
    }
  })
})

describe("SH2: the runtime keeps each stretch as a Clock record", () => {
  let stop: (() => void) | null = null
  beforeEach(() => {
    localStorage.clear()
  })
  afterEach(() => {
    stop?.()
    stop = null
  })

  it("keeps the stretch when the page is put away, as home sensed", () => {
    stop = startSensingHome()
    const t0 = Date.UTC(2026, 11, 12, 18, 0)
    noteAnswer(t0)
    noteAnswer(t0 + 10 * 60_000)
    Object.defineProperty(document, "visibilityState", {
      value: "hidden",
      configurable: true,
    })
    document.dispatchEvent(new Event("visibilitychange"))
    Object.defineProperty(document, "visibilityState", {
      value: "visible",
      configurable: true,
    })
    const sensed = fold(clockRecords()).happened.sensed.home
    expect(sensed).toHaveLength(1)
    expect((sensed[0]?.until ?? 0) - (sensed[0]?.from ?? 0)).toBe(10)
    expect(fold(clockRecords()).happened.checkIns).toEqual([])
  })
})
