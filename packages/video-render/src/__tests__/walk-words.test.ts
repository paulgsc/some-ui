import type { WalkFile } from "@video-render/walk"
import type { SaidWord } from "@video-render/walk-words"
import { WALK_WORDS_POLICY, walkInStep } from "@video-render/walk-words"
import { describe, expect, it } from "vitest"

const LABELS = ["Foyer", "Practice", "scroll", "Study"] as const

/** Four screens, two seconds each; every one but the first and the scroll by a tap. */
const WALK: WalkFile = {
  schema: "some-ui.walk/1",
  app: "study",
  version: "abc",
  viewport: { width: 412, height: 732, scale: 3 },
  snips: LABELS.map((label, i) => ({
    file: `snips/0${String(i + 1)}.png`,
    label,
    atMs: i * 2_000,
  })),
  taps: [
    { label: "Practice", atMs: 1_600, x: 1, y: 1 },
    { label: "Study", atMs: 5_600, x: 1, y: 1 },
  ],
  lengthMs: 8_000,
}

const said = (line: string, everyMs = 500): ReadonlyArray<SaidWord> =>
  line.split(" ").map((text, i) => ({
    text,
    startMs: i * everyMs,
    endMs: i * everyMs + 300,
  }))

describe("a walk in step with its line (C2742)", () => {
  it("lands each tap as its name is said, however it is punctuated", () => {
    const line = said("So from the front screen tap Practice, then tap Study.")
    const walk = walkInStep(WALK, line, 9_000)
    expect(walk.taps.map((t) => t.atMs)).toEqual([3_000, 4_500])
    expect(walk.lengthMs).toBe(9_000)
  })

  it("keeps the steps in order and inside the scene, whatever the line says", () => {
    for (const line of [
      "",
      "Practice Study",
      "Study then Practice",
      "nothing it names is here at all",
      "a very late mention of Practice",
    ])
      for (const lengthMs of [1_500, 4_000, 12_000]) {
        const walk = walkInStep(WALK, said(line), lengthMs)
        const at = walk.snips.map((s) => s.atMs)
        expect(at, line).toEqual([...at].sort((a, b) => a - b))
        expect(Math.max(...at), line).toBeLessThanOrEqual(lengthMs)
        expect(Math.min(...at, ...walk.taps.map((t) => t.atMs))).toBe(0)
      }
  })

  it("brings a tap's screen just after it, however late the next name comes", () => {
    const line = said(
      "tap Practice and then for a good long while Study",
      1_000
    )
    const walk = walkInStep(WALK, line, 15_000)
    expect(walk.taps[0]?.atMs).toBe(1_000)
    expect(walk.snips[1]?.atMs).toBe(1_000 + WALK_WORDS_POLICY.leadMs)
  })

  it("gives every screen its moment when the names come late and close", () => {
    const walk = walkInStep(
      WALK,
      said("a b c d e f Practice Study", 600),
      5_000
    )
    const at = walk.snips.map((s) => s.atMs)
    at.slice(1).forEach((ms, i) =>
      expect(ms - (at[i] ?? 0)).toBeGreaterThanOrEqual(
        WALK_WORDS_POLICY.leastMs
      )
    )
    expect(at.at(-1)).toBeLessThanOrEqual(5_000 - WALK_WORDS_POLICY.restMs)
  })

  it("shows a tap that leads out of the part only where the line names it", () => {
    const part = { ...WALK, snips: WALK.snips.slice(0, 3), lengthMs: 6_000 }
    const labels = (line: string): ReadonlyArray<string> =>
      walkInStep(part, said(line), 6_000).taps.map((t) => t.label)
    expect(labels("tap Practice")).toEqual(["Practice"])
    expect(
      labels("tap Practice then scroll and scroll and then tap Study")
    ).toEqual(["Practice", "Study"])
  })

  it("leaves the last screen a moment before the scene ends", () => {
    const walk = walkInStep(WALK, said("tap Practice"), 5_000)
    expect(walk.snips.at(-1)?.atMs).toBe(5_000 - WALK_WORDS_POLICY.restMs)
  })
})
