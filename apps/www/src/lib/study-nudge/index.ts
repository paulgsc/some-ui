/**
 * Should the app interrupt you right now to say a session is waiting?
 *
 * Pure (no `Notification`, `navigator`, `localStorage` or clock of its own),
 * so when an interruption is welcome can be tested at any hour; the phone's
 * plumbing lives in `native.ts`.
 *
 * A badly timed nudge teaches people to dismiss the app's notifications on
 * sight, so every reason to stay quiet is named (`NudgeSilentReason`): the
 * settings UI shows which is in force, and tests assert the reason.
 *
 * Nothing here schedules: `decideNudge` is asked "is now a good time?", and
 * scheduling stays with the adaptive engine.
 *
 * **With Clock** (CLK10, #3713; C1759): when the owner uses Clock, its day is
 * part of the input (`ClockDay`), and Clock is a case of this one notifier,
 * not a second. The nudge comes only at the start of an hour Clock planned
 * for practice, naming that practice. The fixed quiet hours give way to
 * Clock's plan, which plans nothing in the hours it guesses sleep. "Studied
 * today" is that practice done that day by Clock's count; the cooldown
 * holds.
 */

import type { PracticeId } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"
import type { SessionRecord, SessionStatus } from "@/lib/tenant/types"

export type NudgePreferences = {
  enabled: boolean
  /** Local hour, 0-23, at which nudges stop. May be greater than `quietHoursEnd` (wraps midnight). */
  quietHoursStart: number
  /** Local hour, 0-23, at which nudges resume. */
  quietHoursEnd: number
  /** Floor on the gap between two nudges, measured from when one was shown. */
  minHoursBetweenNudges: number
}

export const DEFAULT_NUDGE_PREFERENCES: NudgePreferences = {
  // Off until asked for: an unrequested permission prompt is the fastest way
  // to be permanently denied. The settings toggle is the gesture that earns it.
  enabled: false,
  quietHoursStart: 22,
  quietHoursEnd: 8,
  minHoursBetweenNudges: 4,
}

/**
 * Every reason to stay quiet, named. Ordered here the way `decideNudge`
 * evaluates them, most-absolute first.
 */
export type NudgeSilentReason =
  | "disabled"
  | "page-visible"
  | "quiet-hours"
  | "asleep"
  | "session-in-progress"
  | "studied-today"
  | "nothing-prepared"
  | "not-planned-now"
  | "cooling-down"

/** What a nudge is for: a session prepared and waiting, or practice Clock planned for this hour. */
export type NudgeFor =
  | { readonly k: "session"; readonly sessionId: string }
  | { readonly k: "planned"; readonly practice: PracticeId }

export type NudgeDecision =
  | { kind: "silent"; reason: NudgeSilentReason }
  | { kind: "nudge"; for: NudgeFor; title: string; body: string }

/** Clock's day ahead, as the nudge reads it (CLK10): what it planned, and when it guesses the owner asleep. */
export type ClockDay = {
  /** The start of each hour planned for practice, and which. */
  readonly planned: ReadonlyArray<{
    readonly at: Date
    readonly practice: PracticeId
    /** That practice has a session that day already, by Clock's count. */
    readonly done: boolean
  }>
  /** When Clock guesses the owner is asleep. */
  readonly asleep: ReadonlyArray<{ readonly from: Date; readonly until: Date }>
}

/** How long after a planned hour starts its nudge can still come. */
export const PLANNED_NUDGE_MINUTES = 15

/** A planned hour Clock's day holds, as `ClockDay` lists them. */
export type PlannedHour = ClockDay["planned"][number]

/**
 * The planned hour that began at most `minutes` before `now`: the
 * reminder's window (`PLANNED_NUDGE_MINUTES`) and the foyer's whole hour
 * (#3942) read Clock's day through this one.
 */
export const plannedWithin = (
  clock: ClockDay,
  now: Date,
  minutes: number
): PlannedHour | undefined =>
  clock.planned.find(
    (p) => p.at <= now && now.getTime() < p.at.getTime() + minutes * 60_000
  )

export type NudgeInput = {
  sessions: ReadonlyArray<SessionRecord>
  now: Date
  /** `document.visibilityState === "visible"`, passed in so this stays pure. */
  pageVisible: boolean
  /** ISO timestamp of the last nudge actually shown, or null if never. */
  lastNudgeAt: string | null
  preferences: NudgePreferences
  /** Clock's day, when the owner uses Clock; null otherwise. */
  clock?: ClockDay | null
}

/** One line per silent reason, for the settings UI's status row. */
export const SILENT_REASON_LABEL: Record<NudgeSilentReason, string> = {
  disabled: "Reminders are off.",
  "page-visible": "You're looking at the app right now.",
  "quiet-hours": "It's quiet hours.",
  asleep: "Clock guesses you're asleep.",
  "session-in-progress": "A session is already running.",
  "studied-today": "You've already studied today.",
  "nothing-prepared": "No session is prepared and waiting.",
  "not-planned-now": "No practice is due this hour in Clock's plan.",
  "cooling-down": "You were reminded recently.",
}

/**
 * Quiet hours are a half-open local-hour range `[start, end)` that may wrap
 * midnight (22→8 is the default). Equal bounds mean "no quiet hours", not
 * "always quiet": `enabled` is the control for muting.
 */
export function isWithinQuietHours(
  hour: number,
  start: number,
  end: number
): boolean {
  if (start === end) return false
  if (start < end) return hour >= start && hour < end
  return hour >= start || hour < end
}

