/**
 * Clock's Today (#3845, CLOCK-LIVE): the Now face alone. The task under way
 * on its ring, how long so far against its usual length, and what Clock
 * predicts comes next (`lib/clock/now-face`). The place in the header turns
 * the face itself into the dial at its root ring (`./dial`, its shortcut
 * ribbon below), in place, never in a sheet (C2209); a task kept there is
 * what the face shows again, and what was kept is said in a Notice (HS1). The header's other three: Say your day, the Timesheet (the
 * days line by line, today first), and what Clock learned (Facts).
 *
 * When this phone's deck moment has come (`lib/clock/deck-shown`) and
 * something of today or yesterday is open, the gap deck comes up over the
 * face (`./deck-sheet`), never over the dial or Say your day, and never as
 * Clock opens: a moment come by then waits for the face to settle (C2204);
 * put away or finished, it comes back at a random moment later.
 *
 * It reads a snapshot and draws it. The one thing it writes on its own is
 * today's plan, kept the first time Clock opens the day (C1755), as the
 * Timesheet does: the face's next is read from it.
 */
import type { JSX } from "react"
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react"
import { useTheme } from "@/providers/theme"
import { cn } from "@some-ui/core-utils"
import {
  Button,
  Notice,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@some-ui/shared"
import { nightOf, sessionThemeProps } from "@some-ui/styles/theme"
import { ChevronDown, MapPin, Mic, Sheet as Rows, Sparkles } from "lucide-react"

import { dayView } from "@/lib/clock/day"
import { deckDays, deckOf } from "@/lib/clock/deck"
import {
  deckNext,
  deckOpened,
  deckShown,
  subscribeDeckNext,
  watchDeckReturns,
} from "@/lib/clock/deck-shown"
import { deckDue, settledOnOpen } from "@/lib/clock/deck-timing"
import type { Known } from "@/lib/clock/fold"
import { keepFromNow } from "@/lib/clock/keeping"
import type { Task } from "@/lib/clock/modes"
import { nowFace } from "@/lib/clock/now-face"
import type { ClockPolicy } from "@/lib/clock/policy"
import { placeAt } from "@/lib/clock/sensed-places"
import type { SensedPlace } from "@/lib/clock/sensors"
import { minuteOf } from "@/lib/clock/time"
import { keepTodaysPlan } from "@/lib/clock/today"
import type { Minute } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

import { DaySaid } from "./day-said"
import { DeckSheet } from "./deck-sheet"
import { Dial } from "./dial"
import { ModeGlyph } from "./glyphs"
import { NowDial } from "./now-face"
import { useClockKnown } from "./use-known"
import { useSensings } from "./use-sensings"

const W = CLOCK_WORDS.now

const Icon = ({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: JSX.Element
}): JSX.Element => (
  <Button
    variant="outline"
    size="icon"
    aria-label={label}
    title={label}
    className="size-11 shrink-0 rounded-full"
    onClick={onClick}
  >
    {children}
  </Button>
)

type Leave = {
  onTimesheet: () => void
  onLearned: () => void
  /**
   * Whether the face is the dial now. The dial is an entry in the page's
   * history (C2209), so the phone's back leaves it for the face, as `‹ Now`
   * does.
   */
  dialing: boolean
  onDialing: (open: boolean) => void
}

/** The Now face over what Clock knows at `now`: what the screen draws, and what the ui-fit fixture mounts. */
export const NowView = ({
  now,
  known,
  policy,
  placeNow,
  deckIsDue,
  onDeckShown,
  onTimesheet,
  onLearned,
  dialing: dial,
  onDialing: setDial,
}: Leave & {
  now: Minute
  known: Known
  policy: ClockPolicy
  /** The place sensed now. */
  placeNow: SensedPlace | null
  /** This phone's moment for the gap deck has come. */
  deckIsDue: boolean
  /** The deck was put away or finished: it waits for its next moment. */
  onDeckShown: () => void
}): JSX.Element => {
  // Drawn in the person's theme's night, as the dial is (#3845).
  const night = nightOf(useTheme().resolved)
  const today = dayOf(now)
  const view = dayView(today, known, now, policy)
  const face = nowFace(view, placeNow)
  const cards = deckIsDue
    ? deckOf(
        deckDays(view.world).map((day) => dayView(day, known, now, policy))
      )
    : []
  // A moment that comes with nothing to ask is spent: the deck waits for the
  // next one, rather than coming up the instant a gap closes (when the dial
  // or Say your day is put away).
  const spend = useEffectEvent((): void => onDeckShown())
  const nothing = deckIsDue && cards.length === 0
  useEffect(() => {
    if (nothing) spend()
  }, [nothing])
  /** The routine step the dial opens on, when a step's mark was tapped. */
  const [ticking, setTicking] = useState<Task | undefined>(undefined)
  // Each opening starts the dial at the places again.
  const [opened, setOpened] = useState(0)
  const [saying, setSaying] = useState(false)
  const [said, setSaid] = useState<string | null>(null)
  const openDial = (): void => {
    setTicking(undefined)
    setOpened(opened + 1)
    setDial(true)
  }
  const themed = sessionThemeProps(night)
  return (
    <>
      {said !== null && <Notice onDismiss={() => setSaid(null)}>{said}</Notice>}
      <div
        data-theme={themed["data-theme"]}
        style={themed.style}
        className={cn(
          themed.className,
          "bg-background text-foreground mx-auto flex w-full max-w-md flex-col gap-4 rounded-3xl px-4 pt-3 pb-6"
        )}
      >
        <header className="flex items-center gap-2">
          {dial ? (
            <Button
              variant="outline"
              className="h-11 shrink-0 rounded-full"
              onClick={() => setDial(false)}
            >
              ‹ {W.back}
            </Button>
          ) : (
            <button
              type="button"
              aria-label={W.change}
              onClick={openDial}
              className="flex min-h-11 min-w-0 items-center gap-2 text-lg font-semibold"
            >
              {face.place === null ? (
                <MapPin aria-hidden className="text-muted-foreground size-6" />
              ) : (
                <ModeGlyph mode={face.place} className="size-6" />
              )}
              <span className="truncate">{W.at(face.place)}</span>
              <ChevronDown
                aria-hidden
                className="text-muted-foreground size-5 shrink-0"
              />
            </button>
          )}
          <span className="min-w-0 flex-1" />
          <Icon label={W.say} onClick={() => setSaying(true)}>
            <Mic aria-hidden className="size-5" />
          </Icon>
          {dial && (
            <Icon label={W.timesheet} onClick={onTimesheet}>
              <Rows aria-hidden className="size-5" />
            </Icon>
          )}
          <Icon label={W.learned} onClick={onLearned}>
            <Sparkles aria-hidden className="size-5" />
          </Icon>
        </header>
        {!dial && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              className="h-11 min-w-0 flex-1"
              onClick={openDial}
            >
              {face.live === null ? W.logActivity : W.switchActivity}
            </Button>
            <Button
              variant="outline"
              className="h-11 min-w-0 flex-1"
              onClick={onTimesheet}
            >
              <Rows aria-hidden className="size-4" />
              {W.timesheet}
            </Button>
          </div>
        )}
        {dial ? (
          <Dial
            key={opened}
            initialTask={ticking}
            run={
              face.routine === null
                ? undefined
                : {
                    routine: face.routine.routine,
                    start: face.routine.start,
                    undone: face.routine.steps
                      .filter((st) => st.state === "ahead")
                      .map((st) => st.task),
                    markable: face.routine.steps
                      .filter(
                        (st) =>
                          st.state === "ahead" ||
                          st.state === "ticked" ||
                          st.state === "skipped"
                      )
                      .map((st) => st.task),
                    since: face.live?.from ?? now,
                  }
            }
            night={night}
            now={now}
            known={known}
            policy={policy}
            onKept={(line) => {
              setDial(false)
              setSaid(line)
            }}
          />
        ) : (
          <NowDial
            face={face}
            onStep={(task) => {
              setTicking(task)
              setOpened(opened + 1)
              setDial(true)
            }}
            onAnswer={(yes) => {
              // What the hub asks about: a saying run into a fact, or the guess.
              const asked =
                face.live !== null && face.doubt !== null
                  ? face.live.task === null
                    ? null
                    : { task: face.live.task, label: face.live.label }
                  : face.guess
              if (!yes || asked === null) {
                openDial()
                return
              }
              const kept = keepFromNow(asked.task)
              setSaid(
                kept === "kept"
                  ? W.fromNow(asked.label)
                  : CLOCK_WORDS.notKept(kept)
              )
            }}
          />
        )}
      </div>
      <DeckSheet
        // Each sitting mounts afresh: its answers are counted from none.
        key={String(deckIsDue)}
        night={night}
        open={deckIsDue && cards.length > 0 && !dial && !saying}
        cards={cards}
        now={now}
        known={known}
        policy={policy}
        onKept={setSaid}
        onPutAway={(line) => {
          onDeckShown()
          setSaid(line)
        }}
      />
      <Sheet open={saying} onOpenChange={setSaying}>
        <SheetContent
          side="bottom"
          data-scroll-intent
          className={
            // scroll-intent: a day said aloud lists every take said for it, read top to bottom
            "max-h-[90dvh] overflow-y-auto rounded-t-3xl px-5 pt-6 pb-8"
          }
        >
          <SheetHeader className="px-0 text-left">
            {/* Say your day names itself in its section. */}
            <SheetTitle className="sr-only">{W.say}</SheetTitle>
          </SheetHeader>
          <DaySaid
            day={today}
            onSaved={(line) => {
              setSaying(false)
              setSaid(line)
            }}
          />
        </SheetContent>
      </Sheet>
    </>
  )
}

