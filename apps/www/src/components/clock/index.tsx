/**
 * Clock's Timesheet (#3706, CLK3; behind the Now face since #3845), on the
 * phone. One day at a time, today first, turned by the pager (GES5) between
 * a week back and a week ahead. Today shows what is not said yet, the plan's
 * line, the day hour by hour and how the kept plan held up; a day before
 * shows what happened against its plan, a day ahead the plan Clock would
 * make now. What is under way, and changing it, is the Now face's
 * (`./now`).
 *
 * Before now it lists what was said, what apps recorded and the day's facts,
 * with where the phone was as lines of their own and Clock's guesses for
 * time not said in their own list, Unconfirmed time (RD2,
 * `lib/clock/timesheet`): a place is never an activity, and a guess is never
 * a report.
 *
 * A tap on a block opens what it asks (CLK4): "What happened here?" before
 * now, a skip or its undo for planned practice, an app's own record as it is;
 * the not-said line opens Fill in, and a guess's Review opens the gap review
 * on just its own time.
 *
 * It reads a snapshot and says what was done: the records
 * (`lib/clock/records`) and the season home last gave (`lib/clock/season-home`,
 * asked each time the screen opens or the day turns), read with `lib/clock`'s pure views. The one thing
 * it writes on its own is today's plan, kept the first time Clock opens the
 * day (`planToKeep`, C1755), and a re-plan when the owner asks.
 */
import type { JSX } from "react"
import { useLayoutEffect, useState, useSyncExternalStore } from "react"
import { Button, Notice, PageControls, usePager } from "@some-ui/shared"

import type { Block } from "@/lib/clock/blocks"
import type { FillLine } from "@/lib/clock/correct"
import { askOf, fillLines } from "@/lib/clock/correct"
import type { DayView } from "@/lib/clock/day"
import { dayView } from "@/lib/clock/day"
import { factsChangedSince } from "@/lib/clock/plan-version"
import { CLOCK_REACH } from "@/lib/clock/reach"
import type { HeldUp } from "@/lib/clock/reckon"
import { gaps, heldUp } from "@/lib/clock/reckon"
import { sensedNow } from "@/lib/clock/sensed-places"
import type { SensedSpan, SensedSpans } from "@/lib/clock/sensors"
import { dateOf, timeOf } from "@/lib/clock/time"
import type { Guessed } from "@/lib/clock/timesheet"
import { guessName, reviewBlock, timesheetOf } from "@/lib/clock/timesheet"
import {
  keepTodaysPlan,
  planRefusedOn,
  replanToday,
  subscribeTodaysPlan,
} from "@/lib/clock/today"
import { dayOf } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

import type { Asking } from "./correct-sheet"
import { CorrectSheet } from "./correct-sheet"
import { DaySaid } from "./day-said"
import { FillSheet } from "./fill-sheet"
import { useClockKnown } from "./use-known"
import { useSensings } from "./use-sensings"

const W = CLOCK_WORDS

function dayName(offset: number, day: number): string {
  if (offset === 0) return W.day.today
  if (offset === -1) return W.day.yesterday
  if (offset === 1) return W.day.tomorrow
  // A week either way repeats a weekday, so a day further off says its date too.
  return dateOf(day).toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
  })
}

const BlockLines = ({ block }: { block: Block }): JSX.Element => (
  <>
    <time className="text-muted-foreground w-32 shrink-0 text-xs tabular-nums">
      {timeOf(block.from)}
      {block.endUnconfirmed === true ? null : `–${timeOf(block.until)}`}
    </time>
    <span className="flex min-w-0 flex-col">
      <span className="truncate text-sm">{block.label}</span>
      {block.source !== "free" && (
        <span className="text-muted-foreground text-xs">
          {block.endUnconfirmed === true
            ? W.timeline.openReport
            : block.past && block.source === "not-said"
              ? W.timeline.notSaid
              : W.source(block.source)}
        </span>
      )}
    </span>
  </>
)

/** A block, a button when tapping it asks something. */
const BlockRow = ({
  block,
  onTap,
}: {
  block: Block
  onTap: (() => void) | null
}): JSX.Element => (
  <li className={block.past ? undefined : "opacity-80"}>
    {onTap === null ? (
      <div className="flex gap-3 py-1.5">
        <BlockLines block={block} />
      </div>
    ) : (
      <button
        type="button"
        onClick={onTap}
        className="flex min-h-11 w-full gap-3 py-1.5 text-left"
      >
        <BlockLines block={block} />
      </button>
    )}
  </li>
)

