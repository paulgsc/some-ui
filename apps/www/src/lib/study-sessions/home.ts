/**
 * The study sessions home holds from every phone paired to it, read back as
 * a doc's copy (HOME-STATE HS3, #4050; `lib/home-link/kinds`'
 * `practiceSessions`, over `lib/home-link/home-copy`), so a session finished
 * on one phone, or on the web, shows on the other (C2840):
 *
 * - **Finished ones alone.** The phone sends a session once it is finished
 *   (`home-link/sent`'s `sessionsToSend`), so one still running, paused or a
 *   draft stays with its phone, and no two phones work on the same one, but
 *   two set up from one backup.
 *   Home can hold an unfinished one (let go from a study list, or home's own
 *   proposal): it isn't shown.
 * - **One session, by when it was made.** Home keeps a phone's session
 *   under the id the phone gave it, but one copied before C2875, or whose id
 *   is taken there, under another (`tenant/sessions-copy`). Each is
 *   dated when the phone made it, so `createdAt`, as an instant, says which
 *   is which.
 * - **Finished twice, shown twice.** Two phones set up from one backup can
 *   each finish the same session, and home keeps both (SCF1,
 *   `tenant/sessions-copy`): when it finished is part of the key, so each
 *   phone shows its own and the other's, but one home keeps under its own's
 *   id (the Tolerance).
 * - **The phone's own is shown as the phone has it** (C2840). A finished
 *   session changes on home only from the web, and that change shows on a
 *   phone that holds none of its own. One deleted there leaves this phone's
 *   screens too, while the phone keeps its row (C2532).
 * - **One let go here stays gone here** (`./let-go`). Home keeps it, and
 *   another phone still shows it.
 * - **One of this phone's own that left it keeps its name.** Shown from
 *   home, it goes by the id this phone gave it, which its reflections and
 *   stops here name, and by when it last moved here, so a list, a page and
 *   the export read as they did while its row was here (`left`).
 * - **The newest whole, a line of each older one** (`WHOLE_AT_HOME`, C2940).
 *   A line says all a list does, and opens from home.
 *
 * Asked of home each time a study screen opens or the app comes back to the
 * front, and while one is open as home tells of another phone's write
 * (`refreshHomeSessions`), and kept on the phone, so a screen opened
 * away from home shows what home last gave. The send and the clear
 * read the phone's own store, never this; the export reads both (`./own`).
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
 * - Tolerance: a screen opened while the phone is held away from home (AW1)
 *   asks nothing, and reads at the next open or return to the front. A
 *   session this phone let go before home kept when a session was made
 *   (paulgsc/server#630), or by a build before `./let-go` under a pairing
 *   whose memory of what was sent is gone, shows again, as another phone's;
 *   so does one let go before the last 1,000 (C3004), and one let go unfinished
 *   and then finished on the web, or on another phone set up from the same
 *   backup. One left part-way here and let go so, then finished on the web
 *   with the time it had at that stop, or no time said, can read here as cut
 *   short, from this phone's note of the stop: Practice Home says where it was
 *   left, and its page says its time as banked. A finished session changed on
 *   the web shows as changed on the phone that didn't make it only; one finished again there does too,
 *   but where home's copy has another id, and then it shows beside this
 *   phone's own. Of a session finished on two phones, neither
 *   finish shows on the one that let its own go: what it sent doesn't say
 *   which was its own. One of the two deleted on home still shows on the
 *   phone that made it, until home lists no copy of the session, finished
 *   or not, and shows there again if the other finish reaches home later.
 *   Where home keeps the other phone's finish under the id this phone's own
 *   has, as it does for the first of the two sent since C2875, this phone
 *   shows its own alone, at every later read too; home still holds the
 *   other, and a phone with neither shows both. Home can't tell this phone a
 *   session it lost (restored from an older backup) from one deleted, so
 *   that one leaves the screens too; the phone keeps its row and its export
 *   carries it. A copy home dated when it arrived, not when it was made
 *   (before #630), shows beside the one it was made from. The phone-full
 *   "Remove it" of a session deleted on home sends it home again first, as
 *   it says, and the other phone then shows it: this phone's row may be the
 *   last copy of one home lost, so a tap doesn't let it go unsent (C2841).
 *   Where the phone's storage won't take that a session was let go, it stays
 *   on the phone, which says so. A reflection made here on another
 *   phone's session is kept under home's id for it, which the phone that
 *   made the session doesn't know where that isn't its own (C2875). Past its
 *   bytes (`COPIES.studySessions`), the
 *   sessions made first aren't shown, and the list says so; home still holds them, and
 *   one opens from there at its own address. When the
 *   phone's storage is full the copy goes whole (`copy-keys`): started
 *   again away from home, the phone shows its own alone, one deleted on
 *   home among them, until home answers.
 * - Proof: `__tests__/two-phones.test.ts`, `__tests__/left.test.ts` for one
 *   that left, `home-link/__tests__/sessions.test.ts` for the let go itself, and for the doc's copy itself
 *   `lib/home-link/__tests__/home-copy.test.ts`.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { isRecord, localStorageOrNull } from "@some-ui/core-utils"
import { z } from "zod"

import { pairing } from "@/lib/home-link"
import { COPIES } from "@/lib/home-link/copy-keys"
import type {
  AsIs,
  DocCopy,
  DocSpec,
  Held,
  HomeDocs,
} from "@/lib/home-link/home-copy"
import { docView, homeDocs, isHeld } from "@/lib/home-link/home-copy"
import type { Pairing } from "@/lib/home-link/model"
import { offerAgain } from "@/lib/home-link/offer-again"
import { phoneCopy } from "@/lib/home-link/phone-copy"
import type { Sent } from "@/lib/home-link/sent"
import {
  heldUnder,
  lastSent,
  offeredIn,
  sentUnder,
  sessionsHeld,
} from "@/lib/home-link/sent"
import { askStudySessions } from "@/lib/home-link/sessions-read"
import type { SessionRecord } from "@/lib/tenant"
import type { Receipt } from "@/lib/tenant/copy-receipt"
import { homeIdsOf, readReceipt } from "@/lib/tenant/copy-receipt"
import { sessionsRepository } from "@/lib/tenant/queries"
import { isSessionRecord } from "@/lib/tenant/sessions-repository"

import { fromHomeAs } from "./at-home"
import type { SessionsLetGo } from "./let-go"
import {
  fillLetGo,
  instant,
  NONE_LET_GO,
  sentMade,
  sessionsLetGo,
  sessionsLetGoMoved,
} from "./let-go"

/** The session and its finish; one not finished has none. */
const finishKey = (createdAt: unknown, completedAt: unknown): string =>
  `${instant(createdAt)} ${instant(completedAt)}`

