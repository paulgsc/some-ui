/**
 * What Practice's lane (`./practice`, LA15) last read of the records in its
 * drain whose stores it cannot read at once: the soundbites' records (their
 * IndexedDB answers only asynchronously, and only once their page has handed
 * their store in, `lib/soundbite-keeping`), the grammar-lens record (topik's,
 * loaded only once the phone is paired), each write read aloud keeps (counted, from the same load),
 * LeetType's finished sessions (`@some-ui/leetype`'s log,
 * loaded the same way, read again on each event that can finish a session)
 * and Studio's record (each write to its projects heard, and its answers to
 * how a sitting went read, only asynchronously, once Studio's route has
 * handed them in), and the kept shelf items (the phone's database, read as
 * one is kept or removed, or moves to or from the cache of home's, once the
 * phone is paired). Each change
 * to any of them is read here first, so the lane's revision and waiting count
 * can follow it. LeetType's answer notes need no read here: they are read as
 * they are (`lib/leetype-takes`). Nor does Studio's time log, which is read
 * as it is where it is counted.
 *
 * Reads only this phone; sends nothing and lets nothing go.
 */
import { fnv1a } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import type { HomeSession, SessionEvent } from "@some-ui/leetype"
import type { Soundbite } from "@some-ui/soundbites"

import { onOwnMoved } from "@/lib/device-backend/shelf-cache"
import { onKept, onRemoved } from "@/lib/shelf-client"
import { onSoundbitesKept, soundbiteKeeping } from "@/lib/soundbite-keeping"
import { onStudioKept, studioKeeping } from "@/lib/studio-keeping"

import type { KoreanEntry } from "@some-ui/topik"
import { shelfOnPhone } from "./going"
import { homeLink, pairing } from "./index"
import { koreanDigest, koreanKey } from "./korean-record"
import { finishedOnPhone } from "./leetype-log"
import type { LensEntry } from "./lens-record"
import { lensDigest, lensKey } from "./lens-record"
import { digestOf } from "./sent"
import type { StudioReport } from "./studio-log"
import { studioReportsOnPhone } from "./studio-log"

export type PracticeRead = {
  /** The soundbites as last listed; none until their store is handed in and read. */
  readonly bites: ReadonlyArray<Soundbite>
  /** The lens record's entries as last read; none until topik is loaded. */
  readonly lens: ReadonlyArray<LensEntry>
  /** Each of `lens` as it is now (`lensDigest`), as one number. */
  readonly lensAsIs: number
  /** LeetType's finished sessions as last read; none until its log is loaded. */
  readonly leetype: ReadonlyArray<HomeSession>
  /** Each of `leetype` as it is now (`digestOf`), as one number. */
  readonly leetypeAsIs: number
  /** Studio's answers to how a sitting went; none until Studio is handed in and read. */
  readonly studioReports: ReadonlyArray<StudioReport>
  /** Moves with Studio's hand-in and each write to its projects. */
  readonly studioWrites: number
  /** Each kept shelf item as it is now (`shelfOnPhone`), by key; null till read, once the phone is paired. */
  readonly shelf: Readonly<Record<string, string>> | null
  /** Moves with each write read aloud keeps, once the phone is paired. */
  readonly koreanWrites: number
  /**
   * Reads read aloud's record, once topik is loaded; null till then. Read only
   * where it is counted (`koreanAsIs`), never at a write, which comes as the
   * person reads; each write only puts a new one here.
   */
  readonly korean: (() => ReadonlyArray<KoreanEntry>) | null
}

/** One number for a list of `key@digest`s. */
const keyed = (keys: ReadonlyArray<string>): number => fnv1a(keys.join("|"))

/** What `lensAsIs` is for `entries`; an unread record reads as an empty one. */
const asIs = (entries: ReadonlyArray<LensEntry>): number =>
  keyed(entries.map((e) => `${lensKey(e)}@${lensDigest(e)}`))

/** What `leetypeAsIs` is for `sessions`. */
const sessionsAsIs = (sessions: ReadonlyArray<HomeSession>): number =>
  keyed(sessions.map((s) => `${s.session}@${digestOf(s)}`))

const UNREAD: PracticeRead = {
  bites: [],
  lens: [],
  lensAsIs: asIs([]),
  leetype: [],
  leetypeAsIs: sessionsAsIs([]),
  studioReports: [],
  studioWrites: 0,
  shelf: null,
  koreanWrites: 0,
  korean: null,
}

let read: PracticeRead = UNREAD
const listeners = new Set<() => void>()

function moved(next: PracticeRead): void {
  read = next
  for (const listener of listeners) listener()
}

/** For `useSyncExternalStore`: the same snapshot until a read finds another. */
export const practiceRead = {
  getSnapshot: (): PracticeRead => read,
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return (): void => {
      listeners.delete(listener)
    }
  },
}

/** Each entry of read aloud's record as it is now, by key; none unread. */
export function koreanAsIs(
  korean: PracticeRead["korean"]
): ReadonlyMap<string, string> {
  if (korean === null) return new Map()
  try {
    return new Map(
      korean().map((entry) => [koreanKey(entry), koreanDigest(entry)])
    )
  } catch {
    // Ignored: the drain reads it too, and carries none of it unread.
    return new Map()
  }
}

/** The lens record could not be loaded, to the native log. */
function lensUnread(error: unknown): void {
  reportFailure({
    port: "grammar-lens record (watch for home)",
    error: {
      ...toIntentError(error),
      summary: "The grammar-lens record couldn't be watched for home.",
    },
  })
}

