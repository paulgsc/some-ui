/**
 * The refresh port (PULL1, #2458): what a screen reads past the query cache
 * registers here what a pull reads again.
 *
 * A refresher's `checkAgain` dispatches a check-again event into its
 * screen's runtime, so that runtime's own `step`, not React and not this
 * port, decides which of its late answers is stale; on a foreign API it
 * waits through `callForeign` (F1).
 */

import { createListeners } from "@some-ui/core-utils"

import type { LastRead } from "./model"
import { CHECK_MS, justRead } from "./policy"

/** One thing a screen shows that a pull reads again. */
export type Refresher = {
  /**
   * What it reads, as the person knows it, for the indicator's "Couldn't
   * check … just now": "today's digest", say. Never the machinery's name.
   */
  readonly what: string
  /** Reads it again: resolves once it came back, rejects if it could not. */
  readonly checkAgain: () => Promise<void>
  /**
   * Whether what the screen shows is still home's answer, read whole: a read
   * of its own that failed since says no. A pull just after a check that
   * read it is then answered by that check (HERD5). Leave it out for what
   * the phone itself keeps, or what knows its own age: every pull asks.
   */
  readonly stands?: () => boolean
  /**
   * What a pull does first, before the page or any screen reads again: the
   * home link lets its hold away go, so no read of the pull finds it
   * (HERD2).
   */
  readonly before?: () => void
  /** A pull never fails on it, and never says it is still being read. */
  readonly unsaid?: true
  /** Whether part of the check still out couldn't be read already, though the rest goes on. */
  readonly fellShort?: () => boolean
  /** When it was last read whole (epoch ms), a read that failed since or not; null where that isn't known. */
  readonly lastRead?: () => number | null
}

export type Refreshers = {
  /**
   * Adds `refresher` to every pull from now on, until the returned drop. The
   * same refresher registered by two screens is asked once a pull (HERD1),
   * for as long as either still holds it.
   */
  readonly register: (refresher: Refresher) => () => void
  /**
   * Runs every refresher registered now, together, and resolves once each
   * has answered or been dropped (its screen went away, so its answer is
   * stale and left out), to the `what` of each that could not read. One
   * check per refresher at a time: one whose check is still out is not asked
   * again, and this ask waits on that answer, so its `checkAgain` never runs
   * twice at once, while one registered since is asked now. A check out
   * longer than a pull may take (`CHECK_MS`) no longer holds the pulls after
   * it (HERD2): the next is asked afresh, and the late answer is dropped.
   * One read moments ago that still `stands` isn't asked (HERD5).
   */
  readonly checkAll: () => Promise<ReadonlyArray<string>>
  /** What the last pull asked and couldn't read, and what of it is still out. */
  readonly soFar: () => {
    readonly unread: ReadonlyArray<string>
    readonly still: ReadonlyArray<string>
  }
  /** Of `what`, the first a screen knows the last read of, and when that was. */
  readonly lastRead: (what: ReadonlyArray<string>) => LastRead | null
  /** The phone wrote to home: nothing read before now answers a pull (HERD5). */
  readonly changed: () => void
  /** Calls `listener` at each `changed`, until the returned stop. */
  readonly onChanged: (listener: () => void) => () => void
  /** Runs every registered refresher's `before`, at once: a pull's first step. */
  readonly prepare: () => void
}

type Entry = {
  readonly refresher: Refresher
  /** The registrations that hold it; it is dropped once none does. */
  holds: number
  /** Its check still out, which a new ask waits on, and when it went out. */
  out: {
    readonly answer: Promise<string | null>
    readonly at: number
    /** `changed` came while it was out, so it may have read what was before. */
    overlapped: boolean
  } | null
  /** When its last check read it; null once one couldn't, or `changed` came during or after it. */
  readAt: number | null
  /** When its last check couldn't read it; null once one could. */
  failedAt: number | null
}

