/**
 * A week of Rust Rounds on the phone (RR13, paulgsc/some-ui#2688): the brief
 * (its story, what it has to meet, the tickets and where each
 * stands), each ticket's card (its spec, its speak-to points, the program
 * and rustc's recorded result, and one take), swiped between, then every
 * take looked over and sent home together; once sent, each ticket with its
 * take and the words home heard in it. Until the deadline the week stays
 * open after a send, to answer, say again and send again (RR22); after it,
 * the week reads back what was sent, and nothing records or sends. Nothing
 * answers on any of them.
 *
 * It renders `lib/week-play`'s state and forwards taps; the cards and the
 * look over are the shared bundle's parts (`@some-ui/shared`'s `BundleCards`
 * and `BundleReview`, swiped with `usePager`), and every word is
 * `lib/week-play/words`'. It owns one runtime for as long as it is mounted
 * (docs/monorepo-boundaries.md, "Inside a React package").
 */
import type { JSX, ReactNode } from "react"
import { useEffect, useId, useState, useSyncExternalStore } from "react"
import { CommandsBubble } from "@rust-rounds/components/commands-bubble"
import { FlowPages } from "@rust-rounds/components/rust-week/flow"
import { FocusScreen } from "@rust-rounds/components/rust-week/focus"
import { WeekThoughts } from "@rust-rounds/components/rust-week/thoughts"
import { RunView } from "@rust-rounds/components/rustc-run"
import {
  TrackedWeek,
  Tracker,
  WorkProvider,
} from "@rust-rounds/components/work-tracker"
import { codeRead } from "@rust-rounds/lib/box-commands"
import type { CommandsRuntime } from "@rust-rounds/lib/box-commands/runtime"
import type { Ticket, Week } from "@rust-rounds/lib/formats/week"
import type { WeekReadings } from "@rust-rounds/lib/readings"
import type { FlowRuntime } from "@rust-rounds/lib/week-play/flow-runtime"
import type { HandOffRuntime } from "@rust-rounds/lib/week-play/hand-off"
import type { PasteRuntime } from "@rust-rounds/lib/week-play/paste"
import { PASTE_MAX, pasteLine } from "@rust-rounds/lib/week-play/paste"
import {
  firstItemOf,
  itemOf,
  openingItem,
  openingOf,
  ticketsIn,
} from "@rust-rounds/lib/week-play/points"
import type {
  OpeningRuntime,
  RepliesRuntime,
  RustWeekPorts,
  WeekHeard,
} from "@rust-rounds/lib/week-play/runtime"
import { createRustWeek } from "@rust-rounds/lib/week-play/runtime"
import type { SaidTakesRuntime } from "@rust-rounds/lib/week-play/said-takes"
import type {
  WeekAnswer,
  WeekAtHome,
  WeekKind,
  WeekSent,
  WeekState,
} from "@rust-rounds/lib/week-play/spec"
import { answerItem, isClosed, isSent } from "@rust-rounds/lib/week-play/spec"
import { ticketLine } from "@rust-rounds/lib/week-play/take-of"
import type { TicketStanding } from "@rust-rounds/lib/week-play/words"
import { WEEK_WORDS } from "@rust-rounds/lib/week-play/words"
import type { HeldWeek } from "@rust-rounds/lib/weeks"
import { assertNever } from "@some-ui/core-utils"
import {
  BundleCards,
  bundleConfirm,
  BundleReview,
  Button,
  CardLink,
  CardLinkBody,
  CodeCard,
  ConfirmSheet,
  Notice,
  Reading,
  TakeItem,
  TakeRow,
  Textarea,
  useConfirmSheet,
  useTakePattern,
} from "@some-ui/shared"
import type {
  BundleIntent,
  BundleMachine,
  BundleTakes,
  TakeItemView,
  TakePatternSnapshot,
  TakeRowView,
} from "@some-ui/voice-capture"
import {
  currentTakeOf,
  recordedAfter,
  takeItemView,
} from "@some-ui/voice-capture"
import { ChevronLeft } from "lucide-react"

const WORDS = WEEK_WORDS

export type RustWeekProps = {
  /** The phone's ports. Read once, on mount. */
  ports: RustWeekPorts
  /** The way back to Practice, on the brief and once sent. */
  back?: ReactNode
  /** Opens the rounds from before, until RR20 retires them. */
  onRounds?: () => void
}

type Dispatch = (intent: BundleIntent<WeekKind>) => void

type Parts = {
  readonly machine: BundleMachine<WeekKind>
  readonly state: WeekState
  readonly takes: BundleTakes
  readonly snapshot: TakePatternSnapshot
  readonly dispatch: Dispatch
}

