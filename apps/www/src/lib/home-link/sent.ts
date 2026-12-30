/**
 * What this phone knows its paired home holds, so the drain (`./drain`)
 * carries only what changed since: each finished session's `updatedAt` and
 * `createdAt` as it was copied (`heldEntryOf`), each kept shelf item's digest as home answered for it,
 * each LeetType session's digest as home read it back (`./leetype-log`),
 * each Studio sitting's (`./studio-log`), each written
 * reflection's as home answered it (`./reflections`), each ask for the next
 * scene's as home answered it (`./prompts`), and each of Rust Rounds' asks of
 * its routine likewise under the same `prompts` (`./rust-kept`, C2563), each
 * study note's SHA-256 as
 * it was sent, once home holds it (`./notes`), each grammar-lens entry's digest as home
 * read it back (`./lens-record`), each other Korean entry's (`./korean-record`,
 * as `<kind>/<key>`), each Studio idea's as home answered it
 * (`./ideas`, held or refused), each note on an episode as home answered it
 * (`./episode-notes`, held or refused), each Studio video kept for home to make as
 * home answered it (`./videos`), each Rust Rounds week sent, paste and
 * card-log sitting as home answered or read it back (`./rust-kept`), what home
 * said of each work span event (`./rust-spans`), each Clock record as home
 * answered it (`./clock-send`), the events of a log home took
 * (`events`, `./leetype-log`'s `TakenEvents`), and the digests home refused, so the drain does not offer an unchanged refused item again
 * (it goes once its bytes change, or once home is another version, RFA1).
 *
 * **RFA1 (promise): what home refused goes again once home changes (#4252).**
 * - _Claim:_ a kept shelf item, Studio idea, note on an episode, Studio video,
 *   closed work span, Jobs event or file, shop's hunch, note around a study
 *   session (`./session-notes`), entry of aph's, or note of how the
 *   app was used (`./app-events`) home refused, still on this phone, is offered again
 *   without being asked once this phone hears home run another version than
 *   the one last heard as it was refused, once for each version; until then
 *   not at all while unchanged. Of the notes of how the app was used, one of
 *   those made alike is offered (HERD12, C3107): the rest of them go once home
 *   takes it, and wait for the next version once it refuses it, when another
 *   of them is offered first. It is kept here throughout, and the app says
 *   once, for each, that home didn't take it (`./refused-records`). A Jobs
 *   file's own card says it instead (`lib/jobs/journey`), as aph's mark does
 *   of its entries (`./aph`), and the notes of how
 *   the app was used are said together, once under each version (C2976).
 * - _Family:_ the kind (each of those) × how many of the app events were
 *   refused, made alike or not, and new ones beside them × the version that refused it (the one
 *   heard now, another, none noted) × home's answer to the new try (held,
 *   refused again, none) × the app closed in between or not × another lane's
 *   run writing this record as the version is heard × a shelf item's name
 *   given to another since it was refused (#4343) × a Jobs file's name moved
 *   on since, by the day or the second (#4386) × a version heard as the
 *   lane's own run goes on, and a phone too full to write it (the app events)
 *   × the notice read or put away while their lane runs or not × marks of
 *   being told up to the cap, or past it.
 * - _Proof:_ `__tests__/refused-again.test.tsx`, `__tests__/app-events.test.ts`
 *   (the app events under another home), `__tests__/session-notes.test.ts`, and
 *   over their own stores (#4311) `lib/jobs/__tests__/model.test.ts`,
 *   `lib/jobs/__tests__/home.test.ts` (each kind of file), packages/ui/aph's
 *   `lib/__tests__/sync.test.ts` and
 *   `lib/shop-home/__tests__/outbox.test.ts`; VO4 is the voice notes' own
 *   (`lib/voice-home/model.ts`).
 * - _Tolerance:_ VO4's: the version is the contract epoch, heard as the app
 *   starts, comes back or is pulled, so a home changed without a new one is
 *   not noticed. A record refused before any version was heard, or by a run
 *   under way as one is, goes once more under it. A span started and never
 *   closed here stays refused: home would hold it open. One closed here
 *   waits while home has another open. A kept shelf item waits while home
 *   holds something else under its name, or its list can't be read: no phone
 *   sends over what another kept (`./shelf`'s `withoutReplacing`). A
 *   decisions file goes again as it says more, which a day's picks left
 *   untouched make it do. An entry of aph's goes while aph is open. On a phone
 *   too full to write an app event's refusal down, the newest of those made
 *   alike goes first at each version heard while the app stays open, and the
 *   event goes once each launch to the version that refused it, and to another at the lane's next
 *   run, not at once; and its notice, put away, is back once the app starts
 *   again, or once a first version is heard where none had been. The newest
 *   500 marks of being told are kept (`TOLD_CAP`): a refusal older than those,
 *   still here, is told again, and with more than 500 still here some are
 *   each time the app starts. While home gives no word on the three of those
 *   made alike that go first, the others wait (HERD12).
 *
 * Kept for one pairing (`pairing`, the
 * link's id for it), and for its scope (`scope`, home's address and the
 * account home names at pairing, C751): another pairing starts from
 * nothing, unless it is to the same home and account (`readSent`, MP1), as
 * after a reinstall whose backup restores this record but not the pairing.
 * Bookkeeping, not
 * the record: lost, it only means sending again, which home answers as
 * unchanged, and keeping the written reflections home holds until then.
 */
