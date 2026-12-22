/**
 * The one interactive renderer: call sites declare labels instead of writing
 * four-branch matches. Consumes `matchIntent` and holds no lifecycle state.
 *
 * Double-submit protection lives in `useIntent`'s `dispatchingRef`, not
 * here: the race is a render-cycle gap only a synchronous guard at dispatch
 * closes. Disabling while `working` is a visible echo of it.
 *
 * The button is the one control in every state, so a toolbar does not jump
 * as the intent settles: a retryable failure relabels it as its retry rather
 * than adding a second control, word labels share the widest one's width
 * (`SameWidth`), and the failure is an `IntentFailure`, a `Notice`
 * (`tests/ui-fit/intent-failure-fit`).
 *
 * A non-retryable failure disables the button only when
 * `error.blocksResubmission` says the previous outcome is unknown (a
 * timed-out non-idempotent `POST`, `errors.ts`'s `fromUnreachable`), where
 * replaying `onPress` could duplicate a write. Otherwise (e.g. a 4xx
 * validation error) it falls back to `onPress`, so the person can fix their
 * input and resubmit.
 *
 * A call site whose tap waits on something we don't own passes `wait`
 * (WT1, C2456): while working, the button's working words are said in a
 * `<WaitingNotice>` over the screen, with "Not now" for a call that can run
 * past `BRIEF_WAIT_MS` (`letGo`, from `useAsyncIntent`) and none for one
 * that can't (`briefMs`, which `briefWait` holds to 10 s or less). A call
 * site without `wait` renders as it did.
 */

import type { JSX, ReactNode } from "react"
import { cn } from "@some-ui/core-utils"
import type { Intent, IntentError, Waiting } from "@some-ui/intent-kit"
import { briefWait, matchIntent, waiting } from "@some-ui/intent-kit"
import type { ButtonProps } from "@some-ui/shared"
import { Button, SameWidth, WaitingNotice } from "@some-ui/shared"

import { IntentFailure } from "@/lib/intent/render/intent-failure"

/**
 * How a tap's wait is said (WT1): with a way out for a call that can run
 * long, or none for one whose deadline is at most `BRIEF_WAIT_MS`.
 */
type IntentWait =
  | {
      /** `useAsyncIntent`'s `letGo`: abandons the call, back to idle. */
      readonly letGo: () => void
      /** The way out's words, when "Not now" isn't them. */
      readonly letGoLabel?: string
      /**
       * The notice's words, when the wait is for something other than the
       * button's own working (an earlier share's sheet, SHR1): said over the
       * screen, so the button keeps its width (HS1).
       */
      readonly said?: string
    }
  | {
      /** The deadline the call is held to, at most `BRIEF_WAIT_MS`. */
      readonly briefMs: number
    }

/** The labels, which are words wherever the wait is said. */
type Labels<TStep extends string> =
  | {
      workingLabel: ReactNode
      /** For a composite intent's `working` step (e.g. "Saving...",
       * "Starting..."). Falls back to `workingLabel` for an unmapped step. */
      workingStepLabel?: (step: TStep | undefined) => ReactNode | undefined
      wait?: undefined
    }
  | {
      workingLabel: string
      workingStepLabel?: (step: TStep | undefined) => string | undefined
      /** Says the wait while working (WT1); see `IntentWait`. */
      wait: IntentWait
    }

export type IntentButtonProps<TStep extends string = never> = Labels<TStep> & {
  state: Intent<unknown, TStep>
  onPress: () => void
  /** Also called when a press retries a retryable failure, which runs the
   * intent's own retry rather than `onPress`. */
  onRetry?: () => void
  idleLabel: ReactNode
  /** Shown instead of `idleLabel` after success. Rarely needed: a toast or
   * navigation usually confirms. */
  succeededLabel?: ReactNode
  variant?: ButtonProps["variant"]
  size?: ButtonProps["size"]
  className?: string
  /** Composed with the intent's own working-state disable, e.g. a
   * caller's `!isDirty` or a validation failure. */
  disabled?: boolean
  /** Passed to every rendered `<Button>`; needed for an icon-only button
   * (the desktop sessions list's row actions,
   * `routes/_dashboard/sessions/index.tsx`). */
  title?: string
}

