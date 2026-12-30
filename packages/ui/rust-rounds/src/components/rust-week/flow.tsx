/**
 * A week's tickets as a flow (RR25, #3249; RR29, #3257; the owner's
 * approved prototype, C690): each ticket read, then worked in its academy,
 * then voiced, every step of every ticket a page of one pager (`usePager`,
 * GES5) with Prev and Next beside it. Forks are not paged inside a step.
 *
 * - **Read:** the ticket, what it has to meet by id (S…, F…), the program
 *   and rustc's result, then each fork: the agent's options, one marked
 *   recommended, each with what it trades on and the model it rests on.
 * - **Academy:** the exercises, each naming the options it tests, never
 *   whether one is right (C694); one opens to its starter, what to try and
 *   what to have clarity on, and the owner ticks it worked at the desk.
 *   rustc's recorded answer is never shown (C672).
 * - **Voice:** RR24's per-point takes (`PointTakes`), with a pick at each
 *   fork (`DecisionPick`) and its line when folded; a fork left alone goes
 *   with the recommended, and says so.
 * - **The opening** (#3269), before the tickets: one page a question
 *   (`./opening`'s `OpeningPage`).
 *
 * It renders `lib/week-play/flow-runtime`'s state and forwards taps; every
 * word is `lib/week-play/words`' `flow`. A change the phone couldn't keep is
 * said by the week's screen (`RustWeek`), which outlasts these pages. Only
 * the step's own buttons mark a step (`lib/flow`'s `leave`); a swipe or a
 * tap on the step row only moves.
 */
import type { JSX, ReactNode } from "react"
import { useSyncExternalStore } from "react"
import { CommandsBubble } from "@rust-rounds/components/commands-bubble"
import { pointRecording, PointTakes } from "@rust-rounds/components/point-takes"
import {
  TourBody,
  WhatIfBody,
} from "@rust-rounds/components/rust-week/academy-item"
import { OpeningPage } from "@rust-rounds/components/rust-week/opening"
import { TicketProgram } from "@rust-rounds/components/rust-week/program"
import { ReadingPage } from "@rust-rounds/components/rust-week/reading-page"
import { Readings } from "@rust-rounds/components/rust-week/readings"
import { RealCode } from "@rust-rounds/components/rust-week/real-code"
import {
  cardSays,
  useReplies,
} from "@rust-rounds/components/rust-week/thoughts"
import { Ticked } from "@rust-rounds/components/rust-week/ticked"
import { WorkItThrough } from "@rust-rounds/components/rust-week/work-it-through"
import {
  DeskWorked,
  Tracker,
  useDeskWork,
} from "@rust-rounds/components/work-tracker"
import type { CommandsRuntime } from "@rust-rounds/lib/box-commands/runtime"
import { currentPick } from "@rust-rounds/lib/decisions"
import type { FlowStep } from "@rust-rounds/lib/flow"
import { stepStanding, ticked } from "@rust-rounds/lib/flow"
import type {
  AcademyItem,
  Starter,
  Ticket,
  Week,
} from "@rust-rounds/lib/formats/week"
import { academyKindOf, languageOf } from "@rust-rounds/lib/formats/week"
import type { WeekReadings } from "@rust-rounds/lib/readings"
import type {
  FlowRuntime,
  FlowState,
} from "@rust-rounds/lib/week-play/flow-runtime"
import type { HandOffRuntime } from "@rust-rounds/lib/week-play/hand-off"
import { openingOf, pointItem } from "@rust-rounds/lib/week-play/points"
import type {
  OpeningRuntime,
  RepliesRuntime,
} from "@rust-rounds/lib/week-play/runtime"
import type { SaidTakesRuntime } from "@rust-rounds/lib/week-play/said-takes"
import { frictionLine } from "@rust-rounds/lib/week-play/said-takes"
import type { WeekKind, WeekState } from "@rust-rounds/lib/week-play/spec"
import { isSent } from "@rust-rounds/lib/week-play/spec"
import type { FrictionStep } from "@rust-rounds/lib/week-play/take-of"
import { isSaidAtOnceLine } from "@rust-rounds/lib/week-play/take-of"
import { WEEK_WORDS } from "@rust-rounds/lib/week-play/words"
import type { HeldWeek } from "@rust-rounds/lib/weeks"
import { cn } from "@some-ui/core-utils"
import { LANGUAGE_FACTS } from "@some-ui/program-proof"
import {
  Button,
  CardLink,
  CardLinkBody,
  CodeCard,
  DecisionPick,
  PageControls,
  TakeItem,
  usePager,
} from "@some-ui/shared"
import type {
  BundleIntent,
  BundleMachine,
  BundleTakes,
  TakePatternSnapshot,
} from "@some-ui/voice-capture"
import { takeItemView } from "@some-ui/voice-capture"
import { ChevronLeft } from "lucide-react"

