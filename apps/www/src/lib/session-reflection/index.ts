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
 * its voice note (LA13), and the one-tap answers stay here (LA24). The import
 * guard for the ways past home is `oxlint.config.ts`.
 */
import {
  jsonOf,
  localStorageOrNull,
  openRecord,
  quarantine,
  removeRecord,
} from "@some-ui/core-utils"
import { reportNotKept } from "@some-ui/intent-kit"

import { boundedList } from "@/lib/bounded-list"

import type { ReflectionsAtHome } from "./at-home"
import { besideKept } from "./at-home"
import type { Answers, Reflection } from "./policy"
import {
  admit,
  answersOf,
  beyondOffline,
  fromLegacy,
  parseReflection,
  STALE_AFTER_MS,
  withAnswers,
} from "./policy"

export {
  answersOf,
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

type LetGo = { id: string; createdAt: string }

type SharedMark = { sessionId: string; sharedAt: string }

export type ReflectionsSnapshot = {
  /** This phone's own. */
  kept: ReadonlyArray<Reflection>
  /** Every one there is to read here: this phone's own, then home's beside them. */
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

// No limit of its own: the offline set is `./policy`'s, so the list never
// drops one home does not hold (`boundedList` slices silently past a limit).
const typed = boundedList(
  REFLECTIONS_KEY,
  Number.POSITIVE_INFINITY,
  isReflection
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

const letGoOnes = boundedList(
  LET_GO_KEY,
  LET_GO_KEPT,
  (value): value is LetGo =>
    typeof value === "object" &&
    value !== null &&
    typeof Reflect.get(value, "id") === "string" &&
    typeof Reflect.get(value, "createdAt") === "string",
  // As home lists them, so the first to go is the first home leaves out.
  (a, b) => b.createdAt.localeCompare(a.createdAt) || (a.id < b.id ? -1 : 1)
)

/** Followed by 1, 2 …: the old list, as stored, when not all of it moved over. */
const LEGACY_PREFIX = `${LEGACY_KEY}:unreadable:`

function migrateLegacy(now: number): void {
  const storage = localStorageOrNull()
  if (storage === null) return
  const opened = openRecord(
    storage,
    LEGACY_KEY,
    (raw) => {
      const rows = jsonOf(raw)
      return Array.isArray(rows) ? rows : null
    },
    LEGACY_PREFIX
  )
  // Unreadable storage: read again next time. Moved: copied aside, nothing
  // to move over.
  if (opened.kind === "empty" || opened.kind === "unreadable") return
  const rows: ReadonlyArray<unknown> =
    opened.kind === "kept" ? opened.value : []
  const staleAt = new Date(now - STALE_AFTER_MS).toISOString()
  const moved = fromLegacy(rows, staleAt)
  // Oldest first, so the list (newest first) keeps their order. The old list
  // goes only once every row is stored; otherwise it is read again next
  // time, and `legacy-<sessionId>` ids keep the move idempotent.
  let movedAll = true
  for (const reflection of [...moved].reverse()) {
    movedAll &&= list.put(reflection)
  }
  if (!movedAll) return
  // A row it could not move over goes nowhere: the old list is copied
  // aside first, as stored.
  if (moved.length < rows.length) {
    let raw: string | null
    try {
      raw = storage.getItem(LEGACY_KEY)
    } catch {
      return
    }
    if (raw !== null && !quarantine(storage, raw, LEGACY_PREFIX)) return
  }
  // Unremoved, it is read again next time, as above.
  removeRecord(storage, LEGACY_KEY)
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
  stopAtHome = home.subscribe(() => {
    const now = home.held()
    if (now === held) return
    held = now
    changed()
  })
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
    event.key === LET_GO_KEY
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
      migrateLegacy(Date.now())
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
      snapshot = {
        kept,
        read: home.length === 0 ? kept : [...kept, ...home],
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

  /** Sets a session's one-tap answers; all cleared lets the set go. */
  setAnswers(
    sessionId: string,
    answers: Answers,
    atMs: number | null,
    now: Date = new Date()
  ): KeepResult {
    const kept = list.read()
    const id = answersOf(kept, sessionId)?.id ?? crypto.randomUUID()
    return put(
      withAnswers(kept, sessionId, answers, {
        id,
        createdAt: now.toISOString(),
        atMs,
      }),
      id
    )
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
   * read brings it back, but one past `LET_GO_KEPT` that home still lists.
   */
  letGo(ids: ReadonlyArray<string>): boolean {
    const gone = new Set(ids)
    const said = new Map(
      reflections.getSnapshot().read.map((r) => [r.id, r.createdAt])
    )
    const spoken = new Set(
      list.read().flatMap((r) => (r.body.kind === "text" ? [] : [r.id]))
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
    })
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
   * written reflections home read back).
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