import type { AskFor, KeyedStorage, Salvaged } from "@some-ui/core-utils"
import {
  assertNever,
  fnv1a,
  isRecord,
  jsonOf,
  onJson,
  openKept,
  sha256Hex,
  writeKept,
  writeText,
} from "@some-ui/core-utils"
import type { HomeSession } from "@some-ui/leetype"
import type { HomeHolds } from "@some-ui/voice-capture"

import type { Kept } from "@/lib/device-backend/handlers/shelf"
import type { SessionRecord } from "@/lib/tenant/types"

import { homeVersion } from "./home-version"
import type { Pairing } from "./model"

export const SENT_KEY = "some-ui.home.sent.v1"

export type Sent = {
  readonly pairing: string
  /** Home's address and the account home named at pairing (C751); absent when home named none. */
  readonly scope?: string
  /** The version of home last heard as this was read (RFA1): what refused what is refused here. */
  readonly home?: string
  /** What home didn't take that the person was told of, by `<kind>/<id>`, a shelf item's with its bytes' digest, or, of the app events, by home's version (`./refused-records`). */
  readonly refusedTold: Readonly<Record<string, string>>
  readonly sessions: Readonly<Record<string, string>>
  readonly shelf: Readonly<Record<string, string>>
  readonly refused: Readonly<Record<string, string>>
  readonly leetype: Readonly<Record<string, string>>
  readonly studio: Readonly<Record<string, string>>
  readonly reflections: Readonly<Record<string, string>>
  readonly prompts: Readonly<Record<string, string>>
  readonly notes: Readonly<Record<string, string>>
  readonly lens: Readonly<Record<string, string>>
  readonly korean: Readonly<Record<string, string>>
  readonly ideas: Readonly<Record<string, string>>
  readonly episodeNotes: Readonly<Record<string, string>>
  readonly videos: Readonly<Record<string, string>>
  readonly rustWeeks: Readonly<Record<string, string>>
  readonly interviewWeeks: Readonly<Record<string, string>>
  readonly rustPastes: Readonly<Record<string, string>>
  readonly roundLog: Readonly<Record<string, string>>
  /** What home said of each work span event (RR26): `held`, `refused`, or `again`, refused and to be offered again (RFA1). */
  readonly rustSpans: Readonly<Record<string, string>>
  readonly events: Readonly<Record<string, string>>
  /** Clock's records home holds, by id (`./clock`). */
  readonly clock: Readonly<Record<string, string>>
  /** `refused` for each app event home didn't take, by id (`./app-events`), while it is on the phone, or `again`, refused by another version of home than the one heard now (RFA1); ` first` after either where it went ahead of those made alike. */
  readonly appEvents: Readonly<Record<string, string>>
  /** Each note around a session (`./session-notes`), by `<kind>/<key>`: its fingerprint as home holds it, or `refused` and that. */
  readonly sessionNotes: Readonly<Record<string, string>>
}

