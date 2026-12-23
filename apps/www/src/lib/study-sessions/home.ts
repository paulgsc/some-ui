/**
 * The study sessions home holds from every phone paired to it, read back as
 * a doc's copy (HOME-STATE HS3, #4050; `lib/home-link/kinds`'
 * `practiceSessions`, over `lib/home-link/home-copy`), so a session finished
 * on one phone, or on the web, shows on the other (C2840):
 *
 * - **Finished ones alone.** The phone sends a session once it is finished
 *   (`home-link/sent`'s `sessionsToSend`), so one still running, paused or a
 *   draft stays with its phone, and no two phones ever work on the same one.
 *   Home can hold an unfinished one (let go from a study list, or home's own
 *   proposal): it isn't shown.
 * - **One session, two ids.** Home keeps a phone's session under an id of
 *   its own, dated when the phone made it (`tenant/sessions-copy`), so
 *   `createdAt`, as an instant, says which is which.
 * - **The phone's own is shown as the phone has it** (C2840). A finished
 *   session changes on home only from the web, and that change shows on a
 *   phone that holds none of its own. One deleted there leaves this phone's
 *   screens too, while the phone keeps its row (C2532).
 * - **One let go here stays gone here.** Home keeps it, and another phone
 *   still shows it.
 *
 * Asked of home each time a study screen opens or the app comes back to the
 * front (`refreshHomeSessions`), and kept on the phone, so a screen opened
 * away from home shows what home last gave. The send, the clear and the
 * export read the phone's own store, never this.
 *
 * TWP1 (promise, #4050):
 * - Claim: a study session one phone finished and sent home shows on the
 *   other the next time a study screen opens or the app comes back to the
 *   front with home answering; one home no longer holds shows on neither;
 *   one finished, sent or changed on this phone is never hidden by a read
 *   that set out before; and no read writes the phone's own sessions.
 * - Family: which phone made it (this one, another, one reset) × the order
 *   of its finish, its send, its let go, its deletion on home, a change to
 *   it and each phone's read, a read under way while the others happen ×
 *   home answering or away × the pairing (one home, still being read as the
 *   app starts, unpaired, another home).
 * - Tolerance: a screen opened while the phone is held away from home
 *   (AW1) asks nothing, and reads at the next open or return to the front.
 *   A session this phone let go before home kept when a session was made
 *   (paulgsc/server#630), or under a pairing whose memory of what
 *   was sent is gone, shows again, as another phone's; so does one let go
 *   unfinished and then finished on the web. A finished session
 *   changed on the web shows as changed on the phone that didn't make it
 *   only. Home can't tell this phone a session it lost (restored from an
 *   older backup) from one deleted, so that one leaves the screens too; the
 *   phone keeps its row and its export carries it. A copy home dated when it
 *   arrived, not when it was made (before #630), shows beside the one it was
 *   made from. The phone-full "Remove it" of a session deleted on home sends it
 *   home again first, as it says, and the other phone then shows it: this
 *   phone's row may be the last copy of one home lost, so a tap doesn't let
 *   it go unsent (C2841). A session let go while the phone's storage refuses
 *   even what it sent shows again, as another phone's. A reflection made here
 *   on another phone's session is kept under home's id for it, which the
 *   phone that made the session doesn't know. Past `SESSIONS_COPY_MAX_BYTES`, the
 *   sessions made first aren't shown; home still holds them.
 *   When the phone's storage is full the copy goes whole (`copy-keys`):
 *   started again away from home, the phone shows its own alone, one deleted
 *   on home among them, until home answers.
 * - Proof: `__tests__/two-phones.test.ts`, and for the doc's copy itself
 *   `lib/home-link/__tests__/home-copy.test.ts`.
 */
import { isRecord, localStorageOrNull } from "@some-ui/core-utils"
import { z } from "zod"

import { pairing } from "@/lib/home-link"
import type {
  AsIs,
  DocCopy,
  DocSpec,
  Held,
  HomeDocs,
} from "@/lib/home-link/home-copy"
import { docView, homeDocs, isHeld } from "@/lib/home-link/home-copy"
import type { Pairing } from "@/lib/home-link/model"
import { phoneCopy } from "@/lib/home-link/phone-copy"
import type { Sent } from "@/lib/home-link/sent"
import { heldUnder, sentUnder, sessionsHeld } from "@/lib/home-link/sent"
import { askStudySessions } from "@/lib/home-link/sessions-read"
import type { SessionRecord } from "@/lib/tenant"
import { sessionsRepository } from "@/lib/tenant/queries"
import { isSessionRecord } from "@/lib/tenant/sessions-repository"

/**
 * The most this copy keeps, as JSON: a hundred finished sessions or more.
 * It shares the page's storage with the owner's own records, and goes whole
 * when they have no other room (`copy-keys`).
 */
const SESSIONS_COPY_MAX_BYTES = 512 * 1024

