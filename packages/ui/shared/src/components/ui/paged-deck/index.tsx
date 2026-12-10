/**
 * A deck of pages on the phone's one pager (GES5): the page on screen, turned
 * by a swipe through `usePager` and by the visible Prev and Next beside it
 * (`PageControls`), which do the same. The page is the caller's (a route's
 * search, a runtime's snapshot), so the deck holds no copy of it: it renders
 * `children` as the page `page` of `pageCount`, and asks `onPage` for another.
 *
 * A screen that pages a list (Cast's looks) or a deck of cards (a job's
 * brief) uses this instead of wiring `usePager` and `PageControls` itself.
 *
 * The swipe lands anywhere on the deck, not only on the page's own box (the
 * owner, 2026-12-10, when the page's box was all that swiped: it felt like
 * only the arrows worked). What swipes holds the `lead` above the page, the
 * page, and the space below it down to the controls, `spacing` apart, and
 * grows to fill a flex column that gives the deck room. Prev and Next stay
 * outside it, so a click on them never meets the pager's swallow after a
 * swipe, whether a finger, TalkBack or a keyboard made it.
 */
import type { JSX, ReactNode } from "react"

import { cn } from "../../../lib/utils"
import { PageControls } from "../page-controls"
import { usePager } from "../pager"

type Spacing = 3 | 4

const SPACING: Record<Spacing, string> = { 3: "gap-3", 4: "gap-4" }

export type PagedDeckProps = {
  /** The page on screen, 0-based. */
  readonly page: number
  readonly pageCount: number
  /** Asks for page `to`, always within the deck. */
  readonly onPage: (to: number) => void
  /** What is paged, for a screen reader ("looks", "cards"). */
  readonly label: string
  /** Something is under way on the page: neither a swipe nor Prev and Next turns it. */
  readonly held?: boolean
  /**
   * What stays above the page and swipes with it (a deck's heading), on every
   * page alike.
   */
  readonly lead?: ReactNode
  /** The space between the lead, the page and the controls: `gap-3` or `gap-4` (the default). */
  readonly spacing?: Spacing
  /** The page's own box, inside what swipes; the pager is on the box around it. */
  readonly className?: string
  readonly controlsClassName?: string
  readonly children: ReactNode
}

export const PagedDeck = ({
  page,
  pageCount,
  onPage,
  label,
  held = false,
  lead,
  spacing = 4,
  className,
  controlsClassName,
  children,
}: PagedDeckProps): JSX.Element => {
  const canPrev = page > 0
  const canNext = page < pageCount - 1
  const previous = (): void => {
    if (canPrev && !held) onPage(page - 1)
  }
  const next = (): void => {
    if (canNext && !held) onPage(page + 1)
  }
  const { attach } = usePager({
    canPrev,
    canNext,
    held,
    onPage: (to) => (to === "next" ? next() : previous()),
  })
  return (
    <div className="flex flex-1 flex-col">
      <div
        ref={attach}
        className={cn("flex flex-1 flex-col", SPACING[spacing])}
      >
        {lead}
        <div className={cn(className)}>{children}</div>
        {/* The space down to the controls, inside what swipes. */}
        <div aria-hidden />
      </div>
      <PageControls
        page={page}
        pageCount={pageCount}
        onPrevious={previous}
        onNext={next}
        label={label}
        className={controlsClassName}
      />
    </div>
  )
}
