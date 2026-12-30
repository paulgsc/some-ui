/**
 * The LeetType part of the one drain (`./drain`, LA15): each finished
 * session of the phone's LeetType session log that home does not hold as it
 * is now, one PUT per event in its home form (paulgsc/server
 * `handlers/leetype_log.rs`, docs/identity.md invariant 18: a spoken answer
 * without its ticks), then one read of the session back, compared event by
 * event (LA8). Phone to home only, and the phone keeps its whole log:
 * nothing here lets an event go. Beside it, `sendWhole`, the one PUT per
 * item the written reflections (`./reflections`), the asks for the next
 * scene (`./prompts`) and the app events (`./app-events-send`) go by, and `sendEach`, the one PUT per item the study
 * notes (`./notes`) and the grammar-lens record (`./lens-record`) go by.
 */
import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"
import {
  canonicalJson,
  fingerprintOf,
  isRecord,
  jsonOf,
} from "@some-ui/core-utils"
import type { HomeSession, SessionLog, SessionLogStore } from "@some-ui/leetype"

import { digestOf } from "./sent"
import type { EndedReport } from "./shelf"
import { answerOrEnd, endedPart } from "./shelf"

/**
 * How a log's part of a send went (LeetType's sessions, Studio's sittings
 * and answers, the study notes, the grammar-lens record); filled as it goes,
 * so a stop keeps it.
 */
export type LogReport = EndedReport & {
  /** Entries home now holds as they are, read back. */
  held: number
  /** Entries home refused a write of (`422`, `409`); kept here, offered again by the next run. */
  refused: number
  /** Entries home answered a write of some other way; kept here too. */
  other: number
  /** Entries whose read-back did not match what was sent. */
  differs: number
}

/** How home's answer to one write counts. */
export function bucketOf(status: number): "held" | "refused" | "other" {
  if (status === 200 || status === 201) return "held"
  return status === 409 || status === 422 ? "refused" : "other"
}

/** A kind of item that goes home whole, one PUT each, and comes back in home's answer. */
export type WholeLane<T> = {
  /** Where each goes: this, then its id. */
  readonly path: string
  /** What goes of one item. */
  readonly wire: (item: T) => unknown
  /** The key home's answer holds the item under. */
  readonly key: string
  /** The item's id: the last part of its path, and its key in `sent`. */
  readonly id: (item: T) => string
  /**
   * For a kind home may not keep yet: a `404` ends the run, said here, with
   * the item and every one after it still waiting (Clock, #3705). Absent, a
   * `404` counts as any other answer.
   */
  readonly unkept?: (id: string) => void
}

/** Whether `held` (the lane's map in `./sent`) says home holds `item` as it is now. */
export const heldBy =
  <T>(lane: WholeLane<T>, held: Readonly<Record<string, string>>) =>
  (item: T): boolean =>
    held[lane.id(item)] === fingerprintOf(lane.wire(item))

/**
 * Sends `going` through `send`, one PUT each, into `report` (a refusal or
 * an answer that does not hold what was sent is counted, and that item
 * stays on the phone, to go again with the next run); `held` hears each one
 * home holds as sent, by its id and fingerprint (`fingerprintOf`), and
 * `refused` each id home refused.
 */
export async function sendWhole<T>(
  lane: WholeLane<T>,
  going: ReadonlyArray<T>,
  send: HomeCall,
  report: LogReport,
  held: (id: string, fingerprint: string) => void,
  refused: (id: string, status: number) => void = () => undefined
): Promise<void> {
  for (const item of going) {
    const wire = lane.wire(item)
    const id = lane.id(item)
    const answer = await answerOrEnd(
      send,
      report,
      "PUT",
      `${lane.path}/${encodeURIComponent(id)}`,
      JSON.stringify(wire)
    )
    if (answer === null) return
    if (answer.status === 404 && lane.unkept !== undefined) {
      lane.unkept(id)
      return
    }
    const bucket = bucketOf(answer.status)
    if (bucket !== "held") {
      report[bucket] += 1
      if (bucket === "refused") refused(id, answer.status)
      continue
    }
    const parsed = jsonOf(answer.body)
    const fingerprint = fingerprintOf(wire)
    if (
      isRecord(parsed) &&
      isRecord(parsed[lane.key]) &&
      canonicalJson(parsed[lane.key]) === canonicalJson(wire)
    ) {
      report.held += 1
      held(id, fingerprint)
    } else {
      report.differs += 1
    }
  }
}

