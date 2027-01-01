#!/usr/bin/env node
// usage: pnpm --silent --filter @some-ui/job-desk draft <draft.json> <notes.json> <note> <index.json>
// <draft.json> is a public issue's `title` and `body`; <notes.json>, what
// `spoken` printed; <note>, the id of the note in its `take` the draft is from;
// and <index.json>, home's Jobs index. Exits 0 only when it prints []. Reads
// this package's own build.
import { readFileSync } from "node:fs"
import {
  draftFindings,
  jobNamesIn,
  parseDraft,
} from "@some-ui/job-desk/routine"

import { runDir } from "./run-dir.mjs"

const args = process.argv.slice(2)
if (args.length !== 4)
  throw new Error(
    "usage: pnpm --filter @some-ui/job-desk draft <draft.json> <notes.json> <note> <index.json>"
  )
const [draftFile, notesFile, id, indexFile] = args
const read = (file) => readFileSync(runDir(file), "utf8")
const draft = parseDraft(read(draftFile))
if (!draft.ok) throw new Error(draft.problem)
const note = JSON.parse(read(notesFile)).take?.find((one) => one.note === id)
if (note === undefined) throw new Error(`${notesFile} takes in no note ${id}`)
const index = JSON.parse(read(indexFile))
// Another file here would name no company, and pass every draft.
if (index?.schema !== "some-ui.routine-index/1" || index.routine !== "jobs")
  throw new Error(`${indexFile} isn't home's Jobs index`)
const found = draftFindings(draft.value, note, jobNamesIn(index))
process.stdout.write(`${JSON.stringify(found, null, 2)}\n`)
process.exitCode = found.length === 0 ? 0 : 1
