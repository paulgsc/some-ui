#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk unread <run dir> <start> [<startedAt>]
// <run dir> holds `run/`, the mailbox `run` folder's `run-mail-…` and
// `run-mailseen-…` files as fetched, and this run's own once put, and
// `listing.json`, the inbox as the connector listed it (`Listing`,
// src/seen.ts). <start> is the day every message is accounted for from,
// and <startedAt> is when this run began.
// Prints the day to list from; with a listing, what is still unread too; and
// with <startedAt>, what this run reached.
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import {
  coverage,
  listFrom,
  mailRunFindings,
  parseMailRun,
  reachedBy,
} from "@some-ui/job-desk"

import { listingIn, runDir, seenIn } from "./run-dir.mjs"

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
const folder = join(at, "run")
const lists = seenIn(at)
const read = (parse, prefix) =>
  readdirSync(folder)
    .filter((name) => name.startsWith(prefix) && name.endsWith(".json"))
    .map((name) => {
      const parsed = parse(readFileSync(join(folder, name), "utf8"))
      if (!parsed.ok) throw new Error(`run/${name}: ${parsed.problem}`)
      return { name, value: parsed.value }
    })
// One that contradicts itself is passed over, so the listing goes further back.
const runs = read(parseMailRun, "run-mail-").flatMap(({ name, value }) =>
  mailRunFindings(value, name).length === 0 ? [value] : []
)
const from = listFrom(start, runs)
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