export const ClockNow = (leave: Leave): JSX.Element => {
  const { now, known, policy } = useClockKnown()
  // Today's plan is kept the first time Clock opens the day (C1755), before paint.
  useLayoutEffect(keepTodaysPlan, [dayOf(now)])
  // A deck due as Clock opens, or as the app comes back to it, waits for the
  // face to settle (C2204), so what the owner came to see, and a drag down,
  // land. Read from the minute it opened, so the first paint already has it
  // shut; kept before the face paints, for the deck's later moments.
  /* oxlint-disable owner-guard/no-mount-snapshot -- the minute Clock opened, read once: the open is what settles the deck */
  const [openedAt] = useState(() => minuteOf(new Date()))
  /* oxlint-enable owner-guard/no-mount-snapshot */
  useLayoutEffect(() => deckOpened(openedAt), [openedAt])
  useEffect(watchDeckReturns, [])
  const sensings = useSensings()
  const next = useSyncExternalStore(subscribeDeckNext, deckNext)
  return (
    <NowView
      now={now}
      known={known}
      policy={policy}
      placeNow={placeAt(sensings, now)}
      deckIsDue={deckDue(settledOnOpen(next, openedAt, policy), now)}
      onDeckShown={() => deckShown(now, policy)}
      {...leave}
    />
  )
}
