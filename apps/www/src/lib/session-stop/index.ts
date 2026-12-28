import { assertNever, createListeners } from "@some-ui/core-utils"
import {
  reportFailure,
  reportNotKept,
  toIntentError,
} from "@some-ui/intent-kit"

import { boundedList } from "@/lib/bounded-list"
import type { SessionMatch } from "@/lib/session-match"
import { withMatch } from "@/lib/session-match"
import type { SessionRecord } from "@/lib/tenant"
import { finishedNaturally } from "@/lib/wind-down"

/**
 * A session stopped before its end, by "Got to go" or by leaving it (the app
 * hidden on the phone, or, on either surface, Back or a link taking its
 * screen away or the page going away): one record per stop, kept the moment
 * it happens, its reason optional, beside each session's `PathCounts`. A
 * paired phone sends both home (`lib/home-link/session-notes`), and keeps
 * those of the sessions on it and, once home holds the rest, the newest
 * `NOTES_KEPT` of each and what `olderNotes` leaves (`apps/mobile/README.md`,
 * "A session cut short still closes").
 *
 * `step` is the whole policy: what a tap, leaving, coming back and the clock
 * mean for a stop. `./runtime` runs its effects over `./playback`; React only
 * forwards events.
 *
 * SS1: a stopped session's clock stays put, and so does one behind the open
 * reflection drawer; each resume goes on from where it was left, and the
 * session closes with the time it played (`__tests__/stop-resume.test.ts`).
 *
 * SS3 (promise, Change-Kind: defect, #4281):
 * - Claim: a stop, once kept, what each session counted and its one-tap
 *   answers (`lib/session-reflection`, C2928) stay on this device however many
 *   come after, until home, asked in the run they leave in, says it holds them
 *   as they are; only its own glance or tap taken back forgets a stop, and all
 *   stay while their session is on this device, but for answers its person
 *   lets go: those leave the screens at once, and on a phone that has a home,
 *   or had one, how they stood is kept apart until home says it holds that.
 * - Family: how many are kept (past any number) × what is written after (a
 *   stop, its reason, its end, another's forgetting, a count) × which list
 *   (the stops, the counts, the answers) × whether home holds it as it is, as it was, not
 *   at all, or no longer, put back from an older copy × whether its session is
 *   still on this device × what is done to answers before home hears it
 *   (changed, taken back, given again, let go) × whether every build that
 *   writes the list can read it (UR1, `lib/bounded-list/unread.ts`).
 * - Tolerance: counts or answers of one session under one id, kept on two phones
 *   (one backup set up twice, or, before C2823, another phone's played again
 *   from home) or by
 *   a phone set up again from an older backup, take each other's place as
 *   home's latest; home keeps each version. A home put back from an older copy
 *   is given again what it lost as each would leave here or changes, not
 *   before. A write the storage refuses, being full, isn't kept; what is kept
 *   already stays. What a build before this one dropped is gone, and what one
 *   from before UR1 moved aside stays in its copy, unshown (C3020). What UR1
 *   accepts, this does: a session counted again under a build that couldn't
 *   read its counts keeps the later tally; answers taken back or let go under
 *   one that couldn't read them come back as given before, and home, if it
 *   hadn't heard they went, isn't told; and an app killed on a phone too full for the note leaves a row
 *   to its copy.
 *   Answers all taken back or let go on a full phone, the app closed in the
 *   instant before that is noted, leave home's latest as it was; so do
 *   answers let go on a phone since unpaired that was always too full to keep
 *   any word of its home. What is owed isn't kept for one home or another: a
 *   phone paired with one, then another, then the first again can leave the
 *   first with an answer taken back in between.
 * - Proof: `__tests__/index.test.ts`, "SS3" and, for a row a build couldn't
 *   read, "UR1", with `lib/session-reflection/__tests__/unread.test.ts` for
 *   the answers; `lib/home-link/__tests__/session-notes.test.ts` for what home
 *   holds.
 */

export const REASONS = [
  ["break", "Break’s over"],
  ["person", "Someone needs me"],
  ["call", "Call or message"],
  ["move", "On the move"],
  ["focus", "Can’t focus"],
  ["other", "Something else"],
] as const

export type Reason = (typeof REASONS)[number][0]

/** A reason in the words it is picked by. */
export const reasonSaid = (reason: Reason): string =>
  REASONS.find(([id]) => id === reason)?.[1] ?? ""

const OUTCOMES = ["open", "resumed", "done", "lapsed"] as const

