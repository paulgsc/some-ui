/**
 * Session reflections on this device: `./policy`'s rules over `localStorage`.
 * Every build keeps the typed lines and one-tap answers; only the phone
 * records voice, whose audio its own module keeps beside this list under each
 * reflection's id (`lib/reflection-voice`).
 *
 * On a paired phone what a screen reads is `read`: this phone's own and the
 * written ones home holds beside them (`./at-home`, HS5), so one typed on
 * another phone is read here too. What goes home, what may leave the phone
 * and what is counted as kept are `kept`'s, this phone's own, alone.
 *
 * Nothing here sends (LA23 and LA24, docs/learner-data-authority.md). A
 * written reflection goes home through the drain (`lib/home-link/reflections`),
 * which tells this store what home holds (`trimOffline`); a spoken one goes as
 * its voice note (LA13), and the one-tap answers with what is noted around
 * their session (`lib/home-link/session-notes`), to home and no further (LA24).
 * The import guard for the ways past home is `oxlint.config.ts`.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import {
  jsonOf,
  localStorageOrNull,
  openRecord,
  quarantine,
  removeRecord,
  writeKept,
} from "@some-ui/core-utils"
import { reportNotKept } from "@some-ui/intent-kit"

import type { UnreadRows } from "@/lib/bounded-list"
import { boundedList } from "@/lib/bounded-list"
import type { SessionMatch } from "@/lib/session-match"
import { withMatch } from "@/lib/session-match"

import type { AnswersOwed, ReflectionsAtHome, SetsAtHome } from "./at-home"
import {
  besideKept,
  givingOf,
  setsAtHome,
  underEachId,
  withHomes,
} from "./at-home"
import type { Answers, AnswerSet, Reflection } from "./policy"
import {
  admit,
  answersOf,
  asOneSet,
  beyondOffline,
  doubledSets,
  fromLegacy,
  olderAnswers,
  parseReflection,
  saysOtherwise,
  setsOf,
  STALE_AFTER_MS,
  unanswered,
  withAnswers,
} from "./policy"

export {
  answersOf,
  beyondOffline,
  bySession,
  describeAge,
  inOrder,
  inView,
  OFFLINE_SET_WORDS,
  QUESTIONS,
  REFLECTION_LIMIT,
  REFLECTION_TEXT_MAX,
  staleCount,
} from "./policy"
export type { ReflectionsAtHome } from "./at-home"
export type { Answers, Reflection } from "./policy"

/** Where the list is kept: the phone's keeps each one's sound beside it. */
export const REFLECTIONS_KEY = "some-ui:reflections"
/** Before reflections had dates; read once, moved over, then removed. */
const LEGACY_KEY = "some-ui:session-reflections"
const SHARED_KEY = "some-ui:reflections-shared"
/** The written ones let go on this phone, which home may still hold: never their text. */
const LET_GO_KEY = "some-ui:reflections-let-go"
/**
 * The sets of answers no longer kept here that home is still to hear of as
 * they last were: taken back whole, or let go. Not in the list: they aren't
 * shown, and a build before this one couldn't read a set with no answers, and
 * would move the whole list aside for it.
 */
const OWED_KEY = "some-ui:answers-owed"
/** The sets of answers let go on this phone, which home still holds as they stood: never the answers. */
const ANSWERS_LET_GO_KEY = "some-ui:answers-let-go"
/** Shared marks are only a note on a card, so old ones may fall off. */
export const SHARED_LIMIT = 50
/**
 * How many written ones let go this phone remembers, by when each was said:
 * as many as home gives at a read, its newest by the same day and time
 * (paulgsc/server `REFLECTIONS_LISTED`, `crates/db/reflection`). One past them
 * has this many said since, so home's answer has no place left for it where
 * home holds those (RHW1's Tolerance), and this phone's copy lets go of it as
 * it is let go, remembered or not. Move the two together.
 */
export const LET_GO_KEPT = 1000

/**
 * How many sets of answers let go this phone remembers, by when each was
 * given: far more than its copy of home's has room for (`COPIES.sessionNotes`
 * in `lib/home-link/copy-keys`), so one forgotten is one the copy lacks.
 */
const ANSWERS_LET_GO_KEPT = 1000

type LetGo = { id: string; createdAt: string }

export type { AnswersOwed } from "./at-home"

type SharedMark = { sessionId: string; sharedAt: string }

export type ReflectionsSnapshot = {
  /** This phone's own. */
  kept: ReadonlyArray<Reflection>
  /**
   * Every one there is to read here: this phone's own, but a session's answers
   * as home has them, then home's written ones beside them.
   */
  read: ReadonlyArray<Reflection>
  shared: ReadonlyArray<SharedMark>
  /** The ids of the written ones let go here, which home may still hold. */
  letGo: ReadonlySet<string>
}

