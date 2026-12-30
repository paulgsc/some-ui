/**
 * Which lane's run goes first over the link (RGF1, #4285;
 * `__tests__/recordings-first.test.ts`): the one holding recordings home
 * doesn't, before every other, whichever is asked first. Its own ask stops a
 * run under way at its next request (the link's `first`); and whenever
 * another lane would start one while it waits (the app opened, a tap done,
 * home no longer busy), it is asked before that one.
 *
 * Home going silent at a lane, or busy at it, must not hold the others back,
 * whatever it carries: each time it went ahead and missed so, the others go
 * first until home has answered them once, then twice, four times and so on
 * (`MOST_OWED` at most), and then it goes ahead again. Home answering it ends
 * that. Until then, each time it would start, the one that waits and went
 * longest ago starts in its place, whichever hears the link first, so lanes
 * home never answers don't keep the turn between them.
 *
 * **CBU1 (promise): what a screen waits for never waits on a backlog.**
 * - _Claim:_ a lane turned away for another lane's run waits on at most one
 *   of that run's requests where it carries more pressing things (`carries`:
 *   content before the owner's records, and those before notes of how the app
 *   was used), or two where home was busy or silent at everything and has
 *   just answered again; the run then steps aside before its next request, and
 *   goes on once the link frees, from what home hasn't taken.
 * - _Family:_ what each lane carries × which was asked first × how long the
 *   backlog is × where its run was, one that went ahead for a recording
 *   (RGF1) past its last included × whether home takes it, refuses it, or was
 *   silent or busy, to all, at that lane alone or at several, before or after
 *   it came to wait × how the one it steps aside for ends × how many lanes wait
 *   × by a moment or a pull.
 * - _Proof:_ `__tests__/recordings-first.test.ts`, "CBU1", over the real link,
 *   500 real app events among them, and beside a lane with recordings (RGF1),
 *   which goes ahead of all three; `components/__tests__/device-home-glyph.test.tsx`
 *   for the order the app shell asks its lanes in.
 * - _Tolerance:_ a lane that both brings and sends (Jobs, Rust Rounds,
 *   Practice) counts by its sends, so what it brings may wait on another such
 *   lane's backlog (#4570). A lane home kept being silent or busy at, alone,
 *   waits on up to 16 answers to the others, and they wait on its tries. A run
 *   that goes on reads again what it plans by, and offers again what home
 *   refused, once each time it stepped aside. A recording made while a run is
 *   past its last keeps that run from stepping aside until its end (#4610).
 */
import type { HomeCall } from "@some-ui/core-utils"
import { assertNever } from "@some-ui/core-utils"

import { SyncStoppedError } from "@/lib/device-backend/home-sync"

import { wasSent } from "./answers"
import type { KeptRun } from "./kept-model"
import type { Kept, KeptPorts } from "./kept-runtime"
import type { Lane } from "./lanes"

/** The most answers to others a lane that missed waits for before it goes ahead again. */
const MOST_OWED = 16

/**
 * How a lane stands: how many times running it went ahead and missed, and how
 * many answers to other lanes come before it does again.
 */
type Standing = { readonly misses: number; readonly owed: number }

const AHEAD: Standing = { misses: 0, owed: 0 }

/** Home on this lane's run (it answered; or was silent or busy), or answering another lane. */
type Heard = "answered" | "missed" | "answeredAnother"

function stepStanding(standing: Standing, heard: Heard): Standing {
  const { misses, owed } = standing
  switch (heard) {
    case "answered": {
      return AHEAD
    }
    case "missed": {
      // In its own turn, behind the others already: it held nobody back.
      if (owed > 0) return standing
      return { misses: misses + 1, owed: Math.min(2 ** misses, MOST_OWED) }
    }
    case "answeredAnother": {
      return owed === 0 ? standing : { misses, owed: owed - 1 }
    }
    default: {
      return assertNever(heard)
    }
  }
}

/**
 * Whether a lane whose last run ended so still waits for one: never run,
 * turned away or stopped before it was done, or home not reached. One home
 * answered is asked at its own moments, never again for another lane's.
 */
const isWaiting = (last: KeptRun | null): boolean =>
  last === null ||
  last.kind === "stopped" ||
  last.kind === "unreachable" ||
  isTurnedAway(last)

/** Whether another's run, or home being busy, turned a lane's last run away. */
const isTurnedAway = (last: KeptRun | null): boolean =>
  last?.kind === "busy" || (last?.kind === "failed" && last.why === "busy")

export type LaneOrder = {
  /** `lane`'s run of the link's drain, in its order. */
  readonly keep: (lane: Carries) => KeptPorts["keep"]
  /** Has `kept`, `lane`'s, take its place in the order, until the returned stop. */
  readonly watch: (lane: Carries, kept: Kept) => () => void
}

type Carries = Pick<Lane, "goesFirst" | "carries">

/** How pressing what a lane carries is; a run steps aside for more only. */
export const pressing = ({ carries }: Carries): number =>
  carries === "content" ? 2 : carries === "usage" ? 0 : 1

/** A lane in the order; watched while `kept` is held. */
type Place = {
  readonly lane: Carries
  standing: Standing
  /** Which of all the runs that reached for home its last was; 0 before its first. */
  went: number
  kept: Kept | null
}

type Run<T> = (send: HomeCall) => Promise<T>

