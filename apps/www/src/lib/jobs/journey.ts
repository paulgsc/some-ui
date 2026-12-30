/**
 * Where the phone's decisions and scouts are now (J0), in the shared states
 * of `lib/journey`: read off the log and the digests, so each card
 * says where its file went without a tap ("never silent", JB2 below).
 *
 * Every `shared` event is one file that left: filed with home by an
 * exchange (`./home`), which hands it to the run's mailbox, or, before HF2
 * (#2177) took the share sheet away, offered to Drive. A filed share is
 * recorded shared and arrived at one instant (`filed` in `./runtime`); a
 * person confirmed a sheet's arrival only after the sheet had closed, so no
 * confirmed share is that close. A sheet's share nobody confirmed carried
 * nothing, so what it held is filed with home.
 * A digest names in `read` every file its run took in: an event is read once
 * a run named any file that carried it, and missed when the last file that
 * carried it went home and a later run went by without naming one.
 *
 * What a share carried runs from where its file began, which the phone
 * notes as it records the share (`carried`), to its `through`. The file an
 * exchange files also takes back in what a run missed (`deliveryView`), so
 * where it began can be earlier than the last share that arrived.
 *
 * JB2 (promise, Change-Kind: defect):
 * - Claim: every control in the Jobs wing whose effect leaves the phone, or
 *   changes what will leave it, says on that surface where the effect is now.
 * - Family: the road (home without a tap, home refused, a missed run, and a
 *   Drive share from before HF2 in the log); the network (paired with home
 *   or not); timing (filed before the person looks, after a relaunch, a run
 *   going by); the order of shares (a sheet's share nobody confirmed, then a
 *   filing; a confirmed Drive share, then a filing; a restored log).
 * - Tolerance: the mailbox's own states wait on home saying what it handed
 *   on (S0), so `with-home` stands in for them. A share confirmed in Drive
 *   stays "In Drive" until a run names it: no run is counted as missing a
 *   Drive file, since the next one reads every file no digest named. A
 *   phone restored from home has lost its notes of where shares began
 *   (`carried`): a reshare it made after a missed run counts from the last
 *   share that had arrived, so what that run missed reads as missed, even
 *   once a run read the reshare, until it is filed once more. That needs
 *   no tap: once home's digests are back, an exchange files it again
 *   (`deliveryView`), with what the run read of the reshare (C144).
 * - Proof: `__tests__/journey.test.ts` derives each state of the union from
 *   a record built for it, and the restored phone's refiling;
 *   `components/__tests__/journey-status.test.tsx` renders every state.
 */
import { assertNever } from "@some-ui/core-utils"

import type { Pairing } from "@/lib/home-link/model"
import type { Journey } from "@/lib/journey"
import { journey, mostUrgent } from "@/lib/journey"

import type { Outgoing } from "./files"
import { holdsFilesBack, isFile, isRefusedFile } from "./files"
import type { JobEvent, JobsState, ShareKind } from "./model"
import { DIGESTS_KEPT, fromMail } from "./model"
import { coveredBy, daysSaid } from "./sent"
import { isPickStep } from "./standing"

/** How long home takes to hand a file to the mailbox (its 900-second pass). */
export const HANDOVER_MS = 15 * 60_000

/**
 * How long after it starts a run may make its digest: it reads the mailbox
 * first, so a file handed on while it ran may come to the next run instead.
 */
const RUN_MS = 60 * 60_000

/** A filed share's arrival is stamped with it; never a person's. */
const FILED_WITHIN_MS = 5

type SharedEvent = JobEvent & { type: "shared" }
type ArrivedEvent = JobEvent & { type: "arrived" }

/** One share of a kind, as the log says it went. */
type ShareLeg = {
  readonly share: SharedEvent
  readonly index: number
  /** The first place in the log it carried. */
  readonly since: number
  /** Where what it carried ends (`coveredBy`). */
  readonly through: number
  readonly arrival: ArrivedEvent | null
  /** Where its arrival sits in the log, or -1. */
  readonly arrivalIndex: number
  /** Filed with home by an exchange, not shared by the sheet. */
  readonly filed: boolean
  /** The days of the runs the phone had by then, whatever its clock read (`before`). */
  readonly before: ReadonlyArray<string>
}