const WORDS = WEEK_WORDS
const FLOW = WEEK_WORDS.flow

export type FlowPagesProps = {
  readonly machine: BundleMachine<WeekKind>
  readonly state: WeekState
  readonly takes: BundleTakes
  readonly snapshot: TakePatternSnapshot
  readonly dispatch: (intent: BundleIntent<WeekKind>) => void
  readonly held: HeldWeek
  readonly flow: FlowRuntime
  /** The week's opening, where it is read and recorded first (#3269). */
  readonly opening: OpeningRuntime | null
  /** What's in the way at a step, said (RR33), where this build keeps it. */
  readonly friction: SaidTakesRuntime | null
  /** A reflection on an open reading, said (RR40), where this build keeps it. */
  readonly reflections: SaidTakesRuntime | null
  /** A ticket worked through with any model (RR35), where this build keeps it. */
  readonly handOff: HandOffRuntime | null
  /** The week's readings on this phone (RR40). */
  readonly readings: WeekReadings
  /** The routine's replies to what was said on them (RR40), where home serves them. */
  readonly replies: RepliesRuntime | null
  /** A step's commands for the owner's box (RR37), where the phone can copy. */
  readonly commands: CommandsRuntime | null
}

/** "1 · 2", the forks an exercise builds toward. */
const forksOf = (exercise: AcademyItem): string => exercise.forks.join(FLOW.dot)

/** The options an exercise tests, said: "fork 1's option B and fork 2's option A". */
const testsOf = (exercise: AcademyItem): string =>
  exercise.tests
    .map(({ fork, option }) => FLOW.academy.option(fork, option))
    .join(FLOW.academy.and)

const Keywords = ({ words }: { words: ReadonlyArray<string> }): JSX.Element => (
  <ul className="flex flex-wrap gap-1.5">
    {words.map((word) => (
      <li
        key={word}
        className="bg-muted rounded-full px-2 py-0.5 font-mono text-xs"
      >
        {word}
      </li>
    ))}
  </ul>
)

/** The ids a row cites, quietly. */
const Ids = ({ ids }: { ids: ReadonlyArray<string> }): JSX.Element => (
  <span className="text-muted-foreground font-mono text-xs">
    {ids.join(" ")}
  </span>
)

/** What the week has to meet, by id: the SLA, then the ticket's figures. */
const Constraints = ({
  week,
  ticket,
}: {
  week: Week
  ticket: Ticket
}): JSX.Element => (
  <section className="flex flex-col gap-1">
    <h3 className="text-sm font-semibold">{FLOW.read.meet}</h3>
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
      {[
        ...week.sla.map(({ id, what, target }) => ({
          id,
          text: `${what}: ${target}`,
        })),
        ...ticket.figures,
      ].map(({ id, text }) => (
        <div key={id} className="contents">
          <dt className="text-muted-foreground font-mono text-xs leading-5">
            {id}
          </dt>
          <dd className="[overflow-wrap:anywhere]">
            <Ticked text={text} />
          </dd>
        </div>
      ))}
    </dl>
  </section>
)

