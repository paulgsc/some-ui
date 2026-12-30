/**
 * Runs the interview week on the phone (IW5): the shared bundle runtime
 * (`@some-ui/voice-capture`'s `bundleRuntime`) over the week's spec
 * (`./spec`), its draft and the weeks sent (`./store`), what home holds of
 * them, and a read's cue (`./cue`), whose clock it owns.
 *
 * The screen dispatches through `dispatch`, never the bundle's own: a tap
 * that would start a read's take puts its card on screen (from the look
 * over's Say it too) and starts its cue instead, and the take starts when the
 * cue ends. Any other intent, or the screen hidden, calls a running
 * cue off first. A tap while a take is under way (to stop it) goes straight
 * through.
 *
 * The band a script is read aloud through (IW9, #3176; `./prompter`) moves
 * on the recorder's own level for the take under way, read as the takes'
 * pattern publishes it: no second capture.
 *
 * A page of a question's ladder (IW8, #3175) shows one item (`focus`); once
 * it goes, the bundle steps back to the screen before the cards, a take
 * under way stopped and kept first.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import type { Prompter } from "@some-ui/shared"
import {
  heardOf,
  NO_PROMPTER,
  paceOf,
  stepPace,
  stepPrompter,
  totalOf,
} from "@some-ui/shared"
import type {
  BundleHome,
  BundleIntent,
  BundleMachine,
  BundleRuntime,
  BundleTakes,
  HomeSent,
  HomeHolds,
} from "@some-ui/voice-capture"
import {
  bundleRuntime,
  HOME_UNKNOWN,
  sendsAtHomeSaid,
} from "@some-ui/voice-capture"

import type { Readable } from "@/lib/cell"
import { cell } from "@/lib/cell"

import type { Cue, CueEvent } from "./cue"
import { NO_CUE, stepCue } from "./cue"
import type { Ladder, Rung } from "./ladder"
import { ask, linesOf, markRung, takesFor, withRungs } from "./ladder"
import type { InterviewAtHome, InterviewKind, InterviewSent } from "./spec"
import { cardOf, interviewMachine, isClosed, takeLine } from "./spec"
import type { HeldInterview } from "./store"
import {
  bandPace,
  interviewDrafts,
  interviewLadder,
  interviewSent,
} from "./store"

/**
 * How long before the deadline a page stops holding its take (IW20): what
 * home has by then is what counts, so nothing waits on a page being left.
 */
const HOLD_ENDS_BEFORE_MS = 10 * 60_000

/** How often a page holding a take looks whether the deadline is that near. */
const HOLD_LOOK_MS = 60_000

export type InterviewWeekPorts = {
  /** The week to play: the one this phone holds that is open now. */
  readonly week: HeldInterview
  /** The phone's desk of the week's takes, with `send: "on-confirm"`. */
  readonly takes: BundleTakes
  /** Where the draft and the weeks sent are kept. */
  readonly storage: KeyedStorage | null
  readonly home: BundleHome
  /** Whether home holds this send of the week, as the link last heard; never asked of home. */
  readonly homeHolds: (sent: InterviewSent) => HomeHolds
  /** Calls `listener` whenever what `homeHolds` answers may have changed. Returns the stop. */
  readonly onHomeHolds: (listener: () => void) => () => void
  /**
   * What home's own record says was sent of week `week` (RR30), asked once
   * each time a closed week opens; never rejects. Without it, a closed week
   * reads only what the link remembers.
   */
  readonly homeSent?: (week: string) => Promise<HomeSent>
  /** The closed week's page has said, from that record, that `sent` didn't reach home. */
  readonly onLate?: (sent: InterviewSent) => void
  /**
   * Told the item whose page is on screen, null for none: a take kept there
   * waits until the page is left, so it can still be deleted (IW20).
   */
  readonly onShown?: (item: string | null) => void
  /** Milliseconds since the epoch. */
  readonly now: () => number
  readonly newId: () => string
  readonly onVisibility: (listener: (hidden: boolean) => void) => () => void
  /** Calls `tick` every `ms` until the stop it returns is called. */
  readonly every: (ms: number, tick: () => void) => () => void
}

/** A store the screen reads: the same object while unchanged. */
export type InterviewWeekRun = {
  readonly machine: BundleMachine<InterviewKind>
  readonly bundle: BundleRuntime<InterviewKind>
  /** What the screen dispatches: the bundle's intents, through the cue. */
  readonly dispatch: (intent: BundleIntent<InterviewKind>) => void
  /** The same, from a rung's page: a take it starts is marked with `rung`. */
  readonly dispatchOn: (
    rung: Rung
  ) => (intent: BundleIntent<InterviewKind>) => void
  /** A page shows `item` while it is up. Returns the page's leaving. */
  readonly focus: (item: string) => () => void
  /** The rungs takes were said on. */
  readonly ladder: Readable<Ladder>
  /** What home holds of the week and what this phone last sent. */
  readonly atHome: Readable<InterviewAtHome>
  /** The closed week's page has said that `sent` didn't reach home. */
  readonly lateSaid: (sent: InterviewSent) => void
  readonly cue: Readable<Cue>
  /** The band a script is read aloud through, for the take under way. */
  readonly prompter: Readable<Prompter>
  /** The band's Pause / Go on: the take records on either way. */
  readonly pause: () => void
  /** The pace the band moves at, in words a minute, as the reader set it (C734). */
  readonly pace: Readable<number>
  /** The band's Slower / Faster: a step of the pace, kept on this phone. */
  readonly setPace: (to: "slower" | "faster") => void
  /** With no page showing: lets go home what the week still has waiting (IW20). */
  readonly catchUp: () => void
  /** The screen is showing. Returns the detach. */
  readonly attach: () => () => void
}