/** Where the phone was: its own line, never an activity (RD2). */
const PlaceRow = ({ place }: { place: SensedSpan }): JSX.Element => (
  <li className="flex gap-3 border-l-2 border-dashed py-1.5 pl-2">
    <time className="text-muted-foreground w-30 shrink-0 text-xs tabular-nums">
      {timeOf(place.from)}–{timeOf(place.until)}
    </time>
    <span className="flex min-w-0 flex-col">
      <span className="truncate text-sm">
        {W.timeline.place(place.place)}
        <span className="text-muted-foreground"> · {W.timeline.placeTag}</span>
      </span>
      <span className="text-muted-foreground text-xs">
        {W.timeline.placeAbout(place.place, place.unended === true)}
      </span>
    </span>
  </li>
)

/** Clock's guess over time not said, each opening a review of just its own time (RD2). */
const Unconfirmed = ({
  lines,
  onReview,
}: {
  lines: ReadonlyArray<Guessed>
  onReview: (line: Guessed) => void
}): JSX.Element | null =>
  lines.length === 0 ? null : (
    <section aria-label={W.timeline.unconfirmed} className="space-y-1">
      <h2 className="text-sm font-medium">{W.timeline.unconfirmed}</h2>
      <p className="text-muted-foreground text-xs">
        {W.timeline.unconfirmedAbout}
      </p>
      <ul className="divide-y">
        {lines.map((line) => {
          const what = guessName(line)
          return (
            <li key={line.from} className="flex items-center gap-3 py-1.5">
              <time className="text-muted-foreground w-30 shrink-0 text-xs tabular-nums">
                {timeOf(line.from)}–{timeOf(line.until)}
              </time>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm italic">{what}</span>
                <span className="text-muted-foreground text-xs">
                  {W.timeline.guess}
                </span>
              </span>
              <Button
                variant="outline"
                className="h-11 shrink-0"
                aria-label={W.timeline.reviewLabel(
                  what,
                  timeOf(line.from),
                  timeOf(line.until)
                )}
                onClick={() => onReview(line)}
              >
                {W.timeline.review}
              </Button>
            </li>
          )
        })}
      </ul>
    </section>
  )

const HeldUpLines = ({
  h,
  today,
}: {
  h: HeldUp
  today: boolean
}): JSX.Element => (
  <section className="space-y-1">
    <h2 className="text-sm font-medium">{W.heldUp.title(today)}</h2>
    <ul className="text-muted-foreground space-y-0.5 text-sm">
      <li>{W.heldUp.asPlanned(h.asPlanned)}</li>
      <li>{W.heldUp.different(h.different.length)}</li>
      <li>{W.heldUp.notSaid(h.notSaid)}</li>
      <li>{W.heldUp.practice(h.practice.done, h.practice.planned)}</li>
    </ul>
  </section>
)

const DayCard = ({
  view,
  offset,
  refused,
  onReplan,
  onAsk,
  onFill,
  onSaid,
  sensed,
}: {
  view: DayView
  /** Each place's stretches, kept and under way. */
  sensed: SensedSpans
  offset: number
  /** Today's plan could not be kept on this phone. */
  refused: boolean
  onReplan: () => void
  onAsk: (asking: Asking) => void
  onFill: () => void
  /** What the day says once something said aloud is kept. */
  onSaid: (said: string) => void
}): JSX.Element => {
  const { world, kept } = view
  const { rows, unconfirmed } = timesheetOf(view, sensed)
  const today = view.when === "today"
  const notSaid = view.when === "future" ? [] : gaps(view.day, world)
  const notSaidMinutes = notSaid.reduce((t, g) => t + g.until - g.from, 0)
  const held = kept === null ? null : heldUp(kept, world)
  const changed =
    today &&
    kept !== null &&
    factsChangedSince(kept, world.facts, world.policy, world.now)
  const firstAhead = rows.findIndex((r) => r.k === "block" && !r.block.past)
  return (
    <article className="flex flex-col gap-3">
      <header>
        <h1 className="text-xl font-bold tracking-tight">
          {dayName(offset, view.day)}
        </h1>
        <p className="text-muted-foreground text-sm">
          {dateOf(view.day).toLocaleDateString(undefined, {
            month: "long",
            day: "numeric",
          })}
        </p>
      </header>
      {notSaidMinutes >= world.policy.notSaidLine && (
        <Button
          variant="outline"
          className="h-auto min-h-11 justify-between gap-2 py-2 text-left whitespace-normal"
          onClick={onFill}
        >
          <span>
            {W.notSaid(
              notSaidMinutes,
              notSaid
                .slice(0, 2)
                .map((g) => `${timeOf(g.from)}–${timeOf(g.until)}`),
              notSaid.length > 2
            )}
          </span>
          <span className="shrink-0">{W.fill.open}</span>
        </Button>
      )}
      {view.when === "future" ? (
        <p className="text-muted-foreground text-sm">
          {W.plan.ahead(dayName(offset, view.day))}
        </p>
      ) : kept === null || held === null ? (
        <p className="text-muted-foreground text-sm">
          {!today ? W.plan.none : refused ? W.plan.refused : W.plan.unkept}
        </p>
      ) : (
        <p className="text-muted-foreground text-sm">
          {W.plan.line(
            today,
            held.practice.done,
            held.practice.skipped,
            held.practice.planned
          )}
          {" · "}
          {W.plan.version(kept.v, timeOf(kept.madeAt))}
        </p>
      )}
      {changed && (
        <Button
          variant="outline"
          className="h-11 justify-between"
          onClick={onReplan}
        >
          <span>{W.plan.factsChanged}</span>
          <span>{W.plan.replan} ›</span>
        </Button>
      )}
      <section aria-label={W.timeline.label} className="space-y-1">
        {view.when !== "future" && (
          <p className="text-muted-foreground text-xs">{W.timeline.about}</p>
        )}
        <ol className="divide-y">
          {rows.map((r, i) => {
            if (r.k === "place")
              return (
                <PlaceRow
                  key={`place ${r.place.place} ${String(r.place.from)}`}
                  place={r.place}
                />
              )
            const ask = askOf(r.block, view)
            return (
              <BlockAndMark
                key={r.block.from}
                block={r.block}
                mark={today && i === firstAhead ? timeOf(world.now) : null}
                onTap={
                  ask === null
                    ? null
                    : (): void => onAsk({ block: r.block, ask })
                }
              />
            )
          })}
        </ol>
      </section>
      <Unconfirmed
        lines={unconfirmed}
        onReview={(line) => {
          const block = reviewBlock(line)
          const ask = askOf(block, view)
          if (ask !== null) onAsk({ block, ask })
        }}
      />
      {held !== null && <HeldUpLines h={held} today={today} />}
      {view.when !== "future" && <DaySaid day={view.day} onSaved={onSaid} />}
    </article>
  )
}