/** What the button shows in a state, and the failure said beside it. */
type Shown = {
  label: ReactNode
  onClick: (() => void) | undefined
  disabled: boolean
  error: IntentError | null
  /** What the screen says while the tap waits, when the call site says it. */
  waits: Waiting | null
}

/** What a retryable failure relabels the button. */
const RETRY = "Try again"

/** Every word a button may say, when its labels are words; none otherwise. */
function wordsOf(
  idle: ReactNode,
  ...others: ReadonlyArray<ReactNode>
): ReadonlyArray<string> {
  if (typeof idle !== "string") return []
  return [
    ...new Set([
      idle,
      RETRY,
      ...others.filter((label) => typeof label === "string"),
    ]),
  ]
}

/**
 * The wait a working button says: its working words, with the way out the
 * call site gave. `label` is words wherever `wait` is given (`Labels`).
 */
function waitOf(
  wait: IntentWait | undefined,
  label: ReactNode
): Waiting | null {
  if (wait === undefined || typeof label !== "string") return null
  return "letGo" in wait
    ? waiting(wait.said ?? label, wait.letGo)
    : briefWait(label, wait.briefMs)
}

export const IntentButton = <TStep extends string = never>({
  state,
  onPress,
  onRetry,
  idleLabel,
  workingLabel,
  workingStepLabel,
  succeededLabel,
  variant,
  size,
  className,
  disabled = false,
  title,
  wait,
}: IntentButtonProps<TStep>): JSX.Element => {
  const every = wordsOf(idleLabel, workingLabel, succeededLabel)
  const say = (shown: ReactNode): ReactNode =>
    every.length === 0 ? (
      shown
    ) : (
      <SameWidth every={every} className="justify-items-center">
        {shown}
      </SameWidth>
    )
  // One button in every state, so a state change keeps it, and its focus.
  const shown = matchIntent<unknown, Shown, TStep>(state, {
    idle: () => ({
      label: idleLabel,
      onClick: onPress,
      disabled,
      error: null,
      waits: null,
    }),
    working: (step) => {
      const label = workingStepLabel?.(step) ?? workingLabel
      return {
        label,
        onClick: undefined,
        disabled: true,
        error: null,
        waits: waitOf(wait, label),
      }
    },
    succeeded: () => ({
      label: succeededLabel ?? idleLabel,
      onClick: onPress,
      disabled,
      error: null,
      waits: null,
    }),
    failed: (error, retry) => {
      const blocked = !error.retryable && error.blocksResubmission === true
      return {
        label: error.retryable ? RETRY : idleLabel,
        onClick: error.retryable
          ? (): void => {
              onRetry?.()
              retry()
            }
          : blocked
            ? undefined
            : onPress,
        disabled: disabled || blocked,
        error,
        waits: null,
      }
    },
  })
  return (
    <>
      <Button
        variant={variant}
        size={size}
        className={cn(
          className,
          shown.error !== null && [
            "opacity-80 hover:opacity-100 transition-opacity",
            // Custom striped CSS gradient layered over the existing background
            "bg-[linear-gradient(135deg,rgba(0,0,0,0.15)_25%,transparent_25%,transparent_50%,rgba(0,0,0,0.15)_50%,rgba(0,0,0,0.15)_75%,transparent_75%,transparent)]",
            "bg-[size:1rem_1rem]", // Adjust tile size for tighter/wider stripes
          ]
        )}
        disabled={shown.disabled}
        onClick={shown.onClick}
        title={title}
      >
        {say(shown.label)}
      </Button>
      {shown.error === null ? null : <IntentFailure error={shown.error} />}
      {wait === undefined ? null : (
        <WaitingNotice
          waiting={shown.waits}
          letGoLabel={"letGo" in wait ? wait.letGoLabel : undefined}
        />
      )}
    </>
  )
}
