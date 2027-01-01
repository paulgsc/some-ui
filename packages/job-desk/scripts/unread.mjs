#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk unread <run dir> <start> [<startedAt>]
// <run dir> holds `run/`, the mailbox `run` folder's `run-mail-…` and
// `run-mailseen-…` files as fetched, and this run's own once put, and
// `listing.json`, the inbox as the connector listed it (`Listing`,
// src/seen.ts). <start> is the day every message is accounted for from,
// and <startedAt> is when this run began.
// Prints the day to list from; with a listing, what is still unread too; and
// with <startedAt>, what this run reached.
import { coverage, listFrom, reachedBy } from "@some-ui/job-desk"

import { listingIn, runDir, runsIn, seenIn } from "./run-dir.mjs"

const DAY = /^\d{4}-\d{2}-\d{2}$/
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/
const [dir, start, startedAt, ...rest] = process.argv.slice(2)
if (
  dir === undefined ||
  !DAY.test(start ?? "") ||
  !(startedAt === undefined || INSTANT.test(startedAt)) ||
  rest.length > 0
) {
  throw new Error(
    "usage: pnpm --filter @some-ui/job-desk unread <run dir> <start> [<startedAt>]"
  )
}
const at = runDir(dir)
const lists = seenIn(at)
const from = listFrom(start, runsIn(at))
const listing = listingIn(at)
process.stdout.write(
  `${JSON.stringify(
    {
      from,
      ...(listing === null ? {} : coverage(listing, { start, from }, lists)),
      ...(startedAt === undefined ? {} : reachedBy(lists, startedAt)),
    },
    null,
    2
  )}\n`
)