type Store = KeyedStorage | null

const emptyFor = (pairing: string, scope: string | null): Sent => ({
  pairing,
  ...(scope === null ? {} : { scope }),
  refusedTold: {},
  sessions: {},
  shelf: {},
  refused: {},
  leetype: {},
  studio: {},
  reflections: {},
  prompts: {},
  notes: {},
  lens: {},
  korean: {},
  ideas: {},
  episodeNotes: {},
  videos: {},
  rustWeeks: {},
  interviewWeeks: {},
  rustPastes: {},
  roundLog: {},
  rustSpans: {},
  events: {},
  clock: {},
  appEvents: {},
  sessionNotes: {},
})

/** The string entries of `value`, and whether every entry was one. */
function stringsOf(value: unknown): Salvaged<Record<string, string>> {
  if (value === undefined) return { value: {}, whole: true }
  if (!isRecord(value)) return { value: {}, whole: false }
  const entries = Object.entries(value)
  const kept = entries.filter(
    (entry): entry is [string, string] => typeof entry[1] === "string"
  )
  return {
    value: Object.fromEntries(kept),
    whole: kept.length === entries.length,
  }
}

/**
 * Each kind's map, entry by entry: a value that is not an object is moved
 * aside, and so is one with a map or entry it could not read, before
 * anything is written over it.
 */
const readSentRecord = onJson((parsed): Salvaged<Sent> | null => {
  if (!isRecord(parsed) || typeof parsed.pairing !== "string") return null
  const refusedTold = stringsOf(parsed.refusedTold)
  const sessions = stringsOf(parsed.sessions)
  const shelf = stringsOf(parsed.shelf)
  const refused = stringsOf(parsed.refused)
  const leetype = stringsOf(parsed.leetype)
  const studio = stringsOf(parsed.studio)
  const reflections = stringsOf(parsed.reflections)
  const prompts = stringsOf(parsed.prompts)
  const notes = stringsOf(parsed.notes)
  const lens = stringsOf(parsed.lens)
  const korean = stringsOf(parsed.korean)
  const ideas = stringsOf(parsed.ideas)
  const episodeNotes = stringsOf(parsed.episodeNotes)
  const videos = stringsOf(parsed.videos)
  const rustWeeks = stringsOf(parsed.rustWeeks)
  const interviewWeeks = stringsOf(parsed.interviewWeeks)
  const rustPastes = stringsOf(parsed.rustPastes)
  const roundLog = stringsOf(parsed.roundLog)
  const rustSpans = stringsOf(parsed.rustSpans)
  const events = stringsOf(parsed.events)
  const clock = stringsOf(parsed.clock)
  const appEvents = stringsOf(parsed.appEvents)
  const sessionNotes = stringsOf(parsed.sessionNotes)
  return {
    value: {
      pairing: parsed.pairing,
      ...(typeof parsed.scope === "string" && parsed.scope !== ""
        ? { scope: parsed.scope }
        : {}),
      ...(typeof parsed.home === "string" ? { home: parsed.home } : {}),
      refusedTold: refusedTold.value,
      sessions: sessions.value,
      shelf: shelf.value,
      refused: refused.value,
      leetype: leetype.value,
      studio: studio.value,
      reflections: reflections.value,
      prompts: prompts.value,
      notes: notes.value,
      lens: lens.value,
      korean: korean.value,
      ideas: ideas.value,
      episodeNotes: episodeNotes.value,
      videos: videos.value,
      rustWeeks: rustWeeks.value,
      interviewWeeks: interviewWeeks.value,
      rustPastes: rustPastes.value,
      roundLog: roundLog.value,
      rustSpans: rustSpans.value,
      events: events.value,
      clock: clock.value,
      appEvents: appEvents.value,
      sessionNotes: sessionNotes.value,
    },
    whole: [
      refusedTold,
      sessions,
      shelf,
      refused,
      leetype,
      studio,
      reflections,
      prompts,
      notes,
      lens,
      korean,
      ideas,
      episodeNotes,
      videos,
      rustWeeks,
      interviewWeeks,
      rustPastes,
      roundLog,
      rustSpans,
      events,
      clock,
      appEvents,
      sessionNotes,
    ].every((kind) => kind.whole),
  }
})

