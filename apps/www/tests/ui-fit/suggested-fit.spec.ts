/**
 * Do the jobs boards suggested by email (#4721) fit the phone: Jobs › Scout
 * with a row for each way they stand, two of those opened, and the
 * form for the posting of one, with long names, at each of the phone's sizes, held sideways included.
 *
 *   pnpm --filter www build:fit-phone
 *   pnpm --filter www test:e2e tests/ui-fit/suggested-fit.spec.ts
 */
import { fitsEachPhone } from "./harness"
import type { SuggestedId } from "./phone-page/suggested"

const FIXTURES: ReadonlyArray<SuggestedId> = [
  "suggested-rows",
  "suggested-unread",
  "suggested-waits",
  "suggested-paste",
]

fitsEachPhone("The jobs suggested by email fit the phone", FIXTURES)