/** Each fork as the agent lists it: read, not picked (C695). */
const Forks = ({
  ticket,
  onRead,
  says,
}: {
  ticket: Ticket
  /** Opens reading `n` of the ticket. */
  onRead: (n: number) => void
  /** What reading `n`'s card says of a reply (`cardSays`). */
  says: (n: number) => string | null
}): JSX.Element => (
  <section className="flex flex-col gap-3">
    <h3 className="text-sm font-semibold">{FLOW.read.forks}</h3>
    {ticket.forks.map((fork, i) => (
      <article
        key={fork.question}
        className="bg-card flex flex-col gap-2 rounded-2xl p-3"
      >
        <p className="text-muted-foreground text-xs font-semibold">
          {FLOW.read.forkOf(i + 1, ticket.forks.length)}
        </p>
        <p className="font-semibold [overflow-wrap:anywhere]">
          <Ticked text={fork.question} />
        </p>
        <p className="text-muted-foreground text-xs">
          {FLOW.read.notAll(fork.options.length)}
        </p>
        <ol className="flex flex-col gap-2">
          {fork.options.map((option) => (
            <li
              key={option.id}
              className="border-border flex flex-col gap-0.5 border-t pt-2 text-sm"
            >
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-extrabold">{option.id}</span>
                {option.recommended && (
                  <span className="text-xs font-bold tracking-wide uppercase">
                    {FLOW.read.recommended}
                  </span>
                )}
                <span>
                  <span className="sr-only">{FLOW.read.cites} </span>
                  <Ids ids={option.cites} />
                </span>
              </p>
              <p className="font-semibold [overflow-wrap:anywhere]">
                <Ticked text={option.decision} />
              </p>
              <p className="[overflow-wrap:anywhere]">
                <Ticked text={option.why} />
              </p>
              <p className="text-muted-foreground text-xs">
                {FLOW.read.restsOn} <Ticked text={option.model.name} />
              </p>
            </li>
          ))}
        </ol>
        <Readings
          ticket={ticket}
          at={{ kind: "fork", fork: i + 1 }}
          onOpen={onRead}
          says={says}
        />
      </article>
    ))}
  </section>
)

const ReadPage = ({
  held,
  ticket,
  flow,
  handOff,
  commands,
  says,
}: {
  held: HeldWeek
  ticket: Ticket
  flow: FlowRuntime
  handOff: HandOffRuntime | null
  commands: CommandsRuntime | null
  /** What reading `n`'s card says of a reply (`cardSays`). */
  says: (n: number) => string | null
}): JSX.Element => {
  const forks = ticket.forks.some((fork) => fork.options.length > 0)
  const academy = ticket.academy.length > 0
  const toRead = (n: number): void => flow.dispatch({ type: "reading", n })
  return (
    <>
      <p>{ticket.spec}</p>
      <Constraints week={held.week} ticket={ticket} />
      <RealCode ticket={ticket} commands={commands} />
      <TicketProgram held={held} ticket={ticket} />
      <Readings
        ticket={ticket}
        at={{ kind: "ticket" }}
        onOpen={toRead}
        says={says}
      />
      {forks ? (
        <Forks ticket={ticket} onRead={toRead} says={says} />
      ) : (
        <section className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">{WORDS.speakTo}</h3>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            {ticket.forks.map(({ question }) => (
              <li key={question}>{question}</li>
            ))}
          </ol>
        </section>
      )}
      {handOff !== null && <WorkItThrough ticket={ticket} handOff={handOff} />}
      <Button
        size="lg"
        onClick={() => flow.dispatch({ type: "leave", how: "onward" })}
      >
        {academy
          ? FLOW.read.toAcademy
          : forks
            ? FLOW.read.toDecisions
            : FLOW.read.toVoice}
      </Button>
      {academy && (
        <Button
          variant="outline"
          onClick={() => flow.dispatch({ type: "leave", how: "toVoice" })}
        >
          {FLOW.read.skip}
        </Button>
      )}
    </>
  )
}

const AcademyPage = ({
  ticket,
  flow,
  view,
  week,
}: {
  ticket: Ticket
  flow: FlowRuntime
  view: FlowState
  week: string
}): JSX.Element => {
  const done = ticked(view.ticks, ticket.id)
  const desk = useDeskWork(week, ticket)
  const isWorked = done.size > 0 || desk.size > 0
  const standing = (n: number): ReactNode => {
    const work = desk.get(n)
    if (work !== undefined) return <DeskWorked work={work} />
    return done.has(n) ? FLOW.academy.atDesk : FLOW.academy.notYet
  }
  return (
    <>
      <p>{FLOW.academy.line}</p>
      <ol className="flex flex-col gap-2">
        {ticket.academy.map((exercise, i) => (
          <li key={exercise.title}>
            <CardLink asChild>
              <button
                type="button"
                onClick={() => flow.dispatch({ type: "exercise", n: i + 1 })}
              >
                <CardLinkBody className="gap-1">
                  <span className="text-muted-foreground text-xs font-semibold">
                    {FLOW.academy.head(
                      i + 1,
                      forksOf(exercise),
                      academyKindOf(exercise)
                    )}
                  </span>
                  <span className="font-semibold">
                    <Ticked text={exercise.title} />
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {FLOW.academy.tests(testsOf(exercise))}
                  </span>
                  <Keywords words={exercise.keywords} />
                  <span className="text-xs font-semibold">
                    {standing(i + 1)}
                  </span>
                </CardLinkBody>
              </button>
            </CardLink>
          </li>
        ))}
      </ol>
      <Button
        size="lg"
        variant={isWorked ? "default" : "outline"}
        onClick={() => flow.dispatch({ type: "leave", how: "onward" })}
      >
        {isWorked ? FLOW.academy.onward : FLOW.academy.skip}
      </Button>
    </>
  )
}

