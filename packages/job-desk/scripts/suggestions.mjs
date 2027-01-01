#!/usr/bin/env node
// usage: pnpm --silent --filter @some-ui/job-desk suggestions --day <today> <dir>
// <dir> holds home's Jobs index as `index.json`, and `outcome/`, the mailbox's
// live `applied-…` files of that folder. Prints which jobs boards suggested to
// look for today (`read`, what `suggested` takes), which I had already
// (`had`), and how many wait for a later run (ROUTINE.md §3).
// Reads this package's own build.
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { parseJobApplication } from "@some-ui/job-desk"
import {
  parseSuggestionsIndex,
  suggestionsFor,
} from "@some-ui/job-desk/routine"

import { requiredIn, runDir } from "./run-dir.mjs"

const [flag, today, dir, ...rest] = process.argv.slice(2)
if (
  flag !== "--day" ||
  !/^\d{4}-\d{2}-\d{2}$/.test(today ?? "") ||
  dir === undefined ||
  rest.length > 0
) {
  throw new Error(
    "usage: pnpm --filter @some-ui/job-desk suggestions --day <YYYY-MM-DD> <dir>"
  )
}
const at = runDir(dir)
const index = parseSuggestionsIndex(
  readFileSync(join(at, "index.json"), "utf8")
)
if (!index.ok) throw new Error(index.problem)
const applied = requiredIn(at, "outcome", parseJobApplication).map(
  ({ file }) => file
)
process.stdout.write(
  `${JSON.stringify(suggestionsFor(index.value, applied, today), null, 2)}\n`
)
