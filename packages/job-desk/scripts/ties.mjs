#!/usr/bin/env node
// usage: pnpm --silent --filter @some-ui/job-desk ties <run dir>
// <run dir> holds `facts/`, what the check noted of each email it read,
// `run/`, its lists of settled messages, and `outcome/`, what the mailbox has
// kept of mail, this run's too. Writes each file of codes to put into <run dir>,
// and prints their names (MAIL-EVERY.md step 6): none while the switch there is off.
// Reads this package's own build.
import { createHash } from "node:crypto"
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { parseMailEvent, parseTieFacts, tiesOf } from "@some-ui/job-desk"

import { requiredIn, runDir, seenIn } from "./run-dir.mjs"

const [dir, ...rest] = process.argv.slice(2)
if (dir === undefined || rest.length > 0) {
  throw new Error("usage: pnpm --filter @some-ui/job-desk ties <run dir>")
}
const at = runDir(dir)
const noted = join(at, "facts")
const files = tiesOf({
  text: readFileSync(
    fileURLToPath(new URL("../MAIL-EVERY.md", import.meta.url)),
    "utf8"
  ),
  // A note that can't be read costs its own email's codes, and no other's.
  facts: (existsSync(noted) ? readdirSync(noted) : [])
    .sort()
    .flatMap((name) => {
      const fact = parseTieFacts(readFileSync(join(noted, name), "utf8"))
      return fact.ok ? [fact.value] : []
    }),
  mail: requiredIn(at, "outcome", parseMailEvent).map((f) => f.file),
  lists: seenIn(at),
  hash: (value) => createHash("sha256").update(value).digest("hex"),
})
// As `JSON.stringify` writes it: the mailbox takes no other writing of one.
for (const { name, file } of files)
  writeFileSync(join(at, name), JSON.stringify(file))
process.stdout.write(
  `${JSON.stringify({ put: files.map((f) => f.name) }, null, 2)}\n`
)