/**
 * What this phone knows home holds under `pairing` (#3152): its record for
 * a pairing, null with no pairing, and `unread` while the phone's record of
 * its pairing is still being read (PO1), so a caller says what that means for
 * it: a store lets nothing go, and no screen says home hasn't something.
 */
export function sentUnder(
  storage: Store,
  pairing: Pairing
): Sent | "unread" | null {
  switch (pairing.kind) {
    case "reading": {
      return "unread"
    }
    case "unpaired": {
      return null
    }
    case "paired": {
      return readSent(storage, pairing.id)
    }
    default: {
      return assertNever(pairing)
    }
  }
}

/**
 * The same, for a reader that treats unread as nothing held and is right to:
 * a lane's counts, whose rows say
 * they are checking (`laneView`); a run and its watch, which run again once
 * it is read; the work tracker, told again then (`./rust-spans`); and
 * Studio's videos, whose reach is not known until then. Not for what a
 * screen says of home: a list that may be full, and My data's word sets, ask
 * `homeHolds` instead (PO1, #4198).
 */
export function heldUnder(storage: Store, pairing: Pairing): Sent | null {
  const sent = sentUnder(storage, pairing)
  return sent === "unread" ? null : sent
}

/** Whether `memory` (`sentUnder`) says home holds what `holds` looks for in it. */
export const homeHolds = (
  memory: ReturnType<typeof sentUnder>,
  holds: (memory: Sent) => boolean
): HomeHolds => {
  if (memory === "unread") return "unread"
  return memory !== null && holds(memory) ? "held" : "notHeld"
}

/** Where each pairing's scope is noted, as the link reads or makes it (MP1). */
const SCOPE_KEY = "some-ui.home.pairing-scope.v1"

/**
 * A pairing's scope: home's address and the account home named at pairing
 * (C751), or null when home named none.
 */
export const scopeOf = (base: string, account: string | null): string | null =>
  // An empty account names no account: never one scope two accounts share.
  account === null || account.trim() === "" ? null : `${base}#${account}`

/**
 * Notes `scope` for pairing `id` (MP1): the link's, as it reads the phone's
 * record or pairs. One pairing at a time is this phone's.
 */
export function notePairingScope(
  storage: Store,
  id: string,
  scope: string | null
): void {
  if (storage === null) return
  const now = JSON.stringify({ id, scope })
  try {
    if (storage.getItem(SCOPE_KEY) === now) return
  } catch {
    return
  }
  // Refused, the memory stays this pairing's alone, as every memory was
  // before MP1; nothing is lost but the carry-over.
  writeText(storage, SCOPE_KEY, now)
}

/** The scope noted for pairing `id`, or null. */
export function scopeOfPairing(storage: Store, id: string): string | null {
  if (storage === null) return null
  let raw: string | null
  try {
    raw = storage.getItem(SCOPE_KEY)
  } catch {
    return null
  }
  const noted = jsonOf(raw ?? "null")
  return isRecord(noted) && noted.id === id && typeof noted.scope === "string"
    ? noted.scope
    : null
}

/**
 * What this phone knows home holds under `pairing`; nothing, for another,
 * unless it is to the same home and account (MP1): the memory a reinstall's
 * backup restored, kept by another pairing of the same scope, is this one's.
 */
export function readSent(storage: Store, pairing: string): Sent {
  return underHome(readUnder(storage, pairing), homeVersion())
}

