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
  POSES,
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

  it.each([1, 2, 3, 7, 42])(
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
    "trembles only while mostly hidden, seed %s",
    (seed) => {
      const words = said(1_000, [...quiet(10), ...loud(15), ...quiet(10)])
      const end = (words.at(-1)?.endMs ?? 0) + 3_000
      for (let t = 0; t < end; t += 10) {
        const e = exposureAt(words, seed, t)
        if (e.tremor !== 0)
          expect(
            exposureScheduleOf(words, seed).tremors.some(
              (b) => b.atMs <= t && t < b.atMs + b.ms
            )
          ).toBe(true)
      }
      for (const b of exposureScheduleOf(words, seed).tremors)
        expect(exposureAt(words, seed, b.atMs).ghost).toBeGreaterThan(
          P.tremorFrom
        )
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

  it("lands only on poses of the union, each with its reach", () => {
    const { changes } = exposureScheduleOf(
      said(1_000, [...loud(20), ...quiet(40)]),
      5
    )
    for (const c of changes) expect(POSES).toContain(c.pose)
    for (const pose of POSES) expect(POSE_REACH[pose]).toBeGreaterThanOrEqual(0)
  })

  it("steps without changing the state it is given", () => {
    const draws = [0.5, 0.5, 0.5, 0.5]
    const draw = (): number => draws.shift() ?? 0.5
    const s = exposureStart(0, draw)
    const frozen = JSON.stringify(s)
    step(s, { tMs: 50, level: 1, inTurn: true }, draw)
    expect(JSON.stringify(s)).toBe(frozen)
  })
})