/** The answers the last send holds for `ticket`: its own, or its points' (RR24). */
const sentAnswers = (
  state: WeekState,
  ticket: string
): ReadonlyArray<WeekAnswer> =>
  (state.sent?.answers ?? []).filter((each) => each.ticket === ticket)

/**
 * Whether `ticket`, or a point of it, has a take now that the last send lacks:
 * never one older than the take sent, which another phone said since (#4049).
 */
const saidAgain = (
  { machine, state }: Pick<Parts, "machine" | "state">,
  ticket: string
): boolean => {
  const sent = sentAnswers(state, ticket)
  return machine.spec.items.some((item) => {
    if (itemOf(item).ticket !== ticket) return false
    const current = currentTakeOf(state.takes, ticketLine(state.draft.id, item))
    if (current === null) return false
    const went = sent.find((answer) => answerItem(answer) === item)
    return (
      went === undefined ||
      (went.take !== current.id && recordedAfter(current, went))
    )
  })
}

/** Whether `ticket`, or a point of it, has a take now that hasn't gone home. */
const waitsHere = (
  { machine, state }: Pick<Parts, "machine" | "state">,
  ticket: string
): boolean =>
  machine.spec.items.some((item) => {
    if (itemOf(item).ticket !== ticket) return false
    const take = currentTakeOf(state.takes, ticketLine(state.draft.id, item))
    // One a send let go that the phone couldn't mark goes on its own.
    return take?.waits === true && !state.recorded.includes(take.id)
  })

/** The tickets said, whole or by any point (RR24), here or in what was sent (#4049). */
const ticketsSaid = ({
  machine,
  state,
}: Pick<Parts, "machine" | "state">): ReadonlySet<string> =>
  ticketsIn(
    machine.spec.items.filter(
      (item) =>
        machine.answered(state, item) !== null || isSent(state.sent, item)
    )
  )

/** Where a ticket stands: on this phone, sent, or said more since. */
function standing(
  parts: Pick<Parts, "machine" | "state">,
  ticket: string
): TicketStanding {
  if (sentAnswers(parts.state, ticket).length === 0) {
    return ticketsSaid(parts).has(ticket) ? "said" : "open"
  }
  return saidAgain(parts, ticket) || waitsHere(parts, ticket)
    ? "resaid"
    : "sent"
}

/** What the ticket's program did, as the brief says it in a word. */
const shape = (held: HeldWeek, ticket: Ticket): string | null => {
  const run = held.runs[ticket.id]
  if (run === undefined) return null
  return run.outcome === "compile-error" ? WORDS.doesntCompile : WORDS.compiles
}

const Story = ({ week }: { week: Week }): JSX.Element => (
  <>
    <header className="space-y-1">
      <p className="text-muted-foreground text-xs font-semibold">
        {WORDS.heading(week)}
      </p>
      <h2 className="text-3xl font-extrabold">{WORDS.briefTitle(week)}</h2>
    </header>
    <p className="bg-card rounded-2xl p-3 italic">{week.story}</p>
    <section className="flex flex-col gap-1">
      <h3 className="text-sm font-semibold">{WORDS.sla}</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {week.sla.map(({ what, target }) => (
          <div key={what} className="contents">
            <dt className="text-muted-foreground">{what}</dt>
            <dd>{target}</dd>
          </div>
        ))}
      </dl>
    </section>
  </>
)

