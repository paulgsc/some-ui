/**
 * One wiring for every record this phone drains to its paired home (aph,
 * the Jobs record, Practice, voice notes, Rust Rounds' rounds; LA15,
 * docs/learner-data-authority.md). A lane declares what it is (`Lane`;
 * `./aph`, `./jobs`, `./practice`, `./voice`, `./rust-rounds`), and this
 * module does the rest, once for all of them: one runtime per lane per page
 * load over the
 * link's `keep` (`./kept-runtime`), and the watch (`./kept-watch`) for as
 * long as `useLaneHome` is mounted (the app shell mounts every lane's,
 * `components/device-home-glyph.tsx`'s `HomeLanes`; aph's once its screens
 * hand its store in, `useHandLane`), and a pull's ask of every lane so
 * watched (`useHomePull`, `./pull`).
 */
import { useEffect, useSyncExternalStore } from "react"
import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"
import { givesWay } from "@some-ui/core-utils"

import type { Refresher } from "@/lib/pull-refresh/refreshers"
import { screenRefreshers } from "@/lib/pull-refresh/refreshers"

import type { CountedKind } from "@/lib/phone-running/model"

import { COPIES } from "./copy-keys"
import { homeLink, LINK_CLOCK, pairing, useHomeLink } from "./index"
import type { KeptState } from "./kept-model"
import type { Kept, KeptPorts } from "./kept-runtime"
import { createKept, laneExchange } from "./kept-runtime"
import type { KeptRecord } from "./kept-watch"
import { askKept, nudgeKept, watchKept } from "./kept-watch"
import { createLaneOrder, pressing } from "./lane-order"
import type { HomeLinkState, Pairing } from "./model"
import { awayHeld, drainStopping, homeBusy, linkOpen } from "./model"
import { homeRefresher } from "./pull"
import { servesRefresher, watchServes } from "./serves"
import type { Serves } from "./serves-model"
import { servesRun } from "./serves-now"
import { inFront } from "./visibility"
import type { LaneView } from "./words"
import { laneView, WORDS } from "./words"

// What else the phone keeps comes before its copies of home's (C2852).
givesWay(Object.values(COPIES).map(({ key }) => key))

export type LaneId =
  | "practice"
  | "aph"
  | "jobs"
  | "voice"
  | "rust-rounds"
  | "app-events"
  | "clock"
  | "quickfire"

/** A kind that can wait on this phone: of home's (`./kinds`), and the shop's hunches. */
export type WaitingKind = CountedKind | "hunches"

/**
 * The kinds each lane sends (WOR1). A lane gives how many of each wait
 * (`LaneKindCounts`), so one it sends and doesn't count doesn't compile; nor does
 * one of home's kinds no lane here names (`EveryKindSent`). That the number is
 * right is `__tests__/lane-counts.test.ts`'s. What is said of a record home has
 * (a note set aside, a take moved between stations) is no kind, nor counted. What one asks its
 * routine for goes by two: Practice's scenes, and Rust Rounds' asks.
 */
export type LaneKinds = {
  practice:
    | "practiceSessions"
    | "shelf"
    | "korean"
    | "leetype"
    | "studioSittings"
    | "studioFriction"
    | "reflections"
    | "prompts"
    | "sessionNotes"
    | "studyNotes"
    | "hunches"
  aph: "aph"
  jobs: "jobs" | "interviewWeekSends"
  voice: "voiceNotes" | "ideas" | "episodeNotes" | "studioVideos"
  "rust-rounds":
    | "rustRounds"
    | "workSpans"
    | "rustWeekSends"
    | "roundLog"
    | "prompts"
    | "rustPastes"
  "app-events": "appEvents"
  clock: "clock"
  quickfire: "quickfirePicks"
}

type Every<All extends Named, Named> = [All, Named] extends [Named, All]
  ? true
  : never
/** Every kind is a lane's, and every lane's a kind. */
export const EveryKindSent: Every<WaitingKind, LaneKinds[LaneId]> = true

