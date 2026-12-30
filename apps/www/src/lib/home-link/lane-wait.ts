/**
 * Since when the oldest of what waits on this phone for a lane has waited, and
 * about how long all of it takes to go (HERD10, #4581): what a wing's mark
 * says once opened. Read from the counts the phone tells home
 * (`./running-counts`), so the two never differ.
 *
 * **HERD10 (promise): no time is said that isn't known.**
 * - _Claim:_ `waitBy` gives a day and time only where the record of each
 *   thing counted says when it was made, marked as of those alone where more
 *   may wait uncounted, and minutes only where all of the lane's own is
 *   counted; and those minutes are what the lane's turns (HERD8) and the pace
 *   (AD3) take, within a third or a minute. None is said while the lane sends,
 *   since what a run took may be known only as it ends.
 * - _Family:_ how much each lane has waiting × how urgent each kind is × how
 *   many requests each takes × which kinds can't be counted, or don't say
 *   when × home's own slower pace or not.
 * - _Proof:_ `__tests__/lane-wait.test.ts`, the minutes against the real
 *   order, pace and lanes on a fake clock; `KINDS` by its type, every kind each
 *   lane sends.
 * - _Tolerance:_ a long recording takes longer to send, and a run reads a
 *   little to plan by; a finished session changed since home took it is read
 *   once more than one that is new. What is made meanwhile isn't in it, nor the 20 that may
 *   go at once. What another lane can't count is left out: it is in a store
 *   whose screen hasn't opened, or that can't be read, and the lane that sends
 *   it can't read it either. What another lane counts and can't send now is
 *   left in, so the time can be too long: a recording home is too old for, or
 *   aph's once its screens have closed.
 */
import { localStorageOrNull } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

import type { VoiceOf } from "@/lib/voice-home/model"

import { PRESSING } from "./lane-order"
import { TURN_WRITES, TURNS_LET_BY } from "./lane-turns"
import type { LaneId, LaneKinds, Urgency } from "./lanes"
import type { Pairing } from "./model"
import { MS_PER_REQUEST, paceBy, storedPace } from "./pace"
import type { Counted, CountedApart } from "./running-counts"
import { countedApart } from "./running-counts"
import { waitLine } from "./words"

type Counts = ReadonlyMap<CountedApart, Counted>

/** One lane's kinds as they are counted: its recordings by what each was said for, its asks as its own. */
type Apart<Id extends LaneId> =
  | Exclude<LaneKinds[Id], "voiceNotes" | "prompts">
  | ("voiceNotes" extends LaneKinds[Id] ? `voiceNotes:${VoiceOf}` : never)
  | ("prompts" extends LaneKinds[Id]
      ? Id extends "practice"
        ? "sceneAsks"
        : "rustAsks"
      : never)

/** Each kind a lane sends, and how urgent its lane is while it waits (`Lane.urgency`). */
export const KINDS: {
  readonly [Id in LaneId]: Readonly<Record<Apart<Id>, Urgency>>
} = {
  practice: {
    practiceSessions: "awaited",
    shelf: "awaited",
    korean: "awaited",
    leetype: "awaited",
    studioSittings: "awaited",
    studioFriction: "awaited",
    reflections: "awaited",
    sceneAsks: "awaited",
    sessionNotes: "awaited",
    studyNotes: "awaited",
    hunches: "awaited",
  },
  aph: { aph: "awaited" },
  jobs: { jobs: "awaited", interviewWeekSends: "awaited" },
  // Only a recording can be lost; the rest take their turn.
  voice: {
    "voiceNotes:reflection": "losable",
    "voiceNotes:jobs": "losable",
    "voiceNotes:scene": "losable",
    "voiceNotes:game": "losable",
    "voiceNotes:studio": "losable",
    "voiceNotes:soundbite": "losable",
    "voiceNotes:lens": "losable",
    "voiceNotes:leetype": "losable",
    "voiceNotes:rust-round": "losable",
    "voiceNotes:interview": "losable",
    "voiceNotes:hunch": "losable",
    "voiceNotes:quickfire": "losable",
    "voiceNotes:day": "losable",
    ideas: "awaited",
    episodeNotes: "awaited",
    studioVideos: "awaited",
  },
  "rust-rounds": {
    rustRounds: "awaited",
    workSpans: "awaited",
    rustWeekSends: "awaited",
    roundLog: "awaited",
    rustAsks: "awaited",
    rustPastes: "awaited",
  },
  "app-events": { appEvents: "later" },
  clock: { clock: "awaited" },
  quickfire: { quickfirePicks: "brings" },
}

const isLane = (id: string): id is LaneId => id in KINDS
const LANES = Object.keys(KINDS).filter(isLane)

