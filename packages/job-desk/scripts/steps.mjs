#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk steps <run dir> <today>
// <run dir> holds `outcome/`, `decisions/` and `brief/`, each the mailbox
// folder's live files as fetched, and `brief.json`, every name the `brief`
// folder lists. <today> is today in America/Los_Angeles (YYYY-MM-DD).
// Prints the replies I let pass, whose messages the pass trashes (MAIL.md
// step 9), the steps due a look in mail (MAIL.md step 9), oldest first, and
// the steps a confirmation could be for (MAIL.md step 4).
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import {
  parseDecisions,
  parseJobBrief,
  parseMailEvent,
  stepWork,
} from "@some-ui/job-desk"

const [dir, today, ...rest] = process.argv.slice(2)
if (
  dir === undefined ||
  !/^\d{4}-\d{2}-\d{2}$/.test(today ?? "") ||
  rest.length > 0
) {
  throw new Error(
    "usage: pnpm --filter @some-ui/job-desk steps <run dir> <today YYYY-MM-DD>"
  )
}
// `pnpm --filter` runs this from the package; INIT_CWD is where it was typed.
const at = resolve(process.env.INIT_CWD ?? process.cwd(), dir)

/** Every file in `folder` parsed by `parse`, with its name; one that doesn't parse stops the run. */
function parsedIn(folder, parse) {
  const path = join(at, folder)
  if (!existsSync(path)) return []
  return readdirSync(path)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => {
      const parsed = parse(readFileSync(join(path, name), "utf8"))
      if (!parsed.ok) throw new Error(`${folder}/${name}: ${parsed.problem}`)
      return { name, file: parsed.value }
    })
}

const held = JSON.parse(readFileSync(join(at, "brief.json"), "utf8"))
if (!Array.isArray(held) || held.some((name) => typeof name !== "string")) {
  throw new Error("brief.json must be the brief folder's names, as an array")
}
const result = stepWork({
  mail: parsedIn("outcome", parseMailEvent).map((f) => f.file),
  decisions: parsedIn("decisions", parseDecisions).map((f) => f.file),
  held,
  briefs: parsedIn("brief", parseJobBrief),
  today,
})
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
