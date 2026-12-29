/**
 * Which lane's run goes first over the link (RGF1, #4285;
 * `__tests__/recordings-first.test.ts`): the one holding recordings home
 * doesn't, before every other, whichever is asked first. Its own ask stops a
 * run under way at its next request (the link's `first`); and whenever
 * another lane would start one while it waits (the app opened, a tap done,
 * home no longer busy), it is asked before that one.
 *
 * Home going silent on it, or busy at it, must not hold the others back: each
 * time it went ahead and missed so, the others go first until home has
 * answered them once, then twice, four times and so on (`MOST_OWED` at most),
 * and then it is asked again at once. Home answering it ends that. Until
 * then, each time it would start, one that waits starts in its place, whichever
 * hears the link first; once for each try of its own, so a lane home never
 * answers doesn't hold it back either.
 *
 * **CBU1 (promise): what a screen waits for never waits on a backlog.**
 * - _Claim:_ a lane turned away for another lane's run waits on at most one
 *   of that run's requests where it carries more pressing things (`carries`:
 *   content before the owner's records, and those before notes of how the app
 *   was used), or two where home was busy or silent and has just answered
 *   again; the run then steps aside before its next request, and goes on once
 *   the link frees, sending nothing home answered again.
 * - _Family:_ what each lane carries × which was asked first × how long the
 *   backlog is × where its run was × whether home takes it, refuses it, or was
 *   silent or busy before or after it came to wait × how many lanes wait × by
 *   a moment or a pull.
 * - _Proof:_ `__tests__/recordings-first.test.ts`, "CBU1", over the real link,
 *   500 real app events among them, and beside a lane with recordings (RGF1),
 *   which goes ahead of all three; `components/__tests__/device-home-glyph.test.tsx`
 *   for the order the app shell asks its lanes in.
 * - _Tolerance:_ a lane that both brings and sends (Jobs, Rust Rounds,
 *   Practice) counts by its sends, so what it brings may wait on another such
 *   lane's backlog (#4570).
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
 * How a lane that goes first stands: how many times running it
 * went ahead and missed, and how many answers to other lanes come before it does again.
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

const isAhead = ({ owed }: Standing): boolean => owed === 0

/**
 * Whether a lane whose last run ended so still waits for one: never run,
 * turned away or stopped before it was done, or home not reached. One home
 * answered is asked at its own moments, never again for another lane's.
 */
const isWaiting = (last: KeptRun | null): boolean =>
  last === null ||
  last.kind === "busy" ||
  last.kind === "stopped" ||
  last.kind === "unreachable" ||
  (last.kind === "failed" && last.why === "busy")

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

type First = {
  readonly holds: () => boolean
  standing: Standing
  /** Another went in its place, unanswered, since a request of its own last went. */
  gaveWay: boolean
  kept: Kept | null
}

