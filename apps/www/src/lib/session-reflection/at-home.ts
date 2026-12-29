/**
 * The written reflections home holds that this phone's own list lacks
 * (HOME-STATE HS5, #4050): typed on another phone paired to the same home,
 * or past this phone's offline set. The home link hands them in
 * (`lib/home-link/reflections-copy`); nothing here asks home, and with
 * nothing handed in (every build but the Android app's) there are none.
 *
 * The one-tap answers come the same way (`withHomes`, NRB1 in
 * `lib/home-link/session-notes-copy`), but a session has one set of them, so
 * home's stands in the place of this phone's once home has had that.
 */
import { isRecord } from "@some-ui/core-utils"

import type { SessionMatch } from "@/lib/session-match"
import { withMatch } from "@/lib/session-match"

import type { Answers, AnswerSet, Reflection } from "./policy"
import { cleanAnswers, parseReflection } from "./policy"

/**
 * A session's set of answers as home is still to hear of it: as it was when
 * let go, or, with no `answers`, all taken back at `createdAt`.
 */
export type AnswersOwed = Omit<Reflection, "body"> & {
  readonly answers?: Answers
}

/** A session's set of answers as home holds it, and when home wrote it. */
export type AnswersAtHome = {
  readonly note: unknown
  readonly writtenAt: number
}

/** What the home link hands in: its copy of home's, and when to ask again. */
export type ReflectionsAtHome = {
  /** Home's, as last read: the same array until one moves. */
  readonly held: () => ReadonlyArray<unknown>
  /** The sets of one-tap answers home holds, as it last said: the same array until one moves. */
  readonly answers: () => ReadonlyArray<AnswersAtHome>
  /** Whether home has said it holds a set of this phone's as it is; one reading, for one look. */
  readonly heldAnswers: () => (set: AnswersOwed) => boolean
  readonly subscribe: (listener: () => void) => () => void
  /** Asks home now and as the app comes back to the front, until the returned stop. */
  readonly watch: () => () => void
  /**
   * Lets go of its copy of `ids`, and of each other one this phone's person
   * has let go; false if the device would not store that.
   */
  readonly sweep: (ids: ReadonlySet<string>) => boolean
  /** Whether a home may hold a set of one-tap answers from this phone (C2928). */
  readonly mayHoldAnswers: () => boolean
}

/**
 * `held`'s written reflections beside `kept`, this phone's own: one it holds
 * itself is its own, and one its person let go here (`letGo`) stays gone
 * here, though home keeps it.
 */
export function besideKept(
  held: ReadonlyArray<unknown>,
  kept: ReadonlyArray<Reflection>,
  letGo: ReadonlySet<string>
): ReadonlyArray<Reflection> {
  if (held.length === 0) return []
  const own = new Set(kept.map((r) => r.id))
  return held.flatMap((value) => {
    const reflection = parseReflection(value)
    return reflection?.body.kind === "text" &&
      !own.has(reflection.id) &&
      !letGo.has(reflection.id)
      ? [reflection]
      : []
  })
}

/** `value`, a set as its phone sent it (with no answers, once all were taken back); null when it isn't one. */
function homeSet(value: unknown): AnswerSet | null {
  if (!isRecord(value)) return null
  const { id, sessionId, createdAt, atMs, sessionCreatedAt, homeSessionIds } =
    value
  if (
    typeof id !== "string" ||
    typeof sessionId !== "string" ||
    typeof createdAt !== "string" ||
    Number.isNaN(Date.parse(createdAt))
  )
    return null
  const homes: ReadonlyArray<unknown> = Array.isArray(homeSessionIds)
    ? homeSessionIds
    : []
  const ids = homes.filter((each) => typeof each === "string")
  return {
    id,
    sessionId,
    createdAt,
    atMs: typeof atMs === "number" ? atMs : null,
    ...(typeof sessionCreatedAt === "string" ? { sessionCreatedAt } : {}),
    ...(ids.length === 0 ? {} : { homeSessionIds: ids }),
    body: { kind: "answers", answers: cleanAnswers(value.answers) },
  }
}

type SessionNamed = SessionMatch & Pick<Reflection, "sessionId">

/** A session's answers by each id it goes by, as home and this phone name it. */
export type SetsAtHome = {
  /** The set home holds, by each id its session goes by: the last it wrote, where it is under two. */
  readonly latest: ReadonlyMap<string, AnswerSet>
  /** Every id the session `sessionId` goes by, itself first. */
  readonly idsOf: (sessionId: string) => ReadonlyArray<string>
  /** What tells home that session, as every set of it says. */
  readonly matchOf: (sessionId: string) => SessionMatch
}