/** The memory kept here, whichever pairing it is under; null where there is none. */
export const lastSent = (storage: Store): Sent | null =>
  openKept<Sent | null>(storage, SENT_KEY, readSentRecord, null).value

/** Whether this phone keeps what a home it was paired with held. */
export function wasPaired(storage: Store): boolean {
  try {
    return (storage?.getItem(SENT_KEY) ?? null) !== null
  } catch {
    return true
  }
}

/** Whether `word`, home's answer for one record, is a refusal of it. */
const isRefusal = (word: string): boolean =>
  word === "refused" || word.startsWith("refused ")

const refusals = (record: Readonly<Record<string, string>>): boolean =>
  Object.values(record).some(isRefusal)

/** Whether `sent` remembers a refusal: of a kept shelf item, or of the rest. */
export const refusesAny = (sent: Sent): { shelf: boolean; rest: boolean } => ({
  shelf: Object.keys(sent.refused).length > 0,
  rest: [
    sent.ideas,
    sent.episodeNotes,
    sent.videos,
    sent.rustSpans,
    sent.appEvents,
    sent.sessionNotes,
  ].some(refusals),
})

/**
 * `sent` as it stands with home at `version` (RFA1): what another version
 * refused reads as not offered yet. Read so each time, so a run that began
 * before the version was heard, and writes back what it read, undoes nothing:
 * the version that refused goes with it.
 */
function underHome(sent: Sent, version: string | null): Sent {
  if (version === null || sent.home === version) return sent
  const answered = (
    record: Readonly<Record<string, string>>
  ): Record<string, string> =>
    keptOnly(record, (key) => !isRefusal(record[key] ?? ""))
  const orAgain = (
    record: Readonly<Record<string, string>>
  ): Record<string, string> =>
    Object.fromEntries(
      Object.entries(record).map(([key, word]) => [
        key,
        isRefusal(word) ? word.replace("refused", "again") : word,
      ])
    )
  return {
    ...sent,
    home: version,
    refused: {},
    ideas: answered(sent.ideas),
    episodeNotes: answered(sent.episodeNotes),
    videos: answered(sent.videos),
    sessionNotes: answered(sent.sessionNotes),
    // One of those made alike goes before the rest, another each version (`./app-events-send`).
    appEvents: orAgain(sent.appEvents),
    // Still refused to the tracker, which would read it as open (`./rust-spans`).
    rustSpans: orAgain(sent.rustSpans),
  }
}

/** The record as kept, whichever version of home refused what it did. */
function readUnder(storage: Store, pairing: string): Sent {
  const sent = openKept<Sent | null>(storage, SENT_KEY, readSentRecord, null)
  const scope = scopeOfPairing(storage, pairing)
  const value = sent.value
  if (value?.pairing === pairing) {
    return scope === null || value.scope === scope ? value : { ...value, scope }
  }
  if (value !== null && scope !== null && value.scope === scope) {
    return { ...value, pairing }
  }
  return emptyFor(pairing, scope)
}

/**
 * What a run carries of a record `sent` remembers by key (the study notes,
 * the grammar-lens record), and which of those keys still name something on
 * the phone, so `sent` forgets the rest.
 */
export type KeyedGoing<T> = {
  readonly going: ReadonlyArray<T>
  /** What home once said it holds and may leave next, to be asked of it again (AHD1, `./ask-ahead`). */
  readonly ahead?: ReadonlyArray<T>
  /** True for a key whose item is on the phone, or may be (unread). */
  readonly onPhone: (key: string) => boolean
  /** It couldn't be read, so `going` says nothing of what waits. */
  readonly unread?: true
}

/** For each map `sent` keeps only while its item is on the phone, which stay. */
export type Staying = {
  readonly reflections?: (key: string) => boolean
  readonly prompts?: (key: string) => boolean
  readonly notes?: (key: string) => boolean
  readonly lens?: (key: string) => boolean
  readonly korean?: (key: string) => boolean
  readonly events?: (key: string) => boolean
  readonly appEvents?: (key: string) => boolean
  readonly sessionNotes?: (key: string) => boolean
  readonly refusedTold?: (key: string) => boolean
}