/** Which file an event goes out in, or null for one no file carries. */
function kindOf(e: JobEvent): ShareKind | null {
  if (e.type === "scout") return "scouts"
  // Home recorded it from mail: no file of the phone's carries it (#3789).
  if (fromMail(e)) return null
  if (
    isPickStep(e) ||
    e.type === "outcome" ||
    e.type === "outcome-withdrawn" ||
    e.type === "disagree"
  ) {
    return "decisions"
  }
  return null
}

const at = (iso: string): number => Date.parse(iso)

/**
 * Before this, the phone may have let go of the digests that would say
 * whether a run read a file (`DIGESTS_KEPT`): a share older says nothing.
 */
function horizon(state: JobsState): number {
  if (state.digests.length < DIGESTS_KEPT) return -Infinity
  const created = state.digests
    .map((d) => at(d.createdAt))
    .sort((a, b) => a - b)
  return created[created.length - DIGESTS_KEPT] ?? -Infinity
}

/** The runs the phone held by `asOf`, as each fate needs them. */
type Runs = {
  /** Each file a run named, and the first run that did. */
  readonly read: ReadonlyMap<string, string>
  /** Each run: when it was made and when it reached the phone, oldest first. */
  readonly made: ReadonlyArray<{ day: string; created: number; came: number }>
  readonly horizon: number
}

function runsBy(state: JobsState, asOf: number): Runs {
  const made = state.digests
    .map((d) => ({
      day: d.day,
      read: d.read,
      created: at(d.createdAt),
      came: at(state.firstOpened[d.day] ?? d.createdAt),
    }))
    .filter((d) => d.came <= asOf)
    .sort((a, b) => a.created - b.created)
  const read = new Map<string, string>()
  for (const d of made)
    for (const f of d.read) if (!read.has(f)) read.set(f, d.day)
  return { read, made, horizon: horizon(state) }
}

/** Where an event stands among the files that carried it, by a time. */
type Fate =
  | { kind: "read"; leg: ShareLeg; day: string }
  | { kind: "missed"; leg: ShareLeg; day: string }
  | { kind: "on-way"; leg: ShareLeg }
  | { kind: "too-old" }
  /** No file that carried it had arrived. */
  | { kind: "unsent" }

/**
 * The first run that went by `leg`'s file, filed with home and not named by
 * any: one made well after home could hand it on, and come to the phone after
 * the filing too: a phone's clock running behind the run's can't make a run
 * that went by early, nor one put right since make one that came before it.
 */
function wentBy(leg: ShareLeg, runs: Runs): Runs["made"][number] | undefined {
  if (!leg.filed || leg.arrival === null) return undefined
  const since = at(leg.arrival.at)
  return runs.made.find(
    (d) =>
      d.created > since + HANDOVER_MS + RUN_MS &&
      d.came > since &&
      !leg.before.includes(d.day)
  )
}

/**
 * The event at `index`, by `runs`: read once a run named any file that
 * carried it; else, by the file that carried it to arrive last, missed when
 * that file went home and a run made well after home could hand it on went
 * by without it; else on its way.
 */
function fateOf(
  legs: ReadonlyArray<ShareLeg>,
  runs: Runs,
  index: number
): Fate {
  const carriers = legs.filter((l) => l.since <= index && index < l.through)
  for (const leg of carriers) {
    const day = runs.read.get(leg.share.file)
    if (day !== undefined) return { kind: "read", leg, day }
  }
  const arrived = carriers
    // One stamped later than now, the clock ahead then, carries it as well.
    .filter((l) => l.arrival !== null)
    .sort((a, b) => a.arrivalIndex - b.arrivalIndex)
  const leg = arrived.at(-1)
  if (leg?.arrival == null) return { kind: "unsent" }
  if (at(leg.arrival.at) < runs.horizon) return { kind: "too-old" }
  const missed = wentBy(leg, runs)
  return missed
    ? { kind: "missed", leg, day: missed.day }
    : { kind: "on-way", leg }
}

/** Where share `id`'s file began, if the phone noted it (`carried`). */
function noted(state: JobsState, id: string): number | undefined {
  return Object.hasOwn(state.carried, id) ? state.carried[id] : undefined
}

const ledgers = new WeakMap<
  JobsState,
  Map<ShareKind, ReadonlyArray<ShareLeg>>
>()