const Brief = (
  props: Parts & {
    held: HeldWeek
    back: ReactNode
    onRounds?: () => void
    paste: PasteRuntime
    atHome: WeekAtHome
    flow: FlowRuntime | null
    opening: OpeningRuntime | null
    /** Opens the focus screen (RR34), where the week offers one. */
    onFocus?: () => void
    /** Copies the command that clears other weeks' code (#4117), where the phone can copy. */
    commands: CommandsRuntime | null
    replies: RepliesRuntime | null
    lastWeek: HeldWeek | null
  }
): JSX.Element => {
  const { machine, dispatch, held } = props
  const { week } = held
  const { flow } = props
  const said = ticketsSaid(props).size
  const { holds, last, unread } = props.atHome
  const of = week.tickets.length
  const keep = codeRead(week)
  return (
    <div className="flex flex-col gap-4">
      <Tracker week={week} />
      <Story week={week} />
      <TrackedWeek week={week} />
      {last !== null && (
        <section className="bg-card flex flex-col gap-1 rounded-2xl p-3 text-sm">
          <p className="font-semibold">
            {holds?.at === last.at
              ? WORDS.held(ticketsAnswered(last.answers), of, last.at)
              : (unread ? WORDS.unread : WORDS.goesHome)(
                  ticketsAnswered(last.answers),
                  of,
                  last.at
                )}
          </p>
          <p className="text-muted-foreground">{WORDS.openUntil(week)}</p>
        </section>
      )}
      {flow !== null && props.opening !== null && (
        <CardLink asChild>
          <button
            type="button"
            onClick={() =>
              flow.dispatch({ type: "openTicket", ticket: openingItem(1) })
            }
          >
            <CardLinkBody className="gap-0.5">
              <span className="font-semibold">{WORDS.flow.opening.title}</span>
              <span className="text-muted-foreground text-xs">
                {WORDS.flow.opening.questions(props.opening.spec.count)}
              </span>
            </CardLinkBody>
          </button>
        </CardLink>
      )}
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">{WORDS.tickets}</h3>
        {week.tickets.map((ticket, i) => (
          <CardLink key={ticket.id} asChild>
            <button
              type="button"
              onClick={() =>
                props.flow === null
                  ? dispatch({
                      type: "go",
                      index: opensAt(machine, ticket.id, i),
                    })
                  : props.flow.dispatch({
                      type: "openTicket",
                      ticket: ticket.id,
                    })
              }
            >
              <CardLinkBody className="gap-0.5">
                <span className="font-semibold">
                  {WORDS.ticketLabel(ticket.id, ticket.title)}
                </span>
                <span className="text-muted-foreground text-xs">
                  {[
                    WORDS.standing[standing(props, ticket.id)],
                    shape(held, ticket),
                    WORDS.speakToCount(ticket.forks.length),
                  ]
                    .filter((part) => part !== null)
                    .join(" · ")}
                </span>
              </CardLinkBody>
            </button>
          </CardLink>
        ))}
      </section>
      {props.lastWeek !== null && (
        <WeekThoughts
          {...props}
          week={props.lastWeek.week}
          title={WORDS.flow.readings.lastWeek}
        />
      )}
      <Button
        size="lg"
        variant={said > 0 ? "default" : "outline"}
        onClick={() => dispatch({ type: "review" })}
      >
        {WORDS.toReviewOf(said, week.tickets.length)}
      </Button>
      <Button variant="outline" onClick={() => props.paste.open()}>
        {WORDS.paste.open}
      </Button>
      {props.onFocus !== undefined && (
        <Button variant="outline" onClick={props.onFocus}>
          {WORDS.focus.open}
        </Button>
      )}
      {props.commands !== null && keep.length > 0 && (
        <CommandsBubble
          commands={props.commands}
          target={{ kind: "checkouts", keep }}
        />
      )}
      {props.back}
      {props.onRounds !== undefined && (
        <Button variant="link" size="sm" onClick={props.onRounds}>
          {WORDS.rounds}
        </Button>
      )}
    </div>
  )
}

/** What home heard in a take sent, or why it doesn't show yet. */
const HeardLine = ({ words }: { words: WeekHeard[string] }): JSX.Element =>
  words?.kind === "heard" ? (
    <blockquote className="bg-card rounded-2xl p-3 text-sm">
      <span className="text-muted-foreground block text-xs font-semibold">
        {WORDS.sent.heard}
      </span>
      {words.text === "" ? WORDS.sent.noWords : words.text}
    </blockquote>
  ) : (
    <p className="text-muted-foreground text-sm">
      {words?.kind === "notYet" ? WORDS.sent.hearing : WORDS.sent.later}
    </p>
  )

/** A ticket's card above its take: what it asks, what rustc did, what home holds. */
const TicketHead = ({
  held,
  ticket,
  n,
  machine,
  state,
  heard,
}: Pick<Parts, "machine" | "state"> & {
  held: HeldWeek
  ticket: Ticket
  n: number
  heard: WeekHeard
}): JSX.Element => {
  const [home] = sentAnswers(state, ticket.id)
  return (
    <>
      <TicketBody held={held} ticket={ticket} n={n} />
      {home !== undefined && (
        <section className="flex flex-col gap-2">
          <p className="text-muted-foreground text-sm">
            {saidAgain({ machine, state }, ticket.id)
              ? WORDS.home.again
              : state.takes.some(({ id }) => id === home.take)
                ? WORDS.home.holds
                : WORDS.home.elsewhere}
          </p>
          <HeardLine words={heard[home.take]} />
        </section>
      )}
      <h3 className="text-lg font-bold">{WORDS.guideOn(ticket.id)}</h3>
    </>
  )
}