/** How `sendEach` sends one kind of item, and reads home's answer for it. */
export type EachSent<T> = {
  /** Where the item is PUT. */
  readonly path: (item: T) => string
  /** What is sent: its canonical JSON (`canonicalJson`). */
  readonly body: (item: T) => unknown
  /**
   * The item's key and digest for `held`, when home's 200 answer (`body`)
   * holds `text` as sent; null when it holds other bytes.
   */
  readonly heldAs: (
    item: T,
    text: string,
    body: string
  ) => Promise<readonly [string, string] | null>
  /**
   * For a kind home doesn't take every version of (`409`): the item's key
   * and digest for `held`, when home already holds all there is of it to
   * keep; null when it doesn't, or can't say, and the refusal stands. One
   * that home doesn't answer says so in `report`, which ends the run.
   */
  readonly heldAlready?: (
    item: T,
    text: string,
    send: HomeCall,
    report: LogReport
  ) => Promise<readonly [string, string] | null>
  /** Hears each item home refused, by its status. */
  readonly refused?: (item: T, status: number) => void
  /** As `WholeLane`'s: for a kind home may not keep yet. */
  readonly unkept?: (item: T) => void
}

/**
 * Whether home's answer to a PUT of one entry of its Korean record
 * (`{change, entry: {body, …}}`) carries `text` as the entry it now holds.
 */
export function entryCarries(body: string, text: string): boolean {
  const answer = jsonOf(body)
  return (
    isRecord(answer) &&
    isRecord(answer.entry) &&
    canonicalJson(answer.entry.body) === text
  )
}

/**
 * Sends each item through `send` as one PUT of its body, into `report`, by
 * `bucketOf` its status; a 200 or 201 home answers for other bytes differs, and
 * a 409 is held where the kind's `heldAlready` says so. `held` hears each item
 * held, by its key and the digest of what was sent.
 */
export async function sendEach<T>(
  items: ReadonlyArray<T>,
  as: EachSent<T>,
  send: HomeCall,
  report: LogReport,
  held: (key: string, digest: string) => void
): Promise<void> {
  for (const item of items) {
    const text = canonicalJson(as.body(item))
    const answer = await answerOrEnd(send, report, "PUT", as.path(item), text)
    if (answer === null) return
    if (answer.status === 404 && as.unkept !== undefined) {
      as.unkept(item)
      return
    }
    const bucket = bucketOf(answer.status)
    if (bucket !== "held") {
      const already =
        answer.status === 409
          ? ((await as.heldAlready?.(item, text, send, report)) ?? null)
          : null
      if (report.forgotten || report.unreachable) return
      if (already === null) {
        report[bucket] += 1
        if (bucket === "refused") as.refused?.(item, answer.status)
      } else {
        report.held += 1
        held(...already)
      }
      continue
    }
    const holds = await as.heldAs(item, text, answer.body)
    // A read in `heldAs` that home did not answer ends the run, as a PUT's does.
    if (report.forgotten || report.unreachable) return
    if (holds === null) {
      report.differs += 1
    } else {
      report.held += 1
      held(...holds)
    }
  }
}

export function emptyLogReport(): LogReport {
  return {
    held: 0,
    refused: 0,
    other: 0,
    differs: 0,
    forgotten: false,
    unreachable: false,
  }
}

/**
 * How a run of PUTs ended (`sendEach`): as `endedPart` says when home did not
 * answer as asked, else failed when home refused or held other bytes, else
 * synced.
 */
export function sentOutcome(report: LogReport): HomeExchanged {
  return (
    endedPart(report) ??
    (report.refused + report.other + report.differs > 0
      ? { kind: "failed", why: "refused" }
      : { kind: "synced" })
  )
}

/**
 * Which events of a log home has taken (`200`) as they are now, so a run
 * that ends part way (home busy, a stop, the background, no answer)
 * resumes at the first event home has not taken instead of sending the
 * log again (`./drain` keeps them in `sent.events`, by each event's path).
 * A log read back, as sent or otherwise, forgets its events: what follows a
 * read-back that differs is the whole log again.
 */
export type TakenEvents = {
  readonly took: (path: string, event: unknown) => boolean
  readonly take: (path: string, event: unknown) => void
  readonly forget: (paths: ReadonlyArray<string>) => void
}

/** No event remembered: every event goes. */
const NONE_TAKEN: TakenEvents = {
  took: () => false,
  take: () => undefined,
  forget: () => undefined,
}

