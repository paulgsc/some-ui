/** Why I let an ask go: one tap picks one, and nothing else asks for it. */
import type { JSX } from "react"
import type { NextStepReason } from "@some-ui/job-desk"
import { NEXT_STEP_REASONS } from "@some-ui/job-desk"
import { Button } from "@some-ui/shared"

import { BRIEF_WORDS as W } from "@/lib/jobs/brief-words"

export const Reasons = ({
  onPick,
  disabled = false,
}: {
  onPick: (reason: NextStepReason) => void
  disabled?: boolean
}): JSX.Element => (
  <>
    <p className="text-sm font-medium">{W.whyAsk}</p>
    <div role="group" aria-label={W.whyAsk} className="flex flex-wrap gap-2">
      {NEXT_STEP_REASONS.map((reason) => (
        <Button
          key={reason}
          type="button"
          size="sm"
          variant="outline"
          className="h-auto rounded-full py-1.5 text-left whitespace-normal"
          disabled={disabled}
          onClick={() => onPick(reason)}
        >
          {W.reason[reason]}
        </Button>
      ))}
    </div>
  </>
)
