#!/usr/bin/env node
// usage: pnpm --silent --filter @some-ui/job-desk spoken <jobs|reflections> <dir> [<digest.json>]
// <dir> holds `listing.json`, the `spoken` folder's live items (every page's
// `items`, as one array), and each of those files as fetched, by its name.
// Prints what the run takes in, what it drops, the copies of each to sign once
// what came of it is kept, the files that don't read, and what I asked to go on
// from now on, as the digest given carries it. Reads this package's own build.
import { createHash } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { parseDigest } from "@some-ui/job-desk"
import {
  parseSpokenListing,
  SPOKEN_READERS,
  spokenOf,
  standingAfter,
} from "@some-ui/job-desk/routine"

import { runDir } from "./run-dir.mjs"

const [by, dir, digest, ...rest] = process.argv.slice(2)
if (!SPOKEN_READERS.includes(by) || dir === undefined || rest.length > 0) {
  throw new Error(
    "usage: pnpm --filter @some-ui/job-desk spoken <jobs|reflections> <dir> [<digest.json>]"
  )
}
const need = (parsed) => {
  if (!parsed.ok) throw new Error(parsed.problem)
  return parsed.value
}
const at = runDir(dir)
const listing = need(
  parseSpokenListing(readFileSync(join(at, "listing.json"), "utf8"))
)
const files = new Map(
  listing.flatMap(({ name }) => {
    // A name is a path only once it reads as one of the folder's.
    if (!/^spoken-[A-Za-z0-9_.:-]+\.json$/.test(name)) return []
    const path = join(at, name)
    if (!existsSync(path)) return []
    const bytes = readFileSync(path)
    const sha256 = createHash("sha256").update(bytes).digest("hex")
    return [[name, { text: bytes.toString("utf8"), sha256 }]]
  })
)
const spoken = spokenOf(by, listing, files)
process.stdout.write(
  `${JSON.stringify(
    {
      ...spoken,
      standing: standingAfter(
        digest === undefined
          ? null
          : need(parseDigest(readFileSync(runDir(digest), "utf8"))),
        spoken
      ),
    },
    null,
    2
  )}\n`
)