/** What a lane's record holds of one kind, as the sheet names it. */
export type LaneKind =
  | "sessions"
  | "shelf"
  | "reflections"
  | "prompts"
  | "sessionNotes"
  | "aph"
  | "jobs"
  | "jobFiles"
  | "voice"
  | "ideas"
  | "episodeNotes"
  | "videos"
  | "hunches"
  | "workSpans"
  | "rounds"
  | "rustWeeks"
  | "interviewWeeks"
  | "rustPastes"
  | "roundLog"
  | "endings"
  | "clock"
  | "quickfirePicks"

/** What a lane's sheet counts, as its record says. */
export type LaneCounts = {
  /** Of each kind, how many this phone knows home holds; absent where it can't know. */
  readonly held: Readonly<Partial<Record<LaneKind, number>>>
  /** Of each kind, the items home didn't take, kept on this phone. */
  readonly refused: Readonly<Partial<Record<LaneKind, number>>>
  /** What home does not hold as it is now. */
  readonly waiting: number
  /** Changes, waiting or refused, that clash with home's record, so not shown (aph). */
  readonly hidden: number
  /** Home's record has been read since the app opened (aph). */
  readonly pulled: boolean
}

/** `LaneCounts` of a lane that sends several kinds: how many of each wait. */
export type LaneKindCounts<Id extends LaneId> = Omit<LaneCounts, "waiting"> & {
  readonly waiting: Readonly<Record<LaneKinds[Id], number>>
}

/** Whether `Kind` is several: a lane of one kind gives its number alone. */
type Several<Kind, Each = Kind> = Each extends Each
  ? [Kind] extends [Each]
    ? false
    : true
  : never

/** `counts` with what waits added up. */
export function laneTotals({
  waiting,
  ...counts
}: ReturnType<Lane["useCounts"]>): LaneCounts {
  return {
    ...counts,
    waiting:
      typeof waiting === "number"
        ? waiting
        : Object.values(waiting).reduce((sum, n) => sum + n, 0),
  }
}

/** What a run goes under. */
export type Under = {
  readonly pairing: string
  /**
   * Whether the phone is still under it. The rule for every lane, a new one
   * too (LOA1, LA23): a run the person signed out of, or paired anew past, can
   * end after that, so whatever leaves this phone because home said, in this
   * run, that it holds it asks this first, with nothing awaited between. A
   * lane that lets nothing go has no use for it. Made in one place,
   * `./kept-runtime`'s `laneExchange`.
   */
  readonly stands: () => boolean
}

/**
 * How urgent a lane's run is (HERD8, `./lane-order`), the most first:
 *
 * - `losable`: a recording home doesn't hold, which only this phone has. Its
 *   run goes before every other, one under way included (RGF1).
 * - `brings`: a short read a screen is empty without (CBU1).
 * - `awaited`: a record of the owner's.
 * - `later`: notes of how the app was used, which may go at any time.
 */
export type Urgency = "losable" | "brings" | "awaited" | "later"

/** What a record declares to be drained to home. */
export type LaneOf<Id extends LaneId> = {
  readonly id: Id
  /** One exchange through `send`, under `pairing`. Throws what `send` throws. */
  readonly exchange: (send: HomeCall, at: Under) => Promise<HomeExchanged>
  /** How urgent what its run would carry now is, which decides who waits for whom. */
  readonly urgency: () => Urgency
  /** Moves with each change on this phone that the lane hears of. */
  readonly revision: () => number
  /** All it would send, where the lane can say it (`./kept-watch`'s `KeptRecord`). */
  readonly whole?: () => string | number
  readonly subscribe: (listener: () => void) => () => void
  /** A hook: the sheet's counts, read while the lane's mark shows. */
  readonly useCounts: () => Several<LaneKinds[Id]> extends true
    ? LaneKindCounts<Id>
    : LaneCounts
}

export type Lane = { [Id in LaneId]: LaneOf<Id> }[LaneId]

