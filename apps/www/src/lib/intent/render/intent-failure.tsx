/**
 * The interactive failure affordance: a `Notice` in `alert`, so it is
 * announced. It holds its own retry, except when `!error.retryable` (e.g.
 * `unavailable`): a retry that cannot succeed is an inert button.
 */

import type { JSX } from "react"
import type { Intent, IntentError } from "@some-ui/intent-kit"
import { matchIntent } from "@some-ui/intent-kit"
import { Notice } from "@some-ui/shared"

export type IntentFailureProps = {
  error: IntentError
  onRetry?: () => void
}

export const IntentFailure = ({
  error,
  onRetry,
}: IntentFailureProps): JSX.Element => (
  <Notice
    key={error.summary}
    tone="danger"
    dismissible
    action={
      error.retryable && onRetry
        ? { label: "Try again", onClick: onRetry }
        : undefined
    }
  >
    {error.summary}
  </Notice>
)

/**
 * An intent's failure, or nothing: for an act with no button of its own to
 * retry through (a status change fires from a `Select`; the phone's study
 * list acts from a sheet that has closed), so `IntentFailure`'s own retry
 * control is rendered directly.
 */
export function failureOf<T>(state: Intent<T>): JSX.Element | null {
  return matchIntent(state, {
    idle: () => null,
    working: () => null,
    succeeded: () => null,
    failed: (error, retry) => <IntentFailure error={error} onRetry={retry} />,
  })
}
