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
}: {
  outcomeId: string
  company: string
  /** What the ask is, said again as it asks. */
  says: string
}): JSX.Element => {
  const { ask, sheet } = useConfirmSheet()
  return (
    <>
      <Button
        type="button"
        size="sm"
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
