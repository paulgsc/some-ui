#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk older <run dir> <start> [<startedAt>]
// <run dir> holds what `unread` reads, its `listing.json` among it, and
// `older.json`, the inbox from before <start> as the connector listed it
// (`Listing`, src/seen.ts). Prints the day MAIL-EVERY.md has older mail read
// from, null while that is off; with both listings, what of it is still to
// read, none while anything new is; and with <startedAt>, how many of it this run
// reached.
import {
  coverage,
  listFrom,
  olderCoverage,
  olderReached,
} from "@some-ui/job-desk"

import { listingIn, olderDay, runDir, runsIn, seenIn } from "./run-dir.mjs"

const DAY = /^\d{4}-\d{2}-\d{2}$/
const [dir, start, startedAt, ...rest] = process.argv.slice(2)
if (dir === undefined || !DAY.test(start ?? "") || rest.length > 0) {
  throw new Error(
    "usage: pnpm --filter @some-ui/job-desk older <run dir> <start> [<startedAt>]"
  )
}
const at = runDir(dir)
const day = olderDay()
const from = day !== null && day < start ? day : null
const lists = seenIn(at)
const listing = listingIn(at, "older.json")
const fresh = listingIn(at)
const isNewLeft =
  fresh === null ||
  coverage(fresh, { start, from: listFrom(start, runsIn(at)) }, lists)
    .unreadSince !== null
process.stdout.write(
  `${JSON.stringify(
    {
      from,
      ...(from === null || listing === null
        ? {}
        : {
            ...olderCoverage(listing, { start, older: from, isNewLeft }, lists),
            ...(startedAt === undefined
              ? {}
              : {
                  olderReached: olderReached(listing, start, lists, startedAt),
                }),
          }),
    },
    null,
    2
  )}\n`
)
