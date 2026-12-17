#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk finish <run dir>
// <run dir> holds `outcome/` and `decisions/`, each the mailbox folder's
// live files as step 2 fetched them. Prints the ids whose messages the mail
// pass finishes trashing (MAIL.md step 7), as a JSON array.
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { finishWork, parseDecisions, parseMailEvent } from "@some-ui/job-desk"

const [dir, ...rest] = process.argv.slice(2)
if (dir === undefined || rest.length > 0) {
  throw new Error("usage: pnpm --filter @some-ui/job-desk finish <run dir>")
}
// `pnpm --filter` runs this from the package; INIT_CWD is where it was typed.
const at = resolve(process.env.INIT_CWD ?? process.cwd(), dir)

/** Every file in `folder` parsed by `parse`; one that doesn't parse stops the run. */
function parsedIn(folder, parse) {
  const path = join(at, folder)
  if (!existsSync(path)) return []
  return readdirSync(path)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => {
      const parsed = parse(readFileSync(join(path, name), "utf8"))
      if (!parsed.ok) throw new Error(`${folder}/${name}: ${parsed.problem}`)
      return parsed.value
    })
}

const ids = finishWork({
  mail: parsedIn("outcome", parseMailEvent),
  decisions: parsedIn("decisions", parseDecisions),
})
process.stdout.write(`${JSON.stringify(ids, null, 2)}\n`)
