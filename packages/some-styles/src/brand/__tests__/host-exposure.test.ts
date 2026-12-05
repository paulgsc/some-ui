/**
 * Hiding behind a cover (#3659): the pose machine's family, by dimension:
 * loudness (a loud stretch, a quiet one, a blip shorter than the debounce,
 * an answer that trails off), the turn's edges (before the first word,
 * after the last), the seed, and the time between ticks.
 */
import { describe, expect, it } from "vitest"

import {
  EXPOSURE_POLICY,
  exposureAt,
  exposureScheduleOf,
  exposureStart,
  POSE_REACH,
  step,
  type HeardWord,
} from "../host-exposure"

const P = EXPOSURE_POLICY

/** Words 300 ms long with 60 ms between, from `fromMs`, at each level. */
const said = (
  fromMs: number,
  levels: ReadonlyArray<number>
): ReadonlyArray<HeardWord> =>
  levels.map((level, i) => ({
    startMs: fromMs + i * 360,
    endMs: fromMs + i * 360 + 300,
    level,
  }))

const loud = (n: number): ReadonlyArray<number> =>
  Array.from({ length: n }, () => 0.9)
const quiet = (n: number): ReadonlyArray<number> =>
  Array.from({ length: n }, () => 0.3)

describe("the pose machine (#3659)", () => {
  it.each([1, 2, 3, 7, 42])(
    "replays the same schedule from the same words and seed %s",
    (seed) => {
      const words = said(1_000, [...loud(20), ...quiet(20)])
      const again = said(1_000, [...loud(20), ...quiet(20)])
      expect(exposureScheduleOf(words, seed)).toEqual(
        exposureScheduleOf(again, seed)
      )
    }
  )

  it.each(Array.from({ length: 200 }, (_, k) => k))(
    "hides before the first word and after the last, seed %s",
    (seed) => {
      const words = said(1_000, loud(20))
      const end = words.at(-1)?.endMs ?? 0
      expect(exposureAt(words, seed, 500).pose).toBe("hide")
      const after = exposureAt(words, seed, end + 3_000)
      expect(after.pose).toBe("hide")
      expect(after.reach).toBe(POSE_REACH.hide)
      expect(after.ghost).toBeGreaterThan(0.99)
    }
  )

  it.each([1, 2, 3, 7, 42])(
    "comes out while loud, and only peeks while quiet, seed %s",
    (seed) => {
      const out = exposureScheduleOf(said(1_000, loud(20)), seed)
      expect(out.changes.some((c) => c.pose === "out")).toBe(true)
      const shy = exposureScheduleOf(said(1_000, quiet(30)), seed)
      expect(shy.changes.some((c) => c.pose === "out")).toBe(false)
      expect(shy.changes.some((c) => c.pose === "peek")).toBe(true)
    }
  )

  it.each([1, 2, 3, 7, 42])(
    "lets a loud blip shorter than the debounce pass, seed %s",
    (seed) => {
      const words: ReadonlyArray<HeardWord> = [
        { startMs: 1_000, endMs: 4_000, level: 0.3 },
        { startMs: 4_000, endMs: 4_100, level: 1 },
        { startMs: 4_100, endMs: 8_000, level: 0.3 },
      ]
      const { changes } = exposureScheduleOf(words, seed)
      expect(changes.some((c) => c.pose === "out")).toBe(false)
    }
  )

  it.each([1, 2, 3, 7, 42])(
    "holds each pose its dwell before the turn ends, seed %s",
    (seed) => {
      const words = said(
        1_000,
        Array.from({ length: 60 }, (_, i) => (i % 6 < 3 ? 0.95 : 0.1))
      )
      const end = (words.at(-1)?.endMs ?? 0) + P.endHideAfterMs
      const { changes } = exposureScheduleOf(words, seed)
      changes.slice(1).forEach((c, k) => {
        const before = changes[k]
        if (before === undefined || c.atMs >= end) return
        expect(c.atMs - before.atMs).toBeGreaterThanOrEqual(
          P.dwellMs[before.pose] * (1 - P.dwellJitter)
        )
      })
    }
  )

  it.each([1, 2, 3, 7, 42])(
    "follows an answer that trails off: out, then back behind its cover, seed %s",
    (seed) => {
      // Loud for its first sentence, then 3% quieter each word.
      const levels = Array.from({ length: 40 }, (_, i) =>
        Math.max(0.05, 1 - Math.max(0, i - 10) * 0.03)
      )
      const words = said(1_000, levels)
      const { changes } = exposureScheduleOf(words, seed)
      const firstOut = changes.findIndex((c) => c.pose === "out")
      expect(firstOut).toBeGreaterThanOrEqual(0)
      expect(
        changes
          .slice(firstOut)
          .some((c) => c.pose === "peek" || c.pose === "hide")
      ).toBe(true)
    }
  )

  it("pops out past its reach and slinks back without overshooting", () => {
    const words = said(1_000, [...loud(20), ...quiet(20)])
    const { changes } = exposureScheduleOf(words, 3)
    const reveal = changes.find((c) => c.pose === "out")
    if (reveal === undefined) throw new Error("never out")
    const reaches = Array.from({ length: 48 }, (_, k) =>
      exposureAt(words, 3, reveal.atMs + k * 10)
    ).map((e) => e.reach)
    expect(Math.max(...reaches)).toBeGreaterThan(1)
    const back = changes.find(
      (c) => c.atMs > reveal.atMs && POSE_REACH[c.pose] < 1
    )
    if (back === undefined) throw new Error("never back")
    const slink = Array.from({ length: 80 }, (_, k) =>
      exposureAt(words, 3, back.atMs + k * 10)
    ).map((e) => e.reach)
    slink.slice(1).forEach((r, k) => expect(r).toBeLessThanOrEqual(slink[k]!))
  })

  it.each([1, 2, 3, 7, 42])(
    "trembles while hidden, before the first word and long after the last, and never while out, seed %s",
    (seed) => {
      const words = said(3_000, loud(30))
      const shakes = (from: number, to: number): boolean => {
        for (let t = from; t < to; t += 10)
          if (exposureAt(words, seed, t).tremor !== 0) return true
        return false
      }
      expect(shakes(0, 2_900)).toBe(true)
      expect(shakes(60_000, 70_000)).toBe(true)
      const { changes } = exposureScheduleOf(words, seed)
      const out = changes.find((c) => c.pose === "out")
      const back = changes.find((c) => out !== undefined && c.atMs > out.atMs)
      if (out === undefined || back === undefined) throw new Error("never out")
      expect(shakes(out.atMs + 1_000, back.atMs)).toBe(false)
    }
  )

  it("drops a change to anything but hiding once the turn is over", () => {
    const draw = (): number => 0.5
    const deciding = {
      ...exposureStart(0, draw),
      pending: { pose: "out" as const, atMs: 1_000 },
    }
    const after = step(deciding, { tMs: 900, level: 1, inTurn: false }, draw)
    expect(after.pending).toBeNull()
    expect(after.pose).toBe("hide")
  })

  it.each([0, 1, 2])(
    "hides after a reveal decided just before the turn ends, seed %s",
    (seed) => {
      const words = said(1_000, [0.9, 0.5, 0.5, 0.9, 0.95])
      expect(exposureAt(words, seed, 60_000).pose).toBe("hide")
    }
  )

  it("glances out of a long peek, and back", () => {
    let glanced = false
    for (let seed = 1; seed <= 20 && !glanced; seed++) {
      const { changes } = exposureScheduleOf(said(1_000, quiet(60)), seed)
      const i = changes.findIndex((c) => c.pose === "glance")
      if (i < 0) continue
      glanced = true
      expect(changes[i - 1]?.pose).toBe("peek")
      expect(changes[i + 1]?.pose).toBe("peek")
    }
    expect(glanced).toBe(true)
  })
})
