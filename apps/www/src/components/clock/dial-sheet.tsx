/**
 * What are you doing? (#3845): the dial. Dial
 * the place and drill (the hub) down to the task, and a tap on its glyph
 * keeps it from now (C2208). Or take it through the hub or straight from the
 * ribbon to its time face, turn it back to when it started, and slide to
 * keep. The usual window is open, still going until the next one kept; a
 * window already past is pinned at both ends (the bubble). Keep this? names
 * what a window from the time face covers before it is kept. The layout holds still (HS1): the
 * slide's row, the face, the legend and the ribbon keep their heights at
 * every step, and what was kept is said in a Notice.
 *
 * It reads a snapshot (the records, now) and dispatches to the dial's pure
 * `step`; the one record it writes is the task kept.
 */
import type { JSX } from "react"
import { useMemo, useReducer, useState, useSyncExternalStore } from "react"
import { assertNever, cn } from "@some-ui/core-utils"
import {
  Button,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  usePager,
} from "@some-ui/shared"
import type { SessionThemeId } from "@some-ui/styles/theme"
import { sessionThemeProps } from "@some-ui/styles/theme"
import { MapPinned } from "lucide-react"

import { modeRecord } from "@/lib/clock/day"
import type { Window } from "@/lib/clock/dial"
import {
  AT_PLACES,
  awayFromHome,
  defaultStart,
  earliest,
  keptSpan,
  offers,
  step,
} from "@/lib/clock/dial"
import type { Kept } from "@/lib/clock/dial-kept"
import { keptSince, lastEnd } from "@/lib/clock/dial-kept"
import type { Known } from "@/lib/clock/fold"
import { keepStepMarks } from "@/lib/clock/keeping"
import type { Mode, Task } from "@/lib/clock/modes"
import { around, isTask, routineOf } from "@/lib/clock/modes"
import type { ClockPolicy } from "@/lib/clock/policy"
import { clockRecords, keepClockRecord } from "@/lib/clock/records"
import { ribbonOrder } from "@/lib/clock/ribbon"
import { homeAt, sensedSpans } from "@/lib/clock/sensed"
import { sensedHome, subscribeSensedHome } from "@/lib/clock/sensed-home"
import { stampNow } from "@/lib/clock/stamp"
import { timeOf } from "@/lib/clock/time"
import type { Minute } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

import { dialledAs, RingFace, TimeFace, whatOf } from "./dial-face"
import { ModeGlyph } from "./glyphs"
import type { Keeping } from "./keep-sheet"
import { KeepSheet } from "./keep-sheet"

const W = CLOCK_WORDS.dial

/** What the legend's subtitle says of a window. */
function windowLine(w: Window): string {
  switch (w.case) {
    case "open": {
      return `${W.startAt(timeOf(w.hand))} · ${W.stillGoing}`
    }
    case "pinned": {
      return `${W.startAt(timeOf(w.start))} · ${W.endAt(timeOf(w.hand))}`
    }
    case "closed": {
      return `${W.startAt(timeOf(w.start))} · ${W.endAt(timeOf(w.end))}`
    }
    default: {
      return assertNever(w)
    }
  }
}

/** Slide to keep: a deck of two, "not kept yet" and "kept", turned by the pager (C2135). */
const SlideToKeep = ({ onSlid }: { onSlid: () => void }): JSX.Element => {
  const { attach, offset } = usePager({
    canPrev: true,
    canNext: false,
    onPage: (to) => {
      if (to === "prev") onSlid()
    },
  })
  return (
    <div
      ref={attach}
      className="bg-muted relative flex h-12 items-center overflow-hidden rounded-full"
    >
      <span
        aria-hidden
        className="bg-primary absolute left-1 size-10 rounded-full"
        style={{ transform: `translateX(${String(Math.max(0, offset))}px)` }}
      />
      <button
        type="button"
        onClick={onSlid}
        className="text-muted-foreground w-full text-center text-sm"
      >
        {W.slide} ›
      </button>
    </div>
  )
}

/** The card a tap on a kept stretch opens: what it was, when, and whose record it is. */
const KeptCard = ({
  kept,
  onClose,
}: {
  kept: Kept
  onClose: () => void
}): JSX.Element => {
  const as = dialledAs(kept)
  const what = whatOf(kept)
  const open = kept.held.src === "said" && kept.held.checkIn.until === undefined
  return (
    <button
      type="button"
      onClick={onClose}
      className="bg-popover absolute inset-x-4 bottom-0 flex items-center gap-3 rounded-2xl border p-3 text-left shadow-md"
    >
      {as !== null && <ModeGlyph mode={as} placed className="size-8" />}
      <span className="flex min-w-0 flex-col">
        <span className="text-sm font-medium">
          {what} ·{" "}
          {open
            ? `${W.stillGoing}, ${timeOf(kept.from)}`
            : `${timeOf(kept.from)}–${timeOf(kept.until)}`}
        </span>
        <span className="text-muted-foreground text-xs">
          {as !== null && `${W.above(as)} · `}
          {kept.held.src === "practice"
            ? W.card.app
            : as === null
              ? W.card.said
              : W.card.dialled}
        </span>
      </span>
    </button>
  )
}

