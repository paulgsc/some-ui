/**
 * Clock's Facts (#3708, CLK5): what Clock knows, and how it guesses.
 *
 * - **Work shifts**, this week and next. Tapping a day gives its shift or
 *   marks it off (CLK12); a start can reach back to noon the day before
 *   (CLK13). Until the timesheet photo comes (CLK7), these are how Clock
 *   knows a shift at all.
 * - **The drive**, from the policy.
 * - **Games** ahead, from the season home gave.
 * - **Appointments and errands**, added with what each does to its day said
 *   before Add, and removed (C1757).
 * - **How Clock guesses**: each guess and its rule, how far off it has run
 *   lately, and a move Clock proposes when a bias has held for weeks, which
 *   the owner accepts or declines (CLK11). Accepted, it is the guess from
 *   then on; either answer is kept (`keepAnswerTo`).
 *
 * It reads a snapshot (`useClockKnown`) and keeps through `lib/clock/keeping`.
 * What was kept, or why not, is a Notice over the screen.
 */
import type { JSX, ReactNode } from "react"
import { useMemo, useState } from "react"
import {
  Button,
  Chip,
  Input,
  Label,
  Notice,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@some-ui/shared"
import { Minus, Plus } from "lucide-react"

import type { EventDraft } from "@/lib/clock/facts"
import { effectsOf, eventsAhead, gamesAhead, shiftsOf } from "@/lib/clock/facts"
import type { Kept } from "@/lib/clock/keeping"
import {
  keepAnswerTo,
  keepEvent,
  keepRemoval,
  keepRestore,
  keepShift,
} from "@/lib/clock/keeping"
import type { ModeTree, Task } from "@/lib/clock/modes"
import type { ClockPolicy } from "@/lib/clock/policy"
import type { TuneProposal } from "@/lib/clock/propose"
import { learned } from "@/lib/clock/propose"
import { CLOCK_NOTE_MAX } from "@/lib/clock/records"
import { leftUndone, remindOf } from "@/lib/clock/remind"
import { dateOf, timeOf } from "@/lib/clock/time"
import { TUNED } from "@/lib/clock/tune"
import type {
  ClockEvent,
  Day,
  Facts,
  Minute,
  PlanAnswer,
  RemindProposal,
  Shift,
  SplitProposal,
  Tune,
} from "@/lib/clock/types"
import { DAY, dayOf, STEP } from "@/lib/clock/types"
import { splitOf } from "@/lib/clock/usual"
import { weekStart } from "@/lib/clock/week"
import { CLOCK_WORDS } from "@/lib/clock/words"

import { SHIFT_BACK, TimeSelect } from "./time-select"
import { useClockKnown } from "./use-known"

const W = CLOCK_WORDS

/** A day as Facts names it: today, tomorrow, yesterday, or its date. */
function whenOf(day: Day, today: Day): string {
  if (day === today) return W.day.today
  if (day === today + 1) return W.day.tomorrow
  if (day === today - 1) return W.day.yesterday
  return dateOf(day).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  })
}

/** What the screen says over itself: a line, a refusal, or a removal it can take back. */
type Said = {
  readonly line: string
  readonly refused: boolean
  readonly undo?: ClockEvent
}

/** What a keep says: the line on success, or why not. */
const sayKept = (kept: Kept, line: string, undo?: ClockEvent): Said =>
  kept === "kept"
    ? { line, refused: false, ...(undo === undefined ? {} : { undo }) }
    : { line: W.notKept(kept), refused: true }

/** A shift's times, each saying so when it falls the day before or after. */
const shiftTimes = (shift: Shift, day: Day): string =>
  W.facts.shift(
    W.time(timeOf(shift.from), shift.from < day * DAY),
    W.time(timeOf(shift.until), false, shift.until >= (day + 1) * DAY)
  )

const nameOf = (e: ClockEvent): string =>
  e.note === "" ? W.facts.unnamed : e.note

const Section = ({
  title,
  children,
}: {
  title: string
  children: ReactNode
}): JSX.Element => (
  <section aria-label={title} className="bg-card space-y-2 rounded-2xl p-4">
    <h2 className="text-muted-foreground text-sm font-semibold">{title}</h2>
    {children}
  </section>
)

