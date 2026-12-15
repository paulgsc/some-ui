/**
 * Clock's Now (#3938, CLOCK-RD1): prediction-first. With nothing said under
 * way, or once what was said has run past what Clock expects, Clock proposes
 * what is going on as tiles down the modes tree (`./now-tiles`), each saying
 * where it came from; the owner taps only the piece that's wrong and saves
 * when it started, in one tap when the guess is right. What was last said
 * stays under Last reported, its end unknown: the guess moves on, the record
 * doesn't (`lib/clock/now-say`). With something under way, Now shows it as
 * said, its expected end as an estimate, the routine's steps when it is one,
 * and Clock's guess of what comes next, which is never taken for the owner.
 *
 * Three intents, three ways in (#3937, rule 2): Save start time and Review
 * guess say a task from a start; Switch activity starts something else,
 * keeping the place (`./now-switch-sheet`); Edit start edits the entry in its
 * place (CLE1). Each says what saving does before Save, and Cancel writes
 * nothing. What was kept is said in a Notice (HS1).
 *
 * Under them, always drawn, the practice that fits now (#3933,
 * `./now-offer`): Open opens the practice and Not now sets it aside, and
 * neither says or ends anything.
 *
 * When this phone's deck moment has come and something of today or
 * yesterday is open, the gap deck comes up over Now (`./deck-sheet`), never
 * over Say your day, and never as Clock opens (C2204). The header goes to the
 * Timesheet, Say your day and what Clock learned.
 *
 * It reads a snapshot and draws it. The one thing it writes on its own is
 * today's plan, kept the first time Clock opens the day (C1755), as the
 * Timesheet does: the guess is read from it.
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
import { assertNever, cn } from "@some-ui/core-utils"
import {
  Badge,
  Button,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@some-ui/shared"
import { nightOf, sessionThemeProps } from "@some-ui/styles/theme"
import { Mic, Sheet as Rows, Sparkles } from "lucide-react"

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
import { keepStart, keepStartEdit, keepStepMarks } from "@/lib/clock/keeping"
import type { Mode, ModeTree, Task } from "@/lib/clock/modes"
import { placeOf } from "@/lib/clock/modes"
import type { NowFace } from "@/lib/clock/now-face"
import type { Intent, Proposal, Reported } from "@/lib/clock/now-say"
import {
  changeLayer,
  checkStart,
  expectedOf,
  layersOfProposal,
  leavingOf,
  nowOf,
  saidLayers,
  senseNow,
} from "@/lib/clock/now-say"
import { clockDay } from "@/lib/clock/nudge"
import { liveFacts } from "@/lib/clock/observed"
import type { PracticeOffer as PracticeOfferRead } from "@/lib/clock/offer"
import { offerOf } from "@/lib/clock/offer"
import { setAside, subscribeSetAside } from "@/lib/clock/offer-slot"
import type { ClockPolicy } from "@/lib/clock/policy"
import { placeAt } from "@/lib/clock/sensed-places"
import type { SensedPlace } from "@/lib/clock/sensors"
import { minuteOf, timeOf } from "@/lib/clock/time"
import { keepTodaysPlan } from "@/lib/clock/today"
import type { Minute } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

import { ClockNotice } from "@/components/clock/clock-notice"
import { DaySaid } from "./day-said"
import { DeckSheet } from "./deck-sheet"
import { PracticeOffer } from "./now-offer"
import { previewOf, StartSheet } from "./now-start-sheet"
import type { StepAnswer } from "./now-steps"
import { Steps } from "./now-steps"
import { SwitchSheet } from "./now-switch-sheet"
import { LayerSheet, Tiles } from "./now-tiles"
import { useClockKnown } from "./use-known"
import { useSensings } from "./use-sensings"

const W = CLOCK_WORDS.now

/** The quick starts under Save start time, in minutes back. */
const QUICK = [0, 5] as const
/** The quick picks on the start sheet. */
const SHEET_QUICK = [0, 5, 15] as const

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
  /** Open on the practice that fits now: its practice's home, reached by that offer. */
  onPractice: (offer: PracticeOfferRead) => void
}

