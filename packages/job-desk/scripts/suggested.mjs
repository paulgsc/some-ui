#!/usr/bin/env node
// usage: pnpm --silent --filter @some-ui/job-desk suggested <file>
// <file> is a JSON list of jobs a board suggested by email, each
// {"id","company","title","location","board","on"}, "on" being the day it was
// sent. Prints a line of JSON for each as it is done: the web searches that may
// find its posting; with the links they found added to it as "links", the
// posting read instead, or why none could be (#4721).
// Reads this package's own build.
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import { parseSuggested } from "@some-ui/job-desk/routine"

import { inTurn } from "./in-turn.mjs"

/** Time for the last link begun (`./suggested-one.mjs`) to answer slowly, and no more. */
const MS_EACH = 300_000

const [file, ...rest] = process.argv.slice(2)
if (file === undefined || rest.length > 0) {
  throw new Error("usage: pnpm --filter @some-ui/job-desk suggested <file>")
}
const jobs = parseSuggested(
  readFileSync(resolve(process.env.INIT_CWD ?? process.cwd(), file), "utf8")
)
if (!jobs.ok) throw new Error(jobs.problem)

await inTurn(new URL("suggested-one.mjs", import.meta.url), jobs.value, {
  ms: MS_EACH,
  carry: new Map(),
  failed: ({ id }, why) => ({
    id,
    kind: "unreadable",
    why: "no-answer",
    tried: [{ link: "", why }],
  }),
  onDone: (found) => process.stdout.write(`${JSON.stringify(found)}\n`),
})