/** Same calendar day in the viewer's own timezone. */
function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/** Started or finished on the viewer's calendar day: what "studied today" reads. */
export function touchedToday(
  session: Pick<SessionRecord, "startedAt" | "completedAt">,
  now: Date
): boolean {
  for (const stamp of [session.startedAt, session.completedAt]) {
    if (!stamp) continue
    const at = new Date(stamp)
    if (!Number.isNaN(at.getTime()) && isSameLocalDay(at, now)) return true
  }
  return false
}

/**
 * Which prepared session to name: rank before recency. `paused` is unfinished
 * work with momentum, `scheduled` was deliberately queued, `draft` merely
 * exists. `completed` and `active` were ruled out earlier.
 */
const CANDIDATE_RANK: Partial<Record<SessionStatus, number>> = {
  paused: 0,
  scheduled: 1,
  draft: 2,
}

function pickCandidate(
  sessions: ReadonlyArray<SessionRecord>
): SessionRecord | null {
  let best: SessionRecord | null = null
  let bestRank = Number.POSITIVE_INFINITY

  for (const session of sessions) {
    const rank = CANDIDATE_RANK[session.status]
    if (rank === undefined) continue
    if (rank > bestRank) continue
    if (rank < bestRank) {
      best = session
      bestRank = rank
      continue
    }
    // Same rank: the one they touched most recently is the one they meant.
    if (best && session.updatedAt > best.updatedAt) best = session
  }

  return best
}

function minutesOf(ms: number): number {
  return Math.max(1, Math.round(ms / 60_000))
}

function describe(session: SessionRecord): { title: string; body: string } {
  if (session.status === "paused") {
    const remaining = Math.max(
      0,
      session.totalDurationMs - (session.finalElapsedMs ?? 0)
    )
    return {
      title: "Pick up where you left off",
      body: `${session.name} · ${minutesOf(remaining)} min left`,
    }
  }

  const count = session.activities.length
  const activities = `${count} ${count === 1 ? "activity" : "activities"}`
  return {
    title: "Today's session is ready",
    body: `${session.name} · ${activities} · ~${minutesOf(session.totalDurationMs)} min`,
  }
}

function hoursSince(from: string, now: Date): number {
  const at = new Date(from)
  // An unparseable stamp reads as expired, or the nudge would never fire
  // again with no sign why.
  if (Number.isNaN(at.getTime())) return Number.POSITIVE_INFINITY
  return (now.getTime() - at.getTime()) / 3_600_000
}

/**
 * The whole policy. Read the guards top to bottom: each one is a reason
 * that outranks everything below it.
 */
export function decideNudge(input: NudgeInput): NudgeDecision {
  const { sessions, now, pageVisible, lastNudgeAt, preferences } = input

  if (!preferences.enabled) return { kind: "silent", reason: "disabled" }

  // Nothing to nudge someone towards a thing they are already looking at.
  if (pageVisible) return { kind: "silent", reason: "page-visible" }

  const { clock = null } = input
  if (clock !== null) {
    // Clock's guess of sleep stands in for the fixed quiet hours.
    if (clock.asleep.some((s) => s.from <= now && now < s.until))
      return { kind: "silent", reason: "asleep" }
  } else if (
    isWithinQuietHours(
      now.getHours(),
      preferences.quietHoursStart,
      preferences.quietHoursEnd
    )
  ) {
    return { kind: "silent", reason: "quiet-hours" }
  }

  // Above "studied today": a running session is happening *now*.
  if (sessions.some((s) => s.status === "active")) {
    return { kind: "silent", reason: "session-in-progress" }
  }

  // With Clock, "studied today" is the planned practice done (below).
  if (clock === null && sessions.some((s) => touchedToday(s, now))) {
    return { kind: "silent", reason: "studied-today" }
  }

  if (clock !== null) {
    // Clock plans the day: a nudge comes only as a planned hour starts.
    const hour = plannedWithin(clock, now, PLANNED_NUDGE_MINUTES)
    if (hour === undefined) return { kind: "silent", reason: "not-planned-now" }
    if (hour.done) return { kind: "silent", reason: "studied-today" }
    if (coolingDown(lastNudgeAt, now, preferences))
      return { kind: "silent", reason: "cooling-down" }
    const practice = CLOCK_WORDS.practice(hour.practice)
    return {
      kind: "nudge",
      for: { k: "planned", practice: hour.practice },
      title: `${practice} is planned now`,
      body: "Clock planned this hour for it.",
    }
  }

  const candidate = pickCandidate(sessions)
  if (!candidate) return { kind: "silent", reason: "nothing-prepared" }

  // Last, so the status row shows the specific reason rather than a cooldown
  // masking that nothing is prepared.
  if (coolingDown(lastNudgeAt, now, preferences))
    return { kind: "silent", reason: "cooling-down" }

  return {
    kind: "nudge",
    for: { k: "session", sessionId: candidate.id },
    ...describe(candidate),
  }
}

const coolingDown = (
  lastNudgeAt: string | null,
  now: Date,
  preferences: NudgePreferences
): boolean =>
  lastNudgeAt !== null &&
  hoursSince(lastNudgeAt, now) < preferences.minHoursBetweenNudges

/**
 * Fill in fields a browser stored before they existed (settings persist as
 * one blob), like `withAudioDefaults`, and keep only the fields there are: a
 * blob stored before the web nudge was retired also carries its push topics.
 */
export function withNudgeDefaults(
  stored: Partial<NudgePreferences> | undefined
): NudgePreferences {
  const merged = { ...DEFAULT_NUDGE_PREFERENCES, ...stored }
  return {
    enabled: merged.enabled,
    quietHoursStart: merged.quietHoursStart,
    quietHoursEnd: merged.quietHoursEnd,
    minHoursBetweenNudges: merged.minHoursBetweenNudges,
  }
}