export type Stop = SessionMatch & {
  sessionId: string
  /** ISO. With `sessionId`, it names the record. */
  stoppedAt: string
  elapsedMs: number
  plannedMs: number
  /** For the record (both shares in `lib/agent-export`); a pick-up seeks to `elapsedMs`. */
  scene: string | null
  /**
   * "left": the app went to the background (the phone), or the player's
   * screen closed or its page went away (either surface).
   */
  via: "tap" | "left"
  reason: Reason | null
  reasonFrom: "stop" | "return" | "close" | "home" | null
  outcome: (typeof OUTCOMES)[number]
  /** When it stopped being open: how long the person was away. */
  settledAt: string | null
}

export const PICK_UP_MS = 30 * 60_000
/** Back within this after leaving: a glance, not a stop. */
export const GLANCE_MS = 60_000
const isStop = (value: unknown): value is Stop => {
  if (typeof value !== "object" || value === null) return false
  const field = (key: keyof Stop): unknown => Reflect.get(value, key)
  const reason = field("reason")
  return (
    typeof field("sessionId") === "string" &&
    typeof field("stoppedAt") === "string" &&
    typeof field("elapsedMs") === "number" &&
    OUTCOMES.some((o) => o === field("outcome")) &&
    (reason === null || REASONS.some(([id]) => id === reason))
  )
}

const store = boundedList(
  "some-ui:session-stops",
  // Neither list drops anything by itself (SS3): `letGoNotes` alone does.
  Number.POSITIVE_INFINITY,
  isStop,
  undefined,
  {
    // Two of a session's that say no time aren't one stop.
    id: ({ sessionId, stoppedAt }) =>
      typeof sessionId === "string" && typeof stoppedAt === "string"
        ? `${sessionId}/${stoppedAt}`
        : null,
    at: ({ stoppedAt }) => Date.parse(stoppedAt),
    // One home holds may have left, and that build may have read it (UR1).
    fromCopy: () => false,
  }
)

/**
 * How often a session took each path that leaves no stop of its own, and
 * how often it was picked up. Counted as the machine takes it,
 * for the export; nothing in the app reads them back.
 */
export type PathCounts = SessionMatch & {
  sessionId: string
  /**
   * The player opened on it unfinished, the first time included; of a
   * scheduled one with no stop to answer for, its first Play there.
   */
  opens: number
  /** Back within `GLANCE_MS` of leaving: the stop was forgotten. */
  glances: number
  /** "Oops, keep going" just after "Got to go": the stop was forgotten. */
  takenBack: number
  /** Picked up after a stop, which then reads "resumed". */
  pickUps: number
}

type Path = keyof Omit<PathCounts, "sessionId" | keyof SessionMatch>

const PATHS = [
  "opens",
  "glances",
  "takenBack",
  "pickUps",
] as const satisfies ReadonlyArray<Path>

const isPathCounts = (value: unknown): value is PathCounts =>
  typeof value === "object" &&
  value !== null &&
  typeof Reflect.get(value, "sessionId") === "string" &&
  PATHS.every((path) => typeof Reflect.get(value, path) === "number")

const paths = boundedList(
  "some-ui:session-paths",
  Number.POSITIVE_INFINITY,
  isPathCounts,
  undefined,
  {
    id: ({ sessionId }) => sessionId,
    // Counts say no time: after those counted since.
    at: () => 0,
    fromCopy: () => false,
  }
)

/** Each counted session's paths, most recently counted first. */
export function allPathCounts(): Array<PathCounts> {
  return paths.read()
}

export function pathCounts(sessionId: string): PathCounts | null {
  return paths.read().find((p) => p.sessionId === sessionId) ?? null
}

/**
 * How many stops and how many sessions' counts this phone keeps of sessions
 * that left it, the newest, once home holds them (C2927).
 */
export const NOTES_KEPT = 50

const listeners = createListeners()
let writes = 0
function changed(): void {
  writes += 1
  listeners.notify()
}

/** Moves each time a stop or a count is written or let go. */
export const stopsMoved = {
  subscribe: listeners.add,
  getSnapshot: (): number => writes,
}

/**
 * Of sessions no longer on this phone (`onPhone`), the stops and the counts
 * past the newest `NOTES_KEPT` of each: what may leave once home says it
 * holds them. Those of a session still here stay, and count for nothing: its
 * wrap says how it was cut short, and opened again it adds to its counts,
 * which would start again from none.
 */
