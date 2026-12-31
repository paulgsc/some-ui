/**
 * Runs a week on the phone (RR13): the shared bundle runtime
 * (`@some-ui/voice-capture`'s `bundleRuntime`) over the week's spec
 * (`./spec`), its draft and the weeks sent (`./store`), and the words home
 * heard in each take sent (`heard`), which it decides nothing about.
 *
 * Words are asked for once per take each time the week opens already sent,
 * never on a clock and never in the opening Send happened in, when the note
 * has not gone yet: a take home hasn't heard is asked again the next time
 * the week opens. Words that come back are kept on the phone (`./store`'s
 * `heardWords`), so they show offline after, and shown even when the phone
 * can't keep them; any other answer is only shown, as that opening's. An
 * answer that comes after the screen went is still kept: it can only add
 * words home heard, never change any.
 */
import type { CommandsRuntime } from "@rust-rounds/lib/box-commands/runtime"
import { commandsRuntime } from "@rust-rounds/lib/box-commands/runtime"
import type { DecisionsSent } from "@rust-rounds/lib/decisions"
import { atSend } from "@rust-rounds/lib/decisions"
import type {
  AskReadings,
  ReadingsAnswer,
  WeekReadings,
} from "@rust-rounds/lib/readings"
import { weekReadings } from "@rust-rounds/lib/readings"
import type { AskReplies, WeekReplies } from "@rust-rounds/lib/replies"
import { replyAsk, weekReplies } from "@rust-rounds/lib/replies"
import type { HeldWeek } from "@rust-rounds/lib/weeks"
import { deskWork } from "@rust-rounds/lib/work-tracker/desk"
import type { WorkPorts } from "@rust-rounds/lib/work-tracker/runtime"
import type { KeyedStorage, RustAskBody } from "@some-ui/core-utils"
import {
  addDays,
  assertNever,
  createListeners,
  pacificDay,
  weekOpenNow,
} from "@some-ui/core-utils"
import type { EngagementEvent } from "@some-ui/engagement"
import type { Prompter } from "@some-ui/shared"
import {
  DEFAULT_PACE_WPM,
  heardOf,
  NO_PROMPTER,
  paceOf,
  stepPace,
  stepPrompter,
  totalOf,
} from "@some-ui/shared"
import type {
  BundleHome,
  BundleMachine,
  BundleRuntime,
  BundleTakes,
  HeardAnswer,
  Player,
  PlaySlice,
  PlayStep,
  HomeHolds,
} from "@some-ui/voice-capture"
import {
  audioRead,
  bundleRuntime,
  HOME_UNKNOWN,
  played,
  playEnded,
  QUIET_PLAY,
  readWhileShown,
  stopped,
} from "@some-ui/voice-capture"

import type { FlowRuntime } from "./flow-runtime"
import { createFlow } from "./flow-runtime"
import type { FocusRuntime } from "./focus"
import { focusRuntime } from "./focus"
import type { HandOffRuntime } from "./hand-off"
import { handOffRuntime, handOffsOf } from "./hand-off"
import type { WeekHandOff } from "./hand-off-record"
import { pickedIn } from "./home-draft"
import type { HomeOpening, HomeWeekRecord } from "./opening"
import { hereTake, inPlace, OPENING_UNKNOWN, openingPlace } from "./opening"
import { ticketOpens } from "./opens"
import type { PasteRuntime } from "./paste"
import { pasteRuntime } from "./paste"
import {
  firstItemOf,
  itemOf,
  openingItem,
  openingOf,
  pointItem,
} from "./points"
import type { SaidTakesRuntime } from "./said-takes"
import { saidTakesRuntime } from "./said-takes"
import type {
  HomeWeekSent,
  OpeningSpec,
  WeekAtHome,
  WeekKind,
  WeekSent,
} from "./spec"
import { isClosed, weekAtHome, weekMachine } from "./spec"
import {
  heardWords,
  ofWeek,
  pasteStores,
  roundAsks,
  weekDrafts,
  weekHandOffs,
  weekPicks,
  weeksSent,
} from "./store"
import { isSaidAtOnceLine, takeOf, ticketLine } from "./take-of"