/** What keeping one came to. `failed`: the device would not store it. */
export type KeepResult = "kept" | "failed"

export const isReflection = (value: unknown): value is Reflection =>
  parseReflection(value) !== null

/** The kept reflections, newest first; each write says whether it stored. */
type ReflectionList = {
  readonly read: () => Array<Reflection>
  /** Puts one first, in place of the one with its id. */
  readonly put: (reflection: Reflection) => boolean
  /**
   * `freed` is called once they are gone, before anything else is written in
   * the room they leave.
   */
  readonly remove: (ids: ReadonlyArray<string>, freed?: () => void) => boolean
  readonly update: (change: (reflection: Reflection) => Reflection) => boolean
}

/**
 * How one this build can't read comes back once one can (UR1, #4421): never
 * one let go on this phone, which home's copy of it may have been. Of a copy
 * whose build noted nothing, a written one: at worst one let go before a phone
 * remembered those, which shows once more, as home's copy of one does (C2877,
 * C3020). Never a set of quick answers, whose answers taken back it would give
 * again. A spoken one is found by its sound (KS1).
 */
export const unreadReflections: UnreadRows<Reflection> = {
  at: ({ createdAt }) => Date.parse(createdAt),
  fromCopy: ({ body }) => body.kind === "text",
  gone: () => {
    const ids = new Set(letGoOnes.read().map(({ id }) => id))
    const sets = new Set(answersLetGo.read().map(givingOf))
    return (one) =>
      ids.has(one.id) ||
      (one.body.kind === "answers" && sets.has(givingOf(one)))
  },
}

// No limit of its own: the offline set is `./policy`'s, so the list never
// drops one home does not hold (`boundedList` slices silently past a limit).
const typed = boundedList(
  REFLECTIONS_KEY,
  Number.POSITIVE_INFINITY,
  isReflection,
  undefined,
  unreadReflections
)

/** This list alone, until the phone gives the one with sound (`over`). */
let list: ReflectionList = {
  read: typed.read,
  put: (reflection) =>
    typed.put(reflection, ({ id }) => id === reflection.id) !== "unwritable",
  remove: (ids, freed) => {
    const removed = typed.remove(({ id }) => ids.includes(id))
    if (removed) freed?.()
    return removed
  },
  update: typed.update,
}

const marks = boundedList(
  SHARED_KEY,
  SHARED_LIMIT,
  (value): value is SharedMark =>
    typeof value === "object" &&
    value !== null &&
    typeof Reflect.get(value, "sessionId") === "string" &&
    typeof Reflect.get(value, "sharedAt") === "string"
)

const isLetGo = (value: unknown): value is LetGo =>
  typeof value === "object" &&
  value !== null &&
  typeof Reflect.get(value, "id") === "string" &&
  typeof Reflect.get(value, "createdAt") === "string"

/** As home lists the written ones, so the first to go is the first home leaves out. */
const newestSaid = (a: LetGo, b: LetGo): number =>
  b.createdAt.localeCompare(a.createdAt) || (a.id < b.id ? -1 : 1)

const letGoOnes = boundedList(LET_GO_KEY, LET_GO_KEPT, isLetGo, newestSaid)
const answersLetGo = boundedList(
  ANSWERS_LET_GO_KEY,
  ANSWERS_LET_GO_KEPT,
  isLetGo,
  newestSaid
)

const owed = boundedList(
  OWED_KEY,
  Number.POSITIVE_INFINITY,
  (value): value is AnswersOwed =>
    typeof value === "object" &&
    value !== null &&
    ["id", "sessionId", "createdAt"].every(
      (key) => typeof Reflect.get(value, key) === "string"
    ),
  undefined,
  {
    id: ({ sessionId }) => sessionId,
    at: ({ createdAt }) => Date.parse(createdAt),
    // One home has heard since, that build may have read.
    fromCopy: () => false,
  }
)

/**
 * Forgets what home was still to hear of these sessions' answers: it has, or
 * a set given since says it.
 */
function forgetOwed(sessionIds: ReadonlySet<string>): void {
  if (owed.read().some(({ sessionId }) => sessionIds.has(sessionId)))
    owed.remove(({ sessionId }) => sessionIds.has(sessionId))
}

/** Followed by 1, 2 …: what of the old list could not be read, or could not move over. */
const LEGACY_PREFIX = `${LEGACY_KEY}:unreadable:`

const readRows = (raw: string): Array<unknown> | null => {
  const rows = jsonOf(raw)
  return Array.isArray(rows) ? rows : null
}

