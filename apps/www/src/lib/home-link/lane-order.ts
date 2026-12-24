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
 */
import type { HomeCall } from "@some-ui/core-utils"
import { assertNever } from "@some-ui/core-utils"

import { SyncStoppedError } from "@/lib/device-backend/home-sync"
import { HomeAwayError } from "@/lib/device-backend/native-http/no-answer"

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
  readonly keep: (lane: Pick<Lane, "goesFirst">) => KeptPorts["keep"]
  /** Has `kept`, `lane`'s, take its place in the order, until the returned stop. */
  readonly watch: (lane: Pick<Lane, "goesFirst">, kept: Kept) => () => void
}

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
  /** Whether the link is leaving a busy home alone, answering busy itself. */
  readonly busy: () => boolean
  /** Whether the link is holding off from a home not reached, sending nothing. */
  readonly held: () => boolean
}): LaneOrder {
  const firsts = new Map<Pick<Lane, "goesFirst">, First>()
  /** The lanes watched now that never go first. */
  const others = new Set<Kept>()
  const firstOf = (lane: Pick<Lane, "goesFirst">): First | null => {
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
      if (isAhead(first.standing) || first.gaveWay) first.kept?.want()
      else first.gaveWay = true
    }
  }

  /** Behind the others and about to start: one of them that waits starts instead. */
  const giveWay = (first: First): void => {
    if (isAhead(first.standing) || first.gaveWay || !ports.open()) return
    for (const kept of others) {
      const now = kept.getSnapshot()
      if (now.running || !isWaiting(now.last)) continue
      first.gaveWay = true
      kept.want()
    }
  }

  /** Home answered another lane: one that has waited for enough is asked again. */
  const answeredAnother = (): void => {
    for (const first of firsts.values()) {
      if (isAhead(first.standing)) continue
      first.gaveWay = false
      first.standing = stepStanding(first.standing, "answeredAnother")
      if (goesNow(first)) first.kept?.want()
    }
  }

  /** `run`, noting how home was to `first` once it has ended. */
  const heard =
    <T>(first: First, run: Run<T>): Run<T> =>
    async (send) => {
      const said: { last: Heard | null } = { last: null }
      try {
        return await run(async (...call) => {
          const heldBusy = ports.busy()
          const heldAway = ports.held()
          try {
            const answer = await send(...call)
            if (answer.status !== 429) said.last = "answered"
            else if (!heldBusy) said.last = "missed"
            return answer
          } catch (error) {
            // Stopped, or held away before it was sent: home said nothing.
            if (
              !heldAway &&
              !(error instanceof SyncStoppedError) &&
              !(error instanceof HomeAwayError)
            ) {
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
          return (goesNow(first) ? ports.goFirst : ports.go)(heard(first, run))
        }
      }
      return <T>(run: Run<T>) => {
        askFirsts()
        return ports.go((send) =>
          run(async (...call) => {
            const answer = await send(...call)
            if (answer.status !== 429) answeredAnother()
            return answer
          })
        )
      }
    },
    watch(lane, kept) {
      const first = firstOf(lane)
      if (first === null) {
        others.add(kept)
        return () => {
          others.delete(kept)
        }
      }
      first.kept = kept
      return () => {
        first.kept = null
      }
    },
  }
}
