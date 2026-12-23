#!/usr/bin/env node
// Guardrail: FG1 (docs/ui-fit/README.md, "2l"). What counts, and what it
// cannot see, live in packages/eslint/src/figures.ts; the run is
// site-count.ts's. Wired into the root `lint` script and a step of pr.yml's
// `guards` job.
//
// Runs on Node's built-in type stripping: imports spell their `.ts` extension.
import { FIGURES_CHECK } from "../packages/eslint/src/figures.ts"
import { runCountedCheck } from "../packages/eslint/src/site-count.ts"

runCountedCheck(FIGURES_CHECK, process.argv.slice(2))
