/**
 * How long a lane's turn on the line to home lasts while another waits
 * (HERD8, C3104). Policy, all of it here, so it moves without the order
 * (`./lane-order`) changing: what was measured to choose it is in the call.
 */
import type { HomeBytes } from "@some-ui/core-utils"
import { fingerprintOf } from "@some-ui/core-utils"

/** The writes home took that make a turn: about 30 s at the pace. */
export const TURN_WRITES = 10
/** The requests that make one all the same, once home took a write. */
export const TURN_REQUESTS = 20
/** The turns of more pressing lanes a waiting one lets by before it has its own. */
export const TURNS_LET_BY = 3

/** A write as told from another: the same path can take many (a log's events). */
const nameOf = (method: string, path: string, body: unknown): string =>
  `${method} ${path} ${typeof body === "string" ? fingerprintOf(body) : ""}`

/**
 * What a lane's turn has come to. Only a write home took counts as one, and
 * only once until the lane's work is done: so a run that sends the same again
 * each time it goes on, or only reads, has made no headway, and is never cut
 * for the others. What a cut run leaves is always less than it found.
 */
export type Turn = {
  /** Home answered a request of this turn. */
  readonly answered: (
    call: {
      method: string
      path: string
      body?: string | HomeBytes | undefined
    },
    status: number
  ) => void
  readonly isOver: () => boolean
  /** Its requests came to a turn's, whatever home took: a turn it was due is spent. */
  readonly isSpent: () => boolean
  /** A turn starts: a run does, or goes on past its last. */
  readonly next: () => void
  /** The lane's run went through all it had: what it sends next is new. */
  readonly done: () => void
  /** Its run goes under `pairing`: to another home, all of it is new. */
  readonly under: (pairing: string | null) => void
}

export function createTurn(): Turn {
  /** The writes home took since the lane last went through all it had. */
  const took = new Set<string>()
  let to: string | null = null
  let writes = 0
  let requests = 0
  const next = (): void => {
    writes = 0
    requests = 0
  }
  const done = (): void => {
    took.clear()
    next()
  }
  return {
    answered: ({ method, path, body }, status): void => {
      requests += 1
      if (method === "GET" || status < 200 || status > 299) return
      const name = nameOf(method, path, body)
      if (took.has(name)) return
      took.add(name)
      writes += 1
    },
    isOver: (): boolean =>
      writes >= TURN_WRITES || (writes > 0 && requests >= TURN_REQUESTS),
    isSpent: (): boolean => requests >= TURN_REQUESTS,
    next,
    done,
    under: (pairing): void => {
      if (pairing !== to) done()
      to = pairing
    },
  }
}