/** A starter's own part of its page: its program, its commands for the box, and what to try. */
const StarterBody = ({
  starter,
  commands,
  target,
}: {
  starter: Starter
  commands: CommandsRuntime | null
  target: { week: string; ticket: string; n: number }
}): JSX.Element => (
  <>
    <CodeCard
      code={starter.starter}
      language={languageOf(starter)}
      label={LANGUAGE_FACTS[languageOf(starter)].file}
      appearance="code"
    />
    {commands !== null && (
      <CommandsBubble
        commands={commands}
        target={{
          kind: "starter",
          ...target,
          language: languageOf(starter),
          starter: starter.starter,
        }}
      />
    )}
    <section className="flex flex-col gap-1">
      <h4 className="text-sm font-semibold">{FLOW.exercise.then}</h4>
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        {starter.tries.map((step) => (
          <li key={step}>
            <Ticked text={step} />
          </li>
        ))}
      </ol>
    </section>
  </>
)

/** One exercise, open: worked at the desk, never answered here. */
const ExercisePage = ({
  ticket,
  n,
  flow,
  view,
  commands,
  week,
  says,
}: {
  ticket: Ticket
  n: number
  flow: FlowRuntime
  view: FlowState
  commands: CommandsRuntime | null
  /** The week's id, which names the exercise's desk folder. */
  week: string
  /** What reading `n`'s card says of a reply (`cardSays`). */
  says: (n: number) => string | null
}): JSX.Element | null => {
  const exercise = ticket.academy[n - 1]
  const work = useDeskWork(week, ticket).get(n)
  if (exercise === undefined) return null
  const done = ticked(view.ticks, ticket.id).has(n)
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        onClick={() => flow.dispatch({ type: "exercise", n: null })}
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
        {FLOW.exercise.back}
      </Button>
      <p className="text-muted-foreground text-xs font-semibold">
        {[
          FLOW.exercise.head(
            ticket.id,
            n,
            ticket.academy.length,
            academyKindOf(exercise)
          ),
          FLOW.exercise.toward(forksOf(exercise)),
        ].join(FLOW.dot)}
      </p>
      <h3 className="text-xl font-extrabold text-balance">
        <Ticked text={exercise.title} />
      </h3>
      {exercise.tests.map(({ fork, option }) => {
        const listed = ticket.forks[fork - 1]?.options.find(
          (each) => each.id === option
        )
        return (
          <section
            key={`${fork}${option}`}
            className="bg-card flex flex-col gap-0.5 rounded-2xl p-3 text-sm"
          >
            <p className="text-muted-foreground text-xs font-semibold">
              {FLOW.exercise.tests(fork, option)}
            </p>
            {listed !== undefined && (
              <>
                <p className="font-semibold">
                  <Ticked text={listed.model.name} />
                </p>
                <p className="text-muted-foreground">
                  <Ticked text={listed.decision} />
                </p>
              </>
            )}
          </section>
        )
      })}
      <p>
        <Ticked text={exercise.why} />
      </p>
      <section className="flex flex-col gap-1">
        <h4 className="text-sm font-semibold">{FLOW.exercise.words}</h4>
        <Keywords words={exercise.keywords} />
      </section>
      {exercise.kind === "tour" ? (
        <TourBody tour={exercise} commands={commands} />
      ) : exercise.kind === "whatIf" ? (
        <WhatIfBody whatIf={exercise} week={week} commands={commands} />
      ) : (
        <StarterBody
          starter={exercise}
          commands={commands}
          target={{ week, ticket: ticket.id, n }}
        />
      )}
      <Readings
        ticket={ticket}
        at={{ kind: "academy", item: n }}
        onOpen={(reading) => flow.dispatch({ type: "reading", n: reading })}
        says={says}
      />
      <section className="flex flex-col gap-1">
        <h4 className="text-sm font-semibold">{FLOW.exercise.clarity}</h4>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {exercise.clarity.map((question) => (
            <li key={question}>
              <Ticked text={question} />
            </li>
          ))}
        </ul>
      </section>
      {/* What the desk measured needs no tick (RR43). */}
      {work === undefined ? (
        <Button
          size="lg"
          variant={done ? "outline" : "default"}
          disabled={done}
          onClick={() => flow.dispatch({ type: "tick", n })}
        >
          {done ? FLOW.exercise.ticked : FLOW.exercise.tick}
        </Button>
      ) : (
        <p className="font-semibold">
          <DeskWorked work={work} />
        </p>
      )}
    </>
  )
}