/** What a ticket asks, and what rustc did with its program. */
const TicketBody = ({
  held,
  ticket,
  n,
  tracked = true,
}: {
  held: HeldWeek
  ticket: Ticket
  n: number
  /** Offers the work tracker: never once the week has closed. */
  tracked?: boolean
}): JSX.Element => {
  const run = held.runs[ticket.id] ?? null
  const span =
    run?.outcome === "compile-error" && run.span !== null
      ? [run.span]
      : undefined
  return (
    <>
      <p className="text-muted-foreground text-xs font-semibold">
        {WORDS.ticketOf(ticket.id, n, held.week.tickets.length)}
      </p>
      {tracked && <Tracker week={held.week} ticket={ticket} />}
      <h2
        data-region={`${ticket.id}:question`}
        className="text-2xl font-extrabold text-balance"
      >
        {ticket.title}
      </h2>
      <p data-region={`${ticket.id}:question`}>{ticket.spec}</p>
      <section className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold">{WORDS.speakTo}</h3>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          {ticket.forks.map(({ question }, at) => (
            <li
              key={question}
              data-region={`${ticket.id}:point:${String(at + 1)}`}
            >
              {question}
            </li>
          ))}
        </ol>
      </section>
      <div data-region={`${ticket.id}:program`} className="min-w-0">
        <CodeCard
          code={ticket.program}
          label={ticket.id}
          spans={span}
          appearance="code"
        />
      </div>
      <RunView
        run={run}
        program={ticket.program}
        appearance="code"
        none={held.ended.includes(ticket.id) ? WORDS.noRun : WORDS.noRunYet}
        silent={WORDS.rustcSilent}
        region={ticket.id}
      />
      {ticket.figures.length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className="text-muted-foreground text-xs font-semibold">
            {WORDS.figures}
          </h3>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {ticket.figures.map((figure) => (
              <li key={figure.id}>{figure.text}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

export type TicketScreenProps = {
  held: HeldWeek
  ticket: Ticket
}

/**
 * One ticket's card as the phone draws it, with nothing to tap: what it
 * asks and what rustc did, each part named (`data-region`) for an essay's
 * capture (RR31, #3288).
 */
export const TicketScreen = ({
  held,
  ticket,
}: TicketScreenProps): JSX.Element => (
  <section data-screen={ticket.id} className="flex min-w-0 flex-col gap-3 p-4">
    <TicketBody
      held={held}
      ticket={ticket}
      n={held.week.tickets.findIndex((each) => each.id === ticket.id) + 1}
      tracked={false}
    />
  </section>
)

/** What the look over and the week's notices call an item: an opening's question, a ticket or a point. */
function itemLabel(week: Week, id: string): string {
  const question = openingOf(id)
  if (question !== null) {
    return WORDS.flow.opening.label(
      question,
      week.opening?.exchanges[question - 1]?.ask ?? ""
    )
  }
  const { ticket, point } = itemOf(id)
  const found = week.tickets.find((each) => each.id === ticket)
  return point === null
    ? WORDS.ticketLabel(ticket, found?.title ?? "")
    : WORDS.points.label(ticket, point, found?.forks[point - 1]?.question ?? "")
}

const Review = (props: Parts & { held: HeldWeek }): JSX.Element => {
  const { machine, state, held } = props
  const needs = machine.missing(state)
  // What the send would hold, tickets home holds from the last one included.
  // Each question of the opening answered counts once, however many of
  // its takes go (#3269, C783).
  const record = machine.bundleRecord(state, state.at)
  const n =
    record.answers.length +
    new Set((record.opening ?? []).map((each) => each.n)).size
  const notNear = state.reach === "near" ? null : WORDS.notNear[state.reach]
  const label = (id: string): string => itemLabel(held.week, id)
  // A ticket's own take, from before takes went point by point (RR24), is
  // listed only where one was said: nothing records one any more.
  const perPoint = machine.spec.items.some((id) => itemOf(id).point !== null)
  return (
    <BundleReview
      {...props}
      words={WORDS}
      header={
        <p className="text-muted-foreground text-sm">{WORDS.review.kept}</p>
      }
      label={label}
      shown={(id, said) => !perPoint || said || itemOf(id).point !== null}
      redoes={(id) => !perPoint || itemOf(id).point !== null}
      notSaid={(id) =>
        machine.answered(state, itemOf(id).ticket) === "said"
          ? WORDS.points.inWhole
          : isSent(state.sent, id)
            ? WORDS.closed.unplayable
            : WORDS.review.notSaid
      }
      beforeSend={
        notNear !== null && (
          <p className="text-muted-foreground text-center text-sm">{notNear}</p>
        )
      }
      send={state.sent === null ? WORDS.send(n) : WORDS.sendAgain(n)}
      needs={needs === null || needs === "required" ? null : WORDS.needs[needs]}
    />
  )
}

/** Where ticket `i` (`ticket`) opens on the cards: its first item, else `i`. */
const opensAt = (
  machine: BundleMachine<WeekKind>,
  ticket: string,
  i: number
): number => {
  const at = firstItemOf(machine.spec.items, ticket)
  return at === -1 ? i : at
}

/** How many tickets a send answers, whole or by any point. */
const ticketsAnswered = (answers: WeekSent["answers"]): number =>
  ticketsIn(answers.map(({ ticket }) => ticket)).size

/** Which point a take sent answers, above it; nothing for the whole ticket. */
const PointLine = ({
  ticket,
  answer,
}: {
  ticket: Ticket
  answer: WeekAnswer
}): JSX.Element | null =>
  answer.point === undefined ? null : (
    <p className="text-muted-foreground text-xs font-semibold">
      {WORDS.points.label(
        ticket.id,
        answer.point,
        ticket.forks[answer.point - 1]?.question ?? ""
      )}
    </p>
  )

/** The row of the take `take`, current or superseded since, if this phone lists it. */
const sentRow = (
  view: TakeItemView,
  take: string | null
): TakeRowView | undefined =>
  [...view.current, ...view.earlier].find((row) => row.take.id === take)

/**
 * The week read back once it closed (RR22): the brief, then every ticket
 * with what it asked and the take sent by the deadline, playable, or "Not
 * answered.". Nothing here records, deletes or sends.
 */
const ReadBack = (
  props: Parts & {
    held: HeldWeek
    heard: WeekHeard
    back: ReactNode
    atHome: WeekAtHome
    replies: RepliesRuntime | null
  }
): JSX.Element => {
  const { machine, state, snapshot, takes, dispatch, held, heard } = props
  const { week } = held
  const { holds, last, homeSaid, elsewhere } = props.atHome
  // Without home's word (RR30): no count of what home holds and no send
  // "late"; the takes shown are this phone's last send's.
  const answered = homeSaid ? (holds?.answers ?? []) : (last?.answers ?? [])
  return (
    <div className="flex flex-col gap-4">
      {/*
       * Nothing starts once the week has closed, but a span still running,
       * or asking, is shown and answered here, as on the brief (RR26).
       */}
      <Tracker week={week} />
      <Story week={week} />
      {/* The week's time stays to read. */}
      <TrackedWeek week={week} />
      <section className="bg-card flex flex-col gap-1 rounded-2xl p-3 text-sm">
        <p className="font-semibold">{WORDS.closed.title(week)}</p>
        <p className="text-muted-foreground">{WORDS.closed.line(week)}</p>
        {homeSaid ? (
          <p>
            {WORDS.sent.title(ticketsAnswered(answered), week.tickets.length)}
          </p>
        ) : elsewhere !== null ? (
          <p>{WORDS.closed.elsewhere(elsewhere, last?.at ?? null)}</p>
        ) : last !== null ? (
          <p>{WORDS.closed.unheard(last.at)}</p>
        ) : null}
        {homeSaid && last !== null && last.at !== holds?.at && (
          <p className="text-muted-foreground">{WORDS.closed.late(last.at)}</p>
        )}
      </section>
      <WeekThoughts
        {...props}
        week={week}
        title={WORDS.flow.readings.thisWeek}
      />
      <ol className="flex flex-col gap-6">
        {week.tickets.map((ticket, i) => {
          const mine = answered.filter((each) => each.ticket === ticket.id)
          return (
            <li key={ticket.id} className="flex flex-col gap-3">
              <TicketBody
                held={held}
                ticket={ticket}
                n={i + 1}
                tracked={false}
              />
              {mine.length === 0
                ? // Home's send isn't here, nor any of this phone's: said above.
                  (elsewhere === null || last !== null) && (
                    <p className="text-muted-foreground text-sm">
                      {WORDS.sent.notAnswered}
                    </p>
                  )
                : mine.map((answer) => {
                    const row = sentRow(
                      takeItemView(
                        snapshot,
                        state.takes,
                        machine.answersOf(state, answerItem(answer)),
                        takes.pattern.options
                      ),
                      answer.take
                    )
                    return (
                      <div key={answer.take} className="flex flex-col gap-2">
                        <PointLine ticket={ticket} answer={answer} />
                        {row === undefined ? (
                          <p className="text-muted-foreground text-sm">
                            {WORDS.closed.unplayable}
                          </p>
                        ) : (
                          <TakeRow
                            row={{ ...row, canRedo: false, canLetGo: false }}
                            onPlay={() =>
                              dispatch({ type: "play", take: row.take.id })
                            }
                          />
                        )}
                        <HeardLine words={heard[answer.take]} />
                      </div>
                    )
                  })}
            </li>
          )
        })}
      </ol>
      {props.back}
    </div>
  )
}

/** The week sent: each ticket with its take, and the words home heard. */
const Sent = (
  props: Parts & {
    held: HeldWeek
    heard: WeekHeard
    back: ReactNode
  }
): JSX.Element => {
  const { machine, state, snapshot, takes, dispatch, held, heard } = props
  const { sent } = state
  const answered = sent?.answers ?? []
  return (
    <div className="flex flex-col gap-4">
      <h2 aria-live="polite" className="text-3xl font-extrabold">
        {WORDS.sent.title(ticketsAnswered(answered), held.week.tickets.length)}
      </h2>
      <p className="text-muted-foreground">{WORDS.sent.line}</p>
      <p className="text-muted-foreground">{WORDS.sent.again(held.week)}</p>
      <Button size="lg" onClick={() => dispatch({ type: "back" })}>
        {WORDS.backToWeek}
      </Button>
      <ol className="flex flex-col gap-3">
        {held.week.tickets.map((ticket) => {
          const mine = answered.filter((each) => each.ticket === ticket.id)
          return (
            <li key={ticket.id} className="flex flex-col gap-2">
              <p className="text-sm font-semibold">
                {WORDS.ticketLabel(ticket.id, ticket.title)}
              </p>
              {mine.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  {WORDS.sent.notAnswered}
                </p>
              ) : (
                mine.map((answer) => {
                  const row = sentRow(
                    takeItemView(
                      snapshot,
                      state.takes,
                      machine.answersOf(state, answerItem(answer)),
                      takes.pattern.options
                    ),
                    answer.take
                  )
                  return (
                    <div key={answer.take} className="flex flex-col gap-2">
                      <PointLine ticket={ticket} answer={answer} />
                      {row === undefined ? (
                        <p className="text-muted-foreground text-sm">
                          {WORDS.closed.unplayable}
                        </p>
                      ) : (
                        <TakeRow
                          row={row}
                          onPlay={() =>
                            dispatch({ type: "play", take: row.take.id })
                          }
                        />
                      )}
                      <HeardLine words={heard[answer.take]} />
                    </div>
                  )
                })
              )}
            </li>
          )
        })}
      </ol>
      {props.back}
    </div>
  )
}

/** An error from your own code, pasted as rustc printed it, and a note on it. */
const Paste = ({
  paste,
  state,
  takes,
  snapshot,
}: Pick<Parts, "state" | "takes" | "snapshot"> & {
  paste: PasteRuntime
}): JSX.Element | null => {
  const id = useId()
  const confirm = useConfirmSheet()
  const { draft } = useSyncExternalStore(paste.subscribe, paste.getSnapshot)
  if (draft === null) return null
  const line = pasteLine(draft.week, draft.at)
  const view = takeItemView(snapshot, state.takes, line, takes.pattern.options)
  const recording = snapshot.take.kind !== "idle"
  return (
    <div className="flex flex-col gap-4">
      <header className="space-y-1">
        <h2 className="text-2xl font-extrabold">{WORDS.paste.heading}</h2>
        <p className="text-muted-foreground">{WORDS.paste.line}</p>
      </header>
      <label htmlFor={id} className="text-sm font-semibold">
        {WORDS.paste.label}
      </label>
      <Textarea
        id={id}
        value={draft.text}
        rows={8}
        maxLength={PASTE_MAX}
        className="font-mono text-xs"
        onChange={(event) =>
          paste.dispatch({ type: "text", text: event.currentTarget.value })
        }
      />
      <p className="text-muted-foreground text-xs">
        {WORDS.paste.left(PASTE_MAX - draft.text.length)}
      </p>
      <p className="text-sm">{WORDS.paste.say}</p>
      <TakeItem
        fullPage="phoneStorage"
        view={view}
        onTap={() => paste.tap(snapshot)}
        onPlay={(take) => takes.pattern.play(take)}
        onRedo={() => paste.tap(snapshot)}
        onLetGo={() =>
          confirm.ask({
            title: WORDS.paste.deleteNote.title,
            description: WORDS.paste.deleteNote.line,
            confirm: WORDS.confirm.yes,
            keep: WORDS.confirm.keep,
            onConfirm: paste.deleteNote,
          })
        }
      />
      {confirm.sheet}
      <p className="text-muted-foreground text-sm">{WORDS.paste.where}</p>
      <Button
        size="lg"
        disabled={draft.text.trim() === "" || recording}
        onClick={() => paste.dispatch({ type: "keep" })}
      >
        {WORDS.paste.keep}
      </Button>
      <Button
        variant="outline"
        disabled={recording}
        onClick={() => paste.dispatch({ type: "close" })}
      >
        {WORDS.paste.back}
      </Button>
    </div>
  )
}

const Screen = (
  props: Parts & {
    held: HeldWeek
    heard: WeekHeard
    back: ReactNode
    onRounds?: () => void
    paste: PasteRuntime
    atHome: WeekAtHome
    flow: FlowRuntime | null
    opening: OpeningRuntime | null
    friction: SaidTakesRuntime | null
    reflections: SaidTakesRuntime | null
    onFocus?: () => void
    handOff: HandOffRuntime | null
    commands: CommandsRuntime | null
    readings: WeekReadings
    replies: RepliesRuntime | null
    lastWeek: HeldWeek | null
  }
): JSX.Element => {
  const { state, dispatch, held } = props
  if (
    state.screen !== "loading" &&
    state.screen !== "unreadable" &&
    isClosed(held.week, state.at)
  ) {
    return <ReadBack {...props} />
  }
  switch (state.screen) {
    case "loading": {
      return <Reading>{WORDS.reading}</Reading>
    }
    case "unreadable": {
      return (
        <>
          <Notice
            tone="danger"
            action={{
              label: WORDS.readAgain,
              onClick: () => dispatch({ type: "readAgain" }),
            }}
          >
            {WORDS.unreadable}
          </Notice>
          {props.back}
        </>
      )
    }
    case "intro": {
      return <Brief {...props} />
    }
    case "cards": {
      if (props.flow !== null) {
        return (
          <FlowPages
            {...props}
            flow={props.flow}
            opening={props.opening}
            friction={props.friction}
            reflections={props.reflections}
            handOff={props.handOff}
            commands={props.commands}
            readings={props.readings}
            replies={props.replies}
          />
        )
      }
      return (
        <BundleCards
          {...props}
          words={WORDS}
          renderHead={(id, n) => {
            const ticket = held.week.tickets.find((each) => each.id === id)
            return ticket === undefined ? null : (
              <TicketHead
                held={held}
                ticket={ticket}
                n={n}
                machine={props.machine}
                state={state}
                heard={props.heard}
              />
            )
          }}
        />
      )
    }
    case "review": {
      return <Review {...props} />
    }
    case "sent": {
      return <Sent {...props} />
    }
    default: {
      return assertNever(state.screen)
    }
  }
}

/** No flow to hear, where takes go by ticket. */
const noFlow = (): (() => void) => () => undefined

const WeekScreens = ({ ports, back, onRounds }: RustWeekProps): JSX.Element => {
  /* oxlint-disable owner-guard/no-mount-snapshot -- the runtime, and the week and takes it runs on, are made once per mount, as the idea bundle's are */
  const [{ week, desk, held, lastWeek }] = useState(() => ({
    week: createRustWeek(ports),
    desk: ports.takes,
    held: ports.week,
    lastWeek: ports.lastWeek ?? null,
  }))
  /* oxlint-enable owner-guard/no-mount-snapshot */
  useEffect(() => week.attach(), [week])
  const state = useSyncExternalStore(
    week.bundle.subscribe,
    week.bundle.getSnapshot
  )
  const heard = useSyncExternalStore(
    week.heard.subscribe,
    week.heard.getSnapshot
  )
  const atHome = useSyncExternalStore(
    week.atHome.subscribe,
    week.atHome.getSnapshot
  )
  const pasting = useSyncExternalStore(
    week.paste.subscribe,
    week.paste.getSnapshot
  )
  const flowNotice = useSyncExternalStore(
    week.flow?.subscribe ?? noFlow,
    () => week.flow?.getSnapshot().notice ?? null
  )
  const saidNotice = useSyncExternalStore(
    week.said?.subscribe ?? noFlow,
    () => week.said?.getSnapshot().notice ?? null
  )
  const focusing = useSyncExternalStore(
    week.focus?.subscribe ?? noFlow,
    () => week.focus?.getSnapshot() ?? null
  )
  const handOffNotice = useSyncExternalStore(
    week.handOff?.subscribe ?? noFlow,
    () => week.handOff?.getSnapshot().notice ?? null
  )
  const commandsNotice = useSyncExternalStore(
    week.commands?.subscribe ?? noFlow,
    () => week.commands?.getSnapshot().notice ?? null
  )
  const snapshot = useTakePattern(desk.pattern)
  const { dispatch } = week.bundle
  const closed = isClosed(held.week, state.at)
  const backable =
    !closed && (state.screen === "cards" || state.screen === "review")
  const label = (id: string): string => itemLabel(held.week, id)
  return (
    <div className="flex flex-col gap-4">
      {backable && (
        // Held while a take is under way (HS1).
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          disabled={state.busy}
          onClick={() => dispatch({ type: "back" })}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          {WORDS.back}
        </Button>
      )}
      {pasting.showing && state.screen === "intro" && !closed ? (
        <Paste
          paste={week.paste}
          state={state}
          takes={desk}
          snapshot={snapshot}
        />
      ) : (focusing?.draft ?? null) !== null &&
        week.focus !== null &&
        week.said !== null &&
        state.screen === "intro" &&
        !closed ? (
        <FocusScreen
          focus={week.focus}
          said={week.said}
          takes={desk}
          onDesk={state.takes}
          snapshot={snapshot}
        />
      ) : (
        <Screen
          machine={week.machine}
          state={state}
          takes={desk}
          snapshot={snapshot}
          dispatch={dispatch}
          held={held}
          heard={heard}
          atHome={atHome}
          back={back}
          paste={week.paste}
          flow={week.flow}
          opening={week.opening}
          friction={week.offers.friction ? week.said : null}
          reflections={week.offers.reflections ? week.said : null}
          {...(week.focus === null || closed
            ? {}
            : { onFocus: () => week.focus?.open() })}
          handOff={week.handOff}
          commands={week.commands}
          readings={week.readings}
          replies={week.replies}
          lastWeek={lastWeek}
          {...(onRounds === undefined ? {} : { onRounds })}
        />
      )}
      {flowNotice === "notKept" && (
        // Said over whatever screen is up, the look over included, which
        // the flow's step that couldn't keep its mark gave way to (HS1).
        <Notice
          tone="danger"
          onDismiss={() => week.flow?.dispatch({ type: "noticeDismissed" })}
        >
          {WORDS.flow.notKept}
        </Notice>
      )}
      {flowNotice === "keptHere" && (
        // "Stop here, keep it" (RR33): the runtime says it only of a send it
        // kept, and lets it go once the owner moves on from what was sent.
        <Notice
          onDismiss={() => week.flow?.dispatch({ type: "noticeDismissed" })}
        >
          {WORDS.flow.keptHere(held.week)}
        </Notice>
      )}
      {saidNotice !== null && (
        <Notice
          key={saidNotice}
          tone={saidNotice === "notKept" ? "danger" : undefined}
          onDismiss={() => week.said?.dismiss()}
        >
          {WORDS.flow.said[saidNotice]}
        </Notice>
      )}
      {focusing !== null && focusing.notice !== null && (
        <Notice
          key={focusing.notice}
          tone={focusing.notice === "notAsked" ? "danger" : undefined}
          onDismiss={() => week.focus?.dispatch({ type: "noticeDismissed" })}
        >
          {WORDS.focus[focusing.notice]}
        </Notice>
      )}
      {handOffNotice !== null && (
        <Notice
          key={
            handOffNotice.kind === "cameBack"
              ? `cameBack:${handOffNotice.with}`
              : handOffNotice.kind
          }
          tone={
            handOffNotice.kind === "notKept" || handOffNotice.kind === "failed"
              ? "danger"
              : undefined
          }
          onDismiss={() => week.handOff?.dispatch({ type: "noticeDismissed" })}
        >
          {handOffNotice.kind === "cameBack"
            ? WORDS.flow.partner.cameBack(handOffNotice.with)
            : WORDS.flow.partner[handOffNotice.kind]}
        </Notice>
      )}
      {commandsNotice !== null && (
        <Notice
          key={commandsNotice}
          tone={commandsNotice === "failed" ? "danger" : undefined}
          onDismiss={() => week.commands?.dispatch({ type: "noticeDismissed" })}
        >
          {WORDS.flow.commands[commandsNotice]}
        </Notice>
      )}
      {pasting.notice !== null && (
        <Notice
          key={pasting.notice}
          onDismiss={() => week.paste.dispatch({ type: "noticeDismissed" })}
        >
          {WORDS.paste[pasting.notice]}
        </Notice>
      )}
      <ConfirmSheet
        request={bundleConfirm(
          { machine: week.machine, state, dispatch, words: WORDS },
          label
        )}
        open={state.confirm !== null}
        onOpenChange={(open) => {
          if (!open && state.confirm !== null) dispatch({ type: "keepIt" })
        }}
      />
    </div>
  )
}

/** The week, with the work tracker where this build has one (RR26). */
export const RustWeek = (props: RustWeekProps): JSX.Element => (
  <WorkProvider work={props.ports.work ?? null}>
    <WeekScreens {...props} />
  </WorkProvider>
)
