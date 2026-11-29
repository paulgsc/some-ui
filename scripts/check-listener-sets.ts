#!/usr/bin/env node
// Guardrail: SN1 (docs/monorepo-boundaries.md, "Inside a React package").
// What counts, and what it cannot see, live in
// packages/eslint/src/listener-sets.ts; the run is site-count.ts's. Wired
// into the root `lint` script and a step of pr.yml's `guards` job.
//
// Runs on Node's built-in type stripping: imports spell their `.ts` extension.
import { LISTENER_SETS_CHECK } from "../packages/eslint/src/listener-sets.ts"
import { runCountedCheck } from "../packages/eslint/src/site-count.ts"

runCountedCheck(LISTENER_SETS_CHECK, process.argv.slice(2))