export type RustWeekPorts = {
  /** The week to play: the one this phone holds that is open now. */
  readonly week: HeldWeek
  /** The phone's desk of the week's takes, with `send: "on-confirm"`. */
  readonly takes: BundleTakes
  /** Where the draft, the weeks sent and the words heard are kept. */
  readonly storage: KeyedStorage | null
  readonly home: BundleHome
  /** Home's words for a note, asked once; never rejects. */
  readonly heard: (take: string) => Promise<HeardAnswer>
  /**
   * Whether home holds this send of the week, as the link last heard (RR22):
   * read when the week opens, after each Send and whenever the link says it
   * heard more (`onHomeHolds`), never asked of home.
   */
  readonly homeHolds: (sent: WeekSent) => HomeHolds
  /** Calls `listener` whenever what `homeHolds` answers may have changed. Returns the stop. */
  readonly onHomeHolds: (listener: () => void) => () => void
  /**
   * Home's own record of week `week` (RR30; #3269, `./opening`), asked once
   * each time a closed week, or one with an opening, opens; never rejects.
   */
  readonly homeRecord?: (week: string) => Promise<HomeWeekRecord>
  /** The closed week's page has said, from that record, that `sent` didn't reach home. */
  readonly onLate?: (sent: WeekSent) => void
  /** Milliseconds since the epoch. */
  readonly now: () => number
  readonly newId: () => string
  readonly onVisibility: (listener: (hidden: boolean) => void) => () => void
  /** Where each opening of a ticket is told (`./opens`): the app's engagement sink. */
  readonly engage: (event: EngagementEvent) => void
  /**
   * A take per speak-to point (RR24, `./points`), where this build's home
   * serves them (contract epoch 20 on); else a take per ticket. Fixed for
   * the week's opening.
   */
  readonly perPoint: boolean
  /** The work tracker and the week's time (RR26), where this build has them. */
  readonly work?: WorkPorts
  /**
   * The decision at each fork goes home with the week sent (RR29), where
   * this build's home keeps them (contract epoch 24 on). Fixed for the
   * week's opening.
   */
  readonly verdicts: boolean
  /**
   * The week's opening is read and recorded first in its flow (#3269), where
   * the week carries one and this build's home keeps its takes (contract
   * epoch 25 on); absent or false, the week opens on its tickets. Fixed for
   * the week's opening.
   */
  readonly opening?: boolean
  /**
   * A take of what's in the way at a step (RR33, `./said-takes`), where this
   * build's home keeps them (`FRICTION_EPOCH` in apps/www); absent or
   * false, no step offers one. Fixed for the week's opening.
   */
  readonly friction?: boolean
  /**
   * A reflection said on an open reading (RR40, `./said-takes`), where this
   * build's home keeps them (`REFLECTIONS_EPOCH` in apps/www); absent or
   * false, no reading offers one. Fixed for the week's opening.
   */
  readonly reflections?: boolean
  /**
   * "Work it through with any model" (RR35, `./hand-off`): each ticket can
   * be copied for a chat, and the hand-offs go home with the week sent,
   * where this build's home keeps them (`HAND_OFFS_EPOCH` in apps/www) and
   * the phone can copy (`copy`); absent, no ticket offers it. Fixed for the
   * week's opening.
   */
  readonly copy?: ((text: string) => Promise<void>) | null
  /**
   * A focus said on the week, for the routine to fold in (RR34, `lib/focus`),
   * where this build's home keeps its take and its ask (the contract epoch
   * apps/www gates it on, which the phone's ask store brings, C2563); absent
   * or false, the week offers none. Fixed for the week's opening.
   */
  readonly focus?: boolean
  /**
   * Keeps an ask of the routine on the phone until home holds it (C2561),
   * and says whether it could: a focus folded in sooner than Monday
   * (RR34). Absent, the week offers no focus.
   */
  readonly askRoutine?: (ask: RustAskBody) => boolean
  /**
   * Asks for a week's published readings (RR40, `lib/readings`), where this
   * build may reach them; never rejects. Absent, a reading shows only what
   * this phone keeps.
   */
  readonly askReadings?: AskReadings
  /**
   * Asks home for the routine's replies to a week's reflections (RR40,
   * `lib/replies`), where this build's home serves them (`REPLIES_EPOCH` in
   * apps/www); never rejects. With `askRoutine` and `reflections`, each
   * reflection said is asked about; absent, none is, and none is shown.
   */
  readonly askReplies?: AskReplies
  /**
   * The week before the open one, where this phone holds it: Sunday's
   * reflections are answered once the next week is open (RR40), so the week
   * shows the replies to the last one's.
   */
  readonly lastWeek?: HeldWeek | null
  /** Note `take`'s audio from home (MD8's read), asked once; never rejects. */
  readonly homeAudio?: (take: string) => Promise<Blob | null>
  /** What plays a take from home. */
  readonly player?: Player
  /**
   * The teleprompter's pace, kept on this phone (C734): the same the
   * interview week's band reads, so the owner sets it once.
   */
  readonly pace?: {
    readonly read: () => number
    readonly write: (pace: number) => unknown
  }
}

