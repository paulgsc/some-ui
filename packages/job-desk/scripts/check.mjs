#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk check <file.json> [<message.txt>]
// <message.txt> is the text of the email a /4 brief quotes, which it is checked
// against (`againstMessage`). A file read from mail is checked too against the
// `outcome` folder beside it, what the mail pass fetched as kept, and against
// its own folder's files (`putFindings`).
// Exits 0 only when it prints []. Reads this package's own build.
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { basename, dirname, join, resolve } from "node:path"
import {
  againstMessage,
  briefFindings,
  digestFindings,
  isAsksLeftOn,
  MAIL_SCHEMAS,
  mailRunFindings,
  parseDecisions,
  parseDigest,
  parseJobBrief,
  parseJobsRun,
  parseMailEvent,
  parseMailRun,
  parseScouts,
  parseSeen,
  putFindings,
  runFindings,
  seenFindings,
} from "@some-ui/job-desk"

import { everyMail } from "./run-dir.mjs"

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

/** The mail check's run records, which share the jobs run's schema. */
const MAIL_RUNS = new Map([
  ["mailstart", parseMailRun],
  ["mail", parseMailRun],
  ["mailseen", parseSeen],
])

/** Each JSON file in `folder`, its text by its name. */
function textsIn(folder) {
  if (!existsSync(folder)) return new Map()
  return new Map(
    readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
      .map(({ name }) => [name, readFileSync(join(folder, name), "utf8")])
  )
}

function check(raw, name, message, held) {
  let schema
  let routine
  try {
    const file = JSON.parse(raw)
    schema = file?.schema
    routine = file?.routine
  } catch {
    return "That file isn’t JSON."
  }
  const parse =
    PARSERS.get(schema) === parseJobsRun
      ? (MAIL_RUNS.get(routine) ?? parseJobsRun)
      : PARSERS.get(schema)
  if (!parse) {
    return `Unknown schema ${JSON.stringify(schema)}: expected one of ${[...PARSERS.keys()].join(", ")}`
  }
  const parsed = parse(raw)
  if (!parsed.ok) return parsed.problem
  if (parse === parseDigest) return digestFindings(parsed.value)
  if (parse === parseJobsRun) return runFindings(parsed.value, name)
  if (parse === parseMailRun)
    return [
      ...mailRunFindings(parsed.value, name),
      // A home from before the switch can't read a record that has it.
      ...("asksLeft" in parsed.value && !isAsksLeftOn(everyMail())
        ? ["Leave asksLeft out: MAIL-EVERY.md has it off."]
        : []),
    ]
  if (parse === parseSeen)
    return [
      ...seenFindings(parsed.value, name),
      ...(parsed.value.entries.some((e) => e.asks !== undefined) &&
      !isAsksLeftOn(everyMail())
        ? ["Leave asks out: MAIL-EVERY.md has it off."]
        : []),
    ]
  if (parse === parseMailEvent)
    return putFindings(parsed.value, name, raw, held())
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
  message === undefined ? null : readFileSync(resolve(from, message), "utf8"),
  () => ({
    kept: textsIn(join(dirname(at), "outcome")),
    beside: textsIn(dirname(at)),
  })
)
const ready = Array.isArray(result) && result.length === 0
process.stdout.write(
  `${typeof result === "string" ? result : JSON.stringify(result, null, 2)}\n`
)
process.exitCode = ready ? 0 : 1