/** A log home keeps as a list of events under one name. */
export type EventLog = {
  readonly name: string
  readonly events: ReadonlyArray<{ readonly id: string }>
}

/** Home's read-back holds every one of `session`'s events exactly as sent. */
function holdsAll(session: EventLog, body: string): boolean {
  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    return false
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.events)) return false
  const there = new Map<unknown, string>()
  for (const event of parsed.events) {
    if (isRecord(event)) there.set(event.id, canonicalJson(event))
  }
  return session.events.every(
    (event) => there.get(event.id) === canonicalJson(event)
  )
}

const eventsPath = (session: string): string =>
  `/leetype/sessions/${encodeURIComponent(session)}/events`

/** A LeetType session as `sendLogs` sends it. */
function leetypeLog(session: HomeSession): EventLog {
  return { name: session.session, events: session.events }
}

/**
 * Sends `sessions` through `send`, into `report`; `held` hears each session
 * home read back as sent, with its digest.
 */
export async function sendLog(
  sessions: ReadonlyArray<HomeSession>,
  send: HomeCall,
  report: LogReport,
  held: (session: string, digest: string) => void = () => undefined,
  taken: TakenEvents = NONE_TAKEN
): Promise<void> {
  await sendLogs(
    sessions.map(leetypeLog),
    eventsPath,
    send,
    report,
    held,
    taken
  )
}

/** Where one event of the log at `path` goes. */
const eventPath = (path: string, { id }: { readonly id: string }): string =>
  `${path}/${encodeURIComponent(id)}`

/**
 * How many requests `sendLogs` takes for `logs`: one for each event that isn't
 * in `took` (`Sent.events`) as it is now, and one to read each log back.
 */
export const logRequests = (
  logs: ReadonlyArray<EventLog>,
  pathOf: (name: string) => string,
  took: Readonly<Record<string, string>>
): number =>
  logs.reduce(
    (sum, { name, events }) =>
      sum +
      1 +
      events.filter(
        (event) => took[eventPath(pathOf(name), event)] !== fingerprintOf(event)
      ).length,
    0
  )

/** The requests `sendLog` takes for `sessions` (`logRequests`). */
export const leetypeRequests = (
  sessions: ReadonlyArray<HomeSession>,
  took: Readonly<Record<string, string>>
): number => logRequests(sessions.map(leetypeLog), eventsPath, took)

/**
 * Sends each log through `send` to `pathOf` its name, one PUT per event
 * `taken` says home has not taken, then reads it back, into `report`;
 * `held` hears each log home read back as sent, with its digest.
 */
export async function sendLogs(
  logs: ReadonlyArray<EventLog>,
  pathOf: (name: string) => string,
  send: HomeCall,
  report: LogReport,
  held: (name: string, digest: string) => void,
  taken: TakenEvents
): Promise<void> {
  for (const session of logs) {
    const paths = session.events.map((event) =>
      eventPath(pathOf(session.name), event)
    )
    let went: "all" | "refused" | "other" = "all"
    for (const [i, event] of session.events.entries()) {
      const path = paths[i] ?? ""
      if (taken.took(path, event)) continue
      const answer = await answerOrEnd(
        send,
        report,
        "PUT",
        path,
        JSON.stringify(event)
      )
      if (answer === null) return
      const bucket = bucketOf(answer.status)
      if (bucket === "held") taken.take(path, event)
      else if (bucket === "refused") went = "refused"
      else if (went === "all") went = "other"
    }
    if (went !== "all") {
      report[went] += 1
      continue
    }
    const back = await answerOrEnd(send, report, "GET", pathOf(session.name))
    if (back === null) return
    taken.forget(paths)
    if (back.status === 200 && holdsAll(session, back.body)) {
      report.held += 1
      held(session.name, digestOf(session))
    } else {
      report.differs += 1
    }
  }
}

/**
 * This phone's finished LeetType sessions, in their home form, read through
 * `@some-ui/leetype` once it is loaded; none when the log can't be read.
 */
export function finishedOnPhone(leetype: {
  readonly createSessionLogStore: () => SessionLogStore
  readonly finishedSessions: (log: SessionLog) => Array<HomeSession>
}): Array<HomeSession> {
  const store = leetype.createSessionLogStore()
  return store.readOnly ? [] : leetype.finishedSessions(store.getSnapshot().log)
}
