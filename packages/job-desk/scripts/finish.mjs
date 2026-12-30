#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk finish <run dir> [<start>]
// <run dir> holds what `applications` reads, and `outcome/`, that mailbox
// folder's live files as step 2 fetched them. Prints the ids whose messages the mail
// pass finishes trashing (MAIL.md step 7), as a JSON array. With <start>, the
// day every message is accounted for from (MAIL-EVERY.md), <run dir> also
// holds `run/`, and a message no check has settled is left out.
import { finishWork, parseMailEvent } from "@some-ui/job-desk"

import { applicationsIn, requiredIn, runDir, mayTrash } from "./run-dir.mjs"

const [dir, start, ...rest] = process.argv.slice(2)
if (dir === undefined || rest.length > 0) {
  throw new Error(
    "usage: pnpm --filter @some-ui/job-desk finish <run dir> [<start>]"
  )
}
const at = runDir(dir)
const { recorded } = applicationsIn(at)

const ids = finishWork({
  mail: requiredIn(at, "outcome", parseMailEvent).map((f) => f.file),
  recorded,
})
process.stdout.write(`${JSON.stringify(mayTrash(at, start, ids), null, 2)}\n`)
