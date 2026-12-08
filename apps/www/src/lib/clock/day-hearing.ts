/**
 * Home's hearing of a day said for Clock, as Today waits on it (CLK9,
 * #3712): one wait per take (`lib/home-hearing`'s `hearOnHome`, the shop's
 * wait too), each take's state in one snapshot that changes only when a
 * wait moves on. The waits are the runtime's, not the screen's (CLAUDE.md,
 * "React is not the coordinator"): a screen asks for a take's reading
 * (`hear`) and reads the snapshot; a wait outlives the screen that asked, as
 * home's hearing does, and `stop` ends every one.
 *
 * - `waiting` while home hasn't heard it;
 * - `heard`, home's rows as offers on the day it is about, and what home
 *   left unread;
 * - `unheard`: home couldn't hear it (nothing said, or words it can't trust);
 * - `held`: home has it and hasn't heard it in time; `going`: not yet on
 *   home; `failed`: home couldn't give its reading. Each may be asked again.
 */
import { createListeners } from "@some-ui/core-utils"

import type { Offer } from "@/lib/clock/heard-day"
import type { Day } from "@/lib/clock/types"
import type { Hearing } from "@/lib/home-hearing"

/** What home made of a day said: its rows, or that it couldn't hear it. */
export type DayRead =
  | {
      readonly k: "rows"
      readonly offers: ReadonlyArray<Offer>
      readonly unread: ReadonlyArray<string>
    }
  | { readonly k: "unheard" }

/** Where one take's reading stands. */
export type DayHearing =
  | { readonly k: "waiting" }
  | {
      readonly k: "heard"
      readonly offers: ReadonlyArray<Offer>
      readonly unread: ReadonlyArray<string>
    }
  | { readonly k: "unheard" }
  | { readonly k: "held" }
  | { readonly k: "going" }
  | { readonly k: "failed" }

export type DayHearingPorts = {
  /**
   * Waits on home's reading of take `id`, about `day`, said at minute `now`
   * of it (null for a day said afterwards). Rejects when home can't give it.
   */
  readonly hear: (
    id: string,
    day: Day,
    now: number | null,
    gone: AbortSignal
  ) => Promise<Hearing<DayRead>>
}

/** A wait's end, as the take's state. */
export function settled(hearing: Hearing<DayRead>): DayHearing {
  if (hearing.kind !== "heard") return { k: hearing.kind }
  const read = hearing.value
  return read.k === "rows"
    ? { k: "heard", offers: read.offers, unread: read.unread }
    : { k: "unheard" }
}

/** Whether a take in `state` may be waited on again. */
export const asksAgain = (state: DayHearing | undefined): boolean =>
  state === undefined ||
  state.k === "held" ||
  state.k === "going" ||
  state.k === "failed"

export type DayHearingRuntime = {
  /** Each take's reading asked for, by its id. */
  readonly getSnapshot: () => ReadonlyMap<string, DayHearing>
  readonly subscribe: (listener: () => void) => () => void
  /** Waits on take `id`'s reading, unless it is waited on or heard already. */
  readonly hear: (id: string, day: Day, now: number | null) => void
  /** Ends every wait. */
  readonly stop: () => void
}

export function createDayHearing(ports: DayHearingPorts): DayHearingRuntime {
  const listeners = createListeners()
  const gone = new AbortController()
  let states: ReadonlyMap<string, DayHearing> = new Map()
  const set = (id: string, state: DayHearing): void => {
    states = new Map(states).set(id, state)
    listeners.notify()
  }
  return {
    getSnapshot: () => states,
    subscribe: listeners.add,
    hear: (id, day, now): void => {
      if (gone.signal.aborted || !asksAgain(states.get(id))) return
      set(id, { k: "waiting" })
      ports.hear(id, day, now, gone.signal).then(
        (hearing) => {
          if (!gone.signal.aborted) set(id, settled(hearing))
        },
        () => {
          if (!gone.signal.aborted) set(id, { k: "failed" })
        }
      )
    },
    stop: (): void => {
      gone.abort()
    },
  }
}
