#!/usr/bin/env node
// Guardrail: WT1 (docs/monorepo-boundaries.md, "A tap that waits says so").
// What counts, and what it cannot see, live in packages/eslint/src/waits.ts;
// the run is site-count.ts's. Wired into the root `lint` script and a step of
// pr.yml's `guards` job.
//
// Runs on Node's built-in type stripping: imports spell their `.ts` extension.
import { runCountedCheck } from "../packages/eslint/src/site-count.ts"
import { WAITS_CHECK } from "../packages/eslint/src/waits.ts"

runCountedCheck(WAITS_CHECK, process.argv.slice(2))
