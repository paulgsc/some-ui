/**
 * What a tap that waits on something we don't own says while it waits (WT1,
 * docs/monorepo-boundaries.md, "A tap that waits says so"): a `Notice` over
 * the screen, from the tap until the wait ends, with "Not now" whenever the
 * `Waiting` (`@some-ui/intent-kit`) has a way out. A long wait always has
 * one; only `briefWait` makes one without. `pnpm check:waits` counts a phone
 * file that disables a control without rendering this.
 */
import type { JSX, ReactNode } from "react"
import type { Waiting } from "@some-ui/intent-kit"

import { Notice } from "../notice"

export const WAITING_WORDS = {
  letGo: "Not now",
} as const

export type WaitingNoticeProps = {
  /** What is waited on and how to stop; nothing is said while null. */
  waiting: Waiting | null
  /** The way out's label, when the surface has its own words for it. */
  letGoLabel?: string
  /**
   * How `said` is drawn, when the surface draws its words its own way (an
   * icon beside them, say); `said` itself otherwise.
   */
  children?: ReactNode
}

export const WaitingNotice = ({
  waiting,
  letGoLabel = WAITING_WORDS.letGo,
  children,
}: WaitingNoticeProps): JSX.Element | null => {
  if (waiting === null) return null
  const { said, letGo } = waiting
  return (
    <Notice
      role="status"
      action={
        letGo === null ? undefined : { label: letGoLabel, onClick: letGo }
      }
    >
      {children ?? said}
    </Notice>
  )
}
