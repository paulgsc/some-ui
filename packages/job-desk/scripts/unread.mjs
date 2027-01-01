#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk unread <run dir> <start> [<startedAt>]
// <run dir> holds `run/`, the mailbox `run` folder's `run-mail-…` and
// `run-mailseen-…` files as fetched, and this run's own once put, and
// `listing.json`, the inbox as the connector listed it (`Listing`,
// src/seen.ts). <start> is the day every message is accounted for from,
// and <startedAt> is when this run began.
// Prints the day to list from; with a listing, what is still unread too; and
// with <startedAt>, what this run reached and, while MAIL-EVERY.md has it told,
// the asks left in the inbox to try again, and whether one is to be told of.
import {
  asksLeft,
  asksToTryAgain,
  coverage,
  isAsksLeftOn,
  listFrom,
  reachedBy,
  triedAgain,
} from "@some-ui/job-desk"

import { everyMail, listingIn, runDir, runsIn, seenIn } from "./run-dir.mjs"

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
const covered =
  listing === null ? {} : coverage(listing, { start, from }, lists)
process.stdout.write(
  `${JSON.stringify(
    {
      from,
      ...covered,
      ...(startedAt === undefined ? {} : reachedBy(lists, startedAt)),
      ...(listing === null || !isAsksLeftOn(everyMail())
        ? {}
        : startedAt === undefined
          ? { again: asksToTryAgain(listing, lists, start) }
          : {
              triedAgain: triedAgain(lists, startedAt),
              asksLeft: asksLeft(listing, lists, {
                startedAt,
                now: new Date(),
                isAllRead: covered.unreadSince === null,
              }),
            }),
    },
    null,
    2
  )}\n`
)