export function olderNotes(onPhone: (sessionId: string) => boolean): {
  readonly stops: ReadonlyArray<Stop>
  readonly paths: ReadonlyArray<PathCounts>
} {
  const hasLeft = (note: { sessionId: string }): boolean =>
    !onPhone(note.sessionId)
  return {
    stops: store
      .read()
      .filter(hasLeft)
      .sort((a, b) => b.stoppedAt.localeCompare(a.stoppedAt))
      .slice(NOTES_KEPT),
    paths: paths
      .read()
      .filter(hasLeft)
      .slice(NOTES_KEPT)
      // With no id of home's it may be another phone's session, which a build
      // before C2823 counted here, under home's id, as it was played again. One
      // deleted here before home had it stays too, since nothing here tells
      // them apart.
      .filter((counts) => (counts.homeSessionIds ?? []).length > 0),
  }
}

/** Lets go of those of `olderNotes` that `held` says home holds as they are now. */
export function letGoNotes(
  held: {
    readonly stop: (stop: Stop) => boolean
    readonly paths: (counts: PathCounts) => boolean
  },
  onPhone: (sessionId: string) => boolean
): void {
  const older = olderNotes(onPhone)
  const stops = older.stops.filter(held.stop)
  const gone = new Set(older.paths.filter(held.paths).map((p) => p.sessionId))
  if (stops.length > 0) store.remove((s) => stops.some((each) => same(each)(s)))
  if (gone.size > 0) paths.remove((p) => gone.has(p.sessionId))
  if (stops.length + gone.size > 0) changed()
}

/** Rewrites what `next` changes of either list, in one write each. */
function rewrite(next: {
  readonly stop: (stop: Stop) => Stop
  readonly paths: (counts: PathCounts) => PathCounts
}): void {
  const areStopsSame = store.read().every((stop) => next.stop(stop) === stop)
  const areCountsSame = paths.read().every((each) => next.paths(each) === each)
  // Refused, being full: they stay as they are, and a later call tries again.
  if (!areStopsSame) store.update(next.stop)
  if (!areCountsSame) paths.update(next.paths)
  if (!areStopsSame || !areCountsSame) changed()
}

/**
 * Names the session of each stop and count by what `matchOf` knows of it.
 * What is known here already stays: a session that left can't be asked again.
 */
export function nameNotes(matchOf: (sessionId: string) => SessionMatch): void {
  rewrite({
    stop: (stop) => withMatch(stop, matchOf(stop.sessionId)),
    paths: (counts) => withMatch(counts, matchOf(counts.sessionId)),
  })
}

/**
 * Settles as lapsed each stop left open past `PICK_UP_MS`, which no screen
 * has looked at since, as one would.
 */
export function lapseStops(now: Date): void {
  rewrite({
    stop: (stop) =>
      stop.outcome === "open" && msSinceStop(stop, now) > PICK_UP_MS
        ? { ...stop, outcome: "lapsed", settledAt: now.toISOString() }
        : stop,
    paths: (counts) => counts,
  })
}

const same =
  (a: Stop) =>
  (b: Stop): boolean =>
    a.sessionId === b.sessionId && a.stoppedAt === b.stoppedAt

/** Every kept stop, newest first. */
export function allStops(): Array<Stop> {
  return store.read()
}

/** The stops home keeps from every phone, as the home link hands them in. */
type StopsAtHome = {
  /** Home's, as last read: the same array until one moves. */
  readonly held: () => ReadonlyArray<unknown>
  readonly subscribe: (listener: () => void) => () => void
  /** Asks home while a screen that shows a stop is open, until the returned stop. */
  readonly watch: () => () => void
}

let atHome: StopsAtHome | null = null
const handed = createListeners()

/**
 * Those of the other phones (NRB1, `lib/home-link/session-notes-copy`), for a
 * screen that shows a stop (`./use-stops-from-home`): what sends, picks
 * up or closes a session reads this phone's own alone.
 */
export const stopsFromHome = {
  /** The home link hands them in; the Android app alone. */
  hand(port: StopsAtHome): void {
    atHome = port
    handed.notify()
  },
  held: (): ReadonlyArray<unknown> => atHome?.held() ?? NONE_HELD,
  subscribe(listener: () => void): () => void {
    let stop = atHome?.subscribe(listener)
    const unlisten = handed.add(() => {
      stop?.()
      stop = atHome?.subscribe(listener)
      listener()
    })
    return (): void => {
      unlisten()
      stop?.()
    }
  },
  /** Asks home until the returned stop; from when they are handed in, if later. */
  watch(): () => void {
    let stop = atHome?.watch()
    const unlisten = handed.add(() => {
      stop?.()
      stop = atHome?.watch()
    })
    return (): void => {
      unlisten()
      stop?.()
    }
  },
}
const NONE_HELD: ReadonlyArray<unknown> = []

