/**
 * A long render command says where it is (#2793): each step of how many, a
 * line at least every heartbeat, nothing on stdout, nothing after a refusal,
 * and nothing at all when asked to be quiet. On a clock that stands in for
 * the minutes a scene takes.
 */
import { HEARTBEAT_MS, manualClock } from "@some-ui/core-utils"
import { expect, it, vi } from "vitest"

import { commandProgress, sayingWhere } from "@video-render/command-progress"

function listening(): {
  readonly ports: Parameters<typeof sayingWhere>[3]
  readonly lines: Array<{ at: number; line: string }>
  readonly advance: (ms: number) => void
} {
  const { clock, advance } = manualClock()
  const lines: Array<{ at: number; line: string }> = []
  return {
    lines,
    advance,
    ports: {
      clock,
      write: (line) => void lines.push({ at: clock.now(), line }),
    },
  }
}

it("says each step from wherever it is taken, with no silent stretch, and nothing on stdout", async () => {
  const { ports, lines, advance } = listening()
  const stdout = vi.spyOn(process.stdout, "write")
  await sayingWhere(
    "record:call",
    { quiet: false },
    async () => {
      for (const index of [1, 2]) {
        commandProgress().step({ name: "scene", of: { index, total: 2 } })
        advance(200_000)
        await Promise.resolve()
      }
    },
    ports
  )
  expect(stdout).not.toHaveBeenCalled()
  stdout.mockRestore()
  const gaps = lines.slice(1).map((l, i) => l.at - (lines[i]?.at ?? 0))
  expect(Math.max(...gaps)).toBeLessThanOrEqual(HEARTBEAT_MS)
  expect(lines[0]?.line).toBe(
    "[record:call] scene 1 of 2: started, 0:00 so far"
  )
  expect(lines.at(-1)?.line).toBe("[record:call] done in 6:40")
})

it("says nothing more once it is refused, and nothing after it ends", async () => {
  const { ports, lines, advance } = listening()
  await expect(
    sayingWhere(
      "render",
      { quiet: false },
      () => {
        commandProgress().step({ name: "scene" })
        return Promise.reject(new Error("no"))
      },
      ports
    )
  ).rejects.toThrow("no")
  advance(HEARTBEAT_MS * 4)
  commandProgress().step({ name: "later" })
  expect(lines.map((l) => l.line)).toEqual([
    "[render] scene: started, 0:00 so far",
  ])
})

it("says nothing when asked to be quiet, and gives what was made", async () => {
  const { ports, lines, advance } = listening()
  const made = await sayingWhere(
    "render",
    { quiet: true },
    () => {
      commandProgress().step({ name: "scene" })
      advance(HEARTBEAT_MS * 2)
      return Promise.resolve("video.mp4")
    },
    ports
  )
  expect([made, lines]).toEqual(["video.mp4", []])
})