/** A fork's pick, at the head of its open point (`PointTakes`' `pointHead`). */
function forkPickAt(
  ticket: Ticket,
  view: FlowState,
  flow: FlowRuntime
): (n: number) => ReactNode {
  return (n: number): ReactNode => {
    const fork = ticket.forks[n - 1]
    if (fork === undefined || fork.options.length === 0) return null
    return (
      <DecisionPick
        options={fork.options.map((option) => ({
          ...option,
          decision: <Ticked text={option.decision} />,
        }))}
        picked={currentPick(view.picks, ticket.id, n)}
        onPick={(pick) => flow.dispatch({ type: "pick", fork: n, pick })}
        words={{
          label: fork.question,
          recommended: FLOW.voice.recommended,
          own: FLOW.voice.own,
          none: FLOW.voice.none,
        }}
      />
    )
  }
}

const VoicePage = (
  props: FlowPagesProps & { ticket: Ticket; view: FlowState; last: boolean }
): JSX.Element => {
  const { machine, state, ticket, flow, view } = props
  const forks = ticket.forks.some((fork) => fork.options.length > 0)
  const recording = pointRecording(state)
  const said = (n: number): boolean =>
    machine.answered(state, pointItem(ticket.id, n)) === "said" ||
    isSent(state.sent, pointItem(ticket.id, n))
  const summary = (n: number): string | null => {
    const fork = ticket.forks[n - 1]
    if (fork === undefined || fork.options.length === 0) return null
    const picked = currentPick(view.picks, ticket.id, n)
    const recommended = fork.options.find((each) => each.recommended)?.id ?? ""
    const head =
      picked === null
        ? FLOW.voice.byDefault(recommended)
        : picked.kind === "own"
          ? FLOW.voice.ownPick
          : FLOW.voice.pick(picked.option)
    return [head, said(n) ? FLOW.voice.said : FLOW.voice.notSaid].join(FLOW.dot)
  }
  const mine = ticket.forks.filter(
    (fork, i) =>
      fork.options.length > 0 &&
      currentPick(view.picks, ticket.id, i + 1) !== null
  ).length
  const withOptions = ticket.forks.filter((fork) => fork.options.length > 0)
  const next =
    props.held.week.tickets[
      props.held.week.tickets.findIndex(({ id }) => id === ticket.id) + 1
    ]
  return (
    <>
      {forks && !recording && <p>{FLOW.voice.line}</p>}
      <PointTakes
        key={ticket.id}
        {...props}
        ticket={ticket}
        {...(forks
          ? {
              heading: FLOW.voice.heading,
              pointSummary: summary,
              pointHead: forkPickAt(ticket, view, flow),
            }
          : {})}
      />
      {forks && !recording && (
        <p className="text-muted-foreground text-xs">
          {FLOW.voice.mine(mine, withOptions.length)}
        </p>
      )}
      {!recording && (
        <>
          <Button
            size="lg"
            variant="outline"
            onClick={() => flow.dispatch({ type: "review" })}
          >
            {WORDS.toReview}
          </Button>
          {!props.last && next !== undefined && (
            <Button
              variant="ghost"
              onClick={() => flow.dispatch({ type: "leave", how: "onward" })}
            >
              {FLOW.voice.next(next.id)}
            </Button>
          )}
        </>
      )}
    </>
  )
}

/**
 * The foot of a ticket's step (RR33, #4055): what's in the way at this
 * step, said, where this build keeps it, and "Stop here, keep it", which
 * sends what stands now where there is something to send. While a take of
 * what's in the way records, only its own row stays.
 */