/** The last stop another phone sent home of the session home or that phone names `sessionId`. */
const latestAtHome = (sessionId: string): Stop | null =>
  stopsFromHome
    .held()
    .filter(isStop)
    .filter(
      (stop) =>
        stop.sessionId === sessionId ||
        stop.homeSessionIds?.includes(sessionId) === true
    )
    .reduce<Stop | null>(
      (last, stop) =>
        last === null || stop.stoppedAt > last.stoppedAt ? stop : last,
      null
    )

/** Whether a note's session is one of `sessions`, by its id or home's for it. */
const isOf =
  (sessions: ReadonlySet<string>) =>
  ({
    sessionId,
    homeSessionIds = [],
  }: Pick<Stop, "sessionId" | "homeSessionIds">): boolean =>
    [sessionId, ...homeSessionIds].some((id) => sessions.has(id))

/**
 * This phone's own stops, and beside them those of `sessions` home holds that
 * it lacks (NRB1), newest first.
 */
export function everyStop(sessions: ReadonlySet<string>): Array<Stop> {
  const own = store.read()
  const theirs = stopsFromHome
    .held()
    .filter(isStop)
    .filter((stop) => isOf(sessions)(stop) && !own.some(same(stop)))
  return [...own, ...theirs].sort((a, b) =>
    b.stoppedAt.localeCompare(a.stoppedAt)
  )
}

/**
 * This phone's own counts, and beside them those of `sessions` among
 * `atHome`, home's, that it has none of its own for.
 */
export function everyPathCounts(
  atHome: ReadonlyArray<unknown>,
  sessions: ReadonlySet<string>
): Array<PathCounts> {
  const own = paths.read()
  const ids = new Set(own.map(({ sessionId }) => sessionId))
  return [
    ...own,
    ...atHome
      .filter(isPathCounts)
      .filter(isOf(sessions))
      .filter(({ sessionId }) => !ids.has(sessionId)),
  ]
}

/** Whether this device kept `stop`: its own dialog says when it didn't. */
export const isStopKept = (stop: Stop): boolean => store.read().some(same(stop))

export const latestStop = (sessionId: string): Stop | null =>
  latestOf(store.read(), sessionId)

/** Session `sessionId`'s last among `stops`. */
export function latestOf(
  stops: ReadonlyArray<Stop>,
  sessionId: string
): Stop | null {
  // By when, not by place: a write to an older one puts it first.
  return stops
    .filter((s) => s.sessionId === sessionId)
    .reduce<Stop | null>(
      (last, s) => (last === null || s.stoppedAt > last.stoppedAt ? s : last),
      null
    )
}

/**
 * Merges `patch` into the stored record `stop` names, not into `stop`
 * itself: a reason picked elsewhere since `stop` was read survives.
 */
export function updateStop(
  stop: Stop,
  patch: Partial<Pick<Stop, "reason" | "reasonFrom" | "outcome" | "settledAt">>
): Stop {
  const kept = store.read().find(same(stop))
  const next = { ...(kept ?? stop), ...patch }
  if (store.put(next, same(next)) === "unwritable") {
    if (patch.reason !== undefined) reportNotKept("stopReason")
    else if (kept !== undefined) reportNotKept("stopEnd")
    // Left and never kept: past its time no dialog opens to say so. The
    // session still ends where it was left; only the note of it is lost.
    else if (stop.via === "left" && patch.outcome === "lapsed")
      reportNotKept("stopLapsed")
  }
  changed()
  return next
}

export function msSinceStop(stop: Stop, now: Date): number {
  return now.getTime() - new Date(stop.stoppedAt).getTime()
}

/**
 * Ended at its stop, not at its end: what the wrap and Home call cut short.
 * Measured against the plan at the stop, which includes any "+5 min". This
 * phone's own, or another's where that phone stopped it later (NRB1).
 */
