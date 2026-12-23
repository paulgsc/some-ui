/**
 * The session log as it goes home (paulgsc/server `leetype_log_repo`,
 * docs/identity.md invariant 18): which sessions are ready to go, each
 * event in its home form, and the sessions other phones sent there, read
 * back beside this phone's own (HS4, #4050). Pure.
 */
import { assertNever, isRecord } from "@some-ui/core-utils"

import type { HomeSpoken, KnownLog, SessionEvent, SessionLog } from "./model"
import { byTime, KnownEventSchema } from "./model"

type Spoken = Extract<SessionEvent, { type: "spoken" }>
/** An event as home keeps it: a spoken answer comes without its `ticks`. */
export type HomeEvent = Exclude<SessionEvent, Spoken> | HomeSpoken

/**
 * `event` in its home form. The ticks are what the learner marked their
 * answer against the rubric with: they stay in this log, and go home in the
 * answer's own note (HF5, #2180), which reading this log back doesn't check.
 */
export function homeFormOf(event: SessionEvent): HomeEvent {
  if (event.type !== "spoken") return event
  const { answer } = event
  switch (answer.as) {
    case "passed": {
      return event
    }
    case "recorded": {
      const { seconds, strong } = answer
      return { ...event, answer: { as: "recorded", seconds, strong } }
    }
    case "typed": {
      return { ...event, answer: { as: "typed", strong: answer.strong } }
    }
    default: {
      return assertNever(answer)
    }
  }
}

/** One finished session, its events in the order they happened, in their home form. */
export type HomeSession = {
  readonly session: string
  readonly events: ReadonlyArray<HomeEvent>
}

/**
 * The sessions in `log` that are done with, in the order they started, each
 * in its home form: one that ended, or one another session started after
 * its last event. The session still being played, or one the app closed
 * mid-round with nothing started since, is left out until either happens.
 */
export function finishedSessions(log: SessionLog): Array<HomeSession> {
  const ordered = byTime(log)
  const sessions = new Map<string, Array<SessionEvent>>()
  for (const event of ordered) {
    const events = sessions.get(event.session)
    if (events === undefined) sessions.set(event.session, [event])
    else events.push(event)
  }
  const starts = ordered.filter((event) => event.type === "started")
  return [...sessions]
    .filter(([session, events]) => {
      if (events.some((event) => event.type === "ended")) return true
      const last = Date.parse(events[events.length - 1]?.at ?? "")
      return starts.some(
        (start) => start.session !== session && Date.parse(start.at) > last
      )
    })
    .map(([session, events]) => ({ session, events: events.map(homeFormOf) }))
}

/** The sessions home holds that other phones played, as a host hands them (`apps/www`). */
export type SessionsFromHome = {
  /** Each as home gave it: `{ session, events }`. */
  readonly held: () => ReadonlyArray<unknown>
  /**
   * Asks home for them now, and each time the app comes back to the front
   * until the returned stop runs, for those but `own`, the sessions this
   * phone holds itself. Says nothing when home doesn't answer.
   */
  readonly watch: (own: () => ReadonlySet<string>) => () => void
}

/** The events of `held`, each as home gave it; one this build can't read is passed over. */
export const eventsFromHome = (held: ReadonlyArray<unknown>): KnownLog =>
  held.flatMap((each) =>
    isRecord(each) && Array.isArray(each.events)
      ? each.events.flatMap((event: unknown) => {
          const read = KnownEventSchema.safeParse(event)
          return read.success ? [read.data] : []
        })
      : []
  )

/**
 * This phone's log with every session of `fromHome` it lacks, in the order
 * the events happened. A session is one phone's, so one the log holds is
 * never taken from home as well, and each counts once.
 */
export function withHome(log: SessionLog, fromHome: KnownLog): KnownLog {
  const own = new Set(log.map((event) => event.session))
  return byTime([
    ...log,
    ...fromHome.filter((event) => !own.has(event.session)),
  ])
}
