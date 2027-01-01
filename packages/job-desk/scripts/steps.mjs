#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk steps <run dir> <today> [<start>]
// <run dir> holds what `applications` reads, `outcome/` and `brief/`, each
// the mailbox folder's live files as fetched, and `brief.json`, every name the `brief`
// folder lists. <today> is today in America/Los_Angeles (YYYY-MM-DD).
// Prints the messages with nothing left that waits on me, which the pass
// trashes (MAIL.md step 9), the steps due a look in mail (MAIL.md step 9), oldest first, and
// the steps a confirmation could be for (MAIL.md step 4). With <start>, the day
// every message is accounted for from (MAIL-EVERY.md), <run dir> also
// holds `run/`, and no unsettled message is in the trash. `digest/`,
// the live digests of the mailbox's `brief` folder, says which suggested jobs'
// emails may go.
import { parseJobBrief, parseMailEvent, stepWork } from "@some-ui/job-desk"

import {
  applicationsIn,
  namesIn,
  parsedIn,
  runDir,
  mayTrash,
  suggestionsDoneIn,
} from "./run-dir.mjs"

const [dir, today, start, ...rest] = process.argv.slice(2)
if (
  dir === undefined ||
  !/^\d{4}-\d{2}-\d{2}$/.test(today ?? "") ||
  rest.length > 0
) {
  throw new Error(
    "usage: pnpm --filter @some-ui/job-desk steps <run dir> <today YYYY-MM-DD> [<start>]"
  )
}
const at = runDir(dir)
const { picks, recorded, since } = applicationsIn(at)
const held = namesIn(at, "brief")
const mail = parsedIn(at, "outcome", parseMailEvent).map((f) => f.file)
const result = stepWork({
  mail,
  settled: suggestionsDoneIn(at, mail),
  recorded,
  since,
  held,
  picks,
  briefs: parsedIn(at, "brief", parseJobBrief),
  today,
})
process.stdout.write(
  `${JSON.stringify({ ...result, trash: mayTrash(at, start, result.trash) }, null, 2)}\n`
)
