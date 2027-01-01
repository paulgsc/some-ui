#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk replies <run dir>
// <run dir> holds what `applications` reads (`index.json`, `decisions.json`
// and `decisions/`, this run's new files among them), `brief/`, each digest
// since the day before the oldest message in them, and `outcome/`, the files
// kept of the requests they name (ROUTINE.md §2, "Messages").
// Prints each message that waits for a draft, oldest first, and where what its
// application holds is.
import { readFileSync } from "node:fs"
import { join } from "node:path"

import {
  applicationsOf,
  parseDecisions,
  parseDigest,
  parseMailEvent,
  repliesOwed,
} from "@some-ui/job-desk"

import { namesIn, parsedIn, requiredIn, runDir } from "./run-dir.mjs"

const [dir, ...rest] = process.argv.slice(2)
if (dir === undefined || rest.length > 0) {
  throw new Error("usage: pnpm --filter @some-ui/job-desk replies <run dir>")
}
const at = runDir(dir)

/** No index of home's: the new decisions files alone say what I applied to. */
const NO_INDEX = {
  schema: "some-ui.routine-index/1",
  routine: "jobs",
  from: { decisions: [] },
  applications: {
    since: "1970-01-01",
    unread: [],
    picks: [],
    outcomes: [],
    answers: [],
    takenBack: [],
  },
}
const decisions = requiredIn(at, "decisions", parseDecisions)
// A message no run drafts is never looked at again, so no index is no reason to stop.
const applications = applicationsOf({
  index: JSON.parse(readFileSync(join(at, "index.json"), "utf8")) ?? NO_INDEX,
  names: namesIn(at, "decisions"),
  files: decisions,
})
if (!applications.ok) throw new Error(applications.problem)
const owed = repliesOwed({
  messages: decisions.flatMap((f) => f.file.messages ?? []),
  replies: requiredIn(at, "brief", parseDigest).flatMap(
    (f) => f.file.replies ?? []
  ),
  mail: parsedIn(at, "outcome", parseMailEvent).map((f) => f.file),
  applications: applications.value,
})
process.stdout.write(`${JSON.stringify(owed, null, 2)}\n`)