/** The opening's pages' state (#3269): home's record, a take playing from home, the band. */
type OpeningView = {
  readonly home: HomeOpening
  /** A take of home's playing, asked for, or that home couldn't give. */
  readonly play: PlaySlice
  /** The teleprompter band over the answer being read (`@some-ui/shared`). */
  readonly prompter: Prompter
  /** Words a minute the band moves at, as the owner set it. */
  readonly pace: number
}

/** The week's opening, where it is read and recorded (`RustWeekPorts`' `opening`). */
export type OpeningRuntime = {
  /** Its version and how many questions it asks. */
  readonly spec: OpeningSpec
  readonly getSnapshot: () => OpeningView
  readonly subscribe: (listener: () => void) => () => void
  /** Plays take `take` from home, or stops it when it is playing. */
  readonly play: (take: string) => void
  /** Stops what plays. */
  readonly stop: () => void
  /** Lets go of the word that home couldn't give a take. */
  readonly forget: () => void
  /** The band's Pause / Go on. */
  readonly pause: () => void
  /** The band's Slower / Faster, kept on this phone. */
  readonly setPace: (to: "slower" | "faster") => void
}

export type RustWeek = {
  readonly machine: BundleMachine<WeekKind>
  readonly bundle: BundleRuntime<WeekKind>
  /** What home said of each take sent, by take, the same object while unchanged. */
  readonly heard: {
    readonly getSnapshot: () => WeekHeard
    readonly subscribe: (listener: () => void) => () => void
  }
  /**
   * What home holds of the week and what this phone last sent (`./spec`'s
   * `weekAtHome`), the same object while unchanged.
   */
  readonly atHome: {
    readonly getSnapshot: () => WeekAtHome
    readonly subscribe: (listener: () => void) => () => void
  }
  /** An error pasted from the owner's own code, with a note (`./paste`). */
  readonly paste: PasteRuntime
  /**
   * The week's flow (RR25, `./flow-runtime`): read, academy and voice per
   * ticket on one line. Null where takes go by ticket (`perPoint` off), which
   * keeps the card per ticket.
   */
  readonly flow: FlowRuntime | null
  /** The week's opening (#3269), where it is read and recorded; else null. */
  readonly opening: OpeningRuntime | null
  /**
   * The takes that go home as soon as they are said (`./said-takes`): what's
   * in the way at a step (RR33) and a reflection on a reading (RR40), where
   * the flow runs, and a focus (RR34), where this build's home keeps them;
   * else null.
   */
  readonly said: SaidTakesRuntime | null
  /** Whether the week offers what's in the way at a step, and a reflection on a reading: where the flow runs and home keeps it. */
  readonly offers: {
    readonly friction: boolean
    readonly reflections: boolean
  }
  /** A focus said on the week (RR34, `./focus`), where it is offered; else null. */
  readonly focus: FocusRuntime | null
  /**
   * Each ticket copied for a chat to work through, and what it came back
   * with (RR35, `./hand-off`), where the flow runs and this build's home
   * keeps them; else null.
   */
  readonly handOff: HandOffRuntime | null
  /**
   * Copying a step's commands for the owner's box (RR37, C2611), where the
   * flow runs and the phone can copy; else null.
   */
  readonly commands: CommandsRuntime | null
  /** The week's readings on this phone (RR40). */
  readonly readings: WeekReadings
  /**
   * The routine's replies to the reflections said on them (RR40), where they
   * are offered and this build's home serves them; else null.
   */
  readonly replies: RepliesRuntime | null
  /** The screen is showing. Returns the detach. */
  readonly attach: () => () => void
}

/** The week's reflections asked about, and what came of each (`lib/replies`). */
export type RepliesView = {
  /** What came of each reflection answered, by its line. */
  readonly answered: ReturnType<WeekReplies["getSnapshot"]>
  /** The lines of the reflections a reply has been asked for. */
  readonly asked: ReadonlySet<string>
}