/** What is counted of `lane`'s: each kind's count, and how urgent it is. */
function countsOf(
  lane: LaneId,
  counts: Counts
): ReadonlyArray<Counted & { readonly rank: number }> {
  const kinds: Readonly<Partial<Record<CountedApart, Urgency>>> = KINDS[lane]
  return [...counts].flatMap(([kind, count]) => {
    const urgency = kinds[kind]
    return urgency === undefined ? [] : [{ ...count, rank: PRESSING[urgency] }]
  })
}

const requestsOf = (counts: ReadonlyArray<Counted>): number =>
  counts.reduce((sum, { waiting, requests = waiting }) => sum + requests, 0)

/**
 * How many requests go until all of `lane`'s have (`./lane-turns`): its own,
 * all of what is more urgent, as many turns of each lane as urgent as it takes
 * itself, and of a less urgent one the turns it is due. What goes at any time
 * (`later`) is itself due a turn after `TURNS_LET_BY` of the records', so no
 * more of those than that go before it.
 */
function requestsUntilGone(lane: LaneId, counts: Counts): number {
  const own = countsOf(lane, counts).filter(({ waiting }) => waiting > 0)
  const rank = Math.min(...own.map((count) => count.rank))
  // What of its own goes ahead of the rest takes no turn from the others.
  const turns = Math.ceil(
    requestsOf(own.filter((count) => count.rank === rank)) / TURN_WRITES
  )
  let all = requestsOf(own)
  let records = 0
  for (const other of LANES) {
    if (other === lane) continue
    const at = (is: (rank: number) => boolean): number =>
      requestsOf(countsOf(other, counts).filter((count) => is(count.rank)))
    all += at((their) => their > Math.max(rank, PRESSING.awaited))
    if (rank < PRESSING.awaited)
      records += at((their) => their === PRESSING.awaited)
    all += Math.min(
      at((their) => their === rank),
      turns * TURN_WRITES
    )
    all += Math.min(
      at((their) => their < rank),
      Math.floor(turns / TURNS_LET_BY) * TURN_WRITES
    )
  }
  return all + Math.min(records, turns * TURNS_LET_BY * TURN_WRITES)
}

/** The earliest of `instants`; null of none, or where one can't be read as a time. */
function earliest(instants: ReadonlyArray<string>): string | null {
  const times = instants.map((at) => Date.parse(at))
  if (times.length === 0 || times.some(Number.isNaN)) return null
  return new Date(
    times.reduce((first, time) => Math.min(first, time))
  ).toISOString()
}

/** What a mark says of a lane's wait; null each where it isn't known. */
export type LaneWait = {
  /** When the oldest was made, as an instant. */
  readonly since: string | null
  /** Whether all of it is counted: more may wait in a store not read yet. */
  readonly isAll: boolean
  readonly minutes: number | null
}

/** `lane`'s wait by `counts`, one request each `ms`; null where all of it is counted and nothing waits. */
export function waitBy(
  lane: LaneId,
  counts: Counts,
  ms: number = MS_PER_REQUEST
): LaneWait | null {
  const own = countsOf(lane, counts)
  const waiting = own.filter((count) => count.waiting > 0)
  const isAll = own.every(({ partly }) => partly !== true)
  if (waiting.length === 0)
    return isAll ? null : { since: null, isAll, minutes: null }
  return {
    since: waiting.every(({ since }) => since !== undefined)
      ? earliest(waiting.flatMap(({ since }) => since ?? []))
      : null,
    isAll,
    minutes: isAll
      ? Math.ceil((requestsUntilGone(lane, counts) * ms) / 60_000)
      : null,
  }
}

/** `lane`'s wait now, under `pairing`. Reads only this phone; never rejects. */
async function laneWait(
  lane: LaneId,
  pairing: Extract<Pairing, { kind: "paired" }>
): Promise<LaneWait | null> {
  const counts = await countedApart(pairing)
  const kept = storedPace(localStorageOrNull())?.read() ?? null
  return waitBy(lane, counts, paceBy(kept, Date.now()))
}

/** How long the sheet's line stands before it is read again: about a lane's turn. */
export const READ_AGAIN_MS = 30_000

/**
 * Hears `lane`'s line (`waitLine`) as its counts are read, now and every
 * `READ_AGAIN_MS`, since what goes before the lane moves with nothing of its
 * own changing, until the returned stop: the sheet's port, so the component
 * awaits nothing.
 */
export function readWait(
  lane: LaneId,
  pairing: string,
  goes: boolean,
  hear: (line: string) => void
): () => void {
  let isGone = false
  let again: ReturnType<typeof setTimeout> | null = null
  const read = (): void => {
    laneWait(lane, { kind: "paired", id: pairing }).then(
      (wait) => {
        if (isGone) return
        hear(waitLine(wait, goes, new Date()))
        again = setTimeout(read, READ_AGAIN_MS)
      },
      (error: unknown) => {
        reportFailure({
          port: "home link: how long a record waits",
          error: toIntentError(error),
        })
      }
    )
  }
  read()
  return () => {
    isGone = true
    if (again !== null) clearTimeout(again)
  }
}
