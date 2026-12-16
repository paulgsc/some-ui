/**
 * A concern's limits on its Settings page (`lib/limits`, SM2): each limit,
 * where it stands now, and what happens at it. Device build only, like
 * `lib/limits` (`build.paths.ts`): render it behind an inline
 * `import.meta.env.VITE_DEVICE_BACKEND === "true"`. A pull on its page counts
 * them again (PULL4).
 */
import type { JSX } from "react"
import { useEffect, useSyncExternalStore } from "react"
import { assertNever } from "@some-ui/core-utils"
import { RoomPageLink } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"

import { hasAudience } from "@/lib/build-profile"
import type { LimitConcern, LimitReading, LimitRow, Page } from "@/lib/limits"
import { limits, rowsOf, standingOf } from "@/lib/limits"
import { LIMITS_WORDS, NO_PAGE, WHAT_HAPPENS } from "@/lib/limits/words"
import { screenRefreshers } from "@/lib/pull-refresh/refreshers"
import { ROOM_PAGE_ROUTES } from "@/lib/room-pages"
import { SettingsBlock } from "@/components/settings/settings-page"

const standing = (row: LimitRow, reading: LimitReading | undefined): string => {
  if (reading === undefined || reading.kind === "counting") {
    return LIMITS_WORDS.counting
  }
  return reading.kind === "unread"
    ? LIMITS_WORDS.unread
    : standingOf(row, reading.count)
}

/**
 * How near its limit a size is when the next save may not fit: a row in
 * bytes refuses what would pass it, so it turns things away before it is at
 * it (one take or note is a sliver of these limits).
 */
const NEAR_BYTES = 0.9

/** Whether `row` is at its limit, or for a size, near enough to refuse. */
const atLimit = (row: LimitRow, reading: LimitReading | undefined): boolean => {
  if (reading?.kind !== "counted" || reading.count.kept === null) return false
  const { kept, limit } = reading.count
  return row.unit === "bytes" ? kept >= limit * NEAR_BYTES : kept >= limit
}

/**
 * The page each concern's limits are drawn on: a row or a key that would
 * open it opens nothing more.
 */
const CONCERN_PAGE: Readonly<Record<LimitConcern, Page>> = {
  phone: "/settings/phone",
  home: "/settings/home",
  status: "/settings/status",
}

/**
 * A row at a limit that turns something away, with its key (KEY1): the page
 * where room is made, or why nothing makes it.
 */
const KeyAtLimit = ({
  row,
  reading,
}: {
  row: LimitRow
  reading: LimitReading | undefined
}): JSX.Element | null => {
  const { key } = row.words
  if (key === undefined || !atLimit(row, reading)) return null
  // A why the row already says under its name (it opens no page) once.
  if (
    key.kind === "none" &&
    row.opens.kind === "none" &&
    key.why === NO_PAGE[row.opens.why]
  ) {
    return null
  }
  // Its key is this page (Send now is right here): nothing more to open.
  if (
    key.kind === "open" &&
    ROOM_PAGE_ROUTES[key.page] === CONCERN_PAGE[row.concern]
  ) {
    return null
  }
  return key.kind === "open" ? (
    <RoomPageLink page={key.page} className="text-sm" />
  ) : (
    <p className="text-muted-foreground text-xs">{key.why}</p>
  )
}

const LINK = "text-sm font-medium underline underline-offset-2"

/**
 * A row's name, opening what it counts (#3976, the open edge of #3981): its
 * page, or its kind's page in My data; a row with none says why below it.
 */
const RowName = ({ row }: { row: LimitRow }): JSX.Element => {
  const { opens } = row
  switch (opens.kind) {
    case "page": {
      // The page this row is on: nothing more to open.
      if (opens.to === CONCERN_PAGE[row.concern]) {
        return <span className="text-sm font-medium">{row.words.what}</span>
      }
      return (
        <Link to={opens.to} className={LINK}>
          {row.words.what}
        </Link>
      )
    }
    case "recordings": {
      // Drawn only in a build with My data's pages (A3), as `opens` is.
      if (!hasAudience("apk")) {
        return <span className="text-sm font-medium">{row.words.what}</span>
      }
      return (
        <Link
          to="/settings/data/$kind"
          params={{ kind: opens.of }}
          className={LINK}
        >
          {row.words.what}
        </Link>
      )
    }
    case "none": {
      return <span className="text-sm font-medium">{row.words.what}</span>
    }
    default: {
      return assertNever(opens)
    }
  }
}

export const DeviceLimits = ({
  concern,
}: {
  concern: LimitConcern
}): JSX.Element => {
  const snapshot = useSyncExternalStore(limits.subscribe, limits.getSnapshot)
  useEffect(() => {
    void limits.refresh(concern)
    return screenRefreshers.register({
      what: LIMITS_WORDS.pull,
      checkAgain: () => limits.checkAgain(concern),
    })
  }, [concern])
  return (
    <SettingsBlock title={LIMITS_WORDS.title}>
      <p className="text-muted-foreground text-sm">{LIMITS_WORDS.lead}</p>
      <ul className="space-y-3">
        {rowsOf(concern).map((row) => (
          <li key={row.id} className="space-y-0.5">
            <div className="flex items-baseline justify-between gap-2">
              <RowName row={row} />
              <span className="text-muted-foreground shrink-0 text-xs">
                {WHAT_HAPPENS[row.words.atLimit]}
              </span>
            </div>
            <p className="text-sm">{standing(row, snapshot[row.id])}</p>
            <p className="text-muted-foreground text-xs">{row.words.then}</p>
            {row.opens.kind === "none" ? (
              <p className="text-muted-foreground text-xs">
                {NO_PAGE[row.opens.why]}
              </p>
            ) : null}
            <KeyAtLimit row={row} reading={snapshot[row.id]} />
          </li>
        ))}
      </ul>
    </SettingsBlock>
  )
}