/** The rows of the list before dates; null when there is none, or it can't be read. */
function oldRows(storage: KeyedStorage): ReadonlyArray<unknown> | null {
  const opened = openRecord(storage, LEGACY_KEY, readRows, LEGACY_PREFIX)
  if (opened.kind === "unreadable" || opened.kind === "empty") return null
  // Not a list at all: copied aside whole, nothing to move.
  return opened.kind === "kept" ? opened.value : []
}

/** Leaves only `rows` in the list before dates: no more than it has, so they fit. */
const leaveOld = (
  storage: KeyedStorage,
  rows: ReadonlyArray<unknown>
): boolean =>
  rows.length === 0
    ? removeRecord(storage, LEGACY_KEY)
    : writeKept(storage, LEGACY_KEY, rows, (raw) => {
        const value = readRows(raw)
        return value === null ? null : { value, whole: true }
      })

/**
 * Moves the list before dates over. An answer whose session was answered again
 * joins that set. What is stored, or answered since, leaves the old list in
 * the same look, whatever else can't move yet: so what waits there never says
 * other than the session's set, and none is written over one changed since.
 */
function moveOld(now: number): void {
  const storage = localStorageOrNull()
  if (storage === null) return
  const rows = oldRows(storage)
  if (rows === null) return
  const staleAt = new Date(now - STALE_AFTER_MS).toISOString()
  // Oldest first, so the list (newest first) keeps their order.
  const waiting: Array<unknown> = []
  const odd: Array<unknown> = []
  for (const row of [...rows].reverse()) {
    const set = fromLegacy([row], staleAt).at(0)
    if (set === undefined) {
      odd.unshift(row)
      continue
    }
    // Answered again before this moved: that is the later, whatever its date.
    const sets = setsOf(list.read(), set.sessionId)
    const own = sets.at(0)
    const more = sets.reduce<AnswerSet | null>(unanswered, set)
    if (more === null) continue
    if (!list.put(own === undefined ? more : asOneSet(own, [more])))
      waiting.unshift({ id: set.sessionId, answers: more.body.answers })
  }
  const left = [...waiting, ...odd]
  const isLess = JSON.stringify(left) !== JSON.stringify(rows)
  if (left.length > 0 && isLess && !leaveOld(storage, left)) return
  if (waiting.length > 0) return
  // A row it could not move over goes nowhere: they are copied aside first.
  if (
    odd.length > 0 &&
    !quarantine(storage, JSON.stringify(odd), LEGACY_PREFIX)
  )
    return
  // Unremoved, it is read again next time.
  leaveOld(storage, [])
}

/** The session whose answers `row` of the list before dates is. */
const oldSession = (row: unknown): string | undefined =>
  fromLegacy([row], "").at(0)?.sessionId

/**
 * Drops what the list before dates still has of these sessions, whose answers
 * their person let go.
 */
function dropOld(sessionIds: ReadonlySet<string>): void {
  const storage = localStorageOrNull()
  const rows = storage === null ? null : oldRows(storage)
  if (storage === null || rows === null) return
  const left = rows.filter((row) => !sessionIds.has(oldSession(row) ?? ""))
  if (left.length < rows.length) leaveOld(storage, left)
}

/** Followed by 1, 2 …: a set that said otherwise than the one it was joined with. */
const JOINED_PREFIX = `${REFLECTIONS_KEY}:joined:`

/** Copies `set` aside, as it is, once; false where the phone has no room. */
function copiedAside(set: Reflection): boolean {
  const storage = localStorageOrNull()
  return (
    storage !== null && quarantine(storage, JSON.stringify(set), JOINED_PREFIX)
  )
}

/**
 * Makes one of a session's sets of answers where it has more (`doubledSets`).
 * One that says otherwise of a question is copied aside first: by their dates
 * alone it could be the later. With no room for the copy, the sets stay as
 * they are. With none to join them they stay too, the one given last the
 * session's and alone going home, none of them leaving, and the others keep
 * only what no later one answers.
 */
function joinSets(): void {
  for (const { last, others } of doubledSets(list.read())) {
    const later = (n: number): ReadonlyArray<AnswerSet> => [
      last,
      ...others.slice(0, n),
    ]
    const odd = others.filter((other, n) =>
      later(n).some((set) => saysOtherwise(other, set))
    )
    if (!odd.every(copiedAside)) continue
    if (list.put(asOneSet(last, others))) {
      list.remove(others.map(({ id }) => id))
      continue
    }
    for (const [n, other] of others.entries()) {
      const more = later(n).reduce(unanswered, other)
      if (more === null) list.remove([other.id])
      else if (more !== other) list.put(more)
    }
  }
}