/** `record` with only the keys `stays` keeps; all of them without it. */
function keptOnly(
  record: Readonly<Record<string, string>>,
  stays: ((key: string) => boolean) | undefined
): Record<string, string> {
  if (stays === undefined) return { ...record }
  return Object.fromEntries(
    Object.entries(record).filter(([key]) => stays(key))
  )
}

/** `record` without the keys `answered` holds. */
function without(
  record: Readonly<Record<string, string>>,
  answered: Readonly<Record<string, string>> | undefined
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(record).filter(([key]) => answered?.[key] === undefined)
  )
}

/**
 * `sent` with what home now holds added; unwritten, the next send repeats
 * it. A kept item is held or refused, never both: home's latest answer for
 * it replaces the other. The study notes and the Korean record keep
 * only the keys `stays` says are still on the phone: those stores let items
 * go at their caps, and one value in `localStorage` must not outgrow them.
 */
export function rememberSent(
  storage: Store,
  sent: Sent,
  more: Partial<Omit<Sent, "pairing">>,
  stays: Staying = {}
): Sent {
  const next: Sent = {
    pairing: sent.pairing,
    ...(sent.scope === undefined ? {} : { scope: sent.scope }),
    ...(sent.home === undefined ? {} : { home: sent.home }),
    // As kept now, not as `sent` was read: the person may put a notice away
    // while a run that read it earlier goes on.
    refusedTold: keptOnly(
      {
        ...readUnder(storage, sent.pairing).refusedTold,
        ...more.refusedTold,
      },
      stays.refusedTold
    ),
    sessions: { ...sent.sessions, ...more.sessions },
    shelf: { ...without(sent.shelf, more.refused), ...more.shelf },
    refused: { ...without(sent.refused, more.shelf), ...more.refused },
    leetype: { ...sent.leetype, ...more.leetype },
    studio: { ...sent.studio, ...more.studio },
    reflections: keptOnly(
      { ...sent.reflections, ...more.reflections },
      stays.reflections
    ),
    prompts: keptOnly({ ...sent.prompts, ...more.prompts }, stays.prompts),
    notes: keptOnly({ ...sent.notes, ...more.notes }, stays.notes),
    lens: keptOnly({ ...sent.lens, ...more.lens }, stays.lens),
    korean: keptOnly({ ...sent.korean, ...more.korean }, stays.korean),
    ideas: { ...sent.ideas, ...more.ideas },
    episodeNotes: { ...sent.episodeNotes, ...more.episodeNotes },
    videos: { ...sent.videos, ...more.videos },
    rustWeeks: { ...sent.rustWeeks, ...more.rustWeeks },
    interviewWeeks: { ...sent.interviewWeeks, ...more.interviewWeeks },
    rustPastes: { ...sent.rustPastes, ...more.rustPastes },
    // As stored now, not as the run began: a sitting home was found to lack
    // since is forgotten (`forgetSittings`), and stays so.
    roundLog: {
      ...(storage === null ? sent : readSent(storage, sent.pairing)).roundLog,
      ...more.roundLog,
    },
    rustSpans: { ...sent.rustSpans, ...more.rustSpans },
    events: keptOnly({ ...sent.events, ...more.events }, stays.events),
    clock: { ...sent.clock, ...more.clock },
    appEvents: keptOnly(
      { ...sent.appEvents, ...more.appEvents },
      stays.appEvents
    ),
    sessionNotes: keptOnly(
      { ...sent.sessionNotes, ...more.sessionNotes },
      stays.sessionNotes
    ),
  }
  // Unwritten (full): the next send carries these again, and home says
  // unchanged.
  writeKept(storage, SENT_KEY, next, readSentRecord)
  return next
}

