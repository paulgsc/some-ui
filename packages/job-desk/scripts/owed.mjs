#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk owed <run dir>
// <run dir> holds `outcome/` and `decisions/`, each the mailbox folder's live
// files as fetched, and `brief.json`, every name the `brief` folder lists
// (MAIL.md, "The deck"). Prints the replies the mail pass owes a brief, oldest first.
import { owed, parseDecisions, parseMailEvent } from "@some-ui/job-desk"

import { heldIn, parsedIn, runDir } from "./run-dir.mjs"

const [dir, ...rest] = process.argv.slice(2)
if (dir === undefined || rest.length > 0) {
  throw new Error("usage: pnpm --filter @some-ui/job-desk owed <run dir>")
}
const at = runDir(dir)
const held = heldIn(at)
const result = owed({
  mail: parsedIn(at, "outcome", parseMailEvent).map((f) => f.file),
  decisions: parsedIn(at, "decisions", parseDecisions).map((f) => f.file),
  held,
})
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