export type RepliesRuntime = {
  readonly getSnapshot: () => RepliesView
  readonly subscribe: (listener: () => void) => () => void
  /** Asks home for what came of those still without an answer. */
  readonly look: () => void
}

/** Each take's words, or what home last said of them this opening. */
export type WeekHeard = Readonly<Partial<Record<string, HeardAnswer>>>

export function createRustWeek(ports: RustWeekPorts): RustWeek {
  const { week } = ports.week
  const picks = weekPicks(ports.storage)
  const handOffsKept = weekHandOffs(ports.storage)
  const sends = weeksSent(ports.storage)
  const openingSpec: OpeningSpec | null =
    ports.opening === true && week.opening !== undefined
      ? {
          version: week.opening.version,
          count: week.opening.exchanges.length,
        }
      : null
  const machine = weekMachine(week, {
    perPoint: ports.perPoint,
    decisions: ports.verdicts
      ? (): DecisionsSent => atSend(week, ofWeek(picks.list() ?? [], week.id))
      : null,
    picked: () => pickedIn(ports.storage, week.id),
    opening: openingSpec,
    takesOf: (line) =>
      ports.takes.takes.getSnapshot().filter((take) => take.answers === line),
    handOffs:
      ports.copy === undefined || ports.copy === null
        ? null
        : (): ReadonlyArray<WeekHandOff> =>
            handOffsOf(ofWeek(handOffsKept.list() ?? [], week.id)),
  })
  const bundle = bundleRuntime(machine, {
    takes: ports.takes,
    drafts: weekDrafts(ports.storage, week.id),
    records: sends,
    context: () => null,
    home: ports.home,
    now: ports.now,
    newId: ports.newId,
    onVisibility: ports.onVisibility,
  })
  // What home's own record said this opening (RR30).
  let homeSaid: HomeWeekSent = HOME_UNKNOWN
  /**
   * Puts the takes on `ticket`, the flow's on screen, where they are on
   * another, and enters the cards from the brief.
   */
  const follow = (ticket: string): void => {
    const state = bundle.getSnapshot()
    const on = itemOf(machine.spec.items[state.index] ?? "").ticket
    if (on === ticket && state.screen === "cards") return
    const index = firstItemOf(machine.spec.items, ticket)
    if (index !== -1) bundle.dispatch({ type: "go", index })
  }
  const opening =
    openingSpec === null || week.opening === undefined
      ? null
      : openingRuntime(openingSpec, week.opening.exchanges, week.id, ports)
  const flow = ports.perPoint
    ? createFlow({
        week,
        openings: openingSpec?.count ?? 0,
        storage: ports.storage,
        now: ports.now,
        atDesk: (id) => {
          const ticket = week.tickets.find((each) => each.id === id)
          const desk = ports.work?.spansOf(week.id).desk
          return ticket === undefined || desk === undefined
            ? []
            : [...deskWork(desk, week.id, ticket).keys()]
        },
        said: (ticket) => {
          const state = bundle.getSnapshot()
          // An opening's question: a take said now, or one home plays.
          const n = openingOf(ticket)
          if (n !== null) {
            return (
              opening !== null &&
              inPlace(
                openingPlace(
                  n,
                  opening.spec.version,
                  opening.getSnapshot().home,
                  hereTake(
                    ports.takes.takes.getSnapshot(),
                    ticketLine(week.id, ticket)
                  )
                )
              )
            )
          }
          const forks =
            week.tickets.find(({ id }) => id === ticket)?.forks.length ?? 0
          return [
            ticket,
            ...Array.from({ length: forks }, (_, i) =>
              pointItem(ticket, i + 1)
            ),
          ].some((item) => machine.answered(state, item) === "said")
        },
        // The takes follow the ticket on screen, so its voice opens on it.
        onTicket: (ticket) => follow(ticket),
        onReview: () => bundle.dispatch({ type: "review" }),
        // What stands now goes as the week's send, as Send in the look
        // over would (RR33): the look over is passed through, not shown.
        onStopHere: () => {
          bundle.dispatch({ type: "review" })
          bundle.dispatch({ type: "send" })
          return bundle.getSnapshot().screen === "sent"
        },
      })
    : null
  const askRoutine = ports.focus === true ? ports.askRoutine : undefined
  const offersFocus = askRoutine !== undefined
  const offers = {
    friction: flow !== null && ports.friction === true,
    reflections: flow !== null && ports.reflections === true,
  }
  const replies =
    offers.reflections &&
    ports.askRoutine !== undefined &&
    ports.askReplies !== undefined
      ? repliesRuntime(
          [week.id, ...(ports.lastWeek ? [ports.lastWeek.week.id] : [])],
          ports,
          ports.askRoutine,
          ports.askReplies
        )
      : null
  const said =
    offers.friction || offers.reflections || offersFocus
      ? saidTakesRuntime(ports.takes, week.id, ports.now, () =>
          replies?.askEach()
        )
      : null
  const handOff =
    flow !== null && ports.copy !== undefined && ports.copy !== null
      ? handOffRuntime({
          week,
          storage: ports.storage,
          now: ports.now,
          copy: ports.copy,
        })
      : null
  const commands =
    flow !== null && ports.copy !== undefined && ports.copy !== null
      ? commandsRuntime(ports.copy)
      : null
  const readings = weekReadings(
    week,
    ports.storage,
    ports.askReadings ??
      ((): Promise<ReadingsAnswer> => Promise.resolve({ kind: "missed" }))
  )
  const readAtHome = (): WeekAtHome =>
    weekAtHome(sends.list() ?? [], week, ports.homeHolds, homeSaid)
  let atHome = readAtHome()
  let atHomeOf: WeekSent | null = null
  const homeListeners = new Set<() => void>()
  /** Reads what home holds again, once a Send changes what was sent. */
  const lookHome = (force = false): void => {
    const { sent } = bundle.getSnapshot()
    if (!force && sent === atHomeOf) return
    atHomeOf = sent
    const next = readAtHome()
    if (
      next.holds?.at === atHome.holds?.at &&
      next.last?.at === atHome.last?.at &&
      next.unread === atHome.unread &&
      next.homeSaid === atHome.homeSaid &&
      next.elsewhere === atHome.elsewhere
    ) {
      return
    }
    atHome = next
    for (const listener of homeListeners) listener()
  }
  const words = heardWords(ports.storage)
  const fromStore = (): WeekHeard =>
    Object.fromEntries(
      Object.entries(words.read()).map(([take, text]) => [
        take,
        { kind: "heard" as const, text: text ?? "" },
      ])
    )
  let snapshot = fromStore()
  const listeners = new Set<() => void>()

  const answered = (take: string, answer: HeardAnswer): void => {
    if (answer.kind === "heard") words.add(take, answer.text)
    snapshot = { ...snapshot, [take]: answer }
    for (const listener of listeners) listener()
  }

  /**
   * Asks home, once, for the words of each take sent that has none yet, one
   * after another: the link runs one request at a time, and answers any
   * other with busy.
   */
  const askSent = async (): Promise<void> => {
    // The last send's takes, and those of the send home holds, which a
    // closed week reads back.
    const takes = new Set(
      [bundle.getSnapshot().sent, atHome.holds].flatMap(
        (sent) => sent?.answers.map(({ take }) => take) ?? []
      )
    )
    for (const take of takes) {
      if (snapshot[take]?.kind === "heard") continue
      answered(take, await ports.heard(take))
    }
  }

  /** Tells each ticket opened and left while the screen shows (`./opens`). */
  const watchOpens = (): (() => void) => {
    const opens = ticketOpens(() => new Date(ports.now()), ports.engage)
    const look = (): void => {
      const state = bundle.getSnapshot()
      // A place is the ticket's, whichever of its points is on screen (RR24).
      const ticket = itemOf(machine.spec.items[state.index] ?? "").ticket
      const place = week.tickets.findIndex(({ id }) => id === ticket)
      opens.at(state.screen === "cards" && place !== -1 ? place : null)
    }
    const stopState = bundle.subscribe(look)
    const stopSeen = ports.onVisibility(opens.hidden)
    look()
    return (): void => {
      stopState()
      stopSeen()
      opens.at(null)
    }
  }

  return {
    machine,
    bundle,
    flow,
    opening,
    said,
    offers,
    focus:
      askRoutine === undefined
        ? null
        : focusRuntime(week.id, ports.now, askRoutine),
    handOff,
    commands,
    readings,
    replies,
    paste: pasteRuntime(
      ports.takes,
      pasteStores(ports.storage),
      week.id,
      ports.now
    ),
    atHome: {
      getSnapshot: () => atHome,
      subscribe(listener): () => void {
        homeListeners.add(listener)
        return (): void => {
          homeListeners.delete(listener)
        }
      },
    },
    heard: {
      getSnapshot: () => snapshot,
      subscribe(listener): () => void {
        listeners.add(listener)
        return (): void => {
          listeners.delete(listener)
        }
      },
    },
    attach(): () => void {
      snapshot = fromStore()
      // Opening reads what is kept at once, so a week already sent holds
      // its last send here; one sent later in this opening is not asked.
      const detach = bundle.attach()
      readings.ask()
      lookHome(true)
      const stopHome = bundle.subscribe(() => lookHome())
      // A closed week reads home's own record once each opening (RR30): what
      // counted is home's to say, not the link's memory of it. The words of
      // the send it names are asked after. A week with an opening reads it
      // too, open or closed (#3269): which take each question plays is
      // home's to say, never this phone's memory of it.
      const closed = isClosed(week, new Date(ports.now()).toISOString())
      // The takes home holds as the phone asks, each both as a note and
      // named by a send of the week home holds: only those can home's
      // record name, so its answer has judged each of them, and no other
      // (C786). The note and the send go home by separate lanes.
      // Null while what home holds isn't read yet (PO1): read then, once the
      // link says so, which is also when the ask below goes.
      const askedAt = ports.now()
      const namedNow = (): ReadonlySet<string> | null => {
        const sent = (sends.list() ?? []).filter(
          (each) => each.week === week.id
        )
        if (sent.some((each) => ports.homeHolds(each) === "unread")) return null
        return new Set(
          sent
            .filter((each) => ports.homeHolds(each) === "held")
            .flatMap((each) => (each.opening ?? []).map(({ take }) => take))
        )
      }
      let named = namedNow()
      const heldAsAsked = (): ReadonlyArray<string> =>
        ports.takes.takes
          .getSnapshot()
          .filter(
            ({ id, kept }) =>
              kept?.place === "home" &&
              named?.has(id) === true &&
              // One this phone heard of since wasn't home's as it asked.
              (kept.since === null || Date.parse(kept.since) <= askedAt)
          )
          .map(({ id }) => id)
      const stopHeld = ports.onHomeHolds(() => {
        named ??= namedNow()
        // Home's sync may have joined another phone's answers (#4228).
        bundle.refresh()
        lookHome(true)
      })
      const asking =
        ports.homeRecord !== undefined && (closed || opening !== null)
          ? ports.homeRecord(week.id).then((said) => {
              opening?.heardHome(said.opening, heldAsAsked())
              if (!closed) return
              homeSaid = said.sent
              lookHome(true)
            })
          : Promise.resolve()
      // The replies last, once in view (said at once), then each time the
      // app is back in view: the link runs one request at a time.
      let stopSeen = (): void => undefined
      let shown = true
      void asking.then(askSent).then(() => {
        if (!shown) return
        stopSeen = ports.onVisibility((hidden) => {
          if (!hidden) replies?.look()
        })
      })
      const stopOpening = opening?.attach() ?? ((): void => undefined)
      const stopSaid = said?.attach() ?? ((): void => undefined)
      // Those that went before this build asked, or that it couldn't keep.
      replies?.askEach()
      // Leaving a question, by Use this one or a swipe, stops what plays.
      let at = flow?.getSnapshot().at
      const stopPaging =
        flow === null || opening === null
          ? (): void => undefined
          : flow.subscribe(() => {
              const now = flow.getSnapshot().at
              if (now === at) return
              at = now
              opening.stop()
            })
      // The flow and the takes on one ticket, and a take never moved:
      // - a take under way, or asked from the look over (Redo, "say it",
      //   which open the cards on another item), brings the flow to its
      //   ticket's voice;
      // - Back from the look over, or a take's Later that moved the takes
      //   to another ticket, brings the takes back to the item the flow's
      //   ticket was on, else its first.
      let before = bundle.getSnapshot()
      const stopFollow = bundle.subscribe(() => {
        const was = before
        const state = bundle.getSnapshot()
        before = state
        if (flow === null || state.screen !== "cards") return
        const { steps, at } = flow.getSnapshot()
        const step = steps[at]
        if (step === undefined) return
        const ticket = itemOf(machine.spec.items[state.index] ?? "").ticket
        // A take under way is on screen at its voice, wherever it was asked,
        // save one that goes at once, which is said at its own place.
        const inTheWay = isSaidAtOnceLine(
          ports.takes.pattern.getSnapshot().answers
        )
        const asked =
          (state.busy && !inTheWay) ||
          (was.screen === "review" && was.index !== state.index)
        if (asked) {
          if (step.ticket === ticket && step.step === "voice") return
          const voice = steps.findIndex(
            (each) => each.ticket === ticket && each.step === "voice"
          )
          if (voice !== -1) flow.dispatch({ type: "go", index: voice })
          return
        }
        if (step.ticket === ticket) return
        // A tap from the look over on the item it already stood on (index
        // unchanged, not busy yet) would land here too, but can't be made:
        // the look over stands on another ticket than the flow's only at
        // the opening index, a ticket's own item, and offers no Redo on one
        // where takes go point by point (`index.tsx`, `redoes`).
        const left = itemOf(machine.spec.items[was.index] ?? "").ticket
        if (was.screen === "cards" && left === step.ticket) {
          bundle.dispatch({ type: "go", index: was.index })
        } else {
          follow(step.ticket)
        }
      })
      // "Stop here, keep it" is said once its send is kept, and only until
      // the owner moves on from what was sent (RR33).
      let screen = bundle.getSnapshot().screen
      const stopKept = bundle.subscribe(() => {
        const was = screen
        screen = bundle.getSnapshot().screen
        if (
          was === "sent" &&
          screen !== "sent" &&
          flow?.getSnapshot().notice === "keptHere"
        ) {
          flow.dispatch({ type: "noticeDismissed" })
        }
      })
      const stopOpens = watchOpens()
      return (): void => {
        stopPaging()
        stopOpening()
        stopSaid()
        shown = false
        stopSeen()
        stopKept()
        stopFollow()
        stopOpens()
        stopHeld()
        stopHome()
        detach()
      }
    },
  }
}