export const DialSheet = ({
  night,
  open,
  now,
  known,
  policy,
  onClose,
  onKept,
  initialTask,
  run,
}: {
  /**
   * The routine run under way, if one is (C2187, C2188): a step of it opened
   * here may be marked done with no time, or skipped; and keeping a task
   * outside the routine finishes it, its steps left undone marked skipped.
   */
  run?: {
    readonly routine: Mode
    readonly start: Minute
    readonly undone: ReadonlyArray<Task>
    /** The steps a mark may be kept for: those ahead, and those marked already. */
    readonly markable: ReadonlyArray<Task>
    /** When the step under way began: only a task kept from then on, still going, leaves it. */
    readonly since: Minute
  }
  /** A task to open on, at its time face: a routine step ticked on the Now face. */
  initialTask?: Task
  /** The session theme the dial is drawn in: the person's theme's night. */
  night: SessionThemeId
  open: boolean
  now: Minute
  known: Known
  policy: ClockPolicy
  onClose: () => void
  /** What the Now bar says once a task is kept. */
  onKept: (said: string) => void
}): JSX.Element => {
  const kept = useMemo(
    () =>
      keptSince(
        { facts: known.facts, happened: known.happened, policy, now },
        earliest(now)
      ),
    [known, policy, now]
  )
  const start = defaultStart(lastEnd(kept), now)
  const sensing = useSyncExternalStore(subscribeSensedHome, sensedHome)
  const homeNow = homeAt(sensing, now)
  // The sheet is keyed by each opening, so `initialTask` is read once, at its open.
  const [dial, dispatch] = useReducer(step, initialTask, (task) =>
    task === undefined
      ? AT_PLACES
      : step(AT_PLACES, { type: "task", task, defaultStart: start, homeNow })
  )
  const [card, setCard] = useState<Kept | null>(null)
  const [bubble, setBubble] = useState(false)
  const [keeping, setKeeping] = useState<Keeping | null>(null)
  const sensed = sensedSpans(known.happened.sensedHome, sensing)
  const ribbon = useMemo(
    () => ribbonOrder(known.happened.checkIns, now),
    [known, now]
  )
  const current = dial.at === "time" ? dial.task : ribbon[0]
  const { attach: ribbonAttach } = usePager({
    canPrev: true,
    canNext: true,
    onPage: (to) => {
      const task = around(ribbon, current, to === "next" ? 1 : -1)
      dispatch({ type: "task", task, defaultStart: start, homeNow })
    },
  })

  const keep = (k: Keeping): string | null => {
    const result = keepClockRecord(
      modeRecord(k.task, k, clockRecords(), stampNow())
    )
    if (result !== "kept") return CLOCK_WORDS.notKept(result)
    setKeeping(null)
    const kept = W.kept(
      W.mode(k.task),
      timeOf(k.from),
      k.until === undefined ? null : timeOf(k.until)
    )
    // Leaving the routine finishes it (C2188): what is left undone is skipped.
    if (
      run !== undefined &&
      routineOf(k.task) !== run.routine &&
      k.until === undefined &&
      k.from >= run.since
    ) {
      const finished = keepStepMarks(
        run.undone.map((task) => ({ task, mark: "skipped" as const })),
        run.start
      )
      onKept(
        finished === "kept"
          ? `${kept} · ${CLOCK_WORDS.now.finished(W.mode(run.routine), run.undone.length)}`
          : `${kept} · ${CLOCK_WORDS.notKept(finished)}`
      )
      return null
    }
    onKept(kept)
    return null
  }

  /** Marks the step opened here with no time of its own (C2187). */
  const markStep = (mark: "done" | "skipped"): void => {
    if (run === undefined || dial.at !== "time") return
    const result = keepStepMarks([{ task: dial.task, mark }], run.start)
    onKept(
      result === "kept"
        ? CLOCK_WORDS.now.marked(W.mode(dial.task), mark)
        : CLOCK_WORDS.notKept(result)
    )
  }

  const pickTask = (task: Task): void => {
    if (awayFromHome(task, homeNow)) return
    setCard(null)
    setBubble(false)
    dispatch({ type: "task", task, defaultStart: start, homeNow })
  }

  /**
   * A task's glyph tapped on a ring (C2208): it is what is happening now,
   * kept from this minute. An earlier start is said on its time face, through
   * the hub or the ribbon. A task away from home while home is sensed is only
   * marked, as the hub refuses it, and so is the task already under way, which
   * a tap must not start again; a refusal is said as a kept line is.
   */
  const pick = (mode: Mode): void => {
    const last = kept.at(-1)
    const running =
      last?.held.src === "said" &&
      last.held.checkIn.until === undefined &&
      last.held.checkIn.mode === mode
    if (!isTask(mode) || awayFromHome(mode, homeNow) || running) {
      dispatch({ type: "turn", mode })
      return
    }
    const refused = keep({ task: mode, from: now })
    if (refused !== null) onKept(refused)
  }

  const span = dial.at === "time" ? keptSpan(dial.window) : null
  const themed = sessionThemeProps(night)
  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (!next) onClose()
        }}
      >
        <SheetContent
          side="bottom"
          data-scroll-intent
          data-theme={themed["data-theme"]}
          style={themed.style}
          className={cn(
            themed.className,
            // scroll-intent: the dial read top to bottom; held sideways, its face passes the sheet's height
            "max-h-[96dvh] space-y-3 overflow-y-auto rounded-t-3xl px-5 pt-6 pb-8"
          )}
        >
          <SheetHeader className="px-0 text-left">
            <SheetTitle className="text-xl">{W.title}</SheetTitle>
          </SheetHeader>
          <div className="h-12">
            {dial.at === "time" && span !== null && (
              <SlideToKeep
                onSlid={() => setKeeping({ task: dial.task, ...span })}
              />
            )}
          </div>
          <div className="relative">
            {dial.at === "ring" ? (
              <RingFace
                under={dial.under}
                marked={dial.marked}
                homeNow={homeNow}
                onTurn={(mode) => dispatch({ type: "turn", mode })}
                onPick={pick}
                onHub={() =>
                  dispatch({ type: "hub", defaultStart: start, homeNow })
                }
              />
            ) : (
              <TimeFace
                task={dial.task}
                window={dial.window}
                kept={kept}
                now={now}
                onTurn={(minutes) => {
                  setCard(null)
                  dispatch({ type: "drag", minutes, now })
                }}
                onSettle={() => dispatch({ type: "settle", now })}
                onTapAt={(m) =>
                  setCard(kept.find((k) => m >= k.from && m < k.until) ?? null)
                }
                onHub={() => {
                  setCard(null)
                  dispatch({ type: "hub", defaultStart: start })
                }}
              />
            )}
            {dial.at === "time" && (
              <div className="absolute right-0 bottom-0 flex flex-col items-end gap-2">
                {bubble &&
                  run !== undefined &&
                  run.markable.includes(dial.task) &&
                  (["done", "skipped"] as const).map((mark) => (
                    <Button
                      key={mark}
                      variant="secondary"
                      className="h-11 shadow-md"
                      onClick={() => markStep(mark)}
                    >
                      {mark === "done"
                        ? CLOCK_WORDS.now.doneNoTime
                        : CLOCK_WORDS.now.skipStep}
                    </Button>
                  ))}
                {bubble &&
                  offers(dial.window).map((o) => (
                    <Button
                      key={o}
                      variant="secondary"
                      className="h-11 shadow-md"
                      onClick={() => {
                        setBubble(false)
                        dispatch(
                          o === "clear"
                            ? { type: "clear", defaultStart: start }
                            : { type: o }
                        )
                      }}
                    >
                      {W[o]}
                    </Button>
                  ))}
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={W.bubble}
                  aria-expanded={bubble}
                  className="size-12 rounded-full shadow-md"
                  onClick={() => setBubble(!bubble)}
                >
                  <MapPinned aria-hidden className="size-5" />
                </Button>
              </div>
            )}
            {card !== null && (
              <KeptCard kept={card} onClose={() => setCard(null)} />
            )}
          </div>
          <div className="flex h-12 flex-col items-center justify-center text-center">
            <span className="font-medium">
              {W.mode(dial.at === "ring" ? dial.marked : dial.task)}
            </span>
            <span className="text-muted-foreground text-xs">
              {dial.at === "ring"
                ? awayFromHome(dial.marked, homeNow)
                  ? W.homeHere
                  : W.above(dial.marked) || W.places
                : windowLine(dial.window)}
            </span>
          </div>
          <div
            ref={ribbonAttach}
            aria-label={W.ribbon}
            className="flex h-16 items-center justify-center gap-2 overflow-hidden"
          >
            {[-2, -1, 0, 1, 2].map((d) => {
              const task = around(ribbon, current, d)
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => pickTask(task)}
                  aria-disabled={awayFromHome(task, homeNow)}
                  className={cn(
                    "flex size-12 shrink-0 items-center justify-center rounded-full",
                    d === 0 && dial.at === "time" && "bg-accent",
                    awayFromHome(task, homeNow) && "opacity-30"
                  )}
                >
                  <ModeGlyph mode={task} className="size-7" />
                </button>
              )
            })}
          </div>
        </SheetContent>
      </Sheet>
      <KeepSheet
        night={night}
        sensed={sensed}
        initial={keeping}
        kept={kept}
        now={now}
        onCancel={() => setKeeping(null)}
        onKeep={keep}
      />
    </>
  )
}
