#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk read <link>...
// Prints each link's posting as its source gives it, or that it closed, or
// why it couldn't be read, in the links' order (ROUTINE.md §3).
// Reads this package's own build.
import { readPostings } from "@some-ui/job-desk/routine"

const TIMEOUT_MS = 30_000

const links = process.argv.slice(2)
if (links.length === 0) {
  throw new Error("usage: pnpm --filter @some-ui/job-desk read <link>...")
}

const get = async (url) => {
  const answer = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  return { status: answer.status, body: await answer.text() }
}
process.stdout.write(
  `${JSON.stringify(await readPostings(links, get), null, 2)}\n`
)