const keyOf = (record: Held): string =>
  finishKey(record.createdAt, record.completedAt)
const ownKey = (session: SessionRecord): string =>
  finishKey(session.createdAt, session.completedAt)

export const isFinished = (record: Held): boolean =>
  record.status === "completed"

/** What `sent` says of `session` as it is now (`sessionsHeld`). */
const asIs = (session: SessionRecord): string =>
  sessionsHeld([session])[session.id] ?? ""

/** Home's answer as what it holds, each kept as home gave it. */
export const SESSIONS_ANSWER = z
  .array(z.unknown())
  .transform((records): ReadonlyArray<Held> => records.filter(isHeld))

/**
 * Of `own`, those `sent` says home holds as they are now; one marked to be
 * offered again (`home-link/offer-again`) among them, so one deleted on
 * home leaves the screen all the same.
 */
export function heldAsIsOf(
  own: ReadonlyArray<SessionRecord>,
  sent: Sent | null
): AsIs {
  if (sent === null) return {}
  const offered = offeredIn(own, sent)
  return Object.fromEntries(
    own
      .filter(
        (session) =>
          offered.has(session.id) || sent.sessions[session.id] === asIs(session)
      )
      .map((session) => [ownKey(session), asIs(session)])
  )
}

/**
 * How many of home's sessions the phone keeps whole, the newest made (C2940):
 * those that open and play away from home. Of an older one it keeps a line
 * (`lineOf`), and the session opens from home (`./older`).
 */
export const WHOLE_AT_HOME = 20

/**
 * An older session in short: all a list, the reminders and the export say of
 * it. Only its scenes and layout, which the player alone needs, are left out.
 */
const lineOf = ({ scenes: _scenes, layout: _layout, ...line }: Held): Held =>
  line

