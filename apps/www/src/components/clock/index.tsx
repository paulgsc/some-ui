/**
 * Clock's Today (#3706, CLK3), on the phone. One day at a time, turned by the
 * pager (GES5) between a week back and a week ahead. Today shows the Now bar,
 * what is not said yet, the plan's line, the day hour by hour and how the
 * kept plan held up; a day before shows what happened against its plan, a
 * day ahead the plan Clock would make now.
 *
 * A tap on a block opens what it asks (CLK4): "What happened here?" before
 * now, a skip or its undo for planned practice, an app's own record as it is;
 * the not-said line opens Fill in.
 *
 * It reads a snapshot and says what was done: the records
 * (`lib/clock/records`) and the season home last gave (`lib/clock/season-home`,
 * asked each time the screen opens or the day turns), read with `lib/clock`'s pure views. The one thing
 * it writes on its own is today's plan, kept the first time Clock opens the
 * day (`planToKeep`, C1755), and a re-plan when the owner asks.
 */
import type { JSX } from "react"
import { useLayoutEffect, useState, useSyncExternalStore } from "react"
import { useTheme } from "@/providers/theme"
import { assertNever } from "@some-ui/core-utils"
import { Button, Notice, PageControls, usePager } from "@some-ui/shared"
import { nightOf } from "@some-ui/styles/theme"

import type { Block } from "@/lib/clock/blocks"
import { blocksOf } from "@/lib/clock/blocks"
import type { FillLine } from "@/lib/clock/correct"
import { askOf, fillLines } from "@/lib/clock/correct"
import type { DayView } from "@/lib/clock/day"
import { dayView } from "@/lib/clock/day"
import type { World } from "@/lib/clock/observed"
import { liveNow } from "@/lib/clock/observed"
import { factsChangedSince } from "@/lib/clock/plan-version"
import { CLOCK_REACH } from "@/lib/clock/reach"
import type { HeldUp } from "@/lib/clock/reckon"
import { gaps, heldUp } from "@/lib/clock/reckon"
import { dateOf, timeOf } from "@/lib/clock/time"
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
import { DialSheet } from "./dial-sheet"
import { FillSheet } from "./fill-sheet"
import { useClockKnown } from "./use-known"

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

/** What the Now bar says. */
function nowLine(world: World): string {
  const o = liveNow(world)
  switch (o.src) {
    case "practice": {
      return W.now.recording(W.practice(o.recorded.practice))
    }
    case "said": {
      const { kind, practice, note, from } = o.checkIn
      const what = practice === undefined ? W.kind(kind) : W.practice(practice)
      return W.now.since(
        note === undefined ? what : `${what} · ${note}`,
        timeOf(from)
      )
    }
    case "fact": {
      return W.now.fact(o.cell.label, W.source(o.cell.source))
    }
    case "none": {
      return W.now.nothing
    }
    default: {
      return assertNever(o)
    }
  }
}

const BlockLines = ({ block }: { block: Block }): JSX.Element => (
  <>
    <time className="text-muted-foreground w-24 shrink-0 text-xs tabular-nums">
      {timeOf(block.from)}–{timeOf(block.until)}
    </time>
    <span className="flex min-w-0 flex-col">
      <span className="truncate text-sm">{block.label}</span>
      {block.source !== "free" && (
        <span className="text-muted-foreground text-xs">
          {W.source(block.source)}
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
  onNow,
  onReplan,
  onAsk,
  onFill,
  onSaid,
}: {
  view: DayView
  offset: number
  /** Today's plan could not be kept on this phone. */
  refused: boolean
  onNow: () => void
  onReplan: () => void
  onAsk: (asking: Asking) => void
  onFill: () => void
  /** What the day says once something said aloud is kept. */
  onSaid: (said: string) => void
}): JSX.Element => {
  const { world, kept } = view
  const blocks = blocksOf(view)
  const today = view.when === "today"
  const notSaid = view.when === "future" ? [] : gaps(view.day, world)
  const notSaidMinutes = notSaid.reduce((t, g) => t + g.until - g.from, 0)
  const held = kept === null ? null : heldUp(kept, world)
  const changed =
    today &&
    kept !== null &&
    factsChangedSince(kept, world.facts, world.policy, world.now)
  const firstAhead = blocks.findIndex((b) => !b.past)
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
      {today && (
        <button
          type="button"
          onClick={onNow}
          className="bg-card flex flex-col items-start rounded-2xl p-4 text-left"
        >
          <span className="text-muted-foreground text-xs">{W.now.label}</span>
          <span className="font-medium">{nowLine(world)}</span>
          <span className="text-muted-foreground text-xs">{W.now.hint}</span>
        </button>
      )}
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
      <section aria-label={W.timeline.label}>
        <ol className="divide-y">
          {blocks.map((b, i) => {
            const ask = askOf(b, view)
            return (
              <BlockAndMark
                key={b.from}
                block={b}
                mark={today && i === firstAhead ? timeOf(world.now) : null}
                onTap={
                  ask === null ? null : (): void => onAsk({ block: b, ask })
                }
              />
            )
          })}
        </ol>
      </section>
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
export const ClockToday = ({
  offset,
  onOffset,
}: {
  /** Days from today: 0 is today. */
  offset: number
  onOffset: (next: number) => void
}): JSX.Element => {
  const { now, known, policy } = useClockKnown()
  // The dial's fine detail washes out on a light ground: it is drawn in the
  // person's theme's night (#3845).
  const night = nightOf(useTheme().resolved)
  const today = dayOf(now)
  const view = dayView(today + offset, known, now, policy)
  const [sheet, setSheet] = useState(false)
  // Each opening starts the dial at the places again.
  const [opened, setOpened] = useState(0)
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
      <div ref={attach}>
        <DayCard
          view={view}
          offset={offset}
          refused={refused}
          onNow={() => {
            setOpened(opened + 1)
            setSheet(true)
          }}
          onReplan={onReplan}
          onAsk={setAsking}
          onFill={() => setFilling(fillLines(view))}
          onSaid={setSaid}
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
      <DialSheet
        key={opened}
        night={night}
        open={sheet}
        now={now}
        known={known}
        policy={policy}
        onClose={() => setSheet(false)}
        onKept={(line) => {
          setSheet(false)
          setSaid(line)
        }}
      />
    </div>
  )
}
