/**
 * Clock's Over time (#3708, CLK5): does planning help? Each week from the one
 * before Clock planned anything, its practice sessions as a bar: done in a
 * planned hour, and done at another time, beside how many hours were planned
 * (`lib/clock/over-time`). How close each guess was comes once Clock learns
 * it (CLK11).
 */
import type { JSX } from "react"
import { useMemo } from "react"

import { firstPlanDay, weekStarts, weekTally } from "@/lib/clock/over-time"
import type { WeekTally } from "@/lib/clock/over-time"
import { dateOf } from "@/lib/clock/time"
import { dayOf } from "@/lib/clock/types"
import { USAGE_DAYS, usageTotals } from "@/lib/clock/usage"
import { weekStart } from "@/lib/clock/week"
import { CLOCK_WORDS } from "@/lib/clock/words"

import { useClockKnown } from "./use-known"

const W = CLOCK_WORDS.overTime

const monday = (day: number): string =>
  dateOf(day).toLocaleDateString(undefined, { day: "numeric", month: "short" })

const Bar = ({
  week,
  most,
}: {
  week: WeekTally
  /** The most sessions in any week shown: the bar's full width. */
  most: number
}): JSX.Element => {
  const done = week.inPlan + week.other
  const part = (n: number): string => `${String((n / most) * 100)}%`
  return (
    <li className="space-y-1">
      <div className="flex justify-between gap-2 text-sm">
        <span className="font-medium">
          {week.before ? W.before : W.week(monday(week.start))}
        </span>
        <span className="text-muted-foreground tabular-nums">
          {W.tally(done, week.planned, week.before)}
          {week.skipped > 0 && ` · ${W.skipped(week.skipped)}`}
        </span>
      </div>
      <div className="bg-muted flex h-3 overflow-hidden rounded-full">
        <span
          className="bg-chart-3 h-full"
          style={{ width: part(week.inPlan) }}
        />
        <span
          className="bg-muted-foreground h-full"
          style={{ width: part(week.other) }}
        />
      </div>
    </li>
  )
}

export const ClockOverTime = (): JSX.Element => {
  const { now, known, records, policy } = useClockKnown()
  const first = useMemo(() => firstPlanDay(records), [records])
  const today = dayOf(now)
  const monday = weekStart(today, 0)
  // Weeks before this one are worked out when the records or the week change,
  // not each minute. They are counted at the real minute, since a check-in
  // across Sunday midnight is in force past it. Between record changes a past
  // week's count holds, but for one case: a live check-in running across
  // Sunday midnight that a span said afterwards covers up to the very minute
  // of the last change counts from the next minute on, so until the records
  // change or the screen opens again, that week shows one session fewer.
  const past = useMemo(
    () =>
      first === null
        ? []
        : weekStarts(first, monday)
            .filter((s) => s < monday)
            .map((s) => weekTally(s, known, first, now, policy)),
    // oxlint-disable-next-line react/exhaustive-deps -- `now` is read when these change, as said above
    [known, first, monday, policy]
  )
  const thisWeek = useMemo(
    () =>
      first === null ? [] : [weekTally(monday, known, first, now, policy)],
    [known, first, monday, now, policy]
  )
  const weeks = [...past, ...thisWeek]
  const phone = useMemo(
    () =>
      usageTotals(known.happened.phoneUse, today - USAGE_DAYS + 1, today + 1),
    [known, today]
  )
  const most = Math.max(1, ...weeks.map((w) => w.inPlan + w.other))
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4 pb-6">
      <header>
        <h1 className="text-xl font-bold tracking-tight">{W.title}</h1>
      </header>
      <section
        aria-label={W.question}
        className="bg-card space-y-3 rounded-2xl p-4"
      >
        <h2 className="font-semibold">{W.question}</h2>
        <p className="text-muted-foreground text-sm">{W.about}</p>
        {weeks.length === 0 ? (
          <p className="text-sm">{W.none}</p>
        ) : (
          <ul className="space-y-3">
            {weeks.map((w) => (
              <Bar key={w.start} week={w} most={most} />
            ))}
          </ul>
        )}
        <ul className="text-muted-foreground flex gap-4 text-xs">
          <li className="flex items-center gap-1.5">
            <span className="bg-chart-3 size-3 rounded-full" />
            {W.inPlan}
          </li>
          <li className="flex items-center gap-1.5">
            <span className="bg-muted-foreground size-3 rounded-full" />
            {W.other}
          </li>
        </ul>
      </section>
      <section
        aria-label={W.phone}
        className="bg-card space-y-3 rounded-2xl p-4"
      >
        <h2 className="font-semibold">{W.phone}</h2>
        <p className="text-muted-foreground text-sm">{W.phoneAbout}</p>
        {phone.apps.length === 0 ? (
          <p className="text-sm">{W.phoneNone}</p>
        ) : (
          <>
            <p className="text-sm font-medium">{W.phoneTotal(phone.minutes)}</p>
            <ul className="space-y-1 text-sm">
              {phone.apps.map((app) => (
                <li key={app.name} className="flex justify-between gap-2">
                  <span>{app.name}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {W.appMinutes(app.minutes)}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <section
        aria-label={W.guesses}
        className="bg-card space-y-2 rounded-2xl p-4"
      >
        <h2 className="font-semibold">{W.guesses}</h2>
        <p className="text-muted-foreground text-sm">{W.guessesAbout}</p>
      </section>
    </div>
  )
}
