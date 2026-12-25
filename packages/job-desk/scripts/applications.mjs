#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk applications <run dir>
// <run dir> holds `index.json`, home's Jobs index as fetched,
// `decisions.json`, every name the mailbox's `decisions` folder lists, live
// and archived, and `decisions/`, those of them the index doesn't name
// (MAIL.md step 2). Prints what I applied to and how each went, or stops
// with why that can't be told.
import { applicationsIn, runDir } from "./run-dir.mjs"

const [dir, ...rest] = process.argv.slice(2)
if (dir === undefined || rest.length > 0) {
  throw new Error(
    "usage: pnpm --filter @some-ui/job-desk applications <run dir>"
  )
}
process.stdout.write(
  `${JSON.stringify(applicationsIn(runDir(dir)), null, 2)}\n`
)
