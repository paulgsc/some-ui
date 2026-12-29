/**
 * What a reflection is and the rules it lives by, as pure functions over the
 * kept list. `./index` is the store that applies them; nothing here touches
 * storage, the clock or React.
 *
 * A reflection is one thing said about a session while it was fresh: a voice
 * note, a typed line, or the three one-tap answers (one set per session).
 * Each carries its session's ID, and one older than `STALE_AFTER_MS` reads as
 * stale.
 *
 * Home keeps the written ones (LA23, docs/learner-data-authority.md): the
 * phone keeps an offline set, the newest `REFLECTION_LIMIT`, and past it only
 * what home does not hold yet. So a new reflection is never refused for lack
 * of room (`admit`), and one leaves on its own only once it is past the
 * offline set and home holds it (`beyondOffline`). Home keeps the one-tap
 * answers too (C2928), with what is noted around their session: a set leaves
 * as a written one does, but stays while its session is on the phone.
 */
import type { SessionMatch } from "@/lib/session-match"
import { withMatch } from "@/lib/session-match"

export const QUESTIONS = [
  {
    key: "worthwhile",
    label: "Worth it",
    options: [
      ["yes", "Yes"],
      ["somewhat", "Somewhat"],
      ["no", "No"],
    ],
  },
  {
    key: "difficulty",
    label: "Pace",
    options: [
      ["too-easy", "Too easy"],
      ["right", "Right"],
      ["too-hard", "Too hard"],
    ],
  },
  {
    key: "enthusiasm",
    label: "Energy",
    options: [
      ["keen", "Keen"],
      ["neutral", "Neutral"],
      ["drained", "Drained"],
    ],
  },
] as const

type QuestionKey = (typeof QUESTIONS)[number]["key"]

export type Answers = Partial<Record<QuestionKey, string>>

/**
 * k: the offline set, the newest reflections the phone keeps across every
 * session even once home holds them, for when it is away from home.
 */
export const REFLECTION_LIMIT = 20

/** What the phone keeps of them, in the person's terms: true paired or not. */
export const OFFLINE_SET_WORDS = `This phone keeps your newest ${String(REFLECTION_LIMIT)} reflections. Older written ones stay until home has them, and quick answers until home has them and their session has left this phone.`

/** The most characters one typed line holds; home takes no more. */
export const REFLECTION_TEXT_MAX = 10_000

/** Older than a week, a reflection no longer says how things are going. */
export const STALE_AFTER_MS = 7 * 24 * 60 * 60_000

type ReflectionBody =
  | { kind: "answers"; answers: Answers }
  | { kind: "text"; text: string }
  /** The audio is kept beside it, under the reflection's `id`. */
  | {
      kind: "voice"
      durationMs: number
      mimeType: string
      bytes: number
      /**
       * Out of its session's view, kept (MIC5): recorded again by a Redo
       * (D2) or set aside (D3). Absent for one in view.
       */
      standing?: "earlier" | "set-aside"
      /**
       * When it was set aside, ISO 8601, written with its standing and never
       * after: home's mark is sent with it (MIC2). Absent on one not set
       * aside, and on one set aside before the phone noted when.
       */
      setAsideAt?: string
      /**
       * When this phone heard home deleted its recording for good, ISO 8601
       * (LA19, HEARD4): its audio then left this phone too, and the
       * reflection stays, saying so. Absent on one never deleted.
       */
      deletedAt?: string
      /**
       * True once its audio may leave this phone, home holding it (LG1,
       * #4276): the reflection stays, and plays from home. Written before the
       * audio goes and never after; absent otherwise.
       */
      onHome?: true
    }

/** The match is on a set of answers alone, for home to tell its session by. */
export type Reflection = SessionMatch & {
  id: string
  sessionId: string
  /** ISO. When it was said; a changed answer is said again, so it moves. */
  createdAt: string
  /** How far into the session, or null when said after it ended. */
  atMs: number | null
  body: ReflectionBody
}

/** Puts `incoming` in first, replacing the one with its `id`. */
export function admit(
  kept: ReadonlyArray<Reflection>,
  incoming: Reflection
): Array<Reflection> {
  return [incoming, ...kept.filter((r) => r.id !== incoming.id)]
}

/**
 * The ids of the reflections past the offline set (the newest `limit`, by
 * when each was said) that `held` names: what may leave the phone, since
 * home holds each. Nothing home does not hold is ever among them.
 */
export function beyondOffline(
  kept: ReadonlyArray<Reflection>,
  held: ReadonlySet<string>,
  limit = REFLECTION_LIMIT
): Array<string> {
  return [...kept]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(limit)
    .filter((r) => held.has(r.id))
    .map((r) => r.id)
}

/**
 * The sets of answers past the offline set whose session has left the phone
 * (`onPhone`): what may leave once home says it holds them.
 */
