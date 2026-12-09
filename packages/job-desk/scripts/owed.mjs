#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk owed <run dir>
// <run dir> holds `outcome/` and `decisions/`, each the mailbox folder's live
// files as fetched, `brief/`, the `job-brief-…` files the `brief` folder
// holds, and `brief.json`, every name the `brief` folder lists (BRIEF.md §1). Prints what the brief routine owes, briefs first.
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import {
  owed,
  parseDecisions,
  parseJobBrief,
  parseMailEvent,
} from "@some-ui/job-desk"

const [dir, ...rest] = process.argv.slice(2)
if (dir === undefined || rest.length > 0) {
  throw new Error("usage: pnpm --filter @some-ui/job-desk owed <run dir>")
}
// `pnpm --filter` runs this from the package; INIT_CWD is where it was typed.
const at = resolve(process.env.INIT_CWD ?? process.cwd(), dir)

/** Every file in `folder` parsed by `parse`; one that doesn't parse stops the run. */
function parsedIn(folder, parse, prefix = "") {
  const path = join(at, folder)
  if (!existsSync(path)) return []
  return readdirSync(path)
    .filter((name) => name.startsWith(prefix) && name.endsWith(".json"))
    .sort()
    .map((name) => {
      const parsed = parse(readFileSync(join(path, name), "utf8"))
      if (!parsed.ok) throw new Error(`${folder}/${name}: ${parsed.problem}`)
      return parsed.value
    })
}

const held = JSON.parse(readFileSync(join(at, "brief.json"), "utf8"))
if (!Array.isArray(held) || held.some((name) => typeof name !== "string")) {
  throw new Error("brief.json must be the brief folder's names, as an array")
}
const result = owed({
  mail: parsedIn("outcome", parseMailEvent),
  decisions: parsedIn("decisions", parseDecisions),
  held,
  briefs: parsedIn("brief", parseJobBrief, "job-brief-").filter(
    (b) => b.kind === "brief"
  ),
})
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