/** Forgets that the home of `pairing` holds sittings `ids`: its list lacks them, or they are asked for again. */
export function forgetSittings(
  storage: Store,
  pairing: string,
  ids: ReadonlyArray<string>
): void {
  const sent = readSent(storage, pairing)
  const gone = new Set(ids)
  const roundLog = keptOnly(sent.roundLog, (id) => !gone.has(id))
  writeKept(storage, SENT_KEY, { ...sent, roundLog }, readSentRecord)
}

/**
 * A finished session's held entry: when it last changed and when it was
 * made. An entry holding only `updatedAt` names a copy home dated on
 * arrival (before paulgsc/server#630), so it reads as changed, and the
 * drain sends that session once more: its copy's patch dates home's.
 */
const heldEntryOf = (session: SessionRecord): string =>
  `${session.updatedAt} ${session.createdAt}`

/** The finished sessions home does not hold as they are now. */
export function sessionsToSend(
  local: ReadonlyArray<SessionRecord>,
  sent: Sent
): Array<SessionRecord> {
  return local.filter(
    (session) =>
      session.status === "completed" &&
      sent.sessions[session.id] !== heldEntryOf(session)
  )
}

/** A sessions-held entry for each of `sessions`, as copied now. */
export function sessionsHeld(
  sessions: ReadonlyArray<SessionRecord>
): Record<string, string> {
  return Object.fromEntries(sessions.map((s) => [s.id, heldEntryOf(s)]))
}

/**
 * Remembers under `pairing` that home holds each of `sessions` as it is,
 * when a let go or the clear read them back, as the drain remembers what it
 * sends: so this phone's screens know home's copy for one it let go (C2841).
 * Finished ones alone, as the drain sends. Called in that run of the link,
 * beside which no drain writes.
 */
export function rememberHeld(
  storage: Store,
  pairing: Pairing,
  sessions: ReadonlyArray<SessionRecord>
): void {
  const finished = sessions.filter((s) => s.status === "completed")
  if (pairing.kind !== "paired" || finished.length === 0) return
  rememberSent(storage, readSent(storage, pairing.id), {
    sessions: sessionsHeld(finished),
  })
}

/** `heldEntryOf` for a session offered again: `createdAt` stays its second word. */
const offeredEntryOf = (session: SessionRecord): string =>
  `${heldEntryOf(session)} again`

/**
 * Marks under `pairing` that home lost the finish of `sessions`, so the
 * drain's next run sends them again (`./offer-again`). A run under way, of
 * any lane that writes this memory back whole, may undo it: the next read
 * of home's sessions marks them again.
 */
export function markOffered(
  storage: Store,
  pairing: string,
  sessions: ReadonlyArray<SessionRecord>
): void {
  if (sessions.length === 0) return
  // Unwritten: the next read marks them again.
  rememberSent(storage, readSent(storage, pairing), {
    sessions: Object.fromEntries(
      sessions.map((s) => [s.id, offeredEntryOf(s)])
    ),
  })
}

/** Of `sessions`, the ids of those marked offered again as they are now. */
export const offeredIn = (
  sessions: ReadonlyArray<SessionRecord>,
  sent: Sent
): ReadonlySet<string> =>
  new Set(
    sessions
      .filter((s) => sent.sessions[s.id] === offeredEntryOf(s))
      .map((s) => s.id)
  )

/** A held entry for a log home keeps (`./leetype-log`): its events, by id. */
export function digestOf(session: {
  readonly events: ReadonlyArray<{ readonly id: string }>
}): string {
  const ids = session.events.map((event) => event.id)
  return `${String(ids.length)}:${String(fnv1a(ids.join("|")))}`
}

/** The finished LeetType sessions home does not hold as they are now. */
export function logToSend(
  sessions: ReadonlyArray<HomeSession>,
  sent: Sent
): Array<HomeSession> {
  return sessions.filter(
    (session) => sent.leetype[session.session] !== digestOf(session)
  )
}

export const shelfKeyOf = (item: Kept): string => `${item.activity}/${item.key}`

/**
 * A shelf-held entry for each of `items`: its bytes' digest and when they
 * were kept, to tell an edit, and one removed everywhere and kept again.
 */