const isAhead = ({ standing }: Place): boolean => standing.owed === 0

/** Whether it holds recordings that go before all else now (RGF1). */
const goesFirstNow = (place: Place): boolean =>
  isAhead(place) && place.lane.goesFirst?.() === true

const rankOf = (place: Place): number =>
  goesFirstNow(place) ? 3 : pressing(place.lane)

export function createLaneOrder(ports: {
  /** The link's drain, in its turn and ahead of another lane's. */
  readonly go: KeptPorts["keep"]
  readonly goFirst: KeptPorts["keep"]
  /** Whether the link would start a run now. */
  readonly open: () => boolean
  /** Whether a request would go: home neither busy nor held away (AD3, AW1). */
  readonly sends: () => boolean
  /** Whether a lane may be asked: paired, and the app in front (LA15). */
  readonly mayAsk: () => boolean
}): LaneOrder {
  const places = new Map<Carries, Place>()
  /** How many runs have sent a request. */
  let runs = 0
  const placeOf = (lane: Carries): Place => {
    const found = places.get(lane)
    if (found) return found
    const made: Place = { lane, standing: AHEAD, went: 0, kept: null }
    places.set(lane, made)
    return made
  }

  /** The others watched and not running whose last run ended as `ended` says. */
  const othersOf = (
    place: Place,
    ended: (last: KeptRun | null) => boolean
  ): ReadonlyArray<Place> =>
    Array.from(places.values()).filter((each) => {
      if (each === place || each.kept === null) return false
      const { running, last } = each.kept.getSnapshot()
      return !running && ended(last)
    })

  /** Asks for a run, where a lane may be asked. */
  const ask = ({ kept }: Place): void => {
    if (ports.mayAsk()) kept?.want()
  }

  /** Whether `each` goes ahead of `place`, for carrying more pressing things. */
  const outranks = (each: Place, place: Place): boolean =>
    isAhead(each) && rankOf(each) > rankOf(place)

  /**
   * As `place`'s run is about to start, asks one that goes in its place, if
   * any waits: one that outranks it; else, where home missed `place` as it
   * went ahead, one that went longer ago, so none home never answers takes
   * every turn. That one does the same as it starts. The first comes first
   * for all, since a run steps aside for it (`isOutranked`): one asked past
   * it would step aside unsent, and the two would trade the link for ever.
   */
  const askBefore = (place: Place): void => {
    if (!ports.open()) return
    const waiting = othersOf(place, isWaiting)
    const before =
      waiting.find((each) => outranks(each, place)) ??
      (isAhead(place)
        ? undefined
        : waiting.find((each) => each.went < place.went))
    if (before !== undefined) ask(before)
  }

  /** Whether one turned away waits with more pressing things than `place`'s. */
  const isOutranked = (place: Place): boolean =>
    othersOf(place, isTurnedAway).some((each) => outranks(each, place))

  /** Home answered `place`: each behind the others has waited for one more. */
  const answeredAnother = (place: Place): void => {
    for (const each of places.values())
      if (each !== place)
        each.standing = stepStanding(each.standing, "answeredAnother")
  }

  /**
   * `go` for `place` (CBU1): where one comes to wait with more pressing
   * things while it runs, it steps aside before its next request, ending as a
   * run a tap stopped does, so it is asked again as the link frees. So does
   * one that started ahead of all else, once its last recording has gone.
   */
  const steppingAside =
    (place: Place, go: KeptPorts["keep"]): KeptPorts["keep"] =>
    async <T>(run: Run<T>) => {
      const turn = { isGivenUp: false }
      const outcome = await go((send) =>
        run(async (...call) => {
          // Where none would go, the one ahead can't start: this one hears so.
          turn.isGivenUp ||= ports.sends() && isOutranked(place)
          if (turn.isGivenUp) throw new SyncStoppedError()
          return send(...call)
        })
      ).catch((error: unknown) => {
        if (turn.isGivenUp) return { kind: "stopped" } as const
        throw error
      })
      return turn.isGivenUp ? { kind: "refused", why: "preempted" } : outcome
    }

  /** `run`, noting how home was to `place` once it has ended, and to the others as it goes. */
  const heard =
    <T>(place: Place, run: Run<T>): Run<T> =>
    async (send) => {
      const said: { last: Heard | null } = { last: null }
      try {
        return await run(async (...call) => {
          try {
            const answer = await send(...call)
            if (answer.status !== 429) {
              said.last = "answered"
              answeredAnother(place)
            } else if (wasSent(answer)) said.last = "missed"
            return answer
          } catch (error) {
            // Stopped, or turned away by the link: home said nothing.
            if (wasSent(error) && !(error instanceof SyncStoppedError)) {
              said.last = "missed"
            }
            throw error
          }
        })
      } finally {
        if (said.last !== null) {
          runs += 1
          place.went = runs
          place.standing = stepStanding(place.standing, said.last)
        }
      }
    }

  return {
    keep(lane) {
      const place = placeOf(lane)
      return <T>(run: Run<T>) => {
        askBefore(place)
        const go = goesFirstNow(place) ? ports.goFirst : ports.go
        return steppingAside(place, go)(heard(place, run))
      }
    },
    watch(lane, kept) {
      const place = placeOf(lane)
      place.kept = kept
      return () => {
        place.kept = null
      }
    },
  }
}