/** A start sheet's opening: what it is for, what starts, and the time it opens on. */
type Starting = {
  readonly intent: Intent
  readonly what: string
  readonly initial?: Minute
  /** Each opening mounts the sheet afresh. */
  readonly n: number
}

/** The line under what is under way: how it stands against its target or usual length. */
function pillOf(live: NonNullable<NowFace["live"]>): string | null {
  switch (live.pill.case) {
    case "left": {
      return W.left(live.pill.minutes, live.pill.of)
    }
    case "calm": {
      return W.calm(live.pill.of)
    }
    case "costly": {
      return W.costly(live.pill.of, live.pill.cost)
    }
    case "none": {
      return null
    }
    default: {
      return assertNever(live.pill)
    }
  }
}

const Caption = ({
  title,
  now,
}: {
  title: string
  now: Minute
}): JSX.Element => (
  <div className="flex items-baseline justify-between gap-2">
    <span className="text-muted-foreground text-xs tracking-wide uppercase">
      {title}
    </span>
    <time className="text-muted-foreground text-xs">
      {W.nowAt(timeOf(now))}
    </time>
  </div>
)

/** Last reported (#3938): what was last said and since when, its end never invented. */
const LastReported = ({
  modes,
  reported,
  face,
  onEdit,
}: {
  modes: ModeTree
  reported: Reported
  face: NowFace
  onEdit: () => void
}): JSX.Element => {
  const what = W.what(reported.checkIn, modes)
  return (
    <section
      aria-label={W.lastReported}
      className="flex items-start justify-between gap-3 rounded-2xl border px-4 py-3"
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-muted-foreground text-xs tracking-wide uppercase">
          {W.lastReported}
        </span>
        <strong className="font-semibold">{what}</strong>
        <small className="text-muted-foreground">
          {`${W.startedAt(timeOf(reported.from))} · ${
            reported.stale ? W.endUnconfirmed : W.noEndYet
          }`}
        </small>
        {face.doubt !== null && (
          <small className="text-muted-foreground">
            {W.ranInto(face.doubt.fact, timeOf(face.doubt.since))}
          </small>
        )}
        {face.live !== null && pillOf(face.live) !== null && (
          <small className="text-muted-foreground">{pillOf(face.live)}</small>
        )}
      </div>
      <Button
        variant="link"
        className="h-11 shrink-0 px-0"
        aria-label={W.editWhat(what)}
        onClick={onEdit}
      >
        {W.edit}
      </Button>
    </section>
  )
}

