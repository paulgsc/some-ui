/**
 * The link to the page a kind kept for good is read on (C2776), by the page
 * `lib/my-data/kept-ways` gives it, and `lane-ways` what a record sent home
 * leads to (C2791). The pages are the Android app's, so
 * only its build draws the link (A3).
 */
import type { JSX, ReactNode } from "react"
import { forwardRef } from "react"
import { assertNever } from "@some-ui/core-utils"
import { Link } from "@tanstack/react-router"

import { hasAudience } from "@/lib/build-profile"
import type { KeptPage } from "@/lib/my-data/kept-ways"

import { RecordingsRoute } from "./device-recordings-link"

type KeptLinkProps = {
  page: KeptPage
  className?: string
  children?: ReactNode
}

/** A `forwardRef`, so `CardLink`'s `asChild` can draw through it. */
export const KeptLink = forwardRef<HTMLAnchorElement, KeptLinkProps>(
  ({ page, ...link }, ref): JSX.Element | null => {
    if (!hasAudience("apk")) return null
    switch (page) {
      case "sessions": {
        return <Link ref={ref} to="/sessions" {...link} />
      }
      case "reflections": {
        return (
          <Link
            ref={ref}
            to="/sessions"
            search={{ show: "written" }}
            {...link}
          />
        )
      }
      case "ideas": {
        return (
          <Link
            ref={ref}
            to="/journal/ideas"
            search={{ view: "home" }}
            {...link}
          />
        )
      }
      case "wordSets": {
        return <Link ref={ref} to="/settings/data/word-sets" {...link} />
      }
      case "jobs": {
        return <Link ref={ref} to="/jobs/record" {...link} />
      }
      case "self": {
        return <Link ref={ref} to="/aph/history" {...link} />
      }
      case "rustCards": {
        return (
          <Link
            ref={ref}
            to="/rust-rounds"
            search={{ view: "cards" }}
            {...link}
          />
        )
      }
      case "rustWeek": {
        return <Link ref={ref} to="/rust-rounds" {...link} />
      }
      case "sittings": {
        return <Link ref={ref} to="/journal/episodes/making" {...link} />
      }
      case "interviewWeeks": {
        return <Link ref={ref} to="/jobs/interview/past" {...link} />
      }
      case "episodeNotes": {
        return <Link ref={ref} to="/journal/feedback" {...link} />
      }
      case "recordings": {
        return (
          <RecordingsRoute ref={ref} view={{ filter: "onHome" }} {...link} />
        )
      }
      default: {
        return assertNever(page)
      }
    }
  }
)
KeptLink.displayName = "KeptLink"
