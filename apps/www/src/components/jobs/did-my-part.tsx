/**
 * "I've done my part" on one ask that waits on me, after asking first: kept
 * as `answered` against the reply `outcomeId`, and no other.
 */
import type { JSX } from "react"
import { Button, useConfirmSheet } from "@some-ui/shared"

import { phoneJobs } from "@/lib/jobs"
import { didMyPart, didMyPartAsk, didMyPartWhy } from "@/lib/jobs/words"

export const DidMyPart = ({
  outcomeId,
  company,
  says,
  describedBy,
}: {
  outcomeId: string
  company: string
  /** What the ask is, said again as it asks. */
  says: string
  /** The id of the line that says it, so two of these are told apart. */
  describedBy: string
}): JSX.Element => {
  const { ask, sheet } = useConfirmSheet()
  return (
    <>
      <Button
        type="button"
        size="sm"
        aria-describedby={describedBy}
        className="self-start"
        onClick={() =>
          ask({
            title: didMyPartAsk(company),
            description: `${says} ${didMyPartWhy}`,
            confirm: didMyPart,
            onConfirm: () => phoneJobs().answerOutcome(outcomeId),
          })
        }
      >
        {didMyPart}
      </Button>
      {sheet}
    </>
  )
}