export function cutShortStop(
  session: Pick<SessionRecord, "id" | "finalElapsedMs">
): Stop | null {
  const own = latestStop(session.id)
  const theirs = latestAtHome(session.id)
  // The same stop, sent home and read back, is this phone's own.
  const stop =
    own !== null && (theirs === null || theirs.stoppedAt <= own.stoppedAt)
      ? own
      : theirs
  if (stop?.outcome !== "done" && stop?.outcome !== "lapsed") return null
  if (finishedNaturally(stop.elapsedMs, stop.plannedMs)) return null
  // `closedPatch` ends the session where it stopped. Ended elsewhere, it
  // finished another time: set back and played again, or this was a replay's.
  const { finalElapsedMs } = session
  return finalElapsedMs === undefined ||
    Math.abs(finalElapsedMs - stop.elapsedMs) < 1_000
    ? stop
    : null
}

/**
 * Whether the session finished at `stop` or since. One set back to paused or
 * scheduled (the sessions list) keeps its `completedAt`, and a stop from
 * before that finish has nothing left to pick up or close.
 */
export function finishedSince(
  stop: Stop,
  { completedAt }: Pick<SessionRecord, "completedAt">
): boolean {
  if (!completedAt) return false
  // A second's slack: home may keep a time to the second.
  return Date.parse(stop.stoppedAt) - Date.parse(completedAt) < 1_000
}

/**
 * The stop an unfinished session should close at, settling it as lapsed if
 * its window has passed. A stop already settled as closed is returned too:
 * the write that should have completed its session failed, so it is retried.
 * None for a stop the session has finished since (`finishedSince`).
 */
export function closingStop(
  session: Pick<SessionRecord, "id" | "completedAt">,
  now: Date
): Stop | null {
  const stop = latestStop(session.id)
  if (stop === null || finishedSince(stop, session)) return null
  if (stop.outcome === "open" && msSinceStop(stop, now) > PICK_UP_MS) {
    return updateStop(stop, { outcome: "lapsed", settledAt: now.toISOString() })
  }
  return stop.outcome === "done" || stop.outcome === "lapsed" ? stop : null
}

/** The session write that closes it where `stop` left it. */
export function closedPatch(
  stop: Stop
): Pick<SessionRecord, "status" | "completedAt" | "finalElapsedMs"> {
  return {
    status: "completed",
    // Lapsed counts on the day it stopped, not the day it was noticed.
    completedAt:
      stop.outcome === "lapsed"
        ? stop.stoppedAt
        : (stop.settledAt ?? stop.stoppedAt),
    finalElapsedMs: stop.elapsedMs,
  }
}

// The machine: one player mount's stop.

/** What the stop left behind: playback paused by it, already paused, or gone. */
type Playback = "playing" | "paused" | "remounted"

export type StopState =
  | { kind: "none" }
  | { kind: "open"; stop: Stop; returning: boolean; playback: Playback }
  | { kind: "closed"; stop: Stop }

export type StopEvent =
  | { type: "begin"; sessionId: string; latest: Stop | null; now: Date }
  /** `stop`: what playback would stop at, null when nothing is playing. */
  | { type: "tap" | "hidden"; stop: Stop | null; playing: boolean }
  | { type: "visible" | "tick" | "pickUp" | "done"; now: Date }

export type StopEffect =
  | { kind: "save" | "forget"; stop: Stop }
  | { kind: "count"; sessionId: string; path: Path }
  | { kind: "settle"; stop: Stop; outcome: Stop["outcome"]; at: string }
  | { kind: "pause" | "resume" | "start" | "end" }
  /** `plannedMs`: the plan at the stop, any "+5 min" included. */
  | { kind: "restart"; elapsedMs: number; plannedMs: number }

const NONE: StopState = { kind: "none" }

const count = (stop: { sessionId: string }, path: Path): StopEffect => ({
  kind: "count",
  sessionId: stop.sessionId,
  path,
})

/** Carry on as if the stop never happened: a paused session stays paused. */
function carryOn(playback: Playback, stop: Stop): Array<StopEffect> {
  if (playback === "remounted") {
    return [
      { kind: "restart", elapsedMs: stop.elapsedMs, plannedMs: stop.plannedMs },
    ]
  }
  return playback === "playing" ? [{ kind: "resume" }] : []
}

function close(
  stop: Stop,
  outcome: "done" | "lapsed",
  now: Date
): [StopState, Array<StopEffect>] {
  const at = now.toISOString()
  return [
    { kind: "closed", stop: { ...stop, outcome, settledAt: at } },
    [{ kind: "settle", stop, outcome, at }, { kind: "end" }],
  ]
}