/** When a session was made, as one text however each side spells it. */
const madeAt = (createdAt: unknown): string =>
  typeof createdAt === "string" ? String(Date.parse(createdAt)) : ""

const keyOf = (record: Held): string => madeAt(record.createdAt)
const ownKey = (session: SessionRecord): string => madeAt(session.createdAt)

/** What `sent` says of `session` as it is now (`sessionsHeld`). */
const asIs = (session: SessionRecord): string =>
  sessionsHeld([session])[session.id] ?? ""

/** Home's answer as what it holds, each kept as home gave it. */
const ANSWER = z
  .array(z.unknown())
  .transform((records): ReadonlyArray<Held> => records.filter(isHeld))

/** Of `own`, those `sent` says home holds as they are now. */
export function heldAsIsOf(
  own: ReadonlyArray<SessionRecord>,
  sent: Sent | null
): AsIs {
  if (sent === null) return {}
  return Object.fromEntries(
    own
      .filter((session) => sent.sessions[session.id] === asIs(session))
      .map((session) => [ownKey(session), asIs(session)])
  )
}

/** The sessions' copy over `ports`: what the app uses, and what a test hands in. */
export const sessionsCopy = (
  ports: Pick<
    DocSpec<"all">,
    | "key"
    | "ask"
    | "heldAsIs"
    | "storage"
    | "inFront"
    | "pairing"
    | "watchPairing"
  >
): HomeDocs =>
  homeDocs<"all">({
    ...ports,
    pages: ["all"],
    onPage: () => true,
    answer: ANSWER,
    keyOf,
    same: () => true,
    takes: (record) => record.status === "completed",
    order: (record) => Number(keyOf(record)) || 0,
    maxBytes: SESSIONS_COPY_MAX_BYTES,
  })

/**
 * Home's copy as this phone's screens read it, or null when this build
 * can't. Home dates `updatedAt` by when the copy reached it, so a finished
 * session is taken to have last moved when it finished.
 */
function sessionIn(record: Held): SessionRecord | null {
  if (!isRecord(record) || !isSessionRecord(record)) return null
  return { ...record, updatedAt: record.completedAt ?? record.updatedAt }
}

/** The study sessions a screen shows, and which of them are home's alone. */
export type StudySessions = {
  /** Newest made first, as the phone's own list comes. */
  readonly sessions: ReadonlyArray<SessionRecord>
  /** The ids of those this phone holds no session of its own for. */
  readonly fromHome: ReadonlySet<string>
}

/**
 * `own` and what `copy` holds beside it, as above; `sent` is what this phone
 * knows home holds. While that is `unread` (the app starting), nothing says
 * which of home's this phone let go, so none of home's shows yet.
 */
export function studySessions(
  own: ReadonlyArray<SessionRecord>,
  copy: DocCopy,
  sent: Sent | "unread" | null
): StudySessions {
  // What this phone sent, by when it was made: a session of these it no
  // longer holds is one it let go.
  const sentMade = new Set(
    Object.values(sent === "unread" ? {} : (sent?.sessions ?? {})).map(
      (entry) => madeAt(entry.split(" ")[1])
    )
  )
  const view = docView(own, copy, {
    keyOf,
    ownKey,
    asIs,
    left: (record) => sent === "unread" || sentMade.has(keyOf(record)),
  })
  const home = view.home.flatMap((record) => {
    const session = sessionIn(record)
    return session === null ? [] : [session]
  })
  return {
    sessions:
      home.length === 0
        ? view.own
        : [...view.own, ...home].sort(
            (a, b) => Number(ownKey(b)) - Number(ownKey(a))
          ),
    fromHome: new Set(home.map((session) => session.id)),
  }
}

const copy = sessionsCopy({
  ...phoneCopy("studySessions"),
  ask: askStudySessions,
  heldAsIs: async (): Promise<AsIs | null> => {
    // What home holds is read before the sessions: one sent in between
    // counts as not known to be held, and shows as the phone's own.
    const sent = heldUnder(localStorageOrNull(), pairing())
    try {
      return heldAsIsOf(await sessionsRepository.list(), sent)
    } catch {
      // Ignored: the screen's own read of the same store says it failed.
      return null
    }
  },
})

export const homeSessionsCopy = copy.docs
export const subscribeHomeSessions = copy.subscribe
/** Asks home for its study sessions, once at a time, as above. */
export const refreshHomeSessions = copy.refresh

/** `studySessions` over what this phone knows home holds `under` its pairing. */
export const studySessionsUnder = (
  own: ReadonlyArray<SessionRecord>,
  held: DocCopy,
  under: Pairing
): StudySessions =>
  studySessions(own, held, sentUnder(localStorageOrNull(), under))

/** Home's session `id`, as `held` gives it, or null. */
export function homeSession(held: DocCopy, id: string): SessionRecord | null {
  const record = held.held.find((r) => r.id === id)
  return record === undefined ? null : sessionIn(record)
}