export async function shelfHeld(
  items: ReadonlyArray<Kept>
): Promise<Record<string, string>> {
  const held: Array<[string, string]> = await Promise.all(
    items.map(async (item) => [
      shelfKeyOf(item),
      `${await sha256Hex(item.body)} ${item.savedAt}`,
    ])
  )
  return Object.fromEntries(held)
}

/**
 * The kept items home does not hold as they are now, with every item's
 * digest (`shelfHeld`), to remember home's answers by. An item home refused
 * as it is now is left out too, unless `refused` says to offer it again,
 * which the drain does not: a refused item goes once its bytes change, or
 * once home is another version (RFA1).
 */
export async function shelfToSend(
  kept: ReadonlyArray<Kept>,
  sent: Sent,
  refused: "skip" | "again" = "skip"
): Promise<{
  changed: Array<Kept>
  digests: Record<string, string>
  /** What an older build remembered as held by its bytes alone, as it is remembered now. */
  held: Record<string, string>
  /** The keys of those home refused as they are now. */
  turnedAway: ReadonlyArray<string>
}> {
  const digests = await shelfHeld(kept)
  const keys = kept.map(shelfKeyOf)
  const { held, turnedAway } = shelfAnswers(digests, sent)
  const settled = new Set(refused === "again" ? held : [...held, ...turnedAway])
  return {
    changed: kept.filter((item) => !settled.has(shelfKeyOf(item))),
    digests,
    held: Object.fromEntries(
      keys.filter((key) => held.includes(key)).map((key) => [key, digests[key]])
    ),
    turnedAway,
  }
}

/** Of kept items by their `digests` (`shelfHeld`), the keys of those home holds, and of those it refused, as they are now. */
export function shelfAnswers(
  digests: Readonly<Record<string, string>>,
  sent: Sent
): {
  readonly held: ReadonlyArray<string>
  readonly turnedAway: ReadonlyArray<string>
} {
  // An entry of an older build's names the bytes alone. It is not sent again:
  // home may have let the item go since, by a removal on another phone.
  const isIn = (
    entries: Readonly<Record<string, string>>,
    key: string
  ): boolean =>
    entries[key] === digests[key] || entries[key] === digests[key].split(" ")[0]
  const keys = Object.keys(digests)
  return {
    held: keys.filter((key) => isIn(sent.shelf, key)),
    turnedAway: keys.filter(
      (key) => !isIn(sent.shelf, key) && isIn(sent.refused, key)
    ),
  }
}

/**
 * Forgets that home held or refused this phone's own `key`, as the owner
 * removes it: an entry of an older build's names the bytes alone, so the
 * same lesson kept again before the next run would read as one home has.
 */
export function forgetShelfItem(
  storage: Store,
  pairing: string,
  key: string
): void {
  const sent = readSent(storage, pairing)
  const but = (
    entries: Readonly<Record<string, string>>
  ): Record<string, string> =>
    Object.fromEntries(Object.entries(entries).filter(([name]) => name !== key))
  // Unwritten, the next run lets it go with the row (`./drain`).
  writeKept(
    storage,
    SENT_KEY,
    { ...sent, shelf: but(sent.shelf), refused: but(sent.refused) },
    readSentRecord
  )
}

/**
 * How many sessions, kept items, written reflections and asks for the next
 * scene this phone knows home holds, and kept items home refused.
 */
export function heldCounts(sent: Sent): {
  sessions: number
  shelf: number
  refused: number
  reflections: number
  prompts: number
} {
  return {
    sessions: Object.keys(sent.sessions).length,
    shelf: Object.keys(sent.shelf).length,
    refused: Object.keys(sent.refused).length,
    reflections: Object.keys(sent.reflections).length,
    // The asks for the next scene only: Rust Rounds' asks share the home
    // kind (C2563) and are counted on its own lane.
    prompts: Object.keys(sent.prompts).filter((stamp) =>
      stamp.startsWith(`${"drama" satisfies AskFor}-`)
    ).length,
  }
}
