import { listenerCurve, LISTENER_POLICY } from "@video-render/listeners"
import type { Moment } from "@video-render/listeners"
import { describe, expect, it } from "vitest"

const at = (t0: number, kind: Moment["kind"] = "mash"): Moment => ({
  kind,
  t0,
  t1: t0 + 1.5,
  conf: 0.8,
})

describe("the listener model (C2511)", () => {
  it("never rises: no regain, no comeback, a sudden raise wins no one back", () => {
    const ms = [at(2), at(10, "surge"), at(30, "monotone"), at(31, "surge")]
    const c = listenerCurve(ms, 120).perSecond
    expect(c.every((r, i) => i === 0 || r <= (c[i - 1] ?? 1))).toBe(true)
    expect(c[60]).toBeLessThan(1)
  })

  it("reads a confidence outside 0 to 1 as its nearest bound, and none as nothing", () => {
    const fatigue = listenerCurve([], 10).perSecond.at(-1)
    expect(listenerCurve([{ ...at(2), conf: -1 }], 10).perSecond.at(-1)).toBe(
      fatigue
    )
    expect(
      listenerCurve([{ ...at(2), conf: Number.NaN }], 10).perSecond.at(-1)
    ).toBe(fatigue)
    const unsure = Array.from({ length: 15 }, (_, i) => ({ ...at(i), conf: 0 }))
    expect(listenerCurve([...unsure, at(16)], 20).perSecond).toEqual(
      listenerCurve([at(16)], 20).perSecond
    )
    expect(listenerCurve([{ ...at(2), conf: 5 }], 10).perSecond).toEqual(
      listenerCurve([{ ...at(2), conf: 1 }], 10).perSecond
    )
  })

  it("reads an infinite confidence as 1", () => {
    expect(
      listenerCurve([{ ...at(2), conf: Number.POSITIVE_INFINITY }], 10)
        .perSecond
    ).toEqual(listenerCurve([{ ...at(2), conf: 1 }], 10).perSecond)
  })

  it("skips a moment whose time isn't a number, and keeps the ones after it", () => {
    const later = at(30)
    const clean = listenerCurve([later], 60).perSecond
    for (const bad of [
      { ...at(5), t0: Number.NaN },
      { ...at(5), t1: Number.NaN },
      { ...at(5), t1: Number.POSITIVE_INFINITY },
    ])
      expect(listenerCurve([bad, later], 60).perSecond).toEqual(clean)
  })

  it("gives one value per second boundary, and one for no time at all", () => {
    expect(listenerCurve([], 0).perSecond).toEqual([1])
    expect(listenerCurve([], 3).perSecond).toHaveLength(4)
    expect(listenerCurve([], Number.NaN).perSecond).toEqual([1])
  })

  it("costs a transcriber's slip nothing, and a slip the speaker caused as a mash", () => {
    const slip: Moment = { kind: "misheard", t0: 5, t1: 6.5, conf: 0.8 }
    const fatigue = listenerCurve([], 10).perSecond.at(-1)
    expect(listenerCurve([slip], 10).perSecond.at(-1)).toBe(fatigue)
    expect(
      listenerCurve([{ ...slip, enunciation: true }], 10).perSecond.at(-1)
    ).toBe(listenerCurve([{ ...slip, kind: "mash" }], 10).perSecond.at(-1))
  })

  it("loses more the larger the scale", () => {
    const ms = [at(2), at(5), at(8, "hesitate")]
    const lo =
      listenerCurve(ms, 20, { ...LISTENER_POLICY, scale: 1 }).perSecond.at(
        -1
      ) ?? 0
    const hi =
      listenerCurve(ms, 20, { ...LISTENER_POLICY, scale: 3 }).perSecond.at(
        -1
      ) ?? 0
    expect(hi).toBeLessThan(lo)
  })
})
