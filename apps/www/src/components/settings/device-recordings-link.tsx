/**
 * The links to My data's recordings, narrowed to what a figure counts (EDGES,
 * C2779): a kind has the page it always had (`/settings/data/<kind>`), and
 * every kind's is `/settings/data/all`; the rest of the view is the link's
 * words, which `lib/my-data/collection`'s `recordingsView` reads back. The
 * pages are the Android app's, so only its build draws a link (A3).
 */
import type { ReactNode } from "react"
import { forwardRef } from "react"
import type { PageLink } from "@some-ui/shared"
import { searchOfView, viewOfPage } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"

import { hasAudience } from "@/lib/build-profile"
import type { RecordingParts, RecordingsView } from "@/lib/my-data/collection"
import { RECORDINGS } from "@/lib/my-data/collection"

/** The page's address for every kind of recording. */
export const EVERY_KIND = "all"

type RecordingsRouteProps = {
  view: RecordingsView
  /** What the page takes its figure apart by first. */
  by?: keyof RecordingParts | undefined
  className?: string | undefined
  children?: ReactNode
}

/** A `forwardRef`, so `CardLink`'s `asChild` can draw through it. */
export const RecordingsRoute = forwardRef<
  HTMLAnchorElement,
  RecordingsRouteProps
>(({ view, by, ...link }, ref) => {
  if (!hasAudience("apk")) return <span {...link} />
  const { kind = EVERY_KIND, ...search } = searchOfView(view)
  return (
    <Link
      ref={ref}
      to="/settings/data/$kind"
      params={{ kind }}
      search={by === undefined ? search : { ...search, by }}
      {...link}
    />
  )
})
RecordingsRoute.displayName = "RecordingsRoute"

/** The same by a figure's page (`pageOfView`), for `FigureCard`. */
const RecordingsLink: PageLink<string> = ({ page, ...link }) => (
  <RecordingsRoute view={viewOfPage(RECORDINGS, page)} {...link} />
)

/** `RecordingsLink` in the build that carries the page; elsewhere none (A3). */
export const recordingsLink = (): PageLink<string> | undefined =>
  hasAudience("apk") ? RecordingsLink : undefined