type Run<T> = (send: HomeCall) => Promise<T>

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
  const firsts = new Map<Carries, First>()
  /** The lanes watched now that never go first. */
  const others = new Set<Kept>()
  /** Every lane watched now. */
  const watched = new Map<Carries, Kept>()
  /**
   * Those home was busy at that have been asked ahead of another since: again
   * only once home has answered one of the others, so none is held back by a
   * lane home is only ever busy at.
   */
  const triedAhead = new Set<Kept>()
  /**
   * The lane that waits for the link with the most pressing things, of those
   * that carry more pressing ones than `lane`: its last run was turned away,
   * by another's or by home being busy.
   */
  const waitingAhead = (lane: Carries): Kept | null => {
    let ahead: Kept | null = null
    let most = pressing(lane)
    for (const [each, kept] of watched) {
      const { running, last } = kept.getSnapshot()
      const isTurnedAway =
        last?.kind === "busy" ||
        (last?.kind === "failed" &&
          last.why === "busy" &&
          !triedAhead.has(kept))
      if (running || !isTurnedAway || pressing(each) <= most) continue
      ahead = kept
      most = pressing(each)
    }
    return ahead
  }

  /** Asks `kept` for a run, where a lane may be asked; false where not. */
  const ask = (kept: Kept | null): boolean => {
    if (kept === null || !ports.mayAsk()) return false
    kept.want()
    return true
  }

  /**
   * `go` for `lane` (CBU1): one that waits with more pressing things starts in
   * its place, whichever hears the link first; and where one comes to wait
   * while it runs, it steps aside before its next request, ending as a run a
   * tap stopped does, so it is asked again as the link frees.
   */
  const inItsTurn =
    (lane: Carries, go: KeptPorts["keep"]): KeptPorts["keep"] =>
    async <T>(run: Run<T>) => {
      const letAhead = (): void => {
        const ahead = ports.open() ? waitingAhead(lane) : null
        if (ask(ahead) && ahead !== null) triedAhead.add(ahead)
      }
      const turn = { isGivenUp: false }
      letAhead()
      const outcome = await go((send) =>
        run(async (...call) => {
          // Where none would go, the one ahead can't start: this one hears so.
          turn.isGivenUp ||= ports.sends() && waitingAhead(lane) !== null
          if (turn.isGivenUp) throw new SyncStoppedError()
          const answer = await send(...call)
          if (answer.status !== 429) triedAhead.clear()
          return answer
        })
      ).catch((error: unknown) => {
        if (turn.isGivenUp) return { kind: "stopped" } as const
        throw error
      })
      if (!turn.isGivenUp) return outcome
      letAhead()
      return { kind: "refused", why: "preempted" }
    }

  const firstOf = (lane: Carries): First | null => {
    const holds = lane.goesFirst
    if (holds === undefined) return null
    const found = firsts.get(lane)
    if (found) return found
    const made: First = { holds, standing: AHEAD, gaveWay: false, kept: null }
    firsts.set(lane, made)
    return made
  }
  const goesNow = (first: First): boolean =>
    isAhead(first.standing) && first.holds()

  /**
   * Asks each lane that goes first and waits, before another's run starts;
   * one behind the others only once it gave way, which this run is, if not.
   */
  const askFirsts = (): void => {
    for (const first of firsts.values()) {
      const now = first.kept?.getSnapshot()
      if (now === undefined || now.running || !isWaiting(now.last)) continue
      if (!ports.open() || !first.holds()) continue
      if (isAhead(first.standing) || first.gaveWay) ask(first.kept)
      else first.gaveWay = true
    }
  }

  /** Behind the others and about to start: one of them that waits starts instead. */
  const giveWay = (first: First): void => {
    if (isAhead(first.standing) || first.gaveWay || !ports.open()) return
    for (const kept of others) {
      const now = kept.getSnapshot()
      if (now.running || !isWaiting(now.last)) continue
      if (ask(kept)) first.gaveWay = true
    }
  }

  /** Home answered another lane: one that has waited for enough is asked again. */
  const answeredAnother = (): void => {
    for (const first of firsts.values()) {
      if (isAhead(first.standing)) continue
      first.gaveWay = false
      first.standing = stepStanding(first.standing, "answeredAnother")
      if (goesNow(first)) ask(first.kept)
    }
  }

  /** `run`, noting how home was to `first` once it has ended. */
  const heard =
    <T>(first: First, run: Run<T>): Run<T> =>
    async (send) => {
      const said: { last: Heard | null } = { last: null }
      try {
        return await run(async (...call) => {
          try {
            const answer = await send(...call)
            if (answer.status !== 429) said.last = "answered"
            else if (wasSent(answer)) said.last = "missed"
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
          first.gaveWay = false
          first.standing = stepStanding(first.standing, said.last)
        }
      }
    }

  return {
    keep(lane) {
      const first = firstOf(lane)
      if (first !== null) {
        return <T>(run: Run<T>) => {
          giveWay(first)
          return (goesNow(first) ? ports.goFirst : inItsTurn(lane, ports.go))(
            heard(first, run)
          )
        }
      }
      return <T>(run: Run<T>) => {
        askFirsts()
        return inItsTurn(
          lane,
          ports.go
        )((send) =>
          run(async (...call) => {
            const answer = await send(...call)
            if (answer.status !== 429) answeredAnother()
            return answer
          })
        )
      }
    },
    watch(lane, kept) {
      watched.set(lane, kept)
      const first = firstOf(lane)
      if (first === null) {
        others.add(kept)
        return () => {
          others.delete(kept)
          watched.delete(lane)
        }
      }
      first.kept = kept
      return () => {
        first.kept = null
        watched.delete(lane)
      }
    },
  }
}