export function step(
  state: StopState,
  event: StopEvent
): [StopState, Array<StopEffect>] {
  switch (event.type) {
    case "begin": {
      const stop = event.latest
      const opened = count(event, "opens")
      if (stop?.outcome === "done" || stop?.outcome === "lapsed") {
        return [{ kind: "closed", stop }, [opened, { kind: "end" }]]
      }
      if (stop?.outcome !== "open") return [NONE, [opened, { kind: "start" }]]
      const away = msSinceStop(stop, event.now)
      if (away > PICK_UP_MS) {
        const [closed, effects] = close(stop, "lapsed", event.now)
        return [closed, [opened, ...effects]]
      }
      // Back in under a minute after leaving, even by Back and the app's own
      // links: a glance, as it is while the player stays mounted.
      if (stop.via === "left" && away < GLANCE_MS) {
        return [
          NONE,
          [
            opened,
            { kind: "forget", stop },
            count(stop, "glances"),
            ...carryOn("remounted", stop),
          ],
        ]
      }
      return [
        { kind: "open", stop, returning: true, playback: "remounted" },
        [opened],
      ]
    }
    case "tap":
    case "hidden": {
      const returning = event.type === "hidden"
      if (state.kind === "open") {
        // Leaving with the dialog up turns it into the return; a tap can't
        // reach it (the player is inert) and is ignored.
        return returning && !state.returning
          ? [{ ...state, returning }, []]
          : [state, []]
      }
      if (state.kind === "closed" || event.stop === null) return [state, []]
      const via: Stop["via"] = returning ? "left" : "tap"
      const stop: Stop = { ...event.stop, via }
      const playback = event.playing ? "playing" : "paused"
      return [
        { kind: "open", stop, returning, playback },
        [{ kind: "pause" }, { kind: "save", stop }],
      ]
    }
    case "visible":
    case "tick":
    case "pickUp":
    case "done": {
      if (state.kind !== "open") return [state, []]
      const { stop } = state
      const away = msSinceStop(stop, event.now)
      if (away > PICK_UP_MS) return close(stop, "lapsed", event.now)
      if (event.type === "done") return close(stop, "done", event.now)
      const keepGoing = event.type === "pickUp" && !state.returning
      const glance =
        event.type === "visible" && stop.via === "left" && away < GLANCE_MS
      if (keepGoing || glance) {
        return [
          NONE,
          [
            { kind: "forget", stop },
            count(stop, keepGoing ? "takenBack" : "glances"),
            ...carryOn(state.playback, stop),
          ],
        ]
      }
      if (event.type !== "pickUp") return [state, []]
      const at = event.now.toISOString()
      return [
        NONE,
        [
          { kind: "settle", stop, outcome: "resumed", at },
          count(stop, "pickUps"),
          ...carryOn(
            state.playback === "remounted" ? "remounted" : "playing",
            stop
          ),
        ],
      ]
    }
    default: {
      return assertNever(event)
    }
  }
}

/**
 * Runs a "save", "settle", "forget" or "count" against the stored records;
 * what is newly kept is kept with `match`, so a session deleted before home
 * hears of it is still named.
 */
export function storeEffect(
  effect: StopEffect,
  match: Pick<SessionMatch, "sessionCreatedAt"> = {}
): void {
  if (effect.kind === "count") {
    const { sessionId, path } = effect
    const was = pathCounts(sessionId) ?? {
      sessionId,
      opens: 0,
      glances: 0,
      takenBack: 0,
      pickUps: 0,
    }
    const kept = paths.put(
      withMatch({ ...was, [path]: was[path] + 1 }, match),
      (p) => p.sessionId === sessionId
    )
    if (kept === "unwritable") reportNotKept("usage")
  }
  if (
    effect.kind === "save" &&
    store.put({ ...match, ...effect.stop }, same(effect.stop)) === "unwritable"
  ) {
    // Said where the person is: the stop's dialog, in place of "Saved"
    // (`isStopKept`), or the shell once the player is gone (`./runtime`).
    reportFailure({
      port: "session stop (save)",
      error: toIntentError(new Error("storage refused the write")),
    })
  }
  if (effect.kind === "forget") store.remove(same(effect.stop))
  if (effect.kind === "settle") {
    updateStop(effect.stop, { outcome: effect.outcome, settledAt: effect.at })
    return
  }
  if (
    effect.kind === "count" ||
    effect.kind === "save" ||
    effect.kind === "forget"
  )
    changed()
}