/**
 * Leaves one set of answers a session, and moves what waits in the list
 * before dates over. Each answer (`reflections.answer`) does this first.
 *
 * OSA1 (promise, Change-Kind: defect, #4281):
 * - Claim: a session has one set of answers, and an answer from the list
 *   before dates never takes the place of one given, changed or taken back
 *   since: it adds only what that set doesn't answer, and none is lost. Of
 *   two sets an earlier build left, one that says otherwise is copied aside.
 * - Family: when that list moves (before or after the session is answered
 *   again) × how far (whole, cut short by a full phone or a kill between any
 *   two writes, a row that can't move) × what is done between two tries (given,
 *   changed, taken back, let go) × two sets an earlier build left × which list
 *   keeps them (the plain one, the phone's). While a session's old answers
 *   wait, its set doesn't leave for home's sake.
 * - Proof: `__tests__/one-set.test.ts` generates them, and `store.test.ts`,
 *   "one set of answers a session", has each case found by itself.
 * - Tolerance: two sets an earlier build left are told apart by their dates
 *   alone (`doubledSets`); while a full phone can't join them both stay, the
 *   later one the session's, and where it can't copy aside one that says
 *   otherwise of a question, that answer can't be taken back until it can. An old answer that waits for room shows once it
 *   has moved, which may be after the last of the others is taken back; letting
 *   the set go drops it too, unless the app closed in the instant between the
 *   two. A phone put back from a backup taken before the move has the old
 *   answers again.
 */
function settle(): void {
  joinSets()
  moveOld(Date.now())
}

/** `r` with its audio marked gone, and deleted at `deletedAt` when given. */
function markedOnHome(r: Reflection, deletedAt?: string): Reflection {
  const { body } = r
  if (body.kind !== "voice") return r
  const deletes = deletedAt !== undefined && body.deletedAt === undefined
  return body.onHome === true && !deletes
    ? r
    : {
        ...r,
        body: { ...body, onHome: true, ...(deletes ? { deletedAt } : {}) },
      }
}

/** What the audio's own shelf says of a row that the list doesn't (AUL1). */
type LeftSaid = { readonly deletedAt?: number } | "here" | undefined

/** `r` heard from this phone: its audio is still here, though marked gone. */
function stillHere(r: Reflection): Reflection {
  if (r.body.kind !== "voice") return r
  const { onHome: _marked, ...body } = r.body
  return { ...r, body }
}

/** `readingLeft`'s, once the voice reflections hand it in. */
let leftOf: (id: string) => LeftSaid = () => undefined

let snapshot: ReflectionsSnapshot | null = null
const listeners = new Set<() => void>()
let atHome: ReflectionsAtHome | null = null
let stopAtHome: (() => void) | null = null
/** Each open screen's ask of home, and its stop once home is handed in. */
const watches = new Map<symbol, (() => void) | null>()

/** Hears home's copy move, while anyone listens and one is handed in. */
function followHome(): void {
  stopAtHome?.()
  stopAtHome = null
  const home = atHome
  if (home === null || listeners.size === 0) return
  // The copy also tells of each change to the link, which moves nothing here.
  let held = home.held()
  let answers = home.answers()
  stopAtHome = home.subscribe(() => {
    if (home.held() === held && home.answers() === answers) return
    held = home.held()
    answers = home.answers()
    changed()
  })
}

/** What home holds of each session's answers, and the ids each goes by. */
const homeSetsNow = (own: ReturnType<typeof ownSets>): SetsAtHome =>
  setsAtHome(atHome?.answers() ?? [], [...own.given, ...own.owed])

/** This phone's word on each session's answers: the set given, or, with none, that they were taken back or let go. */
function ownSets(kept: ReadonlyArray<Reflection>): {
  readonly given: ReadonlyArray<Reflection>
  readonly owed: ReadonlyArray<AnswersOwed>
} {
  const given = kept.filter(
    ({ id, sessionId, body }) =>
      body.kind === "answers" && answersOf(kept, sessionId)?.id === id
  )
  const has = new Set(given.map(({ sessionId }) => sessionId))
  return {
    given,
    owed: owed.read().filter(({ sessionId }) => !has.has(sessionId)),
  }
}

/** `kept` with each session's answers as home has them, what waits here over them (`withHomes`). */
function asAtHome(kept: ReadonlyArray<Reflection>): ReadonlyArray<Reflection> {
  const own = ownSets(kept)
  const { latest, idsOf } = homeSetsNow(own)
  const shown = underEachId(kept, idsOf)
  if (atHome === null || latest.size === 0) return shown
  const isHeld = atHome.heldAnswers()
  const waiting = [...own.given, ...own.owed].filter((set) => !isHeld(set))
  return withHomes(
    shown,
    latest,
    new Set(waiting.flatMap(({ sessionId }) => idsOf(sessionId))),
    new Set(answersLetGo.read().map(givingOf))
  )
}