/**
 * The reflections of `weeks` on this phone's desk and the routine's replies
 * to them: each let go to go home is asked about, once (`replyAsk`), whenever
 * it was said, and home is asked what came of those still waiting (`look`).
 * An ask the phone couldn't keep is made again as the week next opens, or as
 * another thought goes.
 */
function repliesRuntime(
  weeks: ReadonlyArray<string>,
  ports: Pick<RustWeekPorts, "takes" | "storage">,
  askRoutine: (ask: RustAskBody) => boolean,
  askReplies: AskReplies
): RepliesRuntime & { readonly askEach: () => void } {
  const replies = weekReplies(weeks, ports.storage, askReplies)
  const listeners = createListeners()
  let state: RepliesView = {
    answered: replies.getSnapshot(),
    asked: new Set(
      roundAsks(ports.storage)
        .list()
        .filter((each) => each.ask === "reading")
        .map((each) => each.ref)
    ),
  }
  const set = (next: RepliesView): void => {
    state = next
    listeners.notify()
  }
  replies.subscribe(() => set({ ...state, answered: replies.getSnapshot() }))
  /** The lines of `weeks`' reflections that went home and are still there. */
  const gone = (): ReadonlyArray<string> =>
    ports.takes.takes
      .getSnapshot()
      .filter(
        ({ answers, waits, deleted }) =>
          waits !== true &&
          deleted === undefined &&
          weeks.includes(takeOf(answers)?.week ?? "")
      )
      .map(({ answers }) => answers)
  return {
    getSnapshot: () => state,
    subscribe: listeners.add,
    look: () => replies.ask(gone().filter((line) => state.asked.has(line))),
    askEach(): void {
      const asked = gone().filter((line) => {
        const about = state.asked.has(line) ? null : replyAsk(line)
        return about !== null && askRoutine(about)
      })
      if (asked.length > 0)
        set({ ...state, asked: new Set([...state.asked, ...asked]) })
    },
  }
}