/** `held`, home's sets, and the names they and `own`, this phone's, give each session. */
export function setsAtHome(
  held: ReadonlyArray<AnswersAtHome>,
  own: ReadonlyArray<SessionNamed>
): SetsAtHome {
  const oldestFirst = [...held]
    .sort((a, b) => a.writtenAt - b.writtenAt)
    .map(({ note }) => homeSet(note))
    .filter((set) => set !== null)
  const named: ReadonlyArray<SessionNamed> = [...own, ...oldestFirst]
  const aliases = aliasesOf(named)
  const idsOf = (sessionId: string): ReadonlyArray<string> => [
    ...new Set([sessionId, ...(aliases.get(sessionId) ?? [])]),
  ]
  const latest = new Map<string, AnswerSet>()
  for (const set of oldestFirst)
    for (const sessionId of idsOf(set.sessionId))
      latest.set(sessionId, { ...set, sessionId })
  return {
    latest,
    idsOf,
    matchOf: (sessionId): SessionMatch => {
      const ids = new Set(idsOf(sessionId))
      return named
        .filter((set) => ids.has(set.sessionId))
        .reduce<SessionMatch>((match, set) => withMatch(match, set), {})
    },
  }
}

/** Every id each session goes by, itself among them, by each: two of `named` that share one are one session's. */
function aliasesOf(
  named: ReadonlyArray<SessionNamed>
): ReadonlyMap<string, ReadonlySet<string>> {
  const by = new Map<string, Set<string>>()
  for (const { sessionId, homeSessionIds = [] } of named) {
    const all = new Set(
      [sessionId, ...homeSessionIds].flatMap((id) => [
        id,
        ...(by.get(id) ?? []),
      ])
    )
    for (const id of all) by.set(id, all)
  }
  return by
}

/**
 * `kept`, each set of answers under its session's other ids too (`idsOf`),
 * beside the one it is kept by, so it shows whichever the session is opened
 * by; `kept` itself where none has another.
 */
export function underEachId(
  kept: ReadonlyArray<Reflection>,
  idsOf: SetsAtHome["idsOf"]
): ReadonlyArray<Reflection> {
  const taken = new Set(
    kept.flatMap((r) => (r.body.kind === "answers" ? [r.sessionId] : []))
  )
  const more = kept.flatMap((r) =>
    r.body.kind === "answers"
      ? idsOf(r.sessionId)
          .filter((id) => !taken.has(id))
          .map((sessionId) => ({ ...r, sessionId }))
      : []
  )
  return more.length === 0 ? kept : [...kept, ...more]
}

/** Which set, and which giving of it: a set keeps its id as it is changed. */
export const givingOf = ({
  id,
  createdAt,
}: Pick<Reflection, "id" | "createdAt">): string => `${id} ${createdAt}`

/**
 * `kept` with each session's answers as home has them, whichever phone gave
 * them, but for what this phone has still to send (`waits`), which is laid
 * over home's: none where home says all were taken back. One its person let
 * go here (`letGo`, by its giving) stays gone here until it is changed on the
 * other phone. `kept` itself where home's moves nothing.
 */
export function withHomes(
  kept: ReadonlyArray<Reflection>,
  home: ReadonlyMap<string, AnswerSet>,
  waits: ReadonlySet<string>,
  letGo: ReadonlySet<string>
): ReadonlyArray<Reflection> {
  const under = (
    r: Pick<Reflection, "id" | "createdAt" | "sessionId">
  ): string => `${givingOf(r)} ${r.sessionId}`
  const own = new Set(
    kept.flatMap((r) => (r.body.kind === "answers" ? [under(r)] : []))
  )
  const theirs = [...home.values()].filter(
    (set) =>
      !waits.has(set.sessionId) &&
      !own.has(under(set)) &&
      !letGo.has(givingOf(set))
  )
  if (theirs.length === 0) return kept
  const passed = new Set(theirs.map(({ sessionId }) => sessionId))
  return [
    ...kept.filter(
      ({ body, sessionId }) => body.kind !== "answers" || !passed.has(sessionId)
    ),
    ...theirs.filter(({ body }) => Object.keys(body.answers).length > 0),
  ]
}
