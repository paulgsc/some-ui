/**
 * Does a next step's deck (JOBMAIL-STEP) fit the phone, now that it takes
 * the rest of the screen so all of it swipes: its first card and its last,
 * where I answer, each at each of the phone's sizes, held sideways included.
 * Each screen's first words are its back link.
 *
 *   pnpm --filter www build:fit-phone
 *   pnpm --filter www test:e2e tests/ui-fit/brief-fit.spec.ts
 */
import { fitsEachPhone } from "./harness"
import type { BriefId } from "./phone-page/brief"

const FIXTURES: ReadonlyArray<BriefId> = ["brief-first", "brief-last"]

fitsEachPhone("A next step's deck fits the phone", FIXTURES, "a")
