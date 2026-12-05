/**
 * A word's level in its turn (#3659): read against a synthetic turn that
 * tapers as the owner's do (a median 2.6 dB, up to 11), at two gains, with
 * hiss under it.
 */
import { wordLevels } from "@video-render/word-levels"
import { describe, expect, it } from "vitest"

const RATE = 48_000

/** A take of words 300 ms long, 60 ms apart, each said `dbs[i]` under the first, `gain` overall. */
function trailing(dbs: ReadonlyArray<number>, gain: number): Float32Array {
  const out = new Float32Array(
    Math.round(((dbs.length * 360 + 400) * RATE) / 1000)
  )
  let x = 7
  for (let i = 0; i < out.length; i++) {
    x = (x * 1103515245 + 12345) % 2147483648
    out[i] = ((x / 2147483648) * 2 - 1) * 0.0005
  }
  dbs.forEach((db, k) => {
    const from = Math.round(((200 + k * 360) * RATE) / 1000)
    const amp = 0.3 * gain * 10 ** (-db / 20)
    for (let i = 0; i < Math.round((300 * RATE) / 1000); i++) {
      const t = i / RATE
      out[from + i] =
        (out[from + i] ?? 0) +
        amp *
          (Math.sin(2 * Math.PI * 150 * t) +
            0.5 * Math.sin(2 * Math.PI * 300 * t))
    }
  })
  return out
}

const WORDS = (n: number): ReadonlyArray<{ startMs: number; endMs: number }> =>
  Array.from({ length: n }, (_, k) => ({
    startMs: 200 + k * 360,
    endMs: 500 + k * 360,
  }))

describe("a word's level (#3659)", () => {
  const drops = [0, 0, 0, 0, 0, 0, 1, 2.6, 4, 6, 8, 11]

  it.each([1, 0.2])("falls as an answer trails off, at gain %s", (gain) => {
    const levels = wordLevels(trailing(drops, gain), RATE, WORDS(drops.length))
    expect(levels).toHaveLength(drops.length)
    levels
      .slice(6)
      .forEach((l, k) => expect(l).toBeLessThan(levels[5 + k] ?? 1))
    expect(levels[0]).toBeGreaterThan(0.9)
    expect(levels.at(-1)).toBeLessThan(0.4)
    levels.forEach((l) => expect(l >= 0 && l <= 1).toBe(true))
  })

  it("reads the same take the same at any gain", () => {
    const loud = wordLevels(trailing(drops, 1), RATE, WORDS(drops.length))
    const soft = wordLevels(trailing(drops, 0.2), RATE, WORDS(drops.length))
    soft.forEach((l, k) => expect(l).toBeCloseTo(loud[k] ?? 0, 1))
  })

  it("lets one short loud word set no turn's loud end alone", () => {
    const words = [
      { startMs: 200, endMs: 260 },
      ...WORDS(drops.length).slice(1),
    ]
    const take = trailing([-8, ...drops.slice(1)], 1)
    const levels = wordLevels(take, RATE, words)
    expect(levels[1]).toBeGreaterThan(0.9)
  })

  it("reads steady words with a syllable's swell as loud", () => {
    const take = trailing(
      Array.from({ length: 12 }, () => 0),
      1
    )
    WORDS(12).forEach((w) => {
      const from = Math.round((w.startMs * RATE) / 1000)
      const n = Math.round(((w.endMs - w.startMs) * RATE) / 1000)
      for (let i = 0; i < n; i++)
        take[from + i] =
          (take[from + i] ?? 0) * Math.sin((Math.PI * i) / n) ** 2
    })
    for (const l of wordLevels(take, RATE, WORDS(12)))
      expect(l).toBeGreaterThan(0.85)
  })

  it("reads a gentle taper of short words between pauses as falling", () => {
    const words = Array.from({ length: 6 }, (_, k) => ({
      startMs: 200 + k * 600,
      endMs: 300 + k * 600,
    }))
    const take = new Float32Array(Math.round((4_000 * RATE) / 1000))
    words.forEach((w, k) => {
      const from = Math.round((w.startMs * RATE) / 1000)
      const amp = 0.3 * 10 ** (-k / 20)
      for (let i = 0; i < Math.round((100 * RATE) / 1000); i++)
        take[from + i] = amp * Math.sin((2 * Math.PI * 150 * i) / RATE)
    })
    const levels = wordLevels(take, RATE, words)
    levels.slice(1).forEach((l, k) => expect(l).toBeLessThan(levels[k] ?? 1))
  })

  it("reads a turn whose last word runs past the take's end", () => {
    const take = trailing([0, 0, 3], 1)
    const end = (take.length * 1000) / RATE
    const levels = wordLevels(take, RATE, [
      ...WORDS(3),
      { startMs: end - 50, endMs: end + 400 },
    ])
    expect(levels[0]).toBeCloseTo(1, 3)
    expect(levels[1]).toBeCloseTo(1, 3)
    expect(levels[2]).toBeLessThan(0.9)
  })

  it("reads a word in silence as 0", () => {
    const silent = new Float32Array(RATE)
    expect(
      wordLevels(trailing(drops, 1), RATE, [{ startMs: 5_000, endMs: 5_200 }])
    ).toEqual([0])
    expect(wordLevels(silent, RATE, [{ startMs: 100, endMs: 300 }])).toEqual([
      0,
    ])
  })
})