/** LeetType's session log could not be loaded, to the native log. */
function logUnread(error: unknown): void {
  reportFailure({
    port: "LeetType session log (watch for home)",
    error: {
      ...toIntentError(error),
      summary: "LeetType's session log couldn't be watched for home.",
    },
  })
}

/**
 * Reads each store on every change to it, until the returned stop: the
 * soundbites once their page hands their store in, Studio's answers once its
 * route hands its projects in, and the lens record and LeetType's session
 * log once the phone is paired. The log is read again only on an event that
 * can finish a session (a start or an end) or one in a session already
 * finished, so a step of a session under way costs nothing here.
 */
export function watchPracticeStores(): () => void {
  let live = true
  const stops: Array<() => void> = []

  // The newest list asked for wins: an earlier one landing late is dropped.
  let bitesAsked = 0
  const readBites = (): void => {
    const kept = soundbiteKeeping()
    if (kept === null) return
    bitesAsked += 1
    const asked = bitesAsked
    kept.store.list().then(
      (bites) => {
        if (live && asked === bitesAsked) moved({ ...read, bites })
      },
      () => {
        // Ignored: the voice lane reports a store it can't list
        // (`./voice-candidates`), and the drain's own read carries none of it.
      }
    )
  }
  let bitesHeard = false
  const handed = (): void => {
    const kept = soundbiteKeeping()
    if (kept === null || bitesHeard) return
    bitesHeard = true
    stops.push(kept.store.subscribe(readBites))
    readBites()
  }

  let lensAsked = false
  const lens = (): void => {
    // Only once known paired; `onLink` asks again when the record is read.
    if (lensAsked || pairing().kind !== "paired") return
    lensAsked = true
    import("@some-ui/topik").then(
      ({
        lensRecordForExport,
        onLensRecordWritten,
        onReadAloudWritten,
        readAloudForHome,
      }) => {
        if (!live) return
        const korean = (): PracticeRead["korean"] => () => readAloudForHome()
        moved({ ...read, korean: korean() })
        stops.push(
          onReadAloudWritten(() => {
            moved({
              ...read,
              koreanWrites: read.koreanWrites + 1,
              korean: korean(),
            })
          })
        )
        const readLens = (): void => {
          try {
            const { entries } = lensRecordForExport()
            moved({ ...read, lens: entries, lensAsIs: asIs(entries) })
          } catch (error) {
            lensUnread(error)
          }
        }
        stops.push(onLensRecordWritten(readLens))
        readLens()
      },
      (error: unknown) => {
        lensAsked = false
        lensUnread(error)
      }
    )
  }

  let logAsked = false
  const log = (): void => {
    if (logAsked || pairing().kind !== "paired") return
    logAsked = true
    import("@some-ui/leetype").then(
      (leetype) => {
        if (!live) return
        let finished = new Set<string>()
        const readLog = (): void => {
          const sessions = finishedOnPhone(leetype)
          finished = new Set(sessions.map((s) => s.session))
          moved({
            ...read,
            leetype: sessions,
            leetypeAsIs: sessionsAsIs(sessions),
          })
        }
        // As `finishedSessions` (leetype's `session-log/home.ts`) decides.
        const finishes = (event: SessionEvent): boolean =>
          event.type === "started" ||
          event.type === "ended" ||
          finished.has(event.session)
        stops.push(
          leetype.onSessionLogged((event) => {
            if (finishes(event)) readLog()
          })
        )
        readLog()
      },
      (error: unknown) => {
        logAsked = false
        logUnread(error)
      }
    )
  }

  // The newest read asked for wins, as below.
  let shelfAsked = 0
  let isShelfDue = true
  const readShelf = (): void => {
    shelfAsked += 1
    const asked = shelfAsked
    shelfOnPhone().then(
      (shelf) => {
        if (live && asked === shelfAsked) moved({ ...read, shelf })
      },
      () => {
        // Read again as the link next moves, as each run moves it; till then
        // the count says what was read last. The drain's own read meets the
        // same database.
        if (asked === shelfAsked) isShelfDue = true
      }
    )
  }
  let shelfHeard = false
  const shelf = (): void => {
    if (!isShelfDue || pairing().kind !== "paired") return
    isShelfDue = false
    if (!shelfHeard) {
      shelfHeard = true
      stops.push(onKept(readShelf), onRemoved(readShelf), onOwnMoved(readShelf))
    }
    readShelf()
  }

  // The newest read asked for wins: an earlier one landing late is dropped.
  let studioAsked = 0
  const readStudio = (): void => {
    const studio = studioKeeping()
    if (studio === null) return
    studioAsked += 1
    const asked = studioAsked
    studioReportsOnPhone(studio).then(
      (studioReports) => {
        if (live && asked === studioAsked) moved({ ...read, studioReports })
      },
      () => {
        // Ignored: the drain's own read (`./going`'s `studioGoing`) meets
        // the same store, and this count then says what was read last.
      }
    )
  }
  const studioWrote = (): void => {
    moved({ ...read, studioWrites: read.studioWrites + 1 })
    readStudio()
  }
  let studioHeard = false
  const studioHanded = (): void => {
    const studio = studioKeeping()
    if (studio === null || studioHeard) return
    studioHeard = true
    stops.push(studio.store.subscribe(studioWrote))
    studioWrote()
  }

  const onLink = (): void => {
    lens()
    log()
    shelf()
  }

  handed()
  studioHanded()
  onLink()
  stops.push(
    onSoundbitesKept(handed),
    onStudioKept(studioHanded),
    homeLink().subscribe(onLink)
  )
  return (): void => {
    live = false
    for (const stop of stops) stop()
  }
}