const BlockAndMark = ({
  block,
  mark,
  onTap,
}: {
  block: Block
  mark: string | null
  onTap: (() => void) | null
}): JSX.Element => (
  <>
    {mark !== null && (
      <li className="text-primary py-1 text-xs font-medium">
        {W.timeline.nowMark(mark)}
      </li>
    )}
    <BlockRow block={block} onTap={onTap} />
  </>
)

/** Today and the days around it, one at a time. */
export const ClockTimesheet = ({
  offset,
  onOffset,
  onNow,
}: {
  /** Days from today: 0 is today. */
  offset: number
  onOffset: (next: number) => void
  /** Back to the Now face. */
  onNow: () => void
}): JSX.Element => {
  const { now, known, policy } = useClockKnown()
  const sensed = sensedNow(known.happened.sensed, useSensings(), now)
  const today = dayOf(now)
  const view = dayView(today + offset, known, now, policy)
  const [asking, setAsking] = useState<Asking | null>(null)
  const [filling, setFilling] = useState<ReadonlyArray<FillLine> | null>(null)
  const [said, setSaid] = useState<string | null>(null)

  // Today's plan is kept the first time Clock opens the day (C1755).
  // Before paint, so the first open never shows the plan as not yet kept.
  useLayoutEffect(keepTodaysPlan, [today])
  const refused =
    useSyncExternalStore(subscribeTodaysPlan, planRefusedOn) === today

  const onReplan = (): void => {
    if (view.kept === null) return
    const madeAt = replanToday(view.kept, known.facts)
    setSaid(
      madeAt === null ? W.plan.notReplanned : W.plan.replanned(timeOf(madeAt))
    )
  }

  const canPrev = offset > -CLOCK_REACH
  const canNext = offset < CLOCK_REACH
  const previous = (): void => onOffset(offset - 1)
  const next = (): void => onOffset(offset + 1)
  const { attach } = usePager({
    canPrev,
    canNext,
    onPage: (to) => (to === "next" ? next() : previous()),
  })

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4 pb-6">
      {said !== null && <Notice onDismiss={() => setSaid(null)}>{said}</Notice>}
      <Button
        variant="outline"
        className="h-11 self-start rounded-full"
        onClick={onNow}
      >
        ‹ {W.now.back}
      </Button>
      <div ref={attach}>
        <DayCard
          view={view}
          offset={offset}
          refused={refused}
          onReplan={onReplan}
          onAsk={(next) => {
            setSaid(null)
            setAsking(next)
          }}
          onFill={() => {
            setSaid(null)
            setFilling(fillLines(view))
          }}
          onSaid={setSaid}
          sensed={sensed}
        />
      </div>
      <PageControls
        page={offset + CLOCK_REACH}
        pageCount={CLOCK_REACH * 2 + 1}
        onPrevious={previous}
        onNext={next}
        label={W.day.pagerLabel}
      />
      <CorrectSheet
        asking={asking}
        view={view}
        onClose={() => setAsking(null)}
        onSaved={(line) => {
          setAsking(null)
          setSaid(line)
        }}
      />
      <FillSheet
        lines={filling}
        view={view}
        onClose={() => setFilling(null)}
        onSaved={(line) => {
          setFilling(null)
          setSaid(line)
        }}
      />
    </div>
  )
}