const TicketFoot = ({
  machine,
  state,
  takes,
  snapshot,
  flow,
  friction,
  ticket,
  step,
}: FlowPagesProps & {
  ticket: Ticket
  step: FrictionStep
}): JSX.Element | null => {
  const line = frictionLine(state.draft.id, ticket.id, step)
  const saying = snapshot.answers === line
  if (state.busy && !saying) return null
  const view = takeItemView(snapshot, state.takes, line, takes.pattern.options)
  // Something to send: a take said, or a pick changed, since the last Send.
  const keepable = !state.busy && machine.missing(state) === null
  return (
    <footer className="flex flex-col gap-3 border-t pt-3">
      {friction !== null && (
        <section
          aria-label={FLOW.inTheWay.heading}
          className="flex flex-col gap-2"
        >
          <h3 className="text-sm font-semibold">{FLOW.inTheWay.heading}</h3>
          {!saying && (
            <p className="text-muted-foreground text-sm">
              {FLOW.inTheWay.line}
            </p>
          )}
          <TakeItem
            fullPage="phoneStorage"
            label={[ticket.id, FLOW.steps[step], FLOW.inTheWay.heading].join(
              FLOW.dot
            )}
            view={view}
            onTap={() =>
              friction.tap({ kind: "friction", ticket: ticket.id, step })
            }
            onPlay={(take) => takes.pattern.play(take)}
            onRedo={() =>
              friction.tap({ kind: "friction", ticket: ticket.id, step })
            }
          />
        </section>
      )}
      {keepable && (
        <Button
          variant="outline"
          onClick={() => flow.dispatch({ type: "stopHere" })}
        >
          {FLOW.stopHere}
        </Button>
      )}
    </footer>
  )
}

/** The step row: where the ticket's steps stand, each a way to it. */
const StepRow = ({
  steps,
  view,
  ticket,
  flow,
  week,
}: {
  steps: ReadonlyArray<FlowStep>
  view: FlowState
  ticket: Ticket
  flow: FlowRuntime
  week: string
}): JSX.Element => {
  const desk = useDeskWork(week, ticket)
  const worked = new Set([...ticked(view.ticks, ticket.id), ...desk.keys()])
  return (
    <nav aria-label={FLOW.stepsOf(ticket.id)} className="flex gap-1.5">
      {steps.flatMap((step, index) => {
        if (step.ticket !== ticket.id) return []
        const kept = stepStanding(view.marks, step)
        // An academy passed by here and worked at the desk since is worked.
        const isWorkedSince =
          step.step === "academy" && kept === "skipped" && desk.size > 0
        const standing = isWorkedSince ? "done" : kept
        // A step worked through is ticked beside its name ("Read ✓", C711);
        // the line below says the academy's count, or a step skipped.
        const line =
          step.step === "academy" && standing !== "skipped"
            ? FLOW.atDesk(worked.size, ticket.academy.length)
            : standing === "skipped"
              ? FLOW.standing.skipped
              : ""
        return [
          <button
            key={step.step}
            type="button"
            aria-current={index === view.at ? "step" : undefined}
            onClick={() => flow.dispatch({ type: "go", index })}
            className={cn(
              "flex min-h-11 min-w-0 flex-1 flex-col items-start justify-center overflow-hidden rounded-xl border px-2 py-1 text-left",
              index === view.at
                ? "border-brand bg-brand/10"
                : "border-border bg-card"
            )}
          >
            <span className="text-sm font-semibold">
              {FLOW.steps[step.step]}
              {standing === "done" && (
                <>
                  <span aria-hidden="true"> {FLOW.standing.done}</span>
                  <span className="sr-only">, {FLOW.doneSaid}</span>
                </>
              )}
            </span>
            {line !== "" && (
              <span className="text-muted-foreground w-full truncate text-xs">
                {line}
              </span>
            )}
          </button>,
        ]
      })}
    </nav>
  )
}