/**
 * Every share of `kind`, in log order, with what each carried: from where
 * its file began (`carried`), or, for a share made before the phone noted
 * that, from the end of the last share that had arrived when it was made,
 * as `./files` built it then. One the record made before it read home's
 * whole copy (`home.unvouched`, JR1) carried nothing placeable.
 */
function ledger(state: JobsState, kind: ShareKind): ReadonlyArray<ShareLeg> {
  const cached = ledgers.get(state)?.get(kind)
  if (cached) return cached
  const arrivals = new Map<string, { event: ArrivedEvent; index: number }>()
  state.log.forEach((e, index) => {
    if (e.type === "arrived" && !arrivals.has(e.shareId)) {
      arrivals.set(e.shareId, { event: e, index })
    }
  })
  const unvouched = new Set(state.home.unvouched)
  const legs: Array<ShareLeg> = []
  state.log.forEach((e, index) => {
    if (e.type !== "shared" || e.kind !== kind) return
    // A share made before home's whole copy went in front of it (JR1)
    // carried nothing that can be placed in the log now.
    const vouched = !unvouched.has(e.id)
    const arrived = arrivals.get(e.id)
    // By when, not by place: another phone may read home between the two.
    const filed =
      arrived !== undefined &&
      Math.abs(at(arrived.event.at) - at(e.at)) <= FILED_WITHIN_MS
    const before = legs.filter(
      (l) =>
        l.arrivalIndex >= 0 &&
        l.arrivalIndex < index &&
        !unvouched.has(l.share.id)
    )
    legs.push({
      share: e,
      index,
      since: vouched ? (noted(state, e.id) ?? before.at(-1)?.through ?? 0) : 0,
      through: vouched ? coveredBy(e, index) : 0,
      arrival: arrived?.event ?? null,
      arrivalIndex: arrived?.index ?? -1,
      filed,
      before: Object.hasOwn(state.before, e.id) ? state.before[e.id] : [],
    })
  })
  const byKind =
    ledgers.get(state) ?? new Map<ShareKind, ReadonlyArray<ShareLeg>>()
  byKind.set(kind, legs)
  ledgers.set(state, byKind)
  return legs
}

/**
 * The runs that may have gone by a file by `asOf`, with what any run here
 * read, one that came while the clock was ahead of `asOf` too: a file read is
 * read, and never filed again for a clock put right.
 */
const runsGoneBy = (state: JobsState, asOf: number): Runs => ({
  ...runsBy(state, asOf),
  read: runsNow(state).read,
})

/** The first event of `kind` a run missed, by `asOf`, or null. */
function firstMissed(
  state: JobsState,
  kind: ShareKind,
  asOf: number
): number | null {
  const legs = ledger(state, kind)
  const runs = runsGoneBy(state, asOf)
  // Only what a file filed with home carried can be missed.
  const filed = legs.filter((l) => l.filed)
  const from = Math.min(...filed.map((l) => l.since))
  const to = Math.max(...filed.map((l) => l.through))
  for (let i = Math.max(0, from); i < Math.min(to, state.log.length); i += 1) {
    const e = state.log.at(i)
    if (e === undefined || kindOf(e) !== kind) continue
    if (fateOf(legs, runs, i).kind === "missed") return i
  }
  return null
}

/**
 * The shares whose untouched picks are to be said again: known by the share,
 * since one that says those alone carries no event to miss (#4395). A day is
 * said by each file that says it: read once a run named any of them, and
 * missed when a run went by the last. Its shares then count as not arrived,
 * so the next file says it, and is the one a run reads or misses. The phone
 * that filed one says it again, and only once no other phone's file saying it
 * may still be read: whichever does first, the other then finds.
 */
function daysMissed(state: JobsState, asOf: number): ReadonlyArray<string> {
  const runs = runsGoneBy(state, asOf)
  const saying = new Map<string, Array<ShareLeg>>()
  for (const leg of ledger(state, "decisions")) {
    if (leg.arrival === null) continue
    for (const day of daysSaid(state, leg.share) ?? [])
      saying.set(day, [...(saying.get(day) ?? []), leg])
  }
  return [...saying.values()].flatMap((legs) => {
    const isOwn = ({ share }: ShareLeg): boolean =>
      Object.hasOwn(state.untouched, share.id)
    const last = legs.filter(isOwn).at(-1)
    return last?.arrival == null ||
      legs.some((leg) => !isOwn(leg) && wentBy(leg, runs) === undefined) ||
      at(last.arrival.at) < runs.horizon ||
      legs.some(({ share }) => runs.read.has(share.file)) ||
      wentBy(last, runs) === undefined
      ? []
      : legs.map(({ share }) => share.id)
  })
}

