import { assertNever } from "@some-ui/core-utils"

import type { Decisions } from "./decisions"
import type { MailEvent } from "./mail"
import { noticeBoardOf } from "./outcome"

/**
 * Step 7 of the mail pass (MAIL.md), decided by code so the model only asks
 * Gmail: the `mail-<message id>` of every kept file whose message the pass
 * trashes once it is kept, so a trash that failed, or one written after the
 * file was kept, is finished on a later run.
 *
 * - an outcome `rejected` or `viewed`;
 * - an outcome `reply` whose note is a board's message notice's line
 *   (`noticeBoardOf`; JM1, C2435), never another `reply`;
 * - an application a confirmation recorded (C2231), which can't be taken
 *   back on the phone.
 *
 * An outcome any decisions file's `withdrawals` names is left: I took it
 * back. A reply that waits and a step's settlement are never here.
 */
export function finishWork(input: {
  readonly mail: ReadonlyArray<MailEvent>
  readonly decisions: ReadonlyArray<Pick<Decisions, "withdrawals">>
}): ReadonlyArray<string> {
  const withdrawn = new Set(
    input.decisions.flatMap((d) => d.withdrawals.map((w) => w.outcome))
  )
  return input.mail
    .flatMap((e) => {
      switch (e.schema) {
        case "some-ui.job-application/1": {
          return [e.id]
        }
        case "some-ui.job-outcome/1": {
          const trashed =
            e.outcome === "rejected" ||
            e.outcome === "viewed" ||
            (e.outcome === "reply" && noticeBoardOf(e.note) !== undefined)
          return trashed && !withdrawn.has(e.id) ? [e.id] : []
        }
        case "some-ui.job-waiting/1":
        case "some-ui.job-step/1": {
          return []
        }
        default: {
          return assertNever(e)
        }
      }
    })
    .sort()
}