export function createInterviewWeek(
  ports: InterviewWeekPorts
): InterviewWeekRun {
  const { week } = ports.week
  const machine = interviewMachine(week)
  const sends = interviewSent(ports.storage)
  const kept = interviewLadder(ports.storage, week.id)
  /** The item whose page is up, and whether the app is out of sight. */
  let focused: string | null = null
  let away = false
  const shown = (): string | null =>
    away || ports.now() > Date.parse(week.due) - HOLD_ENDS_BEFORE_MS
      ? null
      : focused
  // What this phone last kept, which the ladder on screen can run ahead of.
  let written = kept.read()
  const ladder = cell(written)
  const bundle: BundleRuntime<InterviewKind> = bundleRuntime(machine, {
    takes: ports.takes,
    drafts: interviewDrafts(ports.storage, week.id),
    // A send is kept with the rung each answer's take was said on (IW8);
    // the records kept before it go on as they were kept.
    records: {
      list: sends.list,
      keep: (change) =>
        sends.keep((before) =>
          change(before).map((sent) =>
            before.includes(sent)
              ? sent
              : withRungs(
                  sent,
                  // The take it goes with may not be marked yet (`climb`).
                  markRung(
                    ladder.getSnapshot(),
                    bundle.getSnapshot().takes,
                    week.id
                  )
                )
          )
        ),
    },
    context: () => null,
    home: ports.home,
    now: ports.now,
    newId: ports.newId,
    onVisibility: ports.onVisibility,
    // Only the take of the page that is up: another of this week's, kept as
    // its page went, goes.
    holds: () => {
      const item = shown()
      // A question's first take is never held: the cold first try always goes
      // home (the owner, C560).
      return (
        item !== null &&
        !machine.isKeptFirst(bundle.getSnapshot(), item) &&
        bundle
          .getSnapshot()
          .takes.every(
            ({ waits, answers }) =>
              waits !== true ||
              answers === takeLine(week.id, item) ||
              !answers.startsWith(takeLine(week.id, ""))
          )
      )
    },
  })

  // What home's own record said this opening (RR30).
  let homeSaid: HomeSent = HOME_UNKNOWN
  const readAtHome = (): InterviewAtHome =>
    sendsAtHomeSaid(sends.list() ?? [], week.id, ports.homeHolds, homeSaid)
  const atHome = cell(readAtHome())
  const lookHome = (): void => {
    const next = readAtHome()
    const now = atHome.getSnapshot()
    if (
      next.holds?.at === now.holds?.at &&
      next.last?.at === now.last?.at &&
      next.unread === now.unread &&
      next.homeSaid === now.homeSaid &&
      next.elsewhere === now.elsewhere
    ) {
      return
    }
    atHome.set(next)
  }

  const cue = cell<Cue>(NO_CUE)
  let stopClock: (() => void) | null = null
  const stopTicking = (): void => {
    stopClock?.()
    stopClock = null
  }
  const moveCue = (event: CueEvent): void => {
    const next = stepCue(cue.getSnapshot(), event)
    cue.set(next.cue)
    if (next.cue.kind === "idle") stopTicking()
    if (next.go !== null) bundle.dispatch({ type: "tap", item: next.go })
  }

  const prompter = cell<Prompter>(NO_PROMPTER)
  const paces = bandPace(ports.storage)
  const pace = cell(paceOf(paces.read()))
  const pattern = ports.takes.pattern
  // Each item's script in words, counted once: a read's, or a ready answer's.
  const totals = new Map(
    machine.spec.items.map((item) => [
      takeLine(week.id, item),
      totalOf(linesOf(week, item)),
    ])
  )
  let recording = false
  /**
   * Moves the band on what the recorder last measured; and as a take starts,
   * the one it is said over goes (IW20): both are kept.
   */
  const listen = (): void => {
    const was = recording
    recording = pattern.getSnapshot().take.kind === "recording"
    if (recording && !was) bundle.sendWaiting()
    prompter.set(
      stepPrompter(
        prompter.getSnapshot(),
        heardOf(pattern.getSnapshot(), totals, ports.now(), pace.getSnapshot())
      )
    )
  }

  /** Puts `item`'s card on screen, from the look over or the screen before the cards too. */
  const showCard = (item: string): void => {
    const { screen } = bundle.getSnapshot()
    if (screen === "review" || screen === "sent") {
      bundle.dispatch({ type: "back" })
    }
    const index = machine.spec.items.indexOf(item)
    const now = bundle.getSnapshot()
    if (now.screen === "intro" || now.index !== index) {
      bundle.dispatch({ type: "go", index })
    }
  }

  /** Keeps `next` as the week's ladder; false when this phone couldn't. */
  const keep = (next: Ladder): boolean => {
    if (next === written) return true
    if (!kept.write(next)) return false
    written = next
    ladder.set(next)
    return true
  }
  /** Marks a take kept since it was asked for with its rung. */
  const climb = (): void => {
    keep(markRung(ladder.getSnapshot(), bundle.getSnapshot().takes, week.id))
  }

  const forward = (
    intent: BundleIntent<InterviewKind>,
    rung: Rung | null
  ): void => {
    const counting = cue.getSnapshot()
    if (counting.kind === "counting") {
      moveCue({ type: "cancel" })
      // A tap on the read counting down calls it off, and only that.
      if (intent.type === "tap" && intent.item === counting.item) return
    }
    const now = bundle.getSnapshot()
    if (intent.type === "tap" && !now.busy) {
      // Asked for even when this phone couldn't keep it yet, so an earlier
      // ask never marks this take; the next change keeps it.
      const asking = ask(
        ladder.getSnapshot(),
        rung === null
          ? null
          : {
              item: intent.item,
              rung,
              before: takesFor(now.takes, week.id, intent.item).map(
                ({ id }) => id
              ),
            }
      )
      if (!keep(asking)) {
        ladder.set(asking)
        // An earlier ask left in storage would mark this take when the
        // week next opens; letting it go is smaller than what is kept.
        const cleared = ask(written, null)
        if (cleared !== written && kept.write(cleared)) written = cleared
      }
      if (cardOf(intent.item) !== null || rung === "aloud") {
        showCard(intent.item)
        moveCue({ type: "start", item: intent.item })
        stopClock = ports.every(1000, () => moveCue({ type: "tick" }))
        return
      }
    }
    bundle.dispatch(intent)
  }
  const dispatch = (intent: BundleIntent<InterviewKind>): void => {
    forward(intent, null)
  }

  /** The page on screen changed, or the app came or went: with none, what waited goes. */
  let stopLooking: (() => void) | null = null
  const looked = (): void => {
    const now = shown()
    ports.onShown?.(now)
    if (now !== null) {
      stopLooking ??= ports.every(HOLD_LOOK_MS, looked)
      return
    }
    stopLooking?.()
    stopLooking = null
    bundle.sendWaiting()
  }
  /** A page left while its take was under way: back once the take ends. */
  let leaving = false
  const settleFocus = (): void => {
    const now = bundle.getSnapshot()
    if (!leaving || focused !== null || now.busy) return
    leaving = false
    if (now.screen === "cards") bundle.dispatch({ type: "back" })
  }
  const focus = (item: string): (() => void) => {
    focused = item
    leaving = false
    looked()
    showCard(item)
    return (): void => {
      if (focused !== item) return
      focused = null
      looked()
      moveCue({ type: "cancel" })
      leaving = true
      // Stops and keeps it, its page gone, so one lost is told (VC6).
      if (bundle.getSnapshot().busy) pattern.leave()
      settleFocus()
    }
  }

  return {
    machine,
    bundle,
    dispatch,
    dispatchOn: (rung) => (intent) => forward(intent, rung),
    focus,
    ladder,
    atHome,
    cue,
    prompter,
    pause: () =>
      prompter.set(stepPrompter(prompter.getSnapshot(), { type: "pause" })),
    pace,
    setPace: (to): void => {
      const next = stepPace(pace.getSnapshot(), to)
      pace.set(next)
      paces.write(next)
    },
    lateSaid: (sent): void => ports.onLate?.(sent),
    catchUp(): void {
      bundle.catchUp()
      climb()
    },
    attach(): () => void {
      const detach = bundle.attach()
      const stopListening = pattern.subscribe(listen)
      lookHome()
      climb()
      const stopHome = bundle.subscribe(lookHome)
      const stopClimb = bundle.subscribe(climb)
      const stopFocus = bundle.subscribe(settleFocus)
      const stopHeld = ports.onHomeHolds(() => {
        // Home's sync may have joined another phone's answers (#4228).
        bundle.refresh()
        lookHome()
      })
      // A closed week reads home's own record once each opening (RR30).
      if (
        ports.homeSent !== undefined &&
        isClosed(week, new Date(ports.now()).toISOString())
      ) {
        void ports.homeSent(week.id).then((said) => {
          homeSaid = said
          lookHome()
        })
      }
      const stopSeen = ports.onVisibility((hidden) => {
        if (hidden) moveCue({ type: "cancel" })
        away = hidden
        looked()
      })
      return (): void => {
        moveCue({ type: "cancel" })
        stopListening()
        prompter.set(stepPrompter(prompter.getSnapshot(), { type: "ended" }))
        stopSeen()
        stopLooking?.()
        stopLooking = null
        ports.onShown?.(null)
        stopHeld()
        stopFocus()
        stopClimb()
        stopHome()
        detach()
      }
    },
  }
}