/** A shift to give, as the sheet opens on it. */
type Giving = { readonly day: Day; readonly shift: Shift | null }

/** Where a new shift's sheet opens: the usual 09:00–17:00. */
const usualShift = (day: Day): { from: Minute; until: Minute } => ({
  from: day * DAY + 9 * 60,
  until: day * DAY + 17 * 60,
})

const ShiftBody = ({
  initialGiving,
  today,
  onClose,
  onSaid,
}: {
  /** The day and its shift as the sheet opened: read once, then the owner's to change. */
  initialGiving: Giving
  today: Day
  onClose: () => void
  onSaid: (line: string) => void
}): JSX.Element => {
  const { day } = initialGiving
  const [span, setSpan] = useState(
    initialGiving.shift === null
      ? usualShift(day)
      : { from: initialGiving.shift.from, until: initialGiving.shift.until }
  )
  const [refused, setRefused] = useState<string | null>(null)
  const name = whenOf(day, today)
  const keep = (kept: Kept, line: string): void => {
    if (kept === "kept") onSaid(line)
    else setRefused(W.notKept(kept))
  }
  return (
    <>
      <SheetHeader className="px-0 text-left">
        <SheetTitle className="text-xl">{W.shiftSheet.title(name)}</SheetTitle>
      </SheetHeader>
      {refused !== null && (
        <Notice tone="danger" onDismiss={() => setRefused(null)}>
          {refused}
        </Notice>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="clock-shift-start">{W.shiftSheet.start}</Label>
          <TimeSelect
            id="clock-shift-start"
            value={span.from}
            day={day}
            upTo={(day + 1) * DAY - 5}
            back={SHIFT_BACK}
            onPick={(from) => setSpan({ ...span, from })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="clock-shift-end">{W.shiftSheet.end}</Label>
          <TimeSelect
            id="clock-shift-end"
            value={span.until}
            day={day}
            upTo={(day + 1) * DAY + DAY / 2}
            onPick={(until) => setSpan({ ...span, until })}
          />
        </div>
      </div>
      {span.until <= span.from && (
        <p className="text-muted-foreground text-sm">
          {W.eventSheet.effect({ k: "empty" }, timeOf)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          className="h-11 min-w-0 flex-1"
          disabled={span.until <= span.from}
          onClick={() =>
            keep(keepShift(day, { k: "shift", span }), W.shiftSheet.saved(name))
          }
        >
          {W.shiftSheet.save}
        </Button>
        <Button
          variant="outline"
          className="h-11"
          onClick={() =>
            keep(keepShift(day, { k: "off" }), W.shiftSheet.offSaved(name))
          }
        >
          {W.shiftSheet.off}
        </Button>
        <Button variant="ghost" className="h-11" onClick={onClose}>
          {W.shiftSheet.cancel}
        </Button>
      </div>
    </>
  )
}

/** The days an event can be added on: yesterday to three weeks ahead. */
const EVENT_DAYS = 21

/** Where a new appointment opens: tomorrow, 10:00–11:00. */
const draftFor = (today: Day): EventDraft => ({
  kind: "appointment",
  note: "",
  from: (today + 1) * DAY + 10 * 60,
  until: (today + 1) * DAY + 11 * 60,
})

const EventBody = ({
  initialDraft,
  today,
  facts,
  policy,
  onClose,
  onSaid,
}: {
  /** What the sheet opens with: read once, then the owner's to change. */
  initialDraft: EventDraft
  today: Day
  facts: Facts
  policy: ClockPolicy
  onClose: () => void
  onSaid: (line: string) => void
}): JSX.Element => {
  const [draft, setDraft] = useState(initialDraft)
  const [refused, setRefused] = useState<string | null>(null)
  const day = dayOf(draft.from)
  const effects = effectsOf(draft, facts, policy)
  const empty = draft.until <= draft.from
  const set = (next: Partial<EventDraft>): void =>
    setDraft({ ...draft, ...next })
  const moveTo = (to: Day): void => {
    const by = (to - day) * DAY
    set({ from: draft.from + by, until: draft.until + by })
  }
  const add = (): void => {
    const kept = keepEvent(draft)
    if (kept === "kept") onSaid(W.eventSheet.added(whenOf(day, today)))
    else setRefused(W.notKept(kept))
  }
  return (
    <>
      <SheetHeader className="px-0 text-left">
        <SheetTitle className="text-xl">{W.eventSheet.title}</SheetTitle>
      </SheetHeader>
      {refused !== null && (
        <Notice tone="danger" onDismiss={() => setRefused(null)}>
          {refused}
        </Notice>
      )}
      <div className="flex flex-wrap gap-2">
        {(["appointment", "errand"] as const).map((k) => (
          <Chip
            key={k}
            picked={draft.kind === k}
            onTap={() => set({ kind: k })}
          >
            {W.eventSheet[k]}
          </Chip>
        ))}
      </div>
      <div className="space-y-1">
        <Label htmlFor="clock-event-what">{W.eventSheet.what}</Label>
        <Input
          id="clock-event-what"
          value={draft.note}
          maxLength={CLOCK_NOTE_MAX}
          placeholder={W.eventSheet.whatPlaceholder}
          onChange={(e) => set({ note: e.target.value })}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="clock-event-day">{W.eventSheet.day}</Label>
        <select
          id="clock-event-day"
          value={day}
          onChange={(e) => moveTo(Number(e.currentTarget.value))}
          className="border-border bg-background h-11 w-full rounded-md border px-2 text-base"
        >
          {Array.from({ length: EVENT_DAYS }, (_, i) => today - 1 + i).map(
            (d) => (
              <option key={d} value={d}>
                {whenOf(d, today)}
              </option>
            )
          )}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="clock-event-from">{W.eventSheet.from}</Label>
          <TimeSelect
            id="clock-event-from"
            value={draft.from}
            day={day}
            upTo={(day + 1) * DAY - 5}
            onPick={(from) => set({ from })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="clock-event-to">{W.eventSheet.to}</Label>
          <TimeSelect
            id="clock-event-to"
            value={draft.until}
            day={day}
            upTo={(day + 1) * DAY}
            onPick={(until) => set({ until })}
          />
        </div>
      </div>
      <ul
        className="text-muted-foreground space-y-1 text-sm"
        aria-live="polite"
      >
        {effects.map((e) => (
          <li key={e.k}>{W.eventSheet.effect(e, timeOf)}</li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Button className="h-11 min-w-0 flex-1" disabled={empty} onClick={add}>
          {W.eventSheet.add}
        </Button>
        <Button variant="ghost" className="h-11" onClick={onClose}>
          {W.eventSheet.cancel}
        </Button>
      </div>
    </>
  )
}

/** A move Clock proposes, with Accept and Not now. */
const Asked = ({
  proposal,
  onAnswer,
}: {
  proposal: TuneProposal
  onAnswer: (decision: Tune["decision"]) => void
}): JSX.Element => (
  <div className="bg-muted space-y-2 rounded-xl p-3">
    <p className="text-sm">{W.facts.proposal(proposal, timeOf)}</p>
    <div className="flex gap-2">
      <Button
        className="h-11 min-w-0 flex-1"
        onClick={() => onAnswer("accepted")}
      >
        {W.facts.accept}
      </Button>
      <Button
        variant="outline"
        className="h-11"
        onClick={() => onAnswer("declined")}
      >
        {W.facts.notNow}
      </Button>
    </div>
  </div>
)

/**
 * A split Clock proposes (C2203), the owner naming the number: prefilled
 * with the usual on those days, moved five minutes at a time.
 */
const SplitAsked = ({
  modes,
  proposal,
  initialMinutes,
  onAnswer,
}: {
  modes: ModeTree
  proposal: SplitProposal
  initialMinutes: number
  onAnswer: (minutes: number, decision: PlanAnswer["decision"]) => void
}): JSX.Element => {
  const [minutes, setMinutes] = useState(initialMinutes)
  const by = (step: number): void =>
    setMinutes(Math.min(DAY, Math.max(STEP, minutes + step)))
  return (
    <div className="bg-muted space-y-2 rounded-xl p-3">
      <p className="text-sm">{W.facts.split(proposal, minutes, modes)}</p>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          className="size-11 shrink-0"
          aria-label={W.facts.less}
          onClick={() => by(-STEP)}
        >
          <Minus aria-hidden className="size-4" />
        </Button>
        <span className="min-w-0 flex-1 text-center font-semibold tabular-nums">
          {W.length(minutes)}
        </span>
        <Button
          variant="outline"
          size="icon"
          className="size-11 shrink-0"
          aria-label={W.facts.more}
          onClick={() => by(STEP)}
        >
          <Plus aria-hidden className="size-4" />
        </Button>
      </div>
      <div className="flex gap-2">
        <Button
          className="h-11 min-w-0 flex-1"
          onClick={() => onAnswer(minutes, "accepted")}
        >
          {W.facts.makeCase}
        </Button>
        <Button
          variant="outline"
          className="h-11"
          onClick={() => onAnswer(minutes, "declined")}
        >
          {W.facts.notNow}
        </Button>
      </div>
    </div>
  )
}

/** A step Clock proposes to point out (C2205), with Point it out and Not now. */
const RemindAsked = ({
  modes,
  proposal,
  onAnswer,
}: {
  modes: ModeTree
  proposal: RemindProposal
  onAnswer: (decision: PlanAnswer["decision"]) => void
}): JSX.Element => (
  <div className="bg-muted space-y-2 rounded-xl p-3">
    <p className="text-sm">{W.facts.remind(proposal, modes)}</p>
    <div className="flex gap-2">
      <Button
        className="h-11 min-w-0 flex-1"
        onClick={() => onAnswer("accepted")}
      >
        {W.facts.pointOut}
      </Button>
      <Button
        variant="outline"
        className="h-11"
        onClick={() => onAnswer("declined")}
      >
        {W.facts.notNow}
      </Button>
    </div>
  </div>
)

/** One of Facts' sheets, or none. */
type Open =
  | { readonly k: "shift"; readonly giving: Giving }
  | { readonly k: "event" }
  | null

export const ClockFacts = (): JSX.Element => {
  const { now, known, policy } = useClockKnown()
  const { facts } = known
  const today = dayOf(now)
  // Keyed on the day, not the minute: `learned` reads at the day's start.
  const learnt = useMemo(
    () => learned(known, policy, today),
    [known, policy, today]
  )
  // `splitOf` reads the runs over before today, so a split holds all day.
  const splits = useMemo(() => {
    const world = {
      facts: known.facts,
      happened: known.happened,
      policy,
      now,
    }
    return policy.modes.tasks.flatMap((task) => {
      const split = splitOf(task, world, known.answers)
      return split === null ? [] : [split]
    })
  }, [known, policy, now])
  // Read from the runs before today, as splits are: a reminder holds all day.
  const reminds = useMemo(() => {
    const world = {
      facts: known.facts,
      happened: known.happened,
      policy,
      now,
    }
    return policy.modes.tasks.flatMap((task) => {
      const remind = remindOf(task, world, known.answers)
      return remind === null ? [] : [remind]
    })
  }, [known, policy, now])
  /** Stops pointing out a step: the owner's later answer, declined, with what Clock counts now. */
  const stopRemind = (task: Task): void => {
    const counted = leftUndone(task, {
      facts: known.facts,
      happened: known.happened,
      policy,
      now,
    }) ?? { of: "remind" as const, task, missed: 0, ofRuns: 0 }
    setSaid(
      sayKept(
        keepAnswerTo(counted, "declined"),
        W.facts.remindStopped(task, policy.modes)
      )
    )
  }
  const answerRemind = (
    p: RemindProposal,
    decision: PlanAnswer["decision"]
  ): void =>
    setSaid(
      sayKept(
        keepAnswerTo(p, decision),
        decision === "accepted"
          ? W.facts.remindAccepted(p, policy.modes)
          : W.facts.remindDeclined(p, policy.usual.days / 7, policy.modes)
      )
    )
  const answerSplit = (
    p: SplitProposal,
    minutes: number,
    decision: PlanAnswer["decision"]
  ): void =>
    setSaid(
      sayKept(
        keepAnswerTo({ ...p, minutes }, decision),
        decision === "accepted"
          ? W.facts.splitAccepted(p, minutes, policy.modes)
          : W.facts.splitDeclined(p, policy.usual.days / 7, policy.modes)
      )
    )
  const [open, setOpen] = useState<Open>(null)
  const [said, setSaid] = useState<Said | null>(null)
  const close = (): void => setOpen(null)
  const saidThen = (line: string): void => {
    setOpen(null)
    setSaid({ line, refused: false })
  }
  const remove = (event: ClockEvent): void =>
    setSaid(sayKept(keepRemoval(event), W.facts.removed(nameOf(event)), event))
  const restore = (event: ClockEvent): void =>
    setSaid(sayKept(keepRestore(event), W.facts.restored(nameOf(event))))
  const answer = (p: TuneProposal, decision: Tune["decision"]): void =>
    setSaid(
      sayKept(
        keepAnswerTo(p, decision),
        decision === "accepted"
          ? W.facts.accepted(p, timeOf)
          : W.facts.declined(p, timeOf)
      )
    )

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4 pb-6">
      {said !== null && (
        <Notice
          tone={said.refused ? "danger" : "neutral"}
          onDismiss={() => setSaid(null)}
          action={
            said.undo === undefined
              ? undefined
              : {
                  label: W.facts.undo,
                  onClick: (): void => {
                    if (said.undo !== undefined) restore(said.undo)
                  },
                }
          }
        >
          {said.line}
        </Notice>
      )}
      <header>
        <h1 className="text-xl font-bold tracking-tight">{W.facts.title}</h1>
        <p className="text-muted-foreground text-sm">{W.facts.about}</p>
      </header>
      <Section title={W.facts.shifts}>
        <p className="text-muted-foreground text-sm">{W.facts.shiftsAbout}</p>
        {[0, 1].map((offset) => (
          <div key={offset} className="space-y-1">
            <h3 className="text-sm font-medium">{W.facts.week(offset)}</h3>
            <ul className="divide-y">
              {shiftsOf(weekStart(today, offset), 7, facts).map(
                ({ day, shift }) => (
                  <li key={day}>
                    <button
                      type="button"
                      onClick={() =>
                        setOpen({ k: "shift", giving: { day, shift } })
                      }
                      className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm"
                    >
                      <span className="font-medium">{whenOf(day, today)}</span>
                      <span className="text-muted-foreground">
                        {shift === null ? W.facts.off : shiftTimes(shift, day)}{" "}
                        ›
                      </span>
                    </button>
                  </li>
                )
              )}
            </ul>
          </div>
        ))}
      </Section>
      <Section title={W.facts.drive}>
        <p className="text-muted-foreground text-sm">
          {W.facts.driveAbout(policy.driveMinutes)}
        </p>
      </Section>
      <Section title={W.facts.games}>
        <ul className="text-muted-foreground space-y-1 text-sm">
          {gamesAhead(facts.games, now).map((g) => (
            <li key={g.id}>
              {W.facts.game(
                g.label,
                whenOf(dayOf(g.kickoff), today),
                timeOf(g.kickoff)
              )}
            </li>
          ))}
        </ul>
        {gamesAhead(facts.games, now).length === 0 && (
          <p className="text-muted-foreground text-sm">{W.facts.noGames}</p>
        )}
      </Section>
      <Section title={W.facts.events}>
        <ul className="divide-y">
          {eventsAhead(facts.events, today).map((e) => (
            <li
              key={e.id}
              className="flex items-center justify-between gap-3 py-2"
            >
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium">
                  {nameOf(e)}
                </span>
                <span className="text-muted-foreground text-xs">
                  {W.facts.event(
                    W.eventSheet[e.kind],
                    whenOf(dayOf(e.from), today),
                    timeOf(e.from),
                    timeOf(e.until)
                  )}
                </span>
              </span>
              <Button
                variant="outline"
                className="h-11"
                aria-label={W.facts.removeOne(nameOf(e))}
                onClick={() => remove(e)}
              >
                {W.facts.remove}
              </Button>
            </li>
          ))}
        </ul>
        {eventsAhead(facts.events, today).length === 0 && (
          <p className="text-muted-foreground text-sm">{W.facts.noEvents}</p>
        )}
        <Button className="h-11 w-full" onClick={() => setOpen({ k: "event" })}>
          {W.facts.add}
        </Button>
      </Section>
      <Section title={W.facts.guesses}>
        <p className="text-muted-foreground text-sm">{W.facts.guessesAbout}</p>
        <ul className="space-y-2">
          {W.facts.guess(policy, timeOf).map((g) => {
            const why = W.facts.unlearned[g.predictor]
            return (
              <li key={g.name} className="space-y-1 text-sm">
                <span className="font-medium">{g.name}</span>
                <span className="text-muted-foreground block text-xs">
                  {g.rule}
                </span>
                {why !== null && (
                  <span className="text-muted-foreground block text-xs">
                    {why}
                  </span>
                )}
                {learnt
                  .filter((l) => TUNED[l.param].predictor === g.predictor)
                  .map((l) => (
                    <div key={l.param} className="space-y-2">
                      <span className="block text-xs">
                        {W.facts.lately(
                          l.param,
                          l.lately,
                          policy.tune.leastMinutes
                        )}
                      </span>
                      {l.proposal !== null && (
                        <Asked
                          proposal={l.proposal}
                          onAnswer={(decision) => {
                            if (l.proposal !== null)
                              answer(l.proposal, decision)
                          }}
                        />
                      )}
                    </div>
                  ))}
              </li>
            )
          })}
        </ul>
      </Section>
      <Section title={W.facts.cases}>
        <p className="text-muted-foreground text-sm">{W.facts.casesAbout}</p>
        {policy.cases.length === 0 && splits.length === 0 && (
          <p className="text-sm">{W.facts.noCases}</p>
        )}
        {policy.cases.length > 0 && (
          <ul className="space-y-1 text-sm">
            {policy.cases.map((c) => (
              <li key={`${c.task} ${c.context} ${c.as}`}>
                {W.facts.case(c, policy.modes)}
              </li>
            ))}
          </ul>
        )}
        {splits.map((p) => (
          <SplitAsked
            key={`${p.task} ${p.context}`}
            modes={policy.modes}
            proposal={p}
            initialMinutes={p.minutes}
            onAnswer={(minutes, decision) => answerSplit(p, minutes, decision)}
          />
        ))}
      </Section>
      <Section title={W.facts.reminders}>
        <p className="text-muted-foreground text-sm">
          {W.facts.remindersAbout}
        </p>
        {policy.reminders.length === 0 && reminds.length === 0 && (
          <p className="text-sm">{W.facts.noReminders}</p>
        )}
        {policy.reminders.length > 0 && (
          <ul className="space-y-1 text-sm">
            {policy.reminders.map((task) => (
              <li key={task} className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  {W.facts.reminder(task, policy.modes)}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-11 shrink-0"
                  aria-label={W.facts.stopPointing(task, policy.modes)}
                  onClick={() => stopRemind(task)}
                >
                  {W.facts.stop}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {reminds.map((p) => (
          <RemindAsked
            key={p.task}
            modes={policy.modes}
            proposal={p}
            onAnswer={(decision) => answerRemind(p, decision)}
          />
        ))}
      </Section>
      <Sheet
        open={open !== null}
        onOpenChange={(next) => {
          if (!next) close()
        }}
      >
        <SheetContent
          side="bottom"
          data-scroll-intent
          className={
            // scroll-intent: one ask read top to bottom; its times and words pass a phone's height
            "max-h-[92dvh] space-y-4 overflow-y-auto rounded-t-3xl px-5 pt-6 pb-8"
          }
        >
          {open?.k === "shift" && (
            <ShiftBody
              key={open.giving.day}
              initialGiving={open.giving}
              today={today}
              onClose={close}
              onSaid={saidThen}
            />
          )}
          {open?.k === "event" && (
            <EventBody
              initialDraft={draftFor(today)}
              today={today}
              facts={facts}
              policy={policy}
              onClose={close}
              onSaid={saidThen}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}
