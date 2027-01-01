// The run directory the mail pass's commands read (`applications`, `owed`,
// `steps`, `finish`): each mailbox folder's live files as fetched, one per
// name, home's Jobs index as `index.json`, and each folder's names as a list.
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import {
  applicationsOf,
  mailRunFindings,
  missingFolderProblem,
  olderFrom,
  parseDecisions,
  parseDigest,
  parseListing,
  parseMailEvent,
  parseMailRun,
  parseSeen,
  settledOnly,
  startFrom,
  suggestionsDone,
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

/**
 * The suggested jobs in `mail` the daily run is done with (`suggestionsDone`),
 * by the digests in `at`/`digest/`. With no such folder, or a digest there that
 * can't be read, none is done but one past its days, and it says so: each of the
 * others only stays in the inbox, and no other mail waits on it.
 */
export function suggestionsDoneIn(at, mail) {
  if (!mail.some((e) => e.schema === "some-ui.job-suggestion/1"))
    return new Set()
  if (!existsSync(join(at, "digest")))
    process.stderr.write(
      `${join(at, "digest")} is missing, so the emails of suggested jobs stay (MAIL-EVERY.md step 8)\n`
    )
  let digests = []
  try {
    digests = parsedIn(at, "digest", parseDigest).map((f) => f.file)
  } catch (error) {
    // All or none: the one that can't be read may say that a job waits.
    process.stderr.write(
      `${String(error)}: the emails of suggested jobs stay (MAIL-EVERY.md step 8)\n`
    )
  }
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
  }).format(new Date())
  return suggestionsDone(mail, digests, today)
}

/** The listing `at`/`name` holds, or null when it isn't there. */
export function listingIn(at, name = "listing.json") {
  const path = join(at, name)
  if (!existsSync(path)) return null
  const listing = parseListing(readFileSync(path, "utf8"))
  if (!listing.ok) throw new Error(listing.problem)
  return listing.value
}

/** MAIL-EVERY.md, whose lines are the switches. */
export const everyMail = () =>
  readFileSync(
    fileURLToPath(new URL("../MAIL-EVERY.md", import.meta.url)),
    "utf8"
  )

/** The day MAIL-EVERY.md accounts for every message from, or null. */
export const startDay = () => startFrom(everyMail())

/** The day MAIL-EVERY.md has older mail read from, once, or null while that is off. */
export const olderDay = () => olderFrom(everyMail())

/** The mail check's end records in `at`/`run/`; one that contradicts itself is passed over, so a listing goes further back. */
export function runsIn(at) {
  const folder = join(at, "run")
  return readdirSync(folder)
    .filter((name) => name.startsWith("run-mail-") && name.endsWith(".json"))
    .flatMap((name) => {
      const run = parseMailRun(readFileSync(join(folder, name), "utf8"))
      if (!run.ok) throw new Error(`run/${name}: ${run.problem}`)
      return mailRunFindings(run.value, name).length === 0 ? [run.value] : []
    })
}

/** The lists of settled messages in `at`/`run/`; the folder must be there. */
export function seenIn(at) {
  const folder = join(at, "run")
  if (!existsSync(folder)) {
    throw new Error(
      `${folder} is missing: create it empty only when the mailbox's run folder holds nothing of the mail check`
    )
  }
  return readdirSync(folder)
    .filter(
      (name) => name.startsWith("run-mailseen-") && name.endsWith(".json")
    )
    .sort()
    .map((name) => {
      const list = parseSeen(readFileSync(join(folder, name), "utf8"))
      if (!list.ok) throw new Error(`run/${name}: ${list.problem}`)
      return list.value
    })
}

/**
 * Of `ids`, the messages to trash, those a check settled for good
 * (`settledOnly`, TM2), when every message is accounted for since `start`, or
 * since the older day MAIL-EVERY.md names: none leaves before it is read so.
 * With no `start` it is all of them, as MAIL.md's own steps ask: never in a
 * folder that holds a check's lists, where leaving it out would trash an
 * email kept in part.
 */
export function mayTrash(at, start, ids) {
  if (start === undefined) {
    if (existsSync(join(at, "run")) && seenIn(at).length > 0)
      throw new Error(
        "run/ holds lists of settled messages: give the start day too (MAIL-EVERY.md step 8)"
      )
    return ids
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) {
    throw new Error(`${start} is not a start day (YYYY-MM-DD)`)
  }
  const older = olderDay()
  return settledOnly(ids, {
    mail: requiredIn(at, "outcome", parseMailEvent).map((f) => f.file),
    start: older !== null && older < start ? older : start,
    lists: seenIn(at),
  })
}