/**
 * `state` as an exchange builds `kind`'s file from it: with every share
 * that carried the first event a run missed, or anything after it, counted
 * as not arrived, so the file takes back in what that run never read; and
 * each whose untouched picks a run missed (`daysMissed`).
 * Otherwise `state` itself.
 */
export function deliveryView(
  state: JobsState,
  kind: ShareKind,
  now: Date
): JobsState {
  const missed = firstMissed(state, kind, now.getTime())
  const undone = new Set([
    ...ledger(state, kind)
      .filter((l) => missed !== null && l.through > missed)
      .map((l) => l.share.id),
    ...(kind === "decisions" ? daysMissed(state, now.getTime()) : []),
  ])
  if (undone.size === 0) return state
  return {
    ...state,
    log: state.log.map((e) =>
      e.type === "arrived" && undone.has(e.shareId)
        ? { ...e, shareId: `${e.shareId} (missed)` }
        : e
    ),
  }
}

const nowRuns = new WeakMap<JobsState, Runs>()

/** Every run the phone holds, once per record. */
function runsNow(state: JobsState): Runs {
  const found = nowRuns.get(state)
  if (found) return found
  const runs = runsBy(state, Infinity)
  nowRuns.set(state, runs)
  return runs
}

/** What a card reads its state from. */
export type JourneyContext = {
  readonly state: JobsState
  /**
   * Whether this phone is paired with home (#3152): paired, an exchange
   * files its files; while its record is read, nothing is said of where a
   * file not yet filed is (#3157).
   */
  readonly pairing: Pairing
  /** The file of each kind an exchange would file now (`keeping.outgoing`). */
  readonly outgoing: (kind: ShareKind) => Outgoing
}

/** Where `kind`'s file not yet filed is, or null when there is none. */
function outgoingJourney(ctx: JourneyContext, kind: ShareKind): Journey | null {
  const file = ctx.outgoing(kind)
  if (!isFile(file)) return null
  if (ctx.pairing.kind === "reading") return null
  if (ctx.pairing.kind === "unpaired") return journey("unpaired")
  if (isRefusedFile(ctx.state, file)) {
    return journey("home-refused")
  }
  if (holdsFilesBack(ctx.state)) return journey("held-back")
  return journey("on-phone")
}

/** Where the event at `index` is now; null for one no file carries, or too old to say. */
export function eventJourney(
  ctx: JourneyContext,
  index: number
): Journey | null {
  const event = ctx.state.log.at(index)
  const kind = event === undefined || index < 0 ? null : kindOf(event)
  if (kind === null) return null
  const fate = fateOf(ledger(ctx.state, kind), runsNow(ctx.state), index)
  switch (fate.kind) {
    case "read": {
      const via = fate.leg.filed ? "home" : "drive"
      return journey("read", { via, runDay: fate.day })
    }
    case "missed": {
      // The next file would take it again, and none goes yet.
      if (holdsFilesBack(ctx.state)) return journey("held-back")
      const since = fate.leg.arrival?.at ?? null
      return journey("missed-run", { since, runDay: fate.day })
    }
    case "on-way": {
      const since = fate.leg.arrival?.at ?? null
      return journey(fate.leg.filed ? "with-home" : "in-drive", { since })
    }
    case "too-old": {
      return null
    }
    case "unsent": {
      return outgoingJourney(ctx, kind)
    }
    default: {
      return assertNever(fate)
    }
  }
}

/**
 * The state `kind`'s card wears: of its events and its file not yet sent,
 * the one most in need of the person, the newest first among equals. Null
 * before anything was offered.
 */
export function kindJourney(
  ctx: JourneyContext,
  kind: ShareKind
): Journey | null {
  const events: Array<Journey> = []
  ctx.state.log.forEach((e, index) => {
    if (kindOf(e) !== kind) return
    const j = eventJourney(ctx, index)
    if (j !== null) events.unshift(j)
  })
  const pending = outgoingJourney(ctx, kind)
  return mostUrgent([...(pending === null ? [] : [pending]), ...events])
}
