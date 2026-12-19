/**
 * `motion prove` and `motion promo` say where they are while they render
 * (#2793): run N of M as it begins, and never a silent stretch past the
 * heartbeat, on a clock that stands in for the 332 s and 340 s renders the
 * owner sat through on Nov 8.
 */
import type { ProgressClock } from "@some-ui/core-utils"
import { HEARTBEAT_MS, startProgress } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import { sameBytes } from "@video-motion/same-bytes"

/** A clock that only moves when told, calling back what is due. */
function fakeClock(): { clock: ProgressClock; advance: (ms: number) => void } {
  let now = 0
  let timer: { at: number; then: () => void } | null = null
  return {
    clock: {
      now: () => now,
      after: (ms, then) => {
        const mine = { at: now + ms, then }
        timer = mine
        return (): void => {
          if (timer === mine) timer = null
        }
      },
    },
    advance: (ms): void => {
      const end = now + ms
      while (timer !== null && timer.at <= end) {
        const due = timer
        timer = null
        now = due.at
        due.then()
      }
      now = end
    },
  }
}

describe("sameBytes, as motion prove runs it", () => {
  it("says each run of how many, with no silent stretch, and leaves stdout as it was", async () => {
    const { clock, advance } = fakeClock()
    const lines: Array<{ at: number; line: string }> = []
    const stdout: Array<string> = []
    const progress = startProgress("motion prove", clock, (line) =>
      lines.push({ at: clock.now(), line })
    )
    const took = [332_000, 340_000]
    await sameBytes(
      "video.mp4",
      2,
      {
        sha256: () => Promise.resolve("same"),
        say: (line) => stdout.push(line),
        progress,
        now: clock.now,
      },
      (run) => {
        advance(took[run] ?? 0)
        return Promise.resolve(`run-${String(run)}.mp4`)
      }
    )
    progress.finish()

    const gaps = lines.slice(1).map((l, i) => l.at - (lines[i]?.at ?? 0))
    expect(Math.max(...gaps)).toBeLessThanOrEqual(HEARTBEAT_MS)
    expect(lines[0]?.line).toBe(
      "[motion prove] video.mp4 run 1 of 2: started, 0:00 so far"
    )
    expect(
      lines.some(
        (l) =>
          l.line.includes("run 2 of 2") &&
          l.line.includes("an estimate from the run before")
      )
    ).toBe(true)
    expect(lines.at(-1)?.line).toBe("[motion prove] done in 11:12")
    expect(stdout).toEqual([
      "video.mp4 run 1: same in 332.0 s",
      "video.mp4 run 2: same in 340.0 s",
      "video.mp4: the same bytes 2 times",
    ])
  })

  it("says it is finding the frames that differ before it refuses", async () => {
    const { clock } = fakeClock()
    const lines: Array<string> = []
    const progress = startProgress("motion prove", clock, (l) => lines.push(l))
    let n = 0
    await expect(
      sameBytes(
        "x.mkv",
        2,
        {
          sha256: () => Promise.resolve(String(n++)),
          say: () => undefined,
          progress,
          now: clock.now,
        },
        (run) => Promise.resolve(`${String(run)}.mkv`),
        () => Promise.resolve("frames 3 of 9 differ")
      )
    ).rejects.toThrow(
      "x.mkv is not the same bytes every run: frames 3 of 9 differ"
    )
    expect(lines.at(-1)).toContain("x.mkv: finding the frames that differ")
  })
})
