/**
 * What Clock says over the screen after a save: a line, or Clock full, which
 * is a refusal for a limit and goes through `RefusalNotice` with its key
 * (KEY1; `CLOCK_FULL`, the one source of its words and why).
 */
import type { JSX } from "react"
import type { NoticeAction } from "@some-ui/shared"
import { Notice, RefusalNotice } from "@some-ui/shared"

import { CLOCK_FULL } from "@/lib/clock/words"

export const ClockNotice = ({
  line,
  tone = "danger",
  onDismiss,
  action,
}: {
  line: string
  tone?: "danger" | "neutral"
  onDismiss: () => void
  action?: NoticeAction | undefined
}): JSX.Element =>
  line === CLOCK_FULL.said ? (
    <RefusalNotice tone="danger" refusal={CLOCK_FULL} onDismiss={onDismiss} />
  ) : (
    <Notice tone={tone} onDismiss={onDismiss} action={action}>
      {line}
    </Notice>
  )