type Wired = {
  readonly record: KeptRecord
  readonly sending: Kept
}

const wired = new Map<LaneId, Wired>()

/** The runtimes of the lanes `useLaneHome` watches now: what a pull asks. */
const watched = new Map<Kept, Lane>()

/** Those, the most pressing first, so a pull reads what a screen waits for first (CBU1). */
const watchedInTurn = (): ReadonlySet<Kept> =>
  new Set(
    Array.from(watched)
      .sort(([, a], [, b]) => pressing(b) - pressing(a))
      .map(([kept]) => kept)
  )

/** Whether home is still to be left alone, on the link's clock (AD3). */
export function busyNow(): boolean {
  return homeBusy(homeLink().getSnapshot(), LINK_CLOCK.now())
}

/** How every run here reaches home: through the link's drain, one at a time. */
const LINK_PORTS: Omit<KeptPorts, "exchange" | "keep"> = {
  pairing: () => pairing(),
  homeBusy: busyNow,
  stopping: () => drainStopping(homeLink().getSnapshot()),
  inFront,
  now: LINK_CLOCK.now,
}

/** Which lane goes first (RGF1). */
const order = createLaneOrder({
  go: (run) => homeLink().drain(run),
  goFirst: (run) => homeLink().drain(run, { first: true }),
  open: () => linkOpen(homeLink().getSnapshot(), LINK_CLOCK.now()),
  sends: () =>
    !busyNow() && !awayHeld(homeLink().getSnapshot(), LINK_CLOCK.now()),
  mayAsk: () => pairing().kind === "paired" && inFront(),
  pairing: () => {
    const now = pairing()
    return now.kind === "paired" ? now.id : null
  },
})

/** One runtime per lane per page load, over the first `lane` handed in. */
function wire(lane: Lane): Wired {
  const found = wired.get(lane.id)
  if (found) return found
  const made: Wired = {
    record: lane,
    sending: createKept({
      ...LINK_PORTS,
      keep: order.keep(lane),
      exchange: laneExchange(lane, () => pairing()),
    }),
  }
  wired.set(lane.id, made)
  return made
}

/** Asks for `lane`'s runs at the moments LA15 names, in its order, until stopped. */
export function watchLane(lane: Lane): () => void {
  const { record, sending } = wire(lane)
  const leave = order.watch(lane, sending)
  const unwatch = watchKept(record, sending)
  watched.set(sending, lane)
  return () => {
    watched.delete(sending)
    unwatch()
    leave()
  }
}

/** How draining `lane` to home is going, and, while mounted, its watch. */
export function useLaneHome(lane: Lane): KeptState {
  useEffect(() => watchLane(lane), [lane])
  return useLaneRun(lane)
}

let homePull: Refresher | null = null

/** The one pull of home, made on first use (`document` is read then). */
function homePullOf(): Refresher {
  homePull ??= homeRefresher({ watched: watchedInTurn, doc: document })
  return homePull
}

/**
 * While mounted (the app shell's `HomeLanes`), a pull asks every watched
 * lane for a run and hears how each ended (`./pull`, PULL3; LA15).
 */
export function useHomePull(): void {
  useEffect(() => screenRefreshers.register(homePullOf()), [])
}

/**
 * How draining `lane` to home is going, read outside React and without a
 * watch of its own: for a screen's runtime that says where what it keeps
 * goes (a new idea's, ST26).
 */
export function laneRun(lane: Lane): Pick<Kept, "getSnapshot" | "subscribe"> {
  const { sending } = wire(lane)
  return { getSnapshot: sending.getSnapshot, subscribe: sending.subscribe }
}

/** `laneRun` in React: for a screen that shows a lane the app shell drains (a wing's mark, Settings). */
export function useLaneRun(lane: Lane): KeptState {
  const run = laneRun(lane)
  return useSyncExternalStore(run.subscribe, run.getSnapshot)
}

