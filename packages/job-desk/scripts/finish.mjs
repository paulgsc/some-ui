#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk finish <run dir>
// <run dir> holds `outcome/` and `decisions/`, each the mailbox folder's
// live files as step 2 fetched them. Prints the ids whose messages the mail
// pass finishes trashing (MAIL.md step 7), as a JSON array.
import { finishWork, parseDecisions, parseMailEvent } from "@some-ui/job-desk"

import { requiredIn, runDir } from "./run-dir.mjs"

const [dir, ...rest] = process.argv.slice(2)
if (dir === undefined || rest.length > 0) {
  throw new Error("usage: pnpm --filter @some-ui/job-desk finish <run dir>")
}
const at = runDir(dir)

const ids = finishWork({
  mail: requiredIn(at, "outcome", parseMailEvent).map((f) => f.file),
  decisions: requiredIn(at, "decisions", parseDecisions).map((f) => f.file),
})
process.stdout.write(`${JSON.stringify(ids, null, 2)}\n`)