/** Now over what Clock knows at `now`: what the screen draws, and what the ui-fit fixture mounts. */
export const NowView = ({
  now,
  known,
  policy,
  placeNow,
  deckIsDue,
  onDeckShown,
  onTimesheet,
  onLearned,
  onPractice,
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
  // Drawn in the person's theme's night (C2139).
  const night = nightOf(useTheme().resolved)
  const today = dayOf(now)
  const view = dayView(today, known, now, policy)
  const { world } = view
  const { modes } = policy
  const name = (mode: Mode): string => CLOCK_WORDS.dial.mode(mode, modes)
  const factAt = liveFacts(world)
  const read = nowOf(view, placeNow)
  const { face, reported, proposal: clocks, holding: live } = read
  // Practice that fits now (#3933): offered over what Now reads and the
  // reminder's day, and never while driving or only in the car.
  const aside = useSyncExternalStore(subscribeSetAside, setAside)
  const offer = offerOf(
    read,
    view,
    clockDay(known, now, policy),
    now,
    placeNow,
    policy,
    aside
  )
  // The owner's changes to Clock's proposal, kept while Clock still proposes
  // the same: once its guess moves on, so does the draft.
  const [draft, setDraft] = useState<{
    readonly of: Task
    readonly p: Proposal
  } | null>(null)
  // Clock's guess moved on: the draft goes with it, never to come back.
  if (draft !== null && draft.of !== clocks.task) setDraft(null)
  const proposal = senseNow(
    draft !== null && draft.of === clocks.task ? draft.p : clocks,
    placeNow
  )
  const [layer, setLayer] = useState<number | null>(null)
  const [starting, setStarting] = useState<Starting | null>(null)
  const [switching, setSwitching] = useState<number | null>(null)
  const [saying, setSaying] = useState(false)
  const [said, setSaid] = useState<string | null>(null)

  const cards = deckIsDue
    ? deckOf(
        deckDays(view.world).map((day) => dayView(day, known, now, policy))
      )
    : []
  // A moment that comes with nothing to ask is spent: the deck waits for the
  // next one, rather than coming up the instant a gap closes.
  const spend = useEffectEvent((): void => onDeckShown())
  const nothing = deckIsDue && cards.length === 0
  useEffect(() => {
    if (nothing) spend()
  }, [nothing])

  const busy = layer !== null || starting !== null || switching !== null

  /** Says `task` from `at`, still going; the refusal's words, or null once kept. */
  const sayStart = (task: Task, at: Minute): string | null => {
    const intent: Intent = { k: "say", task }
    const check = checkStart(intent, at, world, reported, factAt)
    if (check.k !== "ok")
      return previewOf(check, intent, name(task), null, now, modes)
    const started = keepStart(task, at, leavingOf(face, at))
    if (started.kept !== "kept") return CLOCK_WORDS.notKept(started.kept)
    const line = W.saved(name(task), timeOf(at))
    const f = started.finished
    setSaid(
      f === null
        ? line
        : `${line} ${
            f.kept === "kept"
              ? W.finished(name(f.routine), f.skipped)
              : CLOCK_WORDS.notKept(f.kept)
          }`
    )
    setDraft(null)
    setStarting(null)
    setSwitching(null)
    return null
  }

  /** One tap under Save start time: kept, or opened on the start sheet with why not. */
  const quickStart = (task: Task, back: number): void => {
    const at = now - back
    if (sayStart(task, at) !== null)
      setStarting({
        intent: { k: "say", task },
        what: name(task),
        initial: at,
        n: (starting?.n ?? 0) + 1,
      })
  }

  const openStart = (intent: Intent, what: string): void => {
    // A receipt from before never stands over a new edit (#3932).
    setSaid(null)
    setStarting({ intent, what, n: (starting?.n ?? 0) + 1 })
  }

  const editStart = (r: Reported): void =>
    openStart({ k: "edit", checkIn: r.checkIn }, W.what(r.checkIn, modes))

  const saveStart = (at: Minute, keepEnd: boolean): string | null => {
    if (starting === null) return null
    const { intent } = starting
    if (intent.k === "say") return sayStart(intent.task, at)
    const check = checkStart(intent, at, world, reported, factAt)
    if (check.k !== "ok")
      return previewOf(
        check,
        intent,
        starting.what,
        intent.checkIn.from,
        now,
        modes
      )
    const kept = keepStartEdit(
      intent.checkIn,
      at,
      keepEnd && check.before !== null ? check.before.checkIn : null
    )
    if (kept !== "kept") return CLOCK_WORDS.notKept(kept)
    setSaid(W.updated(starting.what, timeOf(at)))
    setStarting(null)
    return null
  }

  const answerStep = (task: Task, answer: StepAnswer): void => {
    const run = face.routine
    if (run === null) return
    if (answer === "now") {
      const refused = sayStart(task, now)
      if (refused !== null) setSaid(refused)
      return
    }
    const kept = keepStepMarks([{ task, mark: answer }], run.start)
    setSaid(
      kept === "kept" ? W.marked(name(task), answer) : CLOCK_WORDS.notKept(kept)
    )
  }

  const next = face.next
  const themed = sessionThemeProps(night)
  const layers = layersOfProposal(proposal, modes)
  const expected = expectedOf(proposal.task, world)
  return (
    <>
      {said !== null && (
        <ClockNotice
          line={said}
          tone="neutral"
          onDismiss={() => setSaid(null)}
        />
      )}
      <div
        data-theme={themed["data-theme"]}
        style={themed.style}
        className={cn(
          themed.className,
          "bg-background text-foreground mx-auto flex w-full max-w-md flex-col gap-4 rounded-3xl px-4 pt-3 pb-6"
        )}
      >
        <header className="flex items-center gap-2">
          <Button
            variant="outline"
            className="h-11 shrink-0 rounded-full"
            onClick={onTimesheet}
          >
            <Rows aria-hidden className="size-4" />
            {W.timesheet}
          </Button>
          <span className="min-w-0 flex-1" />
          <Icon label={W.say} onClick={() => setSaying(true)}>
            <Mic aria-hidden className="size-5" />
          </Icon>
          <Icon label={W.learned} onClick={onLearned}>
            <Sparkles aria-hidden className="size-5" />
          </Icon>
        </header>
        {live !== null ? (
          <section aria-label={W.recorded} className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-semibold">{W.recorded}</h2>
              <Badge variant="secondary">
                {CLOCK_WORDS.source(live.source)}
              </Badge>
            </div>
            <div className="flex flex-col gap-3 rounded-3xl border p-3">
              <Caption title={W.underWay} now={now} />
              {live.task === null ? (
                <p className="text-lg font-semibold">{live.label}</p>
              ) : (
                <Tiles
                  modes={modes}
                  layers={saidLayers(live.task, modes)}
                  held={CLOCK_WORDS.source(live.source)}
                  onLayer={() => undefined}
                />
              )}
              <p className="text-muted-foreground text-sm">
                {W.inToday(timeOf(live.from))}
              </p>
            </div>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="text-muted-foreground">{W.expectedEnd}</span>
              <span className="text-right">
                {live.until !== null
                  ? W.around(timeOf(live.until))
                  : (live.target ?? live.usual) === null
                    ? W.noUsual
                    : W.around(
                        timeOf(live.from + (live.target ?? live.usual ?? 0))
                      )}
                {pillOf(live) !== null && (
                  <>
                    <br />
                    <small className="text-muted-foreground">
                      {pillOf(live)}
                    </small>
                  </>
                )}
              </span>
            </div>
            {face.routine !== null && (
              <Steps modes={modes} run={face.routine} onAnswer={answerStep} />
            )}
            <div className="flex gap-2">
              <Button
                className="h-11 min-w-0 flex-1"
                onClick={() => {
                  setSaid(null)
                  setSwitching((switching ?? 0) + 1)
                }}
              >
                {W.switchActivity}
              </Button>
              {reported !== null && (
                <Button
                  variant="outline"
                  className="h-11 min-w-0 flex-1"
                  onClick={() => editStart(reported)}
                >
                  {W.editStart}
                </Button>
              )}
            </div>
            {next?.task != null && next.task !== live.task && (
              <section
                aria-label={W.guessNext}
                className="flex items-center justify-between gap-3 rounded-2xl border border-dashed px-4 py-3"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-muted-foreground text-xs tracking-wide uppercase">
                    {W.guessNext}
                  </span>
                  <strong className="font-semibold">{next.label}</strong>
                  <small className="text-muted-foreground">
                    {`${timeOf(next.at)} · ${W.notRecorded}`}
                  </small>
                </div>
                <Button
                  variant="outline"
                  className="h-11 shrink-0"
                  onClick={() => {
                    const task = next.task
                    if (task !== null) openStart({ k: "say", task }, name(task))
                  }}
                >
                  {W.reviewGuess}
                </Button>
              </section>
            )}
          </section>
        ) : (
          <section aria-label={W.title} className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-semibold">{W.title}</h2>
              <Badge variant="outline">{W.notSaved}</Badge>
            </div>
            <div className="flex flex-col gap-3 rounded-3xl border p-3">
              <Caption title={W.suggestion} now={now} />
              <Tiles
                modes={modes}
                layers={layers}
                held={null}
                onLayer={(i) => {
                  setSaid(null)
                  setLayer(i)
                }}
              />
              <p className="text-muted-foreground text-sm">{W.tapWrong}</p>
            </div>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="text-muted-foreground">{W.expected}</span>
              <span>{expected === null ? W.noUsual : W.about(expected)}</span>
            </div>
            <section aria-label={W.saveStart} className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">{W.saveStart}</h3>
              <div className="flex gap-2">
                {QUICK.map((back) => (
                  <Button
                    key={back}
                    variant={back === 0 ? "default" : "outline"}
                    aria-label={W.quickAt(
                      back === 0 ? W.startNow : W.ago(back),
                      timeOf(now - back)
                    )}
                    className="h-14 min-w-0 flex-1 flex-col gap-0 px-2"
                    onClick={() => quickStart(proposal.task, back)}
                  >
                    <span>{back === 0 ? W.startNow : W.ago(back)}</span>
                    <small className="text-xs font-normal opacity-80">
                      {timeOf(now - back)}
                    </small>
                  </Button>
                ))}
                <Button
                  variant="outline"
                  className="h-14 min-w-0 flex-1 px-2"
                  onClick={() =>
                    openStart(
                      { k: "say", task: proposal.task },
                      name(proposal.task)
                    )
                  }
                >
                  {W.otherTime}
                </Button>
              </div>
            </section>
            <details className="rounded-2xl border px-4 py-3 text-sm">
              <summary className="min-h-6 cursor-pointer font-semibold">
                {W.why}
              </summary>
              <p className="text-muted-foreground mt-2">
                {W.basis(proposal.basis, modes)}
                {placeNow !== null && proposal.basis.k !== "place"
                  ? ` ${W.sensedNow(placeNow)}`
                  : ""}{" "}
                {W.guessOnly}
              </p>
            </details>
            {reported !== null && (
              <LastReported
                modes={modes}
                reported={reported}
                face={face}
                onEdit={() => editStart(reported)}
              />
            )}
          </section>
        )}
        <PracticeOffer
          modes={modes}
          read={offer}
          now={now}
          onOpen={onPractice}
          onSetAside={setSaid}
        />
      </div>
      <LayerSheet
        modes={modes}
        night={night}
        task={proposal.task}
        layer={layer === null ? null : (layers[layer] ?? null)}
        index={layer ?? 0}
        placeNow={placeNow}
        onPick={(mode: Mode) => {
          if (layer !== null)
            setDraft({
              of: clocks.task,
              p: changeLayer(proposal, layer, mode, modes),
            })
          setLayer(null)
        }}
        onCancel={() => setLayer(null)}
      />
      {starting !== null && (
        <StartSheet
          key={starting.n}
          night={night}
          intent={starting.intent}
          what={starting.what}
          world={world}
          reported={reported}
          quick={SHEET_QUICK}
          {...(starting.initial === undefined
            ? {}
            : { initial: starting.initial })}
          onSave={saveStart}
          onCancel={() => setStarting(null)}
        />
      )}
      {switching !== null && (
        <SwitchSheet
          key={switching}
          modes={modes}
          night={night}
          open
          current={
            reported === null
              ? (face.live?.label ?? "")
              : W.what(reported.checkIn, modes)
          }
          currentTask={face.live?.task ?? null}
          place={
            face.live?.task == null
              ? (placeNow ?? placeOf(proposal.task))
              : placeOf(face.live.task)
          }
          placeNow={placeNow}
          onChoose={(task) => {
            setSwitching(null)
            openStart({ k: "say", task }, name(task))
          }}
          onCancel={() => setSwitching(null)}
        />
      )}
      <DeckSheet
        // Each sitting mounts afresh: its answers are counted from none.
        key={String(deckIsDue)}
        night={night}
        open={deckIsDue && cards.length > 0 && !busy && !saying}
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
  // A deck due as Clock opens, or as the app comes back to it, waits for
  // Now to settle (C2204). Read from the minute it opened, so the first
  // paint already has it shut; kept before Now paints, for later moments.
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