export const FlowPages = (props: FlowPagesProps): JSX.Element | null => {
  const { state, held, flow } = props
  const view = useSyncExternalStore(flow.subscribe, flow.getSnapshot)
  const replies = useReplies(props.replies)
  const { steps, at } = view
  // Any take under way, a point's or what's in the way, has the page to
  // itself: the header and the pager recede.
  const recording = state.busy
  // A take of what's in the way under way: the step's own content and its
  // ways onward recede too, so nothing moves the line from under its Stop,
  // which stays in the step's foot.
  const inTheWay = recording && isSaidAtOnceLine(props.snapshot.answers)
  const go = (index: number): void => flow.dispatch({ type: "go", index })
  const { attach } = usePager({
    canPrev: at > 0,
    canNext: at < steps.length - 1,
    // Nothing turns while a take records, or while an exercise or a reading is open.
    held: state.busy || view.exercise !== null || view.reading !== null,
    onPage: (to) => go(to === "next" ? at + 1 : at - 1),
  })
  const step = steps[at]
  const { tickets } = held.week
  const controls = !recording && view.exercise === null && (
    <PageControls
      page={at}
      pageCount={steps.length}
      onPrevious={() => go(at - 1)}
      onNext={() => go(at + 1)}
      label={FLOW.paged}
    />
  )
  const question = step === undefined ? null : openingOf(step.ticket)
  const exchanges = held.week.opening?.exchanges ?? []
  const exchange = question === null ? undefined : exchanges[question - 1]
  if (
    step !== undefined &&
    question !== null &&
    exchange !== undefined &&
    props.opening !== null
  ) {
    return (
      <div className="flex flex-col gap-3">
        {!recording && (
          <header className="flex flex-col gap-1">
            <p className="text-muted-foreground text-xs font-semibold">
              {[
                FLOW.opening.kicker,
                FLOW.opening.questionOf(question, exchanges.length),
              ].join(FLOW.dot)}
            </p>
            <h2 className="text-2xl font-extrabold text-balance">
              {FLOW.opening.title}
            </h2>
          </header>
        )}
        <section
          ref={attach}
          data-swipe="flow"
          data-flow-step="opening"
          aria-label={FLOW.opening.questionOf(question, exchanges.length)}
          className="flex min-w-0 flex-col gap-3"
        >
          <OpeningPage
            {...props}
            opening={props.opening}
            n={question}
            ask={exchange.ask}
            script={exchange.script}
          />
        </section>
        {controls}
      </div>
    )
  }
  const n = tickets.findIndex(({ id }) => id === step?.ticket)
  const ticket = tickets[n]
  if (step === undefined || ticket === undefined || step.step === "opening") {
    return null
  }
  const says = (reading: number): string | null =>
    cardSays(
      { week: held.week.id, ticket: ticket.id, n: reading },
      state,
      replies
    )
  if (view.reading !== null)
    return (
      <ReadingPage
        {...props}
        week={held.week.id}
        ticket={ticket}
        n={view.reading}
        onBack={() => flow.dispatch({ type: "reading", n: null })}
      />
    )
  return (
    <div className="flex flex-col gap-3">
      {!recording && (
        <header className="flex flex-col gap-2">
          <p className="text-muted-foreground text-xs font-semibold">
            {WORDS.ticketOf(ticket.id, n + 1, tickets.length)}
          </p>
          <h2 className="text-2xl font-extrabold text-balance">
            {ticket.title}
          </h2>
          <StepRow
            steps={steps}
            view={view}
            ticket={ticket}
            flow={flow}
            week={held.week.id}
          />
          {/* The tracker counts toward what this step shows (RR26, C679). */}
          <Tracker
            week={held.week}
            ticket={ticket}
            step={step.step}
            exercise={step.step === "academy" ? view.exercise : null}
          />
        </header>
      )}
      <section
        ref={attach}
        data-swipe="flow"
        data-flow-step={step.step}
        aria-label={`${ticket.id} · ${FLOW.steps[step.step]}`}
        hidden={inTheWay}
        className="flex min-w-0 flex-col gap-3"
      >
        {step.step === "read" && (
          <ReadPage
            held={held}
            ticket={ticket}
            flow={flow}
            handOff={props.handOff}
            commands={props.commands}
            says={says}
          />
        )}
        {step.step === "academy" &&
          (view.exercise === null ? (
            <AcademyPage
              ticket={ticket}
              flow={flow}
              view={view}
              week={held.week.id}
            />
          ) : (
            <ExercisePage
              ticket={ticket}
              n={view.exercise}
              flow={flow}
              view={view}
              commands={props.commands}
              week={held.week.id}
              says={says}
            />
          ))}
        {step.step === "voice" && (
          <VoicePage
            {...props}
            ticket={ticket}
            view={view}
            last={n === tickets.length - 1}
          />
        )}
      </section>
      {view.exercise === null && (
        <TicketFoot {...props} ticket={ticket} step={step.step} />
      )}
      {controls}
    </div>
  )
}
