// The run directory the mail pass's commands read (`owed`, `steps`,
// `finish`): each mailbox folder's live files as fetched, one per name.
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"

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

/** The `brief.json` name list in `at`: every name the `brief` folder lists. */
export function heldIn(at) {
  const held = JSON.parse(readFileSync(join(at, "brief.json"), "utf8"))
  if (!Array.isArray(held) || held.some((name) => typeof name !== "string")) {
    throw new Error("brief.json must be the brief folder's names, as an array")
  }
  return held
}
