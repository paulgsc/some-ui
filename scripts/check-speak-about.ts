#!/usr/bin/env node
// Guardrail: SAB1 (docs/monorepo-boundaries.md, "What is open says so"). What
// counts, and what it cannot see, live in packages/eslint/src/speak-about.ts;
// the run is site-count.ts's. Wired into the root `lint` script and a step of
// pr.yml's `guards` job.
//
// Runs on Node's built-in type stripping: imports spell their `.ts` extension.
import { runCountedCheck } from "../packages/eslint/src/site-count.ts"
import { SPEAK_ABOUT_CHECK } from "../packages/eslint/src/speak-about.ts"

runCountedCheck(SPEAK_ABOUT_CHECK, process.argv.slice(2))
