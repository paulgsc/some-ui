/**
 * A deck of pages on the phone's one pager (GES5): the page on screen, turned
 * by a swipe through `usePager` and by the visible Prev and Next beside it
 * (`PageControls`), which do the same. The page is the caller's (a route's
 * search, a runtime's snapshot), so the deck holds no copy of it: it renders
 * `children` as the page `page` of `pageCount`, and asks `onPage` for another.
 *
 * A screen that pages a list (Cast's looks) or a deck of cards (a job's
 * brief) uses this instead of wiring `usePager` and `PageControls` itself.
 */
import type { JSX, ReactNode } from "react"

import { cn } from "../../../lib/utils"
import { PageControls } from "../page-controls"
import { usePager } from "../pager"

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
  /** The page's own box, which the swipe lands on. */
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
    <>
      <div ref={attach} className={cn(className)}>
        {children}
      </div>
      <PageControls
        page={page}
        pageCount={pageCount}
        onPrevious={previous}
        onNext={next}
        label={label}
        className={controlsClassName}
      />
    </>
  )
}