/**
 * Whether Send now is offered: paired, not sending, and something waits or
 * the last run did not get everything to home (no answer, home busy, its
 * shelf full, something not taken), which is worth trying again even when
 * nothing counted waits: what did not go is not always what a lane counts.
 * A run turned away or cut off is asked again without it.
 */
function offersSendNow(
  run: KeptState,
  counts: LaneCounts,
  isPaired: boolean
): boolean {
  if (!isPaired || run.running) return false
  return (
    counts.waiting > 0 ||
    run.last?.kind === "unreachable" ||
    run.last?.kind === "failed"
  )
}

/** A lane as its mark and Settings show it. */
export type LaneReading = {
  readonly run: KeptState
  /**
   * Whether the phone is paired with home, so the lane drains (#3152), with
   * `reading` while its record is read: a reader that would say "not paired"
   * holds back then (#3157).
   */
  readonly pairing: Pairing
  readonly view: LaneView
  readonly sendNow: boolean
  /** Whether anything of it waits here (its sheet says since when). */
  readonly waits: boolean
}

/** How lane `id` reads from its `counts`, its `run`, the link's `state` and whether home `serves` this version. */
export function laneReading(
  id: LaneId,
  counts: LaneCounts,
  run: KeptState,
  state: HomeLinkState,
  serves: Serves | null
): LaneReading {
  const now = pairing(state)
  const isPaired = now.kind === "paired"
  return {
    run,
    pairing: now,
    view: laneView(WORDS[id], {
      ...counts,
      pairing: now.kind,
      run,
      serves,
      away:
        state.away === null
          ? null
          : { since: state.away.since, now: LINK_CLOCK.now() },
      blocked: state.blocked?.reason ?? null,
    }),
    sendNow: offersSendNow(run, counts, isPaired),
    waits: counts.waiting > 0,
  }
}

/** `lane` as its mark and Settings show it, read without a watch of its own. */
export function useLaneView(lane: Lane): LaneReading {
  return laneReading(
    lane.id,
    laneTotals(lane.useCounts()),
    useLaneRun(lane),
    useHomeLink(),
    useServes()
  )
}

/**
 * While mounted (the app shell's `HomeLanes`), asks home whether it works
 * with this build at the moments `./serves` names, a pull among them (#2843).
 */
export function useHomeServes(): void {
  useEffect(() => {
    const run = servesRun()
    const unwatch = watchServes(run, { link: homeLink(), doc: document })
    const drop = screenRefreshers.register(servesRefresher(run))
    return (): void => {
      unwatch()
      drop()
    }
  }, [])
}

/** What home last said of this build, for the marks; null when it said nothing. */
export function useServes(): Serves | null {
  const run = servesRun()
  return useSyncExternalStore(run.subscribe, run.getSnapshot).serves
}

/**
 * "Send now": asks for a run, as any moment the watch names would; the
 * person's tap, so away from home it lets the link's hold go first (AW1).
 */
export function askLane(lane: Lane): void {
  homeLink().lookAgain()
  askKept(wire(lane).sending, document)
}

/** As a screen that reads what `lane` brings opens without it: asks for a run, or joins the one under way. */
export function nudgeLane(lane: Lane): void {
  nudgeKept(wire(lane).sending, document)
}

const handed = new Map<LaneId, Lane>()
const handedListeners = new Set<() => void>()
const handedChanged = (): void => {
  for (const listener of handedListeners) listener()
}

/** Hands `lane` to the app shell and the header's mark while mounted (aph's, `./aph`). */
export function useHandLane(lane: Lane): void {
  useEffect(() => {
    handed.set(lane.id, lane)
    handedChanged()
    return (): void => {
      if (handed.get(lane.id) === lane) handed.delete(lane.id)
      handedChanged()
    }
  }, [lane])
}

/** The lane `id`'s screens handed in, while they are mounted. */
export function useHandedLane(id: LaneId): Lane | null {
  return useSyncExternalStore(
    (listener) => {
      handedListeners.add(listener)
      return () => {
        handedListeners.delete(listener)
      }
    },
    () => handed.get(id) ?? null
  )
}
