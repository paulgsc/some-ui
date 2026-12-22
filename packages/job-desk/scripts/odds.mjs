#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk odds --day <today> <facts.json>
// <facts.json> is an array of {id, requiredYears, postedOn, location,
// csDegreeRequired}, one per posting scored (ROUTINE.md §5). Prints each
// one's odds and what moved them, in the file's order.
// Reads this package's own build.
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { oddsOfFile } from "@some-ui/job-desk/routine"

const [flag, today, file, ...rest] = process.argv.slice(2)
if (
  flag !== "--day" ||
  !/^\d{4}-\d{2}-\d{2}$/.test(today ?? "") ||
  file === undefined ||
  rest.length > 0
) {
  throw new Error(
    "usage: pnpm --filter @some-ui/job-desk odds --day <YYYY-MM-DD> <facts.json>"
  )
}

// `pnpm --filter` runs this from the package; INIT_CWD is where it was typed.
const scored = oddsOfFile(
  readFileSync(resolve(process.env.INIT_CWD ?? process.cwd(), file), "utf8"),
  today
)
if (!scored.ok) throw new Error(scored.problem)
process.stdout.write(`${JSON.stringify(scored.value, null, 2)}\n`)