type OpeningInner = OpeningRuntime & {
  /** Home's record answered. */
  readonly heardHome: (home: HomeOpening, judged: ReadonlyArray<string>) => void
  /** The screen is showing: the band follows the take under way. Returns the detach. */
  readonly attach: () => () => void
}

/**
 * The opening's runtime: home's record of it, a take from home playing
 * (`@some-ui/voice-capture`'s home play), and the band over the answer read
 * (the shared teleprompter, fed the level of the take under way). What
 * plays from home stops once a take starts, so the old answer never plays
 * into the new one.
 */
function openingRuntime(
  spec: OpeningSpec,
  exchanges: ReadonlyArray<{ readonly script: string }>,
  week: string,
  ports: RustWeekPorts
): OpeningInner {
  let view: OpeningView = {
    home: OPENING_UNKNOWN,
    play: QUIET_PLAY,
    prompter: NO_PROMPTER,
    pace: paceOf(ports.pace?.read() ?? DEFAULT_PACE_WPM),
  }
  const listeners = new Set<() => void>()
  const set = (next: OpeningView): void => {
    if (next === view) return
    view = next
    for (const listener of listeners) listener()
  }
  // Each answer's words, counted once, by the line its takes answer.
  const totals = new Map(
    exchanges.map(({ script }, i) => [
      ticketLine(week, openingItem(i + 1)),
      totalOf(script.split("\n")),
    ])
  )
  let playing: (() => void) | null = null
  /** Puts a step of the home play in place, and runs what it asks. */
  const run = (step: PlayStep<PlaySlice>): void => {
    if (step.state !== view.play) set({ ...view, play: step.state })
    for (const effect of step.effects) {
      switch (effect.type) {
        case "readAudio": {
          const asked =
            ports.homeAudio === undefined || ports.player === undefined
              ? Promise.resolve(null)
              : ports.homeAudio(effect.id).catch(
                  () =>
                    // Ignored: audio home can't give now is missed, which the page says.
                    null
                )
          // Hidden before it answers, the play stops: nothing starts on
          // return (VC4).
          void readWhileShown(
            asked,
            () => run(stopped(view.play)),
            ports.onVisibility
          ).then((audio) => run(audioRead(view.play, effect.play, audio)))
          break
        }
        case "startPlayback": {
          if (ports.player === undefined) break
          const started = ports.player.play(effect.audio)
          playing = started.stop
          void started.ended.then(() => {
            if (playing === started.stop) playing = null
            run(playEnded(view.play, effect.play))
          })
          break
        }
        case "stopPlayback": {
          const stop = playing
          playing = null
          stop?.()
          break
        }
        default: {
          assertNever(effect)
        }
      }
    }
  }
  const stop = (): void => run(stopped(view.play))
  const pattern = ports.takes.pattern
  /** Moves the band on what the recorder last measured; a take starting stops what plays. */
  const listen = (): void => {
    const now = pattern.getSnapshot()
    if (now.take.kind !== "idle") stop()
    const prompter = stepPrompter(
      view.prompter,
      heardOf(now, totals, ports.now(), view.pace)
    )
    if (prompter !== view.prompter) set({ ...view, prompter })
  }
  return {
    spec,
    getSnapshot: () => view,
    subscribe(listener): () => void {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    play(take): void {
      run(played(view.play, take))
    },
    stop,
    forget(): void {
      if (view.play.unplayable !== null) {
        set({ ...view, play: { ...view.play, unplayable: null } })
      }
    },
    pause(): void {
      const prompter = stepPrompter(view.prompter, { type: "pause" })
      if (prompter !== view.prompter) set({ ...view, prompter })
    },
    setPace(to): void {
      const pace = stepPace(view.pace, to)
      ports.pace?.write(pace)
      set({ ...view, pace })
    },
    heardHome(home, judged): void {
      set({
        ...view,
        home: home.kind === "known" ? { ...home, judged } : home,
      })
    },
    attach(): () => void {
      const stopListening = pattern.subscribe(listen)
      return (): void => {
        stopListening()
        stop()
        set({
          ...view,
          prompter: stepPrompter(view.prompter, { type: "ended" }),
        })
      }
    },
  }
}

/** The week this phone plays at `at`; null when it holds none. */
export const currentWeek = (
  weeks: ReadonlyArray<HeldWeek>,
  at: number
): HeldWeek | null => weekOpenNow(weeks, ({ week }) => week.opens, at)

/**
 * The week just before `week`, where this phone holds it; else null. After a
 * week with none this is null: the last one held was shown, with its replies,
 * until `week` opened.
 */
export const weekBefore = (
  weeks: ReadonlyArray<HeldWeek>,
  week: HeldWeek
): HeldWeek | null => {
  const monday = addDays(pacificDay(new Date(week.week.opens)), -7)
  return (
    weeks.find((each) => pacificDay(new Date(each.week.opens)) === monday) ??
    null
  )
}
