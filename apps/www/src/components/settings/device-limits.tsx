/**
 * A concern's limits on its Settings page (`lib/limits`, SM2): each limit,
 * where it stands now, and what happens at it. Device build only, like
 * `lib/limits` (`build.paths.ts`): render it behind an inline
 * `import.meta.env.VITE_DEVICE_BACKEND === "true"`. A pull on its page counts
 * them again (PULL4).
 */
import type { JSX } from "react"
import { useEffect, useSyncExternalStore } from "react"
import type { RoomPage } from "@some-ui/shared"
import { RoomPageLink } from "@some-ui/shared"

import type { LimitConcern, LimitReading, LimitRow } from "@/lib/limits"
import { limits, rowsOf, standingOf } from "@/lib/limits"
import { LIMITS_WORDS, WHAT_HAPPENS } from "@/lib/limits/words"
import { screenRefreshers } from "@/lib/pull-refresh/refreshers"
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

/** The page each concern's limits are on: a key to it would open this page. */
const PAGE_OF: Readonly<Partial<Record<LimitConcern, RoomPage>>> = {
  home: "sendHome",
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
  // Its key is this page (Send now is right here): nothing more to open.
  if (key.kind === "open" && PAGE_OF[row.concern] === key.page) return null
  return key.kind === "open" ? (
    <RoomPageLink page={key.page} className="text-sm" />
  ) : (
    <p className="text-muted-foreground text-xs">{key.why}</p>
  )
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
              <span className="text-sm font-medium">{row.words.what}</span>
              <span className="text-muted-foreground shrink-0 text-xs">
                {WHAT_HAPPENS[row.words.atLimit]}
              </span>
            </div>
            <p className="text-sm">{standing(row, snapshot[row.id])}</p>
            <p className="text-muted-foreground text-xs">{row.words.then}</p>
            <KeyAtLimit row={row} reading={snapshot[row.id]} />
          </li>
        ))}
      </ul>
    </SettingsBlock>
  )
}
