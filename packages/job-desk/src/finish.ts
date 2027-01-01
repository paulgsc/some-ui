import type { OwedInput } from "./brief-owed"
import { withdrawnIn } from "./step-work"
import { trashable } from "./trash"

/**
 * Step 7 of the mail pass (MAIL.md), decided by code so the model only asks
 * Gmail: the `mail-<message id>` of every message the pass trashes once what
 * it says is kept, so a trash that failed, or one written after the file was
 * kept, is finished on a later run.
 *
 * - an outcome `rejected` or `viewed`;
 * - an outcome `reply` whose note is a board's message notice's line
 *   (`noticeBoardOf`; JM1, C2435), never another `reply`;
 * - an application a confirmation recorded (C2231), which can't be taken
 *   back on the phone;
 * - news that an application goes on (#4714);
 * - a job a board suggested, once the daily run is done with it (#4721).
 *
 * An outcome I took back (`withdrawals`), at any age, is left, and so is a
 * message anything else kept of it holds (`./trash`, TM1): a reply that waits,
 * another ask, a booking. One whose asks are over is step 9's.
 */
export const finishWork = (
  input: Pick<OwedInput, "mail" | "recorded"> & {
    /** The suggested jobs the daily run is done with (`suggestionsDone`); none when left out. */
    readonly settled?: ReadonlySet<string>
  }
): ReadonlyArray<string> =>
  trashable(input, withdrawnIn(input), { settled: input.settled })[
    "asks-nothing"
  ]

/**
 * What `finish` stops with when its `outcome/` isn't there (`requiredIn`,
 * scripts/run-dir.mjs). It names the copy before the empty folder, so a
 * misnamed one never reads as nothing to finish (JM1).
 */
export function missingFolderProblem(path: string): string {
  return `${path} is missing: copy into it the files step 2 fetched for it (MAIL.md step 7), and create it empty only when step 2 fetched none`
}
