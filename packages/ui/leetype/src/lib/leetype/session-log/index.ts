import type { KeyedStorage } from "@some-ui/core-utils"
import { localStorageOrNull } from "@some-ui/core-utils"

import { eventsFromHome, withHome } from "./home"
import type { KnownLog, SessionEvent, SessionLog } from "./model"
import { SessionEventSchema } from "./model"
import { appendStored, openStored } from "./stored"

export type {
  SessionEvent,
  SessionLedger,
  SessionLog,
  SessionSummary,
} from "./model"
export { ledgerOf, summariesOf } from "./model"
export type { HomeEvent, HomeSession, SessionsFromHome } from "./home"
export { finishedSessions } from "./home"

/**
 * The session log on the device (`./model`, `./stored`): a snapshot to read,
 * a subscription, and `append`, the only write. It opens read-only when the
 * storage threw. An append the device refuses leaves the log as it was and
 * says so in `problem` until an append is kept, so nothing is shown that
 * was not kept and no refusal passes unseen. The snapshot is what was kept
 * when the store opened plus this store's own appends; one store serves the
 * app, and another's appends to other sessions show from the next open.
 *
 * Beside it, `known` is what the screens count from: the log and the
 * sessions other phones sent home (`fromHome`, `./home`'s `withHome`), as
 * they stood when the store opened, so nothing moves under a session being
 * played (C2851). They are only read: `log` alone is kept and goes home.
 */
export type SessionLogSnapshot = {
  readonly log: SessionLog
  readonly known: KnownLog
  readonly problem: string | null
}

/** Those told of each event a store on this page keeps. */
const logged = new Set<(event: SessionEvent) => void>()

/**
 * Calls `listener` with each event any store on this page keeps, after it
 * is kept. Returns an unsubscribe.
 */
export function onSessionLogged(
  listener: (event: SessionEvent) => void
): () => void {
  logged.add(listener)
  return (): void => {
    logged.delete(listener)
  }
}

export type SessionLogStore = {
  getSnapshot(): SessionLogSnapshot
  subscribe(listener: () => void): () => void
  readOnly: boolean
  /** Whether the event is now kept (also when it already was). */
  append(event: SessionEvent): boolean
}

export function createSessionLogStore(
  storage: KeyedStorage | null = localStorageOrNull(),
  fromHome: ReadonlyArray<unknown> = []
): SessionLogStore {
  const opened = storage ? openStored(storage) : null
  const sessions = new Map(opened ?? [])
  const writable = opened === null ? null : storage
  const others = eventsFromHome(fromHome)
  const kept = (): SessionLogSnapshot => {
    const log = [...sessions.values()].flat()
    return { log, known: withHome(log, others), problem: null }
  }
  let snapshot = kept()
  const listeners = new Set<() => void>()
  const publish = (next: SessionLogSnapshot): void => {
    snapshot = next
    for (const listener of listeners) listener()
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener): (() => void) => {
      listeners.add(listener)
      return (): void => void listeners.delete(listener)
    },
    readOnly: writable === null,
    append: (event): boolean => {
      const refuse = (problem: string): false => {
        publish({ ...snapshot, problem })
        return false
      }
      if (writable === null) {
        return refuse(
          "This phone can't read its session log, so it isn't adding to it."
        )
      }
      if (!SessionEventSchema.safeParse(event).success) {
        return refuse(
          "That step of the session isn't one the log can keep, so it wasn't kept."
        )
      }
      const events = appendStored(writable, event)
      if (events === null) {
        return refuse(
          "This phone couldn't keep that step of the session. If it's full, free some space and try again."
        )
      }
      sessions.set(event.session, events)
      publish(kept())
      for (const listener of logged) listener(event)
      return true
    },
  }
}