/**
 * The session `session` as this phone keeps its answers, or their being taken
 * back: by which id, where it goes by more than one, and what tells home it.
 */
function keptAs(
  kept: ReadonlyArray<Reflection>,
  session: string
): { readonly sessionId: string; readonly match: SessionMatch } {
  const own = ownSets(kept)
  const { idsOf, matchOf } = homeSetsNow(own)
  const here = new Set(
    [...own.given, ...own.owed].map(({ sessionId }) => sessionId)
  )
  return {
    sessionId: idsOf(session).find((id) => here.has(id)) ?? session,
    match: matchOf(session),
  }
}

function changed(): void {
  snapshot = null
  for (const listener of listeners) listener()
}

function onStorage(event: StorageEvent): void {
  if (
    event.key === null ||
    event.key === REFLECTIONS_KEY ||
    event.key === SHARED_KEY ||
    event.key === OWED_KEY ||
    event.key === LET_GO_KEY ||
    event.key === ANSWERS_LET_GO_KEY
  )
    changed()
}

/** Writes `id` as `next` has it (kept, or gone); `failed` if refused. */
function put(next: ReadonlyArray<Reflection>, id: string): KeepResult {
  const incoming = next.find((r) => r.id === id)
  const written = incoming ? list.put(incoming) : list.remove([id])
  changed()
  return written ? "kept" : "failed"
}

/**
 * Removes `set`, all its answers taken back at `at`, with that noted for home,
 * its session named by `match` too where that fits: before the set goes, where
 * there is room, so an app closed between the two has the set still, or else in
 * the room it leaves, before anything the list lacks takes that. Neither, and
 * the set, if this phone's own, is put back as it was, unless the phone is full,
 * can't read the notes there, and gave that room to a spoken one.
 */
function takeBack(
  set: Reflection,
  match: SessionMatch,
  at: string
): KeepResult {
  const { body: _answers, ...bare } = set
  const note = (said: AnswersOwed): boolean =>
    owed.put(
      { ...said, createdAt: at },
      (other) => other.sessionId === set.sessionId
    ) !== "unwritable"
  const isOwn = list.read().some(({ id }) => id === set.id)
  const named = withMatch(bare, match)
  let isNoted = note(named)
  const isGone = list.remove([set.id], () => {
    // As the set was named, it takes no more room than the set did.
    isNoted ||= note(named) || note(bare)
  })
  if (!isGone) forgetOwed(new Set([set.sessionId]))
  // Another phone's, read from home, was never in the list (NRB1).
  else if (!isNoted && isOwn) list.put(set)
  changed()
  return isGone && isNoted ? "kept" : "failed"
}

/**
 * Notes `set`, about to be let go, for home to hear as it stands: home may
 * hold an earlier one, with an answer changed or taken back since. Says
 * whether the phone could; on one with no home there is nothing to note.
 */
function noteLetGo({ body, ...said }: AnswerSet): boolean {
  if (!reflections.homeKeepsAnswers()) return true
  return (
    owed.put(
      { ...said, answers: body.answers },
      ({ sessionId }) => sessionId === said.sessionId
    ) !== "unwritable"
  )
}

