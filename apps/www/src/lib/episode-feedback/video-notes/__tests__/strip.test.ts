/**
 * @vitest-environment node
 *
 * The strip along the timeline: fixed height, bars relative to the fullest,
 * stacked by where each note's tags send it.
 */
import { describe, expect, it } from "vitest"

import type { FileNote } from "@/lib/episode-feedback/video-notes"
import { fullest, strip } from "@/lib/episode-feedback/video-notes"

const note = (atMs: number, tags: FileNote["tags"] = []): FileNote => ({
  id: String(atMs),
  atMs,
  tags,
  take: null,
  writtenAt: "2026-12-03T20:00:00.000Z",
})

describe("the strip", () => {
  it("bins notes over the video's length", () => {
    const bins = strip([note(0), note(9_999), note(50_000)], 100_000, 10)
    expect(bins.map((bin) => bin.count)).toEqual([2, 0, 0, 0, 0, 1, 0, 0, 0, 0])
    expect(bins[0]?.firstAtMs).toBe(0)
    expect(bins[1]?.firstAtMs).toBeNull()
    expect(fullest(bins)).toBe(2)
  })

  it("stacks a bar by kind, a note of two kinds half to each", () => {
    const [bin] = strip(
      [
        note(10, ["unsupported", "textClipped"]),
        note(20, ["pacing"]),
        note(30),
      ],
      1000,
      1
    )
    expect(bin.kinds).toEqual({
      nextFill: 0.5,
      template: 1,
      defect: 0.5,
      untagged: 1,
    })
    expect(bin.count).toBe(3)
  })

  it("puts a note past the end, or on a video of unknown length, last", () => {
    expect(strip([note(200)], 100, 4).map((bin) => bin.count)).toEqual([
      0, 0, 0, 1,
    ])
    expect(strip([note(5)], 0, 4).map((bin) => bin.count)).toEqual([0, 0, 0, 1])
  })

  it("is never zero high, so an empty strip draws nothing", () => {
    expect(fullest(strip([], 1000, 3))).toBe(1)
  })
})