/** The sessions' copy over `ports`: what the app uses, and what a test hands in. */
export const sessionsCopy = (
  ports: Pick<
    DocSpec<"all">,
    | "key"
    | "ask"
    | "heard"
    | "heldAsIs"
    | "storage"
    | "inFront"
    | "pairing"
    | "watchPairing"
  > & {
    /** This phone's own sessions, as they are now. */
    readonly own: () => Promise<ReadonlyArray<SessionRecord>>
  }
): HomeDocs => {
  // Read once for each time it moves: an answer asks it of every session.
  let gone: { at: number; made: ReadonlySet<string> } | null = null
  const wasLetGo = (record: Held): boolean => {
    const at = sessionsLetGoMoved.getSnapshot()
    if (gone?.at !== at)
      gone = { at, made: new Set(sessionsLetGo(ports.storage()).made) }
    return gone.made.has(instant(record.createdAt))
  }
  // When each of its own was made, as an answer comes. One here still, though
  // noted as let go (the app closed before its row went), is no let go: another
  // phone's finish of it shows. Null where they can't be read: none is left out.
  let here: ReadonlySet<string> | null = null
  const { own, heard, ...rest } = ports
  return homeDocs<"all">({
    ...rest,
    heard: async (answer, under, before): Promise<void> => {
      await heard?.(answer, under, before)
      try {
        here = new Set((await own()).map((s) => instant(s.createdAt)))
      } catch {
        // Ignored: the screen's own read of the same store says it failed.
        here = null
      }
    },
    pages: ["all"],
    onPage: () => true,
    answer: SESSIONS_ANSWER,
    keyOf,
    versionOf: (key) => key.split(" ")[0] ?? "",
    same: () => true,
    // One let go here takes no room from those the screens show.
    takes: (record) =>
      isFinished(record) &&
      (here === null ||
        here.has(instant(record.createdAt)) ||
        !wasLetGo(record)),
    order: (record) => Number(instant(record.createdAt)) || 0,
    maxBytes: COPIES.studySessions.bytes,
    shorter: { whole: WHOLE_AT_HOME, line: lineOf },
  })
}

const isShort = (record: Held): boolean => !Object.hasOwn(record, "scenes")

/**
 * Home's copy as this phone's screens read it, a line's scenes none, or null when this build
 * can't. Home dates `updatedAt` by when the copy reached it, so a finished
 * session is taken to have last moved when it finished.
 */
function sessionIn(record: Held): SessionRecord | null {
  const session: unknown = isShort(record) ? { ...record, scenes: [] } : record
  if (!isRecord(session) || !isSessionRecord(session)) return null
  return { ...session, updatedAt: session.completedAt ?? session.updatedAt }
}

/** The study sessions a screen shows, and which of them are home's alone. */
export type StudySessions = {
  /** Newest made first, as the phone's own list comes. */
  readonly sessions: ReadonlyArray<SessionRecord>
  /** Those this phone holds no session of its own for: each's id here, and at home. */
  readonly fromHome: ReadonlyMap<string, string>
  /** Of those, the older ones kept as a line, with no scenes: they open from home (`./older`). */
  readonly lines: ReadonlySet<string>
  /** Of those, this phone's own that left it, under the ids it gave them. */
  readonly left: ReadonlySet<string>
  /** Whether home holds older ones yet, which the phone has no room to list. */
  readonly past: boolean
}

/** What this phone remembers of the sessions no longer on it. */
export type Remembered = {
  readonly letGo: SessionsLetGo
  /** The ids home gave this phone's copies (`tenant/copy-receipt`). */
  readonly receipt: Receipt
}

const NOTHING: Remembered = { letGo: NONE_LET_GO, receipt: {} }

/**
 * `session`, home's, under the id this phone gave it and as it last moved
 * here, or null when it is none of this phone's own: a copy the receipt names
 * (one made under another id, before C2875 or where its own was taken), or
 * one home has under its own id. `copied` are the ids the receipt has a copy
 * of, and `here` those with a row.
 */
function asOwn(
  session: SessionRecord,
  sent: Sent | null,
  names: ReadonlyMap<string, string>,
  copied: ReadonlySet<string>,
  here: ReadonlySet<string>
): SessionRecord | null {
  const id = names.get(session.id) ?? session.id
  if (here.has(id)) return null
  const entry =
    sent !== null && Object.hasOwn(sent.sessions, id) ? sent.sessions[id] : ""
  const [updatedAt, createdAt] = entry.split(" ")
  const isSent =
    entry !== "" && instant(createdAt) === instant(session.createdAt)
  if (!names.has(session.id) && (!isSent || copied.has(id))) return null
  return { ...session, id, ...(isSent ? { updatedAt } : {}) }
}