export const reflections = {
  /**
   * Keeps the reflections in `make`'s list from now on, over the same
   * `REFLECTIONS_KEY`: the phone's, whose spoken ones are read from beside
   * their sound too (`lib/reflection-voice`). `make` is given what to call
   * when the list changes other than through this store.
   */
  over(make: (changed: () => void) => ReflectionList): void {
    list = make(changed)
    changed()
  },

  subscribe(listener: () => void): () => void {
    if (listeners.size === 0) window.addEventListener("storage", onStorage)
    listeners.add(listener)
    if (listeners.size === 1) followHome()
    return (): void => {
      listeners.delete(listener)
      if (listeners.size === 0) {
        followHome()
        window.removeEventListener("storage", onStorage)
        // Unwatched, another tab's write would go unseen: read afresh.
        snapshot = null
      }
    }
  },

  getSnapshot(): ReflectionsSnapshot {
    if (snapshot === null) {
      settle()
      const kept = list.read().map((r) => {
        const left = leftOf(r.id)
        if (left === "here") return stillHere(r)
        return left === undefined
          ? r
          : markedOnHome(
              r,
              left.deletedAt === undefined
                ? undefined
                : new Date(left.deletedAt).toISOString()
            )
      })
      const gone = new Set(letGoOnes.read().map(({ id }) => id))
      const home = besideKept(atHome?.held() ?? [], kept, gone)
      const here = asAtHome(kept)
      snapshot = {
        kept,
        read: home.length === 0 ? here : [...here, ...home],
        shared: marks.read(),
        letGo: gone,
      }
    }
    return snapshot
  },

  /** Keeps a written one; never refuses for room. A spoken one is `lib/reflection-voice`'s. */
  keep(reflection: Reflection): KeepResult {
    return put(admit(list.read(), reflection), reflection.id)
  },

  /**
   * Answers one question of a session's, or takes that answer back; the last
   * taken back lets the set go, and is kept apart until home hears it
   * (`answerSets`). Only it changes: the others stay as they are now, on
   * this phone or as home last had them from another (NRB1), whatever the
   * screen shows. Settled once, before they are read:
   * what a second look moved over would be written over.
   */
  answer(
    session: string,
    key: keyof Answers,
    answer: string | null,
    atMs: number | null,
    now: Date = new Date()
  ): KeepResult {
    settle()
    const kept = list.read()
    const { sessionId, match } = keptAs(kept, session)
    const was = setsOf(kept, sessionId).at(0)
    const last = setsOf(asAtHome(kept), sessionId).at(0)
    const id = was?.id ?? last?.id ?? crypto.randomUUID()
    const createdAt = now.toISOString()
    const { [key]: _was, ...others } = last?.body.answers ?? {}
    // An earlier build's other set says otherwise, with no room to copy that
    // aside: taken back here, that answer would show in this one's place.
    const [, ...left] = setsOf(kept, sessionId)
    if (answer === null && left.some(({ body }) => key in body.answers))
      return "failed"
    const answers = answer === null ? others : { ...others, [key]: answer }
    const { sessionCreatedAt, homeSessionIds } = match
    const next = withAnswers(kept, sessionId, answers, {
      ...(sessionCreatedAt === undefined ? {} : { sessionCreatedAt }),
      ...(homeSessionIds === undefined ? {} : { homeSessionIds }),
      id,
      createdAt,
      atMs,
    })
    const has = next.some((r) => r.id === id)
    const set = was ?? last
    // Named as the session is, not as the set that showed: that may be
    // another phone's, which names none.
    if (set !== undefined && !has) return takeBack(set, match, createdAt)
    const result = put(next, id)
    // None given, none taken back: home may still have the last to hear of.
    if (has && result === "kept") forgetOwed(new Set([sessionId]))
    return result
  },

  /**
   * Every session's answers for home to hear: the sets given, and those taken
   * back or let go since, but of a session with a set now.
   */
  answerSets(): {
    readonly given: ReadonlyArray<Reflection>
    readonly owed: ReadonlyArray<AnswersOwed>
  } {
    // A look a send makes: a screen showing them hears, once what looked is
    // done, which may be a screen drawing its counts.
    const sets = (): string =>
      JSON.stringify(list.read().filter(({ body }) => body.kind === "answers"))
    const was = sets()
    settle()
    if (sets() !== was) {
      snapshot = null
      queueMicrotask(changed)
    }
    return ownSets(list.read())
  },

  /**
   * Names the session of each set of answers by what `matchOf` knows of it,
   * and drops a note that answers were taken back whose session has a set: an
   * app closed as they were given again left it, or a build that doesn't know it.
   */
  nameAnswers(matchOf: (sessionId: string) => SessionMatch): void {
    const named = <T extends AnswersOwed>(set: T): T =>
      withMatch(set, matchOf(set.sessionId))
    const { given, owed: back } = reflections.answerSets()
    forgetOwed(new Set(given.map(({ sessionId }) => sessionId)))
    const isGivenSame = given.every((set) => named(set) === set)
    const isBackSame = back.every((set) => named(set) === set)
    // Refused, being full: they stay as they are, a later call tries again, and
    // nobody is told, since a listener that names them would never end.
    const isGivenNamed =
      !isGivenSame &&
      list.update((r) => (r.body.kind === "answers" ? named(r) : r))
    const isBackNamed = !isBackSame && owed.update(named)
    if (isGivenNamed || isBackNamed) changed()
  },

  /**
   * The answers that may leave once home says it holds them: the sets past
   * the offline set whose session left this phone, and those taken back or
   * let go.
   */
  answersToLeave(onPhone: (sessionId: string) => boolean): {
    readonly given: ReadonlyArray<Reflection>
    readonly owed: ReadonlyArray<AnswersOwed>
  } {
    const { owed: back } = reflections.answerSets()
    // One whose old answers still wait stays, for them to join.
    const storage = localStorageOrNull()
    const waiting = new Set(
      (storage === null ? null : oldRows(storage))?.map(oldSession)
    )
    return {
      given: olderAnswers(list.read(), onPhone).filter(
        ({ sessionId }) => !waiting.has(sessionId)
      ),
      owed: back,
    }
  },

  /**
   * Whether another set stands on home, as last read, in the place of one of
   * this phone's; one reading, for one look.
   */
  passedAtHome(): (
    set: Pick<Reflection, "id" | "sessionId" | "createdAt">
  ) => boolean {
    const { latest } = homeSetsNow(ownSets(list.read()))
    return (set) => {
      const theirs = latest.get(set.sessionId)
      return theirs !== undefined && givingOf(theirs) !== givingOf(set)
    }
  },

  /** Lets go of those of `answersToLeave` that `held` says home holds as they are now. */
  letGoAnswers(
    held: {
      readonly given: (set: Reflection) => boolean
      readonly owed: (set: AnswersOwed) => boolean
    },
    onPhone: (sessionId: string) => boolean
  ): void {
    const { given, owed: back } = reflections.answersToLeave(onPhone)
    const gone = given.filter(held.given)
    const heard = back.filter(held.owed)
    if (gone.length + heard.length === 0) return
    // A note left beside a set that goes would tell home it was taken back.
    forgetOwed(new Set([...gone, ...heard].map(({ sessionId }) => sessionId)))
    if (gone.length > 0) list.remove(gone.map(({ id }) => id))
    changed()
  },

  /**
   * Marks a spoken reflection out of its session's view, kept: recorded
   * again by a Redo (D2), or set aside (D3) at `at` (ISO 8601; now unless a
   * test gives its own), which a later call never moves. False if the
   * device would not store that.
   */
  standAside(
    id: string,
    standing: "earlier" | "set-aside",
    at = new Date().toISOString()
  ): boolean {
    const written = list.update((r) => {
      if (r.id !== id || r.body.kind !== "voice") return r
      if (r.body.standing === "set-aside") return r
      return standing === "set-aside"
        ? { ...r, body: { ...r.body, standing, setAsideAt: at } }
        : { ...r, body: { ...r.body, standing } }
    })
    changed()
    return written
  },

  /**
   * Marks each spoken reflection `ids` names as one whose audio may leave
   * this phone, home holding it (LG1), or, with `deletedAt` (ISO 8601), home
   * having deleted it for good then (LA19, HEARD4). Its audio is its
   * module's to remove once this is stored. One marked already keeps its
   * first time. False if the device would not store that.
   */
  markOnHome(ids: ReadonlyArray<string>, deletedAt?: string): boolean {
    const named = new Set(ids)
    const written = list.update((r) =>
      named.has(r.id) ? markedOnHome(r, deletedAt) : r
    )
    changed()
    return written
  },

  /**
   * What the list couldn't be written with yet: `left` says of a spoken
   * reflection whose audio left whether home deleted it, and when; undefined
   * for any other (`lib/audio-leaves`, AUL1).
   */
  readingLeft(next: (id: string) => LeftSaid): void {
    leftOf = next
    changed()
  },

  /** What `readingLeft` reads has changed. */
  leftMoved: changed,

  /**
   * Removes these from this phone; false if the device would not store
   * that, or store that one of them is let go. A voice note's audio is
   * its module's to remove. Home keeps a written one it holds, so its id is
   * remembered here, and home's copy on this phone lets go of it too: no
   * read brings it back, but one past `LET_GO_KEPT` that home still lists. A
   * set of answers home may hold is noted for it as it stands (`noteLetGo`):
   * before it goes, where there is room, or else in the room it leaves. One
   * shown from home stays gone here until it is changed on the other phone.
   */
  letGo(ids: ReadonlyArray<string>): boolean {
    const { read } = reflections.getSnapshot()
    const before = list.read()
    const named = new Set(ids)
    const isSet = (r: Reflection): boolean => r.body.kind === "answers"
    // A session's answers go as they are shown, by whichever id: where they are
    // home's, given on another phone, home has them as they stood.
    const sessions = new Set(
      [...before, ...read]
        .filter((r) => isSet(r) && named.has(r.id))
        .map((r) => r.sessionId)
    )
    const theirs = read.filter(
      (r) =>
        isSet(r) &&
        sessions.has(r.sessionId) &&
        !before.some((own) => givingOf(own) === givingOf(r))
    )
    const passed = new Set(theirs.map(({ sessionId }) => sessionId))
    const gone = new Set([
      ...ids,
      ...before
        .filter((r) => isSet(r) && passed.has(r.sessionId))
        .map(({ id }) => id),
    ])
    const own = before.filter((r) => isSet(r) && gone.has(r.id))
    const answered = new Set(
      own.map((r) => r.sessionId).filter((id) => !passed.has(id))
    )
    forgetOwed(answered)
    // Two of a session a full phone couldn't join yet are noted as one.
    let unnoted = [...answered]
      .map((id) => setsOf(before, id).filter((set) => gone.has(set.id)))
      .filter(([last, ...others]) => !noteLetGo(asOneSet(last, others)))
    const said = new Map(read.map((r) => [r.id, r.createdAt]))
    const spoken = new Set(
      [...list.read(), ...theirs].flatMap((r) =>
        r.body.kind === "text" ? [] : [r.id]
      )
    )
    // Written once they are removed, which frees the room their ids take; one
    // of home's frees none, so a full phone can refuse it.
    const refused: Array<string> = []
    const removed = list.remove([...gone], () => {
      for (const id of gone) {
        if (spoken.has(id)) continue
        // One that left the list while it was asked about: as new.
        const createdAt = said.get(id) ?? new Date().toISOString()
        const put = letGoOnes.put({ id, createdAt }, (other) => other.id === id)
        if (put === "unwritable") refused.push(id)
      }
      unnoted = unnoted.filter(
        ([last, ...others]) => !noteLetGo(asOneSet(last, others))
      )
      // Home's copy of one would show here once home has it. Last, since a
      // full phone does without for its own: home's then shows again (NRB1).
      const remember = ({ id, createdAt }: Reflection): boolean =>
        answersLetGo.put(
          { id, createdAt },
          (other) => givingOf(other) === givingOf({ id, createdAt })
        ) !== "unwritable"
      if (reflections.homeKeepsAnswers()) for (const set of own) remember(set)
      for (const set of theirs) if (!remember(set)) refused.push(set.id)
    })
    if (!removed) forgetOwed(answered)
    else if (answered.size > 0) {
      // Not noted, it stays, for its let go to be tried again.
      const stay = unnoted.flat()
      for (const set of [...stay].reverse()) list.put(set)
      refused.push(...stay.map(({ id }) => id))
      const kept = new Set(stay.map(({ sessionId }) => sessionId))
      dropOld(new Set([...answered].filter((id) => !kept.has(id))))
    }
    const remembered = removed && refused.length === 0
    snapshot = null
    // One of home's not remembered stays listed, for its let go to be tried again.
    const swept = !remembered || (atHome?.sweep(gone) ?? true)
    changed()
    // Unswept, one remembered is let go all the same, and leaves at a read.
    const { letGo } = reflections.getSnapshot()
    return (
      remembered &&
      (swept || [...gone].every((id) => spoken.has(id) || letGo.has(id)))
    )
  },

  /** Whether home keeps quick answers let go on this phone, as they stood (C3013). */
  homeKeepsAnswers: (): boolean => atHome?.mayHoldAnswers() === true,

  /** Whether its person let the written reflection `id` go on this phone. */
  wasLetGo: (id: string): boolean => reflections.getSnapshot().letGo.has(id),

  /** The home link hands in what home holds (HS5; the Android app alone). */
  fromHome(port: ReflectionsAtHome): void {
    atHome = port
    followHome()
    for (const [watch, stop] of watches) {
      stop?.()
      watches.set(watch, port.watch())
    }
    changed()
  },

  /**
   * Asks home for its written reflections while a screen that reads them is
   * open, until the returned stop; from when it is handed in, if later.
   */
  watchHome(): () => void {
    const watch = Symbol("a screen reading reflections")
    watches.set(watch, atHome?.watch() ?? null)
    return (): void => {
      watches.get(watch)?.()
      watches.delete(watch)
    }
  },

  /**
   * Lets go of the reflections past the offline set that `held` names,
   * which home holds as they are (LA23; the drain alone calls it, with the
   * written reflections home answered for in that very run, LOA1).
   */
  trimOffline(held: ReadonlySet<string>): void {
    const gone = beyondOffline(list.read(), held)
    if (gone.length === 0) return
    list.remove(gone)
    changed()
  },

  /**
   * These sessions' reflections went out in the whole export's share. Given
   * newest first, as the list is, and marked from the oldest, so past
   * `SHARED_LIMIT` it is the oldest marks that go.
   *
   * SHM1 (promise): once a share is marked, the marks kept are the newest
   * `SHARED_LIMIT` of its sessions and, past those, the latest shared before.
   * - Family: how many sessions one share has (under the limit, at it, past
   *   it) × how many were marked before × whether some of them are again.
   * - Proof: `__tests__/store.test.ts`, "SHM1"; that a share's sessions come
   *   newest first, `lib/agent-export/index.test.ts`.
   * - Tolerance: a storage that fills part way marks the oldest alone, and
   *   says some weren't kept.
   */
  markShared(sessionIds: ReadonlyArray<string>, at: Date = new Date()): void {
    const refused = [...new Set(sessionIds)]
      .reverse()
      .filter(
        (sessionId) =>
          marks.put(
            { sessionId, sharedAt: at.toISOString() },
            (m) => m.sessionId === sessionId
          ) === "unwritable"
      )
    if (refused.length > 0) reportNotKept("shared")
    changed()
  },
}
