#!/usr/bin/env node
// usage: pnpm --silent --filter @some-ui/job-desk suggested <file>
// <file> is a JSON list of jobs a board suggested by email, each
// {"id","company","title","location","board","on"}, "on" being the day it was
// sent. Prints, of each, the web searches that may find its posting; with the
// links they found added to it as "links", prints the posting read instead, or
// why none could be (#4721).
// Reads this package's own build.
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import { findSuggested, parseSuggested } from "@some-ui/job-desk/routine"

const TIMEOUT_MS = 30_000

const [file, ...rest] = process.argv.slice(2)
if (file === undefined || rest.length > 0) {
  throw new Error("usage: pnpm --filter @some-ui/job-desk suggested <file>")
}
const jobs = parseSuggested(
  readFileSync(resolve(process.env.INIT_CWD ?? process.cwd(), file), "utf8")
)
if (!jobs.ok) throw new Error(jobs.problem)

const ask = async (url, redirect) => {
  const answer = await fetch(url, {
    redirect,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  return {
    status: answer.status,
    body: await answer.text(),
    location: answer.headers.get("location"),
  }
}
const found = await findSuggested(jobs.value, {
  get: (url) => ask(url, "follow"),
  getPage: (url) => ask(url, "manual"),
  now: new Date(),
})
process.stdout.write(`${JSON.stringify(found, null, 2)}\n`)
