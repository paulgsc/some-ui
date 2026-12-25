#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk owed <run dir>
// <run dir> holds what `applications` reads, `outcome/`, that mailbox
// folder's live files as fetched, and `brief.json`, every name the `brief`
// folder lists (MAIL.md, "The deck"). Prints the replies the mail pass owes a brief, oldest first.
import { owed, parseMailEvent } from "@some-ui/job-desk"

import { applicationsIn, namesIn, parsedIn, runDir } from "./run-dir.mjs"

const [dir, ...rest] = process.argv.slice(2)
if (dir === undefined || rest.length > 0) {
  throw new Error("usage: pnpm --filter @some-ui/job-desk owed <run dir>")
}
const at = runDir(dir)
const { recorded, since } = applicationsIn(at)
const held = namesIn(at, "brief")
const result = owed({
  mail: parsedIn(at, "outcome", parseMailEvent).map((f) => f.file),
  recorded,
  since,
  held,
})
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
