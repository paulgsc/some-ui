#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk steps <run dir> <today>
// <run dir> holds `outcome/`, `decisions/` and `brief/`, each the mailbox
// folder's live files as fetched, and `brief.json`, every name the `brief`
// folder lists. <today> is today in America/Los_Angeles (YYYY-MM-DD).
// Prints the replies I let pass, whose messages the pass trashes (MAIL.md
// step 9), the steps due a look in mail (MAIL.md step 9), oldest first, and
// the steps a confirmation could be for (MAIL.md step 4).
import {
  parseDecisions,
  parseJobBrief,
  parseMailEvent,
  stepWork,
} from "@some-ui/job-desk"

import { heldIn, parsedIn, runDir } from "./run-dir.mjs"

const [dir, today, ...rest] = process.argv.slice(2)
if (
  dir === undefined ||
  !/^\d{4}-\d{2}-\d{2}$/.test(today ?? "") ||
  rest.length > 0
) {
  throw new Error(
    "usage: pnpm --filter @some-ui/job-desk steps <run dir> <today YYYY-MM-DD>"
  )
}
const at = runDir(dir)
const held = heldIn(at)
const result = stepWork({
  mail: parsedIn(at, "outcome", parseMailEvent).map((f) => f.file),
  decisions: parsedIn(at, "decisions", parseDecisions).map((f) => f.file),
  held,
  briefs: parsedIn(at, "brief", parseJobBrief),
  today,
})
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
