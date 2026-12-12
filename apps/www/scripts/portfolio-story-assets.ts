/** Publish only real, identified frames from the sample-data walk artifacts. */
import { copyFileSync, mkdirSync, readFileSync, statSync } from "node:fs"
import { dirname, resolve } from "node:path"

import { PORTFOLIO_STORIES, storyStill } from "@/landing/stories"

type Walk = {
  app: string
  snips: ReadonlyArray<{ label: string; file: string }>
}

function readWalk(root: string, name: string): Walk {
  const data: unknown = JSON.parse(
    readFileSync(resolve(root, name, "walk.json"), "utf8")
  )
  if (
    typeof data !== "object" ||
    data === null ||
    !("app" in data) ||
    data.app !== name ||
    !("snips" in data) ||
    !Array.isArray(data.snips) ||
    !data.snips.every(
      (step: unknown): step is Walk["snips"][number] =>
        typeof step === "object" &&
        step !== null &&
        "label" in step &&
        "file" in step &&
        typeof step.label === "string" &&
        typeof step.file === "string" &&
        /^snips\/\d+\.png$/.test(step.file)
    )
  ) {
    throw new Error(`Invalid captured walk: ${name}`)
  }
  return { app: name, snips: data.snips }
}

const walks = process.argv.at(2)
const out = process.argv.at(3)
if (walks === undefined || out === undefined)
  throw new Error("Usage: portfolio-story-assets.ts <walks> <asset-output>")

// Resolve every beat before copying any. A drifted label must not silently
// replace a different frame or upload a partial artifact as the new complete one.
const copies = PORTFOLIO_STORIES.flatMap((story) => {
  const walk = readWalk(walks, story.walk)
  return story.beats.map(([label], index) => {
    const matches = walk.snips.filter((step) => step.label === label)
    const match = matches.at(0)
    if (matches.length !== 1 || match === undefined)
      throw new Error(`Expected one captured frame for ${story.id}: ${label}`)
    const source = resolve(walks, story.walk, match.file)
    const stat = statSync(source)
    if (!stat.isFile() || stat.size === 0)
      throw new Error(`Empty frame: ${source}`)
    return { source, dest: resolve(out, storyStill(story, index)) }
  })
})
for (const { source, dest } of copies) {
  mkdirSync(dirname(dest), { recursive: true })
  copyFileSync(source, dest)
}
