import { spawnSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { PORTFOLIO_STORIES, storyStill } from "@/landing/stories"
import { expect, it } from "vitest"

it("exports identified frames at their original indices despite missing or ambiguous beats", () => {
  const temp = mkdtempSync(join(tmpdir(), "portfolio-story-assets-"))
  try {
    const walks = join(temp, "walks")
    const out = join(temp, "assets")
    const essay = PORTFOLIO_STORIES.find(
      (story) => story.id === "essay-did-not-render"
    )
    const server = PORTFOLIO_STORIES.find(
      (story) => story.id === "file-host-says-no"
    )
    if (essay === undefined || server === undefined)
      throw new Error("Missing scenario catalog entries")
    const capture = (
      walk: string,
      entries: ReadonlyArray<readonly [string, number, string | null]>
    ): void => {
      const folder = join(walks, walk)
      mkdirSync(join(folder, "snips"), { recursive: true })
      const snips = entries.map(([label, id, contents]) => {
        const file = `snips/${String(id)}.png`
        if (contents !== null) writeFileSync(join(folder, file), contents)
        return { label, file }
      })
      writeFileSync(
        join(folder, "walk.json"),
        JSON.stringify({ app: walk, snips })
      )
    }

    capture(essay.walk, [
      [essay.beats[0][0], 1, "ambiguous one"],
      [essay.beats[0][0], 2, "ambiguous two"],
      [essay.beats[1][0], 3, null],
      [essay.beats[2][0], 4, "essay final"],
    ])
    capture(server.walk, [
      [server.beats[0][0], 1, ""],
      [server.beats[2][0], 2, "server final"],
    ])

    const result = spawnSync(
      process.execPath,
      ["--import", "tsx", "scripts/portfolio-story-assets.ts", walks, out],
      { cwd: resolve(import.meta.dirname, "../../.."), encoding: "utf8" }
    )
    expect(result.status, result.error?.message ?? result.stderr).toBe(0)
    expect(result.stderr).toContain("expected one frame, found 2")
    expect(result.stderr).toContain("expected one frame, found 0")
    expect(result.stderr.match(/missing or empty frame/g)).toHaveLength(2)
    for (const [story, contents] of [
      [essay, "essay final"],
      [server, "server final"],
    ] as const) {
      expect(existsSync(join(out, storyStill(story, 0)))).toBe(false)
      expect(existsSync(join(out, storyStill(story, 1)))).toBe(false)
      expect(readFileSync(join(out, storyStill(story, 2)), "utf8")).toBe(
        contents
      )
    }
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})
