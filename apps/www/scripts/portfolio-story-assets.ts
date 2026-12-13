import { execFileSync } from "node:child_process"
/** Publish only real, identified frames from the sample-data walk artifacts. */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
} from "node:fs"
import { dirname, resolve } from "node:path"

import {
  PORTFOLIO_STORIES,
  storyRecording,
  storyStill,
} from "@/landing/stories"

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

// Match each still by label, never position. Allow gaps without shifting
// asset names: Pages can keep the written steps and show the missing slots.
const available = PORTFOLIO_STORIES.filter((story) =>
  existsSync(resolve(walks, story.walk, "walk.json"))
)
if (available.length === 0) throw new Error("No portfolio walks captured")
const copies = available.flatMap((story) => {
  const walk = readWalk(walks, story.walk)
  return story.beats.flatMap(([label], index) => {
    const matches = walk.snips.filter((step) => step.label === label)
    const match = matches.at(0)
    if (matches.length !== 1 || match === undefined) {
      process.stderr.write(
        `Skipping ${story.id} / ${label}: expected one frame, found ${String(matches.length)}.\n`
      )
      return []
    }
    const source = resolve(walks, story.walk, match.file)
    const stat = statSync(source, { throwIfNoEntry: false })
    if (stat === undefined || !stat.isFile() || stat.size === 0) {
      process.stderr.write(
        `Skipping ${story.id} / ${label}: missing or empty frame ${match.file}.\n`
      )
      return []
    }
    return [{ source, dest: resolve(out, storyStill(story, index)) }]
  })
})
for (const { source, dest } of copies) {
  mkdirSync(dirname(dest), { recursive: true })
  copyFileSync(source, dest)
}

// Clip times are real elapsed capture times, not the synthetic still holds.
// Each Jobs story takes only the part of the recording that belongs to it.
function recordedTime(
  raw: unknown
): raw is { label: string; startMs: number; endMs: number } {
  return (
    typeof raw === "object" &&
    raw !== null &&
    "label" in raw &&
    typeof raw.label === "string" &&
    "startMs" in raw &&
    typeof raw.startMs === "number" &&
    Number.isFinite(raw.startMs) &&
    "endMs" in raw &&
    typeof raw.endMs === "number" &&
    Number.isFinite(raw.endMs)
  )
}
for (const story of available) {
  const folder = resolve(walks, story.walk)
  const source = ["screen.mp4", "screen.webm"]
    .map((file) => resolve(folder, file))
    .find((file) => existsSync(file))
  const timings = resolve(folder, "screen-timing.json")
  if (source === undefined || !existsSync(timings)) continue
  const raw: unknown = JSON.parse(readFileSync(timings, "utf8"))
  if (!Array.isArray(raw) || !raw.every(recordedTime))
    throw new Error(`Invalid screen timing for ${story.id}`)
  const first = story.beats.at(0)?.[0]
  const last = story.beats.at(-1)?.[0]
  const a = raw.find((step) => step.label === first)
  const b = raw.find((step) => step.label === last)
  if (a === undefined || b === undefined || b.endMs <= a.startMs) {
    process.stderr.write(
      `Skipping recording for ${story.id}: its timing does not cover the story.\n`
    )
    continue
  }
  const start = Math.max(0, a.startMs / 1000 - 0.4)
  const length = b.endMs / 1000 - start + 1.1
  const speed = Math.min(1, 18 / length)
  const dest = resolve(out, storyRecording(story))
  mkdirSync(dirname(dest), { recursive: true })
  execFileSync("ffmpeg", [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-ss",
    String(start),
    "-t",
    String(length),
    "-i",
    source,
    "-map",
    "0:v:0",
    "-an",
    "-vf",
    `setpts=${String(speed)}*PTS,fps=24`,
    "-c:v",
    "libx264",
    "-crf",
    "24",
    "-threads",
    "2",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    dest,
  ])
}
