#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk check <file.json> [<message.txt>]
// <message.txt> is the text of the email a /4 brief quotes, which it is checked
// against (`againstMessage`).
// Exits 0 only when it prints []. Reads this package's own build.
import { readFileSync } from "node:fs"
import { basename, resolve } from "node:path"
import {
  againstMessage,
  briefFindings,
  digestFindings,
  MAIL_SCHEMAS,
  mailFindings,
  parseDecisions,
  parseDigest,
  parseJobBrief,
  parseJobsRun,
  parseMailEvent,
  parseScouts,
  runFindings,
} from "@some-ui/job-desk"

const PARSERS = new Map([
  ["some-ui.job-digest/1", parseDigest],
  ["some-ui.job-decisions/1", parseDecisions],
  ["some-ui.job-scouts/1", parseScouts],
  ["some-ui.routine-run/1", parseJobsRun],
  ["some-ui.job-brief/2", parseJobBrief],
  ["some-ui.job-brief/3", parseJobBrief],
  ["some-ui.job-brief/4", parseJobBrief],
  // Every member of the family of jobs events read from mail (`src/mail.ts`).
  ...MAIL_SCHEMAS.map((schema) => [schema, parseMailEvent]),
])

function check(raw, name, message) {
  let schema
  try {
    schema = JSON.parse(raw)?.schema
  } catch {
    return "That file isn’t JSON."
  }
  const parse = PARSERS.get(schema)
  if (!parse) {
    return `Unknown schema ${JSON.stringify(schema)}: expected one of ${[...PARSERS.keys()].join(", ")}`
  }
  const parsed = parse(raw)
  if (!parsed.ok) return parsed.problem
  if (parse === parseDigest) return digestFindings(parsed.value)
  if (parse === parseJobsRun) return runFindings(parsed.value, name)
  if (parse === parseMailEvent) return mailFindings(parsed.value, name)
  if (parse === parseJobBrief)
    return [
      ...briefFindings(parsed.value, name),
      ...againstMessage(parsed.value, message),
    ]
  return []
}

const [file, message, ...rest] = process.argv.slice(2)
if (!file || rest.length > 0 || file === message)
  throw new Error(
    "usage: pnpm --filter @some-ui/job-desk check <file.json> [<message.txt>]"
  )
// `pnpm --filter` runs this from the package; INIT_CWD is where it was typed.
const from = process.env.INIT_CWD ?? process.cwd()
const at = resolve(from, file)
const result = check(
  readFileSync(at, "utf8"),
  basename(at),
  message === undefined ? null : readFileSync(resolve(from, message), "utf8")
)
const ready = Array.isArray(result) && result.length === 0
process.stdout.write(
  `${typeof result === "string" ? result : JSON.stringify(result, null, 2)}\n`
)
process.exitCode = ready ? 0 : 1
