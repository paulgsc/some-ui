/**
 * Clock's headline at the top of the foyer (#3942, C2340): what Clock has
 * for now, opening Clock, and under it the practice Clock nudges toward,
 * opening it. It reads what Now reads (`nowOf`) and the reminder's day
 * (`clockDay`) and writes nothing: Now keeps today's plan when Clock opens.
 *
 * It holds still while the foyer is used (HS1): every line is always there
 * and changes only as the minute turns, never under a tap.
 */
import type { JSX } from "react"
import { BrandMark } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"
import { ChevronRight } from "lucide-react"

import { hasAudience } from "@/lib/build-profile"
import { dayView } from "@/lib/clock/day"
import type { Headline, Nudge } from "@/lib/clock/headline"
import { headlineOf, nudgeOf } from "@/lib/clock/headline"
import { HEADLINE_WORDS as W } from "@/lib/clock/headline-words"
import type { ModeTree } from "@/lib/clock/modes"
import { nowOf } from "@/lib/clock/now-say"
import { clockDay } from "@/lib/clock/nudge"
import { placeAt } from "@/lib/clock/sensed-places"
import type { Minute } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"
import { markWayIn } from "@/lib/practice-entry"
import { PRACTICE_HOME, wingHome } from "@/lib/wings"

import { useClockKnown } from "./use-known"
import { useSensings } from "./use-sensings"

const HEAD_ROW = "flex items-center gap-3 px-4 py-3"

const NUDGE_ROW =
  "text-muted-foreground flex min-h-11 items-center gap-2 border-t px-4 text-sm"

/** The headline over what it says: what the foyer draws, and what a test mounts. */
export const HeadlineView = ({
  modes,
  now,
  headline,
  nudge,
}: {
  modes: ModeTree
  now: Minute
  headline: Headline
  nudge: Nudge | null
}): JSX.Element => {
  const { what, how } = W.lines(headline, modes)
  // A3: a link to a phone route only where this build carries it.
  const apk = hasAudience("apk")
  const clock = apk ? wingHome("clock") : null
  const body = (
    <>
      <BrandMark tone="brand" className="size-12 shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-muted-foreground text-xs tracking-wide uppercase">
          {W.now(now)}
        </span>
        <strong className="truncate text-xl font-bold tracking-tight">
          {what}
        </strong>
        <span className="text-muted-foreground line-clamp-2 text-sm">
          {how}
        </span>
      </span>
    </>
  )
  return (
    <section
      aria-label={W.label}
      className="bg-card text-card-foreground flex flex-col rounded-3xl border"
    >
      {clock === null ? (
        <div className={HEAD_ROW}>{body}</div>
      ) : (
        <Link to={clock} className={HEAD_ROW}>
          {body}
          <ChevronRight aria-hidden className="text-muted-foreground size-5" />
        </Link>
      )}
      {nudge === null || !apk ? (
        <p className={NUDGE_ROW}>{W.nudge(nudge)}</p>
      ) : (
        <Link
          to={PRACTICE_HOME[nudge.practice]}
          // Clock's suggestion, though no offer of Now's (RD3b).
          onClick={() => markWayIn(nudge.practice, { route: "clock-offer" })}
          aria-label={`${W.nudge(nudge)}. ${W.open(nudge)}`}
          className={`${NUDGE_ROW} text-foreground font-medium`}
        >
          <span className="bg-brand size-2 shrink-0 rounded-full" />
          <span className="min-w-0 flex-1 truncate">{W.nudge(nudge)}</span>
          <ChevronRight aria-hidden className="text-muted-foreground size-4" />
        </Link>
      )}
    </section>
  )
}

/** The headline over what Clock knows now. */
export const ClockHeadline = (): JSX.Element => {
  const { now, known, records, policy } = useClockKnown()
  const sensings = useSensings()
  const view = dayView(dayOf(now), known, now, policy)
  return (
    <HeadlineView
      modes={policy.modes}
      now={now}
      headline={headlineOf(nowOf(view, placeAt(sensings, now)))}
      // As the reminder reads Clock's day (`readClockDay`): only once the
      // owner keeps anything in Clock.
      nudge={
        records.length === 0 ? null : nudgeOf(clockDay(known, now, policy), now)
      }
    />
  )
}