/**
 * `own` and what `copy` holds beside it, as above; `sent` is what this phone
 * knows home holds, and `remembered` what it knows of those no longer here.
 * Until the record of what was let go is whole, one sent and no longer here
 * is one let go; and while the pairing is `unread` (the app starting),
 * nothing says which were, so none of home's shows yet.
 */
export function studySessions(
  own: ReadonlyArray<SessionRecord>,
  copy: DocCopy,
  sent: Sent | "unread" | null,
  { letGo, receipt }: Remembered = NOTHING
): StudySessions {
  const ownMade = new Set(own.map((session) => instant(session.createdAt)))
  const gone = new Set(letGo.made)
  const known = sent === "unread" ? null : sent
  const guessed =
    letGo.whole || known === null ? new Set<string>() : sentMade(known)
  const view = docView(own, copy, {
    keyOf,
    ownKey,
    asIs,
    left: (record) => {
      const made = instant(record.createdAt)
      if (!letGo.whole && sent === "unread") return true
      return (gone.has(made) || guessed.has(made)) && !ownMade.has(made)
    },
  })
  const here = new Set(own.map((session) => session.id))
  // Of several copies of one, the last home lists is this phone's finish
  // (SCF1); one before it can hold another phone's.
  const listed = new Set(view.home.map((record) => record.id))
  const names = new Map(
    Object.keys(receipt).flatMap((id): Array<[string, string]> => {
      const copy = homeIdsOf(receipt, id)
        .filter((remote) => listed.has(remote))
        .at(-1)
      return copy === undefined || here.has(id) ? [] : [[copy, id]]
    })
  )
  const copied = new Set(
    Object.keys(receipt).filter((id) => homeIdsOf(receipt, id).length > 0)
  )
  // This phone's own first: a list and a session's page go by id, and home
  // can keep another phone's finish under the id this one gave its own.
  const ids = new Set(view.own.map((session) => session.id))
  const left = new Set<string>()
  const fromHome = new Map<string, string>()
  const lines = new Set<string>()
  const beside: Array<SessionRecord> = []
  const show = (session: SessionRecord, record: Held): void => {
    ids.add(session.id)
    beside.push(
      fromHomeAs(session, { homeId: record.id, isLine: isShort(record) })
    )
    fromHome.set(session.id, record.id)
    if (isShort(record)) lines.add(session.id)
  }
  const rest: Array<readonly [SessionRecord, Held]> = []
  for (const record of view.home) {
    const session = sessionIn(record)
    if (session === null) continue
    const named = asOwn(session, known, names, copied, here)
    if (named === null) rest.push([session, record])
    else if (!ids.has(named.id)) {
      left.add(named.id)
      show(named, record)
    }
  }
  for (const [session, record] of rest)
    if (!ids.has(session.id)) show(session, record)
  return {
    sessions:
      beside.length === 0
        ? view.own
        : [...view.own, ...beside].sort(newestMade),
    fromHome,
    lines,
    left,
    past: copy.past === true,
  }
}

export const newestMade = (a: SessionRecord, b: SessionRecord): number =>
  Number(instant(b.createdAt)) - Number(instant(a.createdAt))

/** What this phone's storage remembers of the sessions no longer on it. */
export const rememberedIn = (storage: KeyedStorage | null): Remembered => ({
  letGo: sessionsLetGo(storage),
  receipt: storage === null ? {} : readReceipt(storage),
})

/** Writes down what was let go before `./let-go` was kept, once. Never throws. */
async function rememberLetGo(): Promise<void> {
  const storage = localStorageOrNull()
  if (sessionsLetGo(storage).whole) return
  const sent = lastSent(storage)
  try {
    fillLetGo(storage, await sessionsRepository.list(), sent)
  } catch {
    // Ignored: the screen's own read of the same store says it failed, and
    // the next read of home fills it.
  }
}

const copy = sessionsCopy({
  ...phoneCopy("studySessions"),
  own: () => sessionsRepository.list(),
  ask: askStudySessions,
  heard: async (answer, under): Promise<void> => {
    await offerAgain(answer, under, {
      own: () => sessionsRepository.list(),
      storage: localStorageOrNull,
      pairing,
    })
    await rememberLetGo()
  },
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
): StudySessions => {
  const storage = localStorageOrNull()
  return studySessions(
    own,
    held,
    sentUnder(storage, under),
    rememberedIn(storage)
  )
}
