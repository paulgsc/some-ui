#!/usr/bin/env node
// Guardrail: CDL1 (docs/ui-fit/README.md, "2k"). What counts, and what it
// cannot see, live in packages/eslint/src/card-links.ts; the run is
// site-count.ts's. Wired into the root `lint` script and a step of pr.yml's
// `guards` job.
//
// Runs on Node's built-in type stripping: imports spell their `.ts` extension.
import { CARD_LINKS_CHECK } from "../packages/eslint/src/card-links.ts"
import { runCountedCheck } from "../packages/eslint/src/site-count.ts"

runCountedCheck(CARD_LINKS_CHECK, process.argv.slice(2))
