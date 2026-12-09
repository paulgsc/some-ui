#!/usr/bin/env node
// usage: pnpm --filter @some-ui/job-desk --silent fingerprint <company> <title> <location>
// Prints the fingerprint() of a posting, with no line break, as the mail pass
// writes it into an application read from a confirmation (MAIL.md step 3).
// Reads this package's own build.
import { fingerprint } from "@some-ui/job-desk"

const [company, title, location] = process.argv.slice(2)
if (!company || !title || !location)
  throw new Error(
    "usage: pnpm --filter @some-ui/job-desk --silent fingerprint <company> <title> <location>"
  )
process.stdout.write(fingerprint({ company, title, location }))
