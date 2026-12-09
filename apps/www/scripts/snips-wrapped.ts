/**
 * CAP1 (#3792): fails a capture whose pictures show a theme colour a
 * renderer wrapped, instead of letting the bundle publish them. Snips
 * Capture runs it over the APK's pictures and its walks, right after the
 * emulator photographs them.
 *
 *   tsx scripts/snips-wrapped.ts <dir>...
 *
 * Every PNG under each directory is read (`decodePng`) and searched for the
 * colour each theme token outside sRGB becomes when wrapped
 * (`wrappedColoursOf`, `wrappedIn`). A finding is an error and exits 1. A
 * picture this can't read is named as a warning: it is not vouched for, and
 * not failed for a format the check doesn't know.
 */
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { themeSources } from "@some-ui/styles/theme/sources"

import { decodePng, wrappedColoursOf, wrappedIn } from "@/lib/snips/wrapped"

const dirs = process.argv.slice(2)
if (dirs.length === 0)
  throw new Error("usage: tsx scripts/snips-wrapped.ts <dir>...")

/** Every PNG under `dir`, a missing directory holding none. */
function pngsUnder(dir: string): Array<string> {
  let names: Array<string>
  try {
    names = readdirSync(dir)
  } catch {
    // Ignored: a part this run didn't make (a walk that failed) has no
    // pictures to check; the job that makes it says so itself.
    return []
  }
  return names.flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return pngsUnder(path)
    return name.endsWith(".png") ? [path] : []
  })
}

const sources = themeSources()
const colours = wrappedColoursOf([
  sources.base,
  ...Object.values(sources.themes),
])
const files = dirs.flatMap(pngsUnder)
let failed = 0
let unread = 0
for (const file of files) {
  const picture = decodePng(readFileSync(file))
  if (picture === null) {
    unread++
    process.stdout.write(
      `::warning title=Wrapped colours::${file} could not be read, so it is not checked\n`
    )
    continue
  }
  const found = wrappedIn(picture, colours)
  if (found.length === 0) continue
  failed++
  const what = found
    .map(
      (f) => `rgb(${f.colour.join(",")}) over ${(f.share * 100).toFixed(1)}%`
    )
    .join("; ")
  process.stdout.write(
    `::error title=Wrapped colours::${file} shows theme colours a renderer wrapped instead of clamping (${what})\n`
  )
}
process.stdout.write(
  `[snips-wrapped] ${String(files.length)} pictures, ${String(colours.length)} wrapped colours sought: ${String(failed)} with findings, ${String(unread)} unread\n`
)
if (failed > 0) process.exitCode = 1
