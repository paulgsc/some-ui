/**
 * Clock's Week (#3708, CLK5): seven days of 24 hours, turned a week at a time
 * by the pager (GES5) between last week and next. An hour is drawn by what it
 * holds (`lib/clock/week`): solid for what happened or is fixed, hatched for
 * Clock's guess, colour for practice, and the key names each. Tapping an
 * hour says what's there; tapping a day's name opens it on Today, when Today
 * reaches it.
 */
import type { JSX } from "react"
import { useMemo, useRef, useState } from "react"
import { cn } from "@some-ui/core-utils"
import { PageControls, usePager } from "@some-ui/shared"

import { CLOCK_POLICY } from "@/lib/clock/policy"
import { CLOCK_REACH, WEEK_REACH } from "@/lib/clock/reach"
import { dateOf, hm } from "@/lib/clock/time"
import { dayOf } from "@/lib/clock/types"
import type { Hour, Look } from "@/lib/clock/week"
import { LOOKS, weekOf, weekStart } from "@/lib/clock/week"
import { CLOCK_WORDS } from "@/lib/clock/words"

import { useClockKnown } from "./use-known"

const W = CLOCK_WORDS

/** How each look is drawn, in the theme's own tokens. */
const LOOK_CLASS: Readonly<Record<Look, string>> = {
  practice: "bg-chart-3",
  said: "bg-primary",
  fact: "bg-muted-foreground",
  guess:
    "border border-muted-foreground/60 bg-[repeating-linear-gradient(135deg,var(--muted-foreground)_0_2px,transparent_2px_5px)] opacity-60",
  planned: "border-2 border-chart-3 bg-card",
  skipped: "bg-muted",
  "not-said": "bg-warning/25",
  free: "border border-border bg-card",
}

const shortDay = (day: number): string =>
  dateOf(day).toLocaleDateString(undefined, { weekday: "short" })

const dayAndDate = (day: number): string =>
  dateOf(day).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  })

/** What tapping `hour` says. */
const hourLine = (hour: Hour): string =>
  W.week.hour(
    `${dayAndDate(dayOf(hour.from))} ${hm(hour.from)}`,
    hour.block.label,
    hour.block.source === "free" ? "" : W.source(hour.block.source)
  )

const Cell = ({
  hour,
  onTap,
}: {
  hour: Hour
  onTap: () => void
}): JSX.Element => (
  <button
    type="button"
    onClick={onTap}
    aria-label={hourLine(hour)}
    className={cn(
      "relative h-6 rounded-[3px]",
      LOOK_CLASS[hour.look],
      hour.now && "outline-foreground outline-2"
    )}
  >
    {hour.session && (
      <span className="bg-foreground absolute top-1/2 left-1/2 size-1.5 -translate-1/2 rounded-full" />
    )}
  </button>
)

export const ClockWeek = ({
  offset,
  onOffset,
  onDay,
}: {
  /** Weeks from this one: 0 is this week. */
  offset: number
  onOffset: (next: number) => void
  /** Opens a day on Today, by its offset from today. */
  onDay: (offset: number) => void
}): JSX.Element => {
  const { now, known } = useClockKnown()
  const today = dayOf(now)
  const start = weekStart(today, offset)
  const days = useMemo(
    () => weekOf(start, known, now, CLOCK_POLICY),
    [start, known, now]
  )
  // The hour tapped, by its start: read from this render's week, so the line
  // says what the grid now draws there.
  const [tapped, setTapped] = useState<number | null>(null)
  const line = useRef<HTMLParagraphElement>(null)
  const shown =
    tapped === null
      ? null
      : (days.flatMap((d) => d.hours).find((h) => h.from === tapped) ?? null)

  const canPrev = offset > -WEEK_REACH
  const canNext = offset < WEEK_REACH
  const previous = (): void => onOffset(offset - 1)
  const next = (): void => onOffset(offset + 1)
  const { attach } = usePager({
    canPrev,
    canNext,
    onPage: (to) => (to === "next" ? next() : previous()),
  })

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4 pb-6">
      <div ref={attach} className="flex flex-col gap-3">
        <header>
          <h1 className="text-xl font-bold tracking-tight">
            {W.week.title(offset)}
          </h1>
          <p className="text-muted-foreground text-sm">
            {W.week.range(dayAndDate(start), dayAndDate(start + 6))}
          </p>
        </header>
        <p className="text-muted-foreground text-sm">{W.week.hint}</p>
        <div className="grid grid-cols-[1.5rem_repeat(7,minmax(0,1fr))] gap-0.5">
          <span />
          {days.map(({ day }) => {
            const reach = day - today
            const open = Math.abs(reach) <= CLOCK_REACH
            return (
              <button
                key={day}
                type="button"
                disabled={!open}
                aria-label={dayAndDate(day)}
                onClick={() => onDay(reach)}
                className={cn(
                  "min-h-11 text-xs font-semibold",
                  day === today ? "text-foreground" : "text-muted-foreground"
                )}
              >
                {shortDay(day)}
              </button>
            )
          })}
          {Array.from({ length: 24 }, (_, h) => (
            <Row
              key={h}
              hour={h}
              days={days}
              onTap={(m) => {
                setTapped(m.from)
                // The line sits under the grid: bring it into view, as a tap on an early hour leaves it below.
                const at = line.current
                if (at !== null && "scrollIntoView" in at)
                  at.scrollIntoView({ block: "nearest" })
              }}
            />
          ))}
        </div>
        <p ref={line} className="min-h-10 text-sm" aria-live="polite">
          {shown === null ? W.week.tapHour : hourLine(shown)}
        </p>
        <section aria-label={W.week.key}>
          <ul className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
            {LOOKS.map((look) => (
              <li key={look} className="flex items-center gap-1.5">
                <span
                  className={cn("size-3 rounded-[3px]", LOOK_CLASS[look])}
                />
                {W.week.look(look)}
              </li>
            ))}
            <li className="flex items-center gap-1.5">
              <span className="bg-foreground size-1.5 rounded-full" />
              {W.week.session}
            </li>
          </ul>
        </section>
      </div>
      <PageControls
        page={offset + WEEK_REACH}
        pageCount={WEEK_REACH * 2 + 1}
        onPrevious={previous}
        onNext={next}
        label={W.week.pagerLabel}
      />
    </div>
  )
}

const Row = ({
  hour,
  days,
  onTap,
}: {
  hour: number
  days: ReturnType<typeof weekOf>
  onTap: (hour: Hour) => void
}): JSX.Element => (
  <>
    <span className="text-muted-foreground pr-1 text-right text-[10px] leading-6 tabular-nums">
      {hour % 3 === 0 ? String(hour) : ""}
    </span>
    {days.map(({ day, hours }) => {
      const cell = hours.at(hour)
      return cell === undefined ? (
        <span key={day} />
      ) : (
        <Cell key={day} hour={cell} onTap={() => onTap(cell)} />
      )
    })}
  </>
)
