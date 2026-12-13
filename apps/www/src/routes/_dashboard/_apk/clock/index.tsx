import type { JSX } from "react"
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router"

import { dayOffsetOf } from "@/lib/clock/reach"
import { ClockTimesheet } from "@/components/clock"
import { ClockNow } from "@/components/clock/now"

/** Which day, whether the Timesheet shows, whether it was opened from Now, and whether Now is the dial. */
type ClockSearch = {
  day: number
  sheet: boolean
  fromNow: boolean
  dial: boolean
}

/**
 * The Clock wing's Home: the Now face (#3845), and behind it the Timesheet
 * (CLK3), today first and the days around it.
 */
const PhoneClock = (): JSX.Element => {
  const { day, sheet, fromNow, dial } = Route.useSearch()
  const navigate = useNavigate({ from: "/clock" })
  const { history } = useRouter()
  const show = (to: ClockSearch, replace = false): void =>
    void navigate({ search: to, replace })
  return sheet ? (
    <ClockTimesheet
      offset={day}
      onOffset={(next) =>
        show({ day: next, sheet: true, fromNow, dial: false }, true)
      }
      // Opened from Now, the Timesheet is one entry on top of it: going back
      // pops it, so back from Now still leaves Clock. Opened another way
      // (the Week tab), or with nothing under it, Now takes its place.
      onNow={() => {
        if (fromNow && history.canGoBack()) history.back()
        else show({ day: 0, sheet: false, fromNow: false, dial: false }, true)
      }}
    />
  ) : (
    <ClockNow
      // The dial is one entry on top of Now (C2209): back, `‹ Now` and a
      // keep all pop it, so back from Now still leaves Clock.
      dialing={dial}
      onDialing={(open) => {
        if (open) show({ day: 0, sheet: false, fromNow: false, dial: true })
        else if (history.canGoBack()) history.back()
        else show({ day: 0, sheet: false, fromNow: false, dial: false }, true)
      }}
      onTimesheet={() =>
        show({ day: 0, sheet: true, fromNow: true, dial: false })
      }
      onLearned={() => void navigate({ to: "/clock-facts" })}
    />
  )
}

/**
 * Only the Android app has Clock: its records and the season it asks home
 * for (vite-env.d.ts, VITE_DEVICE_BACKEND), so other builds drop it.
 */
const Clock = (): JSX.Element | null =>
  import.meta.env.VITE_DEVICE_BACKEND === "true" ? <PhoneClock /> : null

export const Route = createFileRoute("/_dashboard/_apk/clock/")({
  component: Clock,
  validateSearch: (search): ClockSearch => ({
    day: dayOffsetOf(search.day),
    sheet: search.sheet === true || search.sheet === "true",
    fromNow: search.fromNow === true || search.fromNow === "true",
    dial: search.dial === true || search.dial === "true",
  }),
})