export function createRefreshers(
  now: () => number = () => Date.now()
): Refreshers {
  const entries = new Map<Refresher, Entry>()
  /** Wakes a check waiting on an entry that was just dropped. */
  const dropped = new Set<() => void>()
  const changes = createListeners()
  const live = (entry: Entry): boolean => entries.get(entry.refresher) === entry

  const register = (refresher: Refresher): (() => void) => {
    const entry = entries.get(refresher) ?? {
      refresher,
      holds: 0,
      out: null,
      readAt: null,
      failedAt: null,
    }
    entry.holds += 1
    entries.set(refresher, entry)
    let held = true
    return (): void => {
      if (!held) return
      held = false
      entry.holds -= 1
      if (entry.holds > 0) return
      entries.delete(refresher)
      dropped.forEach((wake) => wake())
    }
  }

  /** `entry`'s answer, or null once it is dropped without one. */
  const answerOf = (entry: Entry): Promise<string | null> =>
    new Promise((resolve) => {
      const wake = (): void => {
        if (live(entry)) return
        dropped.delete(wake)
        resolve(null)
      }
      dropped.add(wake)
      const settle = (unread: string | null) => (): void => {
        dropped.delete(wake)
        resolve(live(entry) ? unread : null)
      }
      // Through a resolved promise, so one that throws before it returns a
      // promise is a refresher that could not read, not a broken pull.
      Promise.resolve()
        .then(() => entry.refresher.checkAgain())
        .then(settle(null), settle(entry.refresher.what))
    })

  /** `entry`'s check still out, unless out past a pull's time; the one just read; or a new one. */
  const askOf = (entry: Entry): Promise<string | null> => {
    if (entry.out !== null && now() - entry.out.at < CHECK_MS) {
      return entry.out.answer
    }
    const { readAt, refresher } = entry
    if (
      readAt !== null &&
      justRead(readAt, now()) &&
      refresher.stands?.() === true
    ) {
      return Promise.resolve(null)
    }
    const out = {
      at: now(),
      overlapped: false,
      answer: answerOf(entry).then((unread) => {
        if (entry.out === out) {
          entry.out = null
          entry.failedAt = unread === null ? null : now()
          entry.readAt = unread === null && !out.overlapped ? now() : null
        }
        return unread
      }),
    }
    entry.out = out
    return out.answer
  }

  /** Whether `entry`'s failure still holds: a read of its screen's own may have got it since. */
  const isMissed = ({ refresher, failedAt }: Entry): boolean => {
    const at = refresher.lastRead?.() ?? null
    // One later than now was read before the clock was set back.
    return at === null || failedAt === null || at < failedAt || at > now()
  }

  const checkAll = async (): Promise<ReadonlyArray<string>> => {
    const answers = await Promise.all(
      Array.from(entries.values(), async (entry) => {
        const what = await askOf(entry)
        return { entry, what }
      })
    )
    return answers.flatMap(({ entry, what }) =>
      what !== null && isMissed(entry) ? [what] : []
    )
  }

  const soFar: Refreshers["soFar"] = () => {
    const all = Array.from(entries.values())
    const named = (which: (entry: Entry) => boolean): ReadonlyArray<string> =>
      all.filter(which).map(({ refresher }) => refresher.what)
    const isShort = (entry: Entry): boolean =>
      entry.out === null
        ? entry.failedAt !== null && isMissed(entry)
        : entry.refresher.fellShort?.() === true
    return {
      unread: named(isShort),
      still: named(
        (entry) =>
          entry.out !== null &&
          entry.refresher.unsaid !== true &&
          !isShort(entry)
      ),
    }
  }

  const lastRead: Refreshers["lastRead"] = (what) => {
    for (const { refresher } of entries.values()) {
      const at = what.includes(refresher.what)
        ? (refresher.lastRead?.() ?? null)
        : null
      // Never a time still to come: the clock was set back since.
      if (at !== null && at <= now()) return { what: refresher.what, at }
    }
    return null
  }

  const prepare = (): void => {
    for (const { refresher } of entries.values()) refresher.before?.()
  }

  const changed = (): void => {
    for (const entry of entries.values()) {
      entry.readAt = null
      if (entry.out !== null) entry.out.overlapped = true
    }
    changes.notify()
  }

  return {
    register,
    checkAll,
    soFar,
    lastRead,
    changed,
    onChanged: changes.add,
    prepare,
  }
}

/**
 * The app's one set: the phone's screens register here, and every pull
 * reads them (`./reads`), whichever shell mount asks.
 */
export const screenRefreshers: Refreshers = createRefreshers()
