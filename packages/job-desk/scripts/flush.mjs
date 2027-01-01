#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk flush <run dir> <today>
// <run dir> holds what `steps` reads, and `kept.json`, what
// the connector listed under the label `Jobs kept` (`Kept`, src/kept.ts).
// While the switch in MAIL-EVERY.md is off it prints none. Else it
// prints the messages old enough for the trash, the oldest first, at most one
// check's share, and how many wait (MAIL-EVERY.md step 8).
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import {
  flushWork,
  isFlushOn,
  parseJobBrief,
  parseKept,
  parseMailEvent,
} from "@some-ui/job-desk"

import { applicationsIn, parsedIn, requiredIn, runDir } from "./run-dir.mjs"

const DAY = /^\d{4}-\d{2}-\d{2}$/
const [dir, today, ...rest] = process.argv.slice(2)
if (dir === undefined || !DAY.test(today ?? "") || rest.length > 0) {
  throw new Error(
    "usage: pnpm --filter @some-ui/job-desk flush <run dir> <today YYYY-MM-DD>"
  )
}
const at = runDir(dir)
const kept = parseKept(readFileSync(join(at, "kept.json"), "utf8"))
if (!kept.ok) throw new Error(kept.problem)
const { recorded } = applicationsIn(at)
const isOn = isFlushOn(
  readFileSync(
    fileURLToPath(new URL("../MAIL-EVERY.md", import.meta.url)),
    "utf8"
  )
)
process.stdout.write(
  `${JSON.stringify(
    flushWork(isOn ? kept.value : { messages: [] }, {
      mail: requiredIn(at, "outcome", parseMailEvent).map((f) => f.file),
      recorded,
      briefs: parsedIn(at, "brief", parseJobBrief),
      today,
    }),
    null,
    2
  )}\n`
)