export function olderAnswers(
  kept: ReadonlyArray<Reflection>,
  onPhone: (sessionId: string) => boolean
): Array<Reflection> {
  const doubled = new Set(doubledSets(kept).map(({ last }) => last.sessionId))
  const sets = kept.filter(
    ({ body, sessionId }) =>
      body.kind === "answers" && !onPhone(sessionId) && !doubled.has(sessionId)
  )
  const older = new Set(beyondOffline(kept, new Set(sets.map(({ id }) => id))))
  return sets.filter(({ id }) => older.has(id))
}

/**
 * Whether a reflection is in its session's view: every written one, and a
 * spoken one neither recorded again nor set aside. One out of view is kept,
 * and goes home, but is not shared or shown as the session's.
 */
export function inView(reflection: Reflection): boolean {
  const { body } = reflection
  return body.kind !== "voice" || body.standing === undefined
}

/** A session's set of one-tap answers. */
export type AnswerSet = Reflection & {
  body: Extract<ReflectionBody, { kind: "answers" }>
}

const isAnswerSet = (r: Reflection): r is AnswerSet => r.body.kind === "answers"

/** `sessionId`'s sets of answers, the one given last first; one, but for `doubledSets`. */
export function setsOf(
  kept: ReadonlyArray<Reflection>,
  sessionId: string
): Array<AnswerSet> {
  return kept
    .filter(isAnswerSet)
    .filter((set) => set.sessionId === sessionId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/** The one-tap answers kept for `sessionId`, if any. */
export function answersOf(
  kept: ReadonlyArray<Reflection>,
  sessionId: string
): { id: string; answers: Answers } | null {
  const last = setsOf(kept, sessionId).at(0)
  return last === undefined ? null : { id: last.id, answers: last.body.answers }
}

/**
 * The sets of each session that has more than one, the one given last first:
 * a build before this one moved its answers over from the list before dates
 * (`fromLegacy`) after it was answered again. They carry a date a week before
 * that move, so an answer given longer before it reads as the earlier.
 */
export function doubledSets(
  kept: ReadonlyArray<Reflection>
): Array<{ last: AnswerSet; others: Array<AnswerSet> }> {
  const sessions = new Set(kept.filter(isAnswerSet).map((r) => r.sessionId))
  return [...sessions].flatMap((sessionId) => {
    const [last, ...others] = setsOf(kept, sessionId)
    return others.length === 0 ? [] : [{ last, others }]
  })
}

/**
 * One set of a session's: `last`, with what the `others`, the later first,
 * answered and it doesn't, as if they had been changed in place.
 */
export function asOneSet(
  last: AnswerSet,
  others: ReadonlyArray<AnswerSet>
): AnswerSet {
  const answers = [last, ...others]
    .reverse()
    .reduce<Answers>((all, { body }) => ({ ...all, ...body.answers }), {})
  return {
    ...others.reduce<Reflection>((set, other) => withMatch(set, other), last),
    body: { kind: "answers", answers },
  }
}

/** Whether `set` gives a question another answer than `later` does. */
export function saysOtherwise(set: AnswerSet, later: AnswerSet): boolean {
  const { answers } = later.body
  return Object.entries(set.body.answers).some(
    ([key, answer]) => key in answers && Reflect.get(answers, key) !== answer
  )
}

/** `set` with only what `later` doesn't answer; null when that is nothing. */
export function unanswered(
  set: AnswerSet | null,
  later: AnswerSet
): AnswerSet | null {
  if (set === null) return null
  const answers = Object.entries(set.body.answers)
  const more = answers.filter(([key]) => !(key in later.body.answers))
  if (more.length === 0) return null
  return more.length === answers.length
    ? set
    : { ...set, body: { kind: "answers", answers: Object.fromEntries(more) } }
}

/**
 * Sets `sessionId`'s answers. Its one set is replaced in place; clearing
 * every answer lets the set go.
 */
export function withAnswers(
  kept: ReadonlyArray<Reflection>,
  sessionId: string,
  answers: Answers,
  made: SessionMatch & { id: string; createdAt: string; atMs: number | null }
): Array<Reflection> {
  const existing = answersOf(kept, sessionId)
  const given = cleanAnswers(answers)
  if (Object.keys(given).length === 0) {
    return kept.filter((r) => r.id !== existing?.id)
  }
  const { sessionCreatedAt, homeSessionIds } =
    kept.find((r) => r.id === existing?.id) ?? made
  return admit(kept, {
    ...(sessionCreatedAt === undefined ? {} : { sessionCreatedAt }),
    ...(homeSessionIds === undefined ? {} : { homeSessionIds }),
    id: existing?.id ?? made.id,
    sessionId,
    createdAt: made.createdAt,
    atMs: made.atMs,
    body: { kind: "answers", answers: given },
  })
}

function ageMs(reflection: Reflection, nowMs: number): number {
  return Math.max(0, nowMs - Date.parse(reflection.createdAt))
}

export function isStale(reflection: Reflection, nowMs: number): boolean {
  return ageMs(reflection, nowMs) >= STALE_AFTER_MS
}

export function staleCount(
  kept: ReadonlyArray<Reflection>,
  nowMs: number
): number {
  return kept.filter((r) => isStale(r, nowMs)).length
}

/** `today`, `1 day`, `9 days`: a reflection's age, as the screens say it. */
export function describeAge(ms: number): string {
  const days = Math.floor(ms / (24 * 60 * 60_000))
  if (days < 1) return "today"
  return `${days} day${days === 1 ? "" : "s"}`
}

export type SessionReflections = {
  sessionId: string
  reflections: Array<Reflection>
  /** The oldest one's age: how long this session's have been waiting. */
  oldestMs: number
  stale: boolean
}

/** Each session holding reflections, the longest-waiting first. */
export function bySession(
  kept: ReadonlyArray<Reflection>,
  nowMs: number
): Array<SessionReflections> {
  const groups = new Map<string, Array<Reflection>>()
  for (const r of kept) {
    const group = groups.get(r.sessionId)
    if (group) group.push(r)
    else groups.set(r.sessionId, [r])
  }
  return [...groups]
    .map(([sessionId, reflections]) => {
      const oldestMs = Math.max(...reflections.map((r) => ageMs(r, nowMs)))
      return {
        sessionId,
        reflections: inOrder(reflections),
        oldestMs,
        stale: reflections.some((r) => isStale(r, nowMs)),
      }
    })
    .sort((a, b) => b.oldestMs - a.oldestMs)
}

/** One session's, in the order they were said. */
export function inOrder<R extends Reflection>(
  kept: ReadonlyArray<R>
): Array<R> {
  return [...kept].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

/** Only answers a question offers survive. */
export function cleanAnswers(value: unknown): Answers {
  if (typeof value !== "object" || value === null) return {}
  const answers: Answers = {}
  for (const question of QUESTIONS) {
    const answer: unknown = Reflect.get(value, question.key)
    if (question.options.some(([option]) => option === answer)) {
      answers[question.key] = String(answer)
    }
  }
  return answers
}

function bodyOf(value: unknown): ReflectionBody | null {
  if (typeof value !== "object" || value === null) return null
  const field = (key: string): unknown => Reflect.get(value, key)
  const kind = field("kind")
  if (kind === "answers") {
    const answers = cleanAnswers(field("answers"))
    return Object.keys(answers).length > 0 ? { kind, answers } : null
  }
  if (kind === "text") {
    const text = field("text")
    return typeof text === "string" && text.trim() !== ""
      ? { kind, text }
      : null
  }
  if (kind === "voice") {
    const durationMs = field("durationMs")
    const mimeType = field("mimeType")
    const bytes = field("bytes")
    const standing = field("standing")
    const setAsideAt = field("setAsideAt")
    if (
      typeof durationMs !== "number" ||
      typeof mimeType !== "string" ||
      typeof bytes !== "number"
    ) {
      return null
    }
    const deletedAt = field("deletedAt")
    const deleted = {
      ...(typeof deletedAt === "string" ? { deletedAt } : {}),
      ...(field("onHome") === true ? { onHome: true as const } : {}),
    }
    if (standing === "set-aside" && typeof setAsideAt === "string") {
      return {
        kind,
        durationMs,
        mimeType,
        bytes,
        standing,
        setAsideAt,
        ...deleted,
      }
    }
    return standing === "earlier" || standing === "set-aside"
      ? { kind, durationMs, mimeType, bytes, standing, ...deleted }
      : { kind, durationMs, mimeType, bytes, ...deleted }
  }
  return null
}

/** A stored row as a reflection, or null for anything else. */
export function parseReflection(value: unknown): Reflection | null {
  if (typeof value !== "object" || value === null) return null
  const field = (key: string): unknown => Reflect.get(value, key)
  const id = field("id")
  const sessionId = field("sessionId")
  const createdAt = field("createdAt")
  const atMs = field("atMs")
  const body = bodyOf(field("body"))
  if (
    typeof id !== "string" ||
    typeof sessionId !== "string" ||
    typeof createdAt !== "string" ||
    Number.isNaN(Date.parse(createdAt)) ||
    !(atMs === null || typeof atMs === "number") ||
    body === null
  )
    return null
  return { id, sessionId, createdAt, atMs, body }
}

/**
 * The list before reflections had dates: one set of answers per session,
 * `{ id: sessionId, answers }`. Each becomes an answers reflection dated
 * `staleAt`, since nothing says when it was given and it is from before this
 * version: it reads as stale.
 */
export function fromLegacy(
  rows: ReadonlyArray<unknown>,
  staleAt: string
): Array<AnswerSet> {
  return rows.flatMap((row) => {
    if (typeof row !== "object" || row === null) return []
    const sessionId: unknown = Reflect.get(row, "id")
    const answers = cleanAnswers(Reflect.get(row, "answers"))
    if (typeof sessionId !== "string" || Object.keys(answers).length === 0)
      return []
    return [
      {
        id: `legacy-${sessionId}`,
        sessionId,
        createdAt: staleAt,
        atMs: null,
        body: { kind: "answers", answers },
      },
    ]
  })
}
