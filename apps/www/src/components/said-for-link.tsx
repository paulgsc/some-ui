/**
 * A take's way up to what it was said for (EDGES, #3981; C2701), by the page
 * key `lib/take-about`'s `saidFor` gives it: a Studio video, a note's
 * episode at its moment, or a spoken card's part. Those pages are the
 * Android app's, so only its build draws the link.
 */
import type { JSX } from "react"
import { assertNever } from "@some-ui/core-utils"
import type { PageLink } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"

import { hasAudience } from "@/lib/build-profile"
import type { ReceiptPage } from "@/lib/my-data/receipt-kind"
import { kindOfPage } from "@/lib/my-data/receipt-kind"
import type { SaidForPage } from "@/lib/take-about/model"
import { targetOfPage } from "@/lib/take-about/model"

export const SaidForLink: PageLink<SaidForPage> = ({
  page,
  className,
  children,
}): JSX.Element | null => {
  const target = targetOfPage(page)
  if (target === null || !hasAudience("apk")) return null
  switch (target.kind) {
    case "video": {
      return (
        <Link
          to="/journal/episodes/making"
          search={{ project: target.video }}
          className={className}
        >
          {children}
        </Link>
      )
    }
    case "episode": {
      return (
        <Link
          to="/journal/episodes/$feed/$key"
          params={{ feed: target.feed, key: target.key }}
          search={{ at: target.atMs }}
          className={className}
        >
          {children}
        </Link>
      )
    }
    case "part": {
      return (
        <Link
          to="/journal/spoken/$card/$part"
          params={{ card: target.card, part: String(target.part + 1) }}
          className={className}
        >
          {children}
        </Link>
      )
    }
    default: {
      return assertNever(target)
    }
  }
}

/** A receipt's ways (C2778): its kind's list in My data, or what `SaidForLink` opens. */
export const ReceiptLink: PageLink<ReceiptPage> = ({
  page,
  className,
  children,
}): JSX.Element | null => {
  const way = kindOfPage(page)
  if (way.kind === "saidFor")
    return (
      <SaidForLink page={way.page} className={className}>
        {children}
      </SaidForLink>
    )
  if (!hasAudience("apk")) return null
  return (
    <Link
      to="/settings/data/$kind"
      params={{ kind: way.of }}
      className={className}
    >
      {children}
    </Link>
  )
}
