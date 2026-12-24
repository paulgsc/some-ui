// The run directory the mail pass's commands read (`applications`, `owed`,
// `steps`, `finish`): each mailbox folder's live files as fetched, one per
// name, home's Jobs index as `index.json`, and each folder's names as a list.
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"

import {
  applicationsOf,
  missingFolderProblem,
  parseDecisions,
} from "@some-ui/job-desk"

/** `dir` as typed: `pnpm --filter` runs a script from the package, and INIT_CWD is where it was typed. */
export function runDir(dir) {
  return resolve(process.env.INIT_CWD ?? process.cwd(), dir)
}

/** Every `.json` file in `at`/`folder` parsed by `parse`, with its name, by name; one that doesn't parse stops the run. */
export function parsedIn(at, folder, parse) {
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

/** As `parsedIn`, but a folder that isn't there stops the run: a misnamed folder never reads as an empty one. */
export function requiredIn(at, folder, parse) {
  if (!existsSync(join(at, folder))) {
    throw new Error(missingFolderProblem(join(at, folder)))
  }
  return parsedIn(at, folder, parse)
}

/** The `<folder>.json` name list in `at`: every name that mailbox folder lists, live and archived. */
export function namesIn(at, folder) {
  const names = JSON.parse(readFileSync(join(at, `${folder}.json`), "utf8"))
  if (!Array.isArray(names) || names.some((name) => typeof name !== "string")) {
    throw new Error(
      `${folder}.json must be the ${folder} folder's names, as an array`
    )
  }
  return names
}

/** What I applied to and how it went (`applicationsOf`), from `index.json`, `decisions.json` and `decisions/` in `at`; the run stops when it can't be told. */
export function applicationsIn(at) {
  const read = applicationsOf({
    index: JSON.parse(readFileSync(join(at, "index.json"), "utf8")),
    names: namesIn(at, "decisions"),
    files: parsedIn(at, "decisions", parseDecisions),
  })
  if (!read.ok) throw new Error(read.problem)
  return read.value
}
