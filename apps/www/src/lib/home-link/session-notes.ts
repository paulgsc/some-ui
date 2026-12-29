/**
 * What this phone notes around a study session, going home as one part of the
 * one drain (`./drain`, LA15; #4281, C2927): each stop (`lib/session-stop`),
 * each session's path counts beside them, and its one-tap answers
 * (`lib/session-reflection`, C2928), one `PUT /session-notes/:kind/:key` each
 * (paulgsc/server `routes::session_notes`, docs/identity.md invariant 43).
 * Home keeps every version of each, and hands none on: not to the Jobs
 * mailbox, a routine or Drive (LA24).
 *
 * - **Once it has settled.** A stop goes once picked up, called done or
 *   lapsed, and again only when it changes; a session's counts once it is
 *   finished, cut short or gone from this phone, and again as they grow; its
 *   answers as they are given, changed, or all taken back (with none), and as
 *   they stood when their person let them go here, since home may hold others.
 * - **Named so home can match it.** Each carries when its session was made
 *   and, once this phone's copy of the session has an answer, home's own ids
 *   for it (`nameSessionNotes`; `forgetCopies` as a session leaves), and
 *   keeps them once the session has left.
 * - **Held** once home's answer carries the very note sent. One sent again is
 *   held by nobody from before it goes (`./drain`), so an answer that never
 *   came leaves it waiting, though it changes back.
 * - **Asked again as it leaves** (SS3, by `./leave-on-answer`). Home may have been put back from an
 *   older copy since it answered, so one that may leave (`olderNotes`,
 *   `answersToLeave`) is
 *   sent once more, and leaves only on that run's answer: home says it is
 *   unchanged, or takes it again.
 * - **A session's answers are asked after first** (NRB1): both phones write
 *   the one set, so a run that has any to send reads what stands on home. One
 *   home has had goes again only where home has none of that session's, or
 *   that very one without its names; where another phone's stands, given since, it stays.
 *   The read is of every session's answers, 200 a request, so a tap costs home
 *   one more request for each 200 sessions answered.
 * - **Refused** (`409`, `422`): kept here, and not offered again as it is
 *   until home is another version (RFA1, `./sent`).
 * - **A home that keeps none yet** (`404`): they wait, said to the native log
 *   once a launch, and the rest of the drain goes on.
 */
import type { HomeCall, KeyedStorage } from "@some-ui/core-utils"
import {
  canonicalJson,
  fingerprintOf,
  isRecord,
  localStorageOrNull,
  readAs,
} from "@some-ui/core-utils"
import { z } from "zod"

import type { SessionMatch } from "@/lib/session-match"
import type {
  Answers as Given,
  AnswersOwed,
  Reflection,
} from "@/lib/session-reflection"
import { reflections } from "@/lib/session-reflection"
import type { PathCounts, Stop } from "@/lib/session-stop"
import {
  allPathCounts,
  allStops,
  lapseStops,
  latestOf,
  letGoNotes,
  nameNotes,
  olderNotes,
} from "@/lib/session-stop"
import { homeIdsOf, readReceipt } from "@/lib/tenant/copy-receipt"
import type { SessionRecord } from "@/lib/tenant/types"

import type { HomeCopy } from "./home-copy"
import { pairing } from "./index"
import { untakenTold } from "./keyed-send"
import type { Answers } from "./leave-on-answer"
import type { EachSent, LogReport } from "./leetype-log"
import { entryCarries, sendEach } from "./leetype-log"
import type { Pairing } from "./model"
import type { KeyedGoing, Sent } from "./sent"
import { lastSent, readSent, wasPaired } from "./sent"
import { answerOrEnd } from "./shelf"

/** A session's answers as home is told them: none, once all are taken back. */
type AnswersNote = Omit<Reflection, "body"> & { readonly answers: Given }

/** One note as home is told it: `note` is the phone's own record. */
export type SessionNote = {
  readonly key: string
  /** `note`'s fingerprint, by which `./sent` knows it; an answers note's own first, then with its session's names (`answersNote`). */
  readonly as: string
  /** Home has had it as it is: sent again only by what stands there now. */
  readonly isHad?: true
} & (
  | { readonly kind: "stop"; readonly note: Stop }
  | { readonly kind: "paths"; readonly note: PathCounts }
  | { readonly kind: "answers"; readonly note: AnswersNote }
)

/** A stop's key on home: its session, and when it was. */
export const stopKey = ({
  sessionId,
  stoppedAt,
}: Pick<Stop, "sessionId" | "stoppedAt">): string =>
  `${sessionId}.${String(Date.parse(stoppedAt))}`

const stopNote = (note: Stop): SessionNote => ({
  kind: "stop",
  key: stopKey(note),
  as: fingerprintOf(note),
  note,
})

const pathsNote = (note: PathCounts): SessionNote => ({
  kind: "paths",
  key: note.sessionId,
  as: fingerprintOf(note),
  note,
})

function answersNote({
  body,
  answers,
  ...set
}: AnswersOwed & Partial<Reflection>): SessionNote {
  const given = body?.kind === "answers" ? body.answers : answers
  const note = { ...set, answers: given ?? {} }
  const { sessionCreatedAt: _made, homeSessionIds: _ids, ...itself } = note
  return {
    kind: "answers",
    key: note.sessionId,
    as: `${fingerprintOf(itself)} ${fingerprintOf(note)}`,
    note,
  }
}

/** What `said` says of a note, where it is of `note`: `itself`, named otherwise since, or `whole`. */
function saidOf(
  said: string | undefined,
  note: SessionNote
): "whole" | "itself" | null {
  if (said === undefined) return null
  if (said === note.as) return "whole"
  if (note.kind !== "answers") return null
  // A build before the two kept the whole one's alone.
  const [itself, whole] = note.as.split(" ")
  return said === whole
    ? "whole"
    : said.split(" ")[0] === itself
      ? "itself"
      : null
}

/**
 * Every note on this phone that has settled, as above, `sessions` being this
 * phone's: no counts while they aren't read (null).
 */
export function sessionNotesOf(
  sessions: ReadonlyArray<SessionRecord> | null
): Array<SessionNote> {
  const stops = allStops()
  const answers = reflections.answerSets()
  const unfinished = new Set(
    sessions?.filter((s) => s.status !== "completed").map((s) => s.id)
  )
  // Cut short is as good as finished: the screens finish it when next open.
  // Set back since it finished, it plays afresh, and its counts go again as
  // they grow.
  const isEnded = (sessionId: string): boolean => {
    if (!unfinished.has(sessionId)) return true
    const last = latestOf(stops, sessionId)
    return last?.outcome === "done" || last?.outcome === "lapsed"
  }
  return [
    ...stops.filter((stop) => stop.outcome !== "open").map(stopNote),
    ...(sessions === null ? [] : allPathCounts())
      .filter((counts) => isEnded(counts.sessionId))
      .map(pathsNote),
    ...answers.given.map(answersNote),
    ...answers.owed.map(answersNote),
  ]
}

/** `sent.sessionNotes`' key for a note. */
export const sessionNoteKey = ({
  kind,
  key,
}: Pick<SessionNote, "kind" | "key">): string => `${kind}/${key}`

/**
 * Whether a home may hold a set of answers from this phone: it is paired, or
 * keeps what a home once held. Never whether one was sent a given session's: a
 * full phone can't always note that, nor what home answered.
 */
export const mayHoldAnswers = (): boolean =>
  pairing().kind !== "unpaired" || wasPaired(localStorageOrNull())

const REFUSED = "refused "

/** Whether what `sent.sessionNotes` remembers of a note is that home holds it. */
export const isNoteHeld = (said: string): boolean => !said.startsWith(REFUSED)

const isHeld = (note: SessionNote, answers: Answers): boolean =>
  saidOf(answers[sessionNoteKey(note)], note) !== null

const isRefused = (note: SessionNote, answers: Answers): boolean => {
  const said = answers[sessionNoteKey(note)] ?? ""
  return (
    !isNoteHeld(said) && saidOf(said.slice(REFUSED.length), note) === "whole"
  )
}

/** Of `notes`, those home neither holds nor refused as they are now. */
export const sessionNotesToSend = (
  notes: ReadonlyArray<SessionNote>,
  sent: Sent
): Array<SessionNote> =>
  notes.filter(
    (note) =>
      !isHeld(note, sent.sessionNotes) && !isRefused(note, sent.sessionNotes)
  )

/** Of `notes`, those home refused as they are now. */
export const sessionNotesRefused = (
  notes: ReadonlyArray<SessionNote>,
  sent: Sent
): Array<SessionNote> =>
  notes.filter((note) => isRefused(note, sent.sessionNotes))

/**
 * A session a note here can be of: one on this phone, or, with home's id for
 * it, one that left (`lib/study-sessions/left`), which the receipt no longer has.
 */
export type NamedSession = Pick<SessionRecord, "id" | "createdAt"> & {
  readonly homeId?: string
}

/** Home's ids for the session `id`: from the copy receipt, and `sessions`. */
export function homeIdsHere(
  storage: KeyedStorage | null,
  sessions: ReadonlyArray<NamedSession>
): (id: string) => ReadonlyArray<string> {
  const receipt = storage === null ? {} : readReceipt(storage)
  const left = new Map(sessions.map(({ id, homeId }) => [id, homeId]))
  return (id) => {
    const homeId = left.get(id)
    return [
      ...homeIdsOf(receipt, id),
      // Its own id says nothing more.
      ...(homeId === undefined || homeId === id ? [] : [homeId]),
    ]
  }
}

/**
 * Names the session of each note here by what this phone knows of it: when it
 * was made, from `sessions`, and home's ids for it (`homeIdsHere`).
 */
export function nameSessionNotes(
  storage: KeyedStorage | null,
  sessions: ReadonlyArray<NamedSession>
): void {
  const made = new Map(sessions.map((s) => [s.id, s.createdAt]))
  const homeIds = homeIdsHere(storage, sessions)
  const matchOf = (sessionId: string): SessionMatch => {
    const sessionCreatedAt = made.get(sessionId)
    return {
      ...(sessionCreatedAt === undefined ? {} : { sessionCreatedAt }),
      homeSessionIds: homeIds(sessionId),
    }
  }
  nameNotes(matchOf)
  reflections.nameAnswers(matchOf)
}

/**
 * What a run under `pairing` carries, each open stop past its time lapsed and
 * each session named first: what home neither holds nor refused as it is now,
 * and what it held of those that may leave, to be asked again. Reads only
 * this phone.
 */
export function sessionNotesGoing(
  pairing: string,
  storage: KeyedStorage | null,
  sessions: ReadonlyArray<SessionRecord>
): KeyedGoing<SessionNote> {
  lapseStops(new Date())
  nameSessionNotes(storage, sessions)
  const notes = sessionNotesOf(sessions)
  const keys = new Set(notes.map(sessionNoteKey))
  const sent = readSent(storage, pairing)
  const older = olderNotes(isOneOf(sessions))
  const answers = reflections.answersToLeave(isOneOf(sessions))
  const leaving = [
    ...older.stops.map(stopNote),
    ...older.paths.map(pathsNote),
  ].filter((note) => isHeld(note, sent.sessionNotes))
  // Asked after again: the sets that may leave, and those named since. One
  // another phone's stands in the place of isn't: it waits here for nothing.
  const isPassed = reflections.passedAtHome()
  const mayGo = new Set(
    [...answers.given, ...answers.owed].map((s) => s.sessionId)
  )
  const had = notes.flatMap((note) =>
    note.kind === "answers" &&
    isHeld(note, sent.sessionNotes) &&
    (mayGo.has(note.key) ||
      saidOf(sent.sessionNotes[sessionNoteKey(note)], note) === "itself") &&
    !isPassed(note.note)
      ? [{ ...note, isHad: true as const }]
      : []
  )
  acked.clear()
  return {
    going: [...sessionNotesToSend(notes, sent), ...leaving, ...had],
    onPhone: (key) => keys.has(key),
  }
}

const isOneOf = (
  sessions: ReadonlyArray<SessionRecord>
): ((sessionId: string) => boolean) => {
  const ids = new Set(sessions.map((session) => session.id))
  return (sessionId) => ids.has(sessionId)
}

/** A stop or a set of answers as home holds it, by home's own answer. */
type NoteAtHome = {
  readonly id: string
  readonly revision: number
  readonly writtenAt: string
  readonly note: unknown
}

/** What home said in this run that it holds, by id: what stood as it was read, then this phone's own as home took them. */
const acked = new Map<string, NoteAtHome>()

/** This phone's copy of home's (`./session-notes-copy`): what it holds, and what hears, at a run's end, what home said it holds. */
let copyHere: Pick<HomeCopy, "held" | "adopt"> = {
  held: () => [],
  adopt: () => undefined,
}
export const overNotesCopy = (copy: typeof copyHere): void => {
  copyHere = copy
}

const ACK = z.object({
  entry: z.object({ writtenAt: z.string(), revision: z.number() }),
})

/** `GET /session-notes/:kind`: each note at its newest, in the order written. */
export const NOTES_PAGE = z.object({
  entries: z.array(
    z.object({
      key: z.string(),
      revision: z.number(),
      body: z.record(z.string(), z.unknown()),
      writtenAt: z.string(),
    })
  ),
  next: z.number(),
  more: z.boolean(),
})

/**
 * Whether home has said it holds a set of answers of this phone's as it is
 * now, under the pairing held now, or, while that is still read, the one it
 * was sent by; one reading, for one look.
 */
export function answersHeldAtHome(
  now: Pairing = pairing()
): (set: AnswersOwed) => boolean {
  const storage = localStorageOrNull()
  if (now.kind === "unpaired") return () => false
  const sent =
    now.kind === "paired" ? readSent(storage, now.id) : lastSent(storage)
  return (set) => sent !== null && isHeld(answersNote(set), sent.sessionNotes)
}

/**
 * Keeps in the copy of home's what home said it now holds, so a screen shows
 * no older word of home's in its place (NRB1). Then lets go of the older of
 * those home said, in this run (`answers`), it holds as they are now (SS3).
 */
export function letGoHeldSessionNotes(
  answers: Answers,
  sessions: ReadonlyArray<SessionRecord>
): void {
  if (acked.size > 0) copyHere.adopt([...acked.values()])
  acked.clear()
  letGoNotes(
    {
      stop: (stop) => isHeld(stopNote(stop), answers),
      paths: (counts) => isHeld(pathsNote(counts), answers),
    },
    isOneOf(sessions)
  )
  const isAnswersHeld = (set: Parameters<typeof answersNote>[0]): boolean => {
    const note = answersNote(set)
    // Named anew while it went, home has yet to hear the name.
    return saidOf(answers[sessionNoteKey(note)], note) === "whole"
  }
  reflections.letGoAnswers(
    { given: isAnswersHeld, owed: isAnswersHeld },
    isOneOf(sessions)
  )
}

/** Home not taking one, said to the native log. */
const untaken = untakenTold("Session notes (send to home)", {
  unkept:
    "Home doesn't keep what is noted around a session yet, so it waits on this phone until home runs a newer version.",
  refused:
    "Home didn't take what was noted around a session, so it stays on this phone.",
})

/** What stands on home of one session's answers. */
type Standing = {
  readonly body: Readonly<Record<string, unknown>>
  readonly revision: number
  readonly writtenAt: string
}

/** What stands on home of each session's answers, by key; null where it can't be read, which `report` says when that ends the run. */
async function answersStanding(
  send: HomeCall,
  report: LogReport
): Promise<ReadonlyMap<string, Standing> | null> {
  const standing = new Map<string, Standing>()
  // From the first: one put back from an older copy counts from lower.
  for (let after = 0; ;) {
    const path = `/session-notes/answers?after=${String(after)}`
    const answer = await answerOrEnd(send, report, "GET", path)
    const page = answer?.status === 200 ? readAs(NOTES_PAGE, answer.body) : null
    if (page === null) return null
    for (const { key, body, revision, writtenAt } of page.entries) {
      standing.set(key, { body, revision, writtenAt })
      const id = sessionNoteKey({ kind: "answers", key })
      acked.set(id, { id, revision, writtenAt, note: body })
    }
    if (!page.more || page.next <= after) return standing
    after = page.next
  }
}

/** Whether `standing`, on home, is `note` as this phone gave it, named or not. */
const isItself = (
  { note }: Extract<SessionNote, { kind: "answers" }>,
  standing: unknown
): boolean =>
  isRecord(standing) &&
  standing.id === note.id &&
  standing.createdAt === note.createdAt

/**
 * Whether what is `there` on home now stood before `each` did: home was put
 * back from an older copy, and nothing given since.
 */
function isPutBack(
  each: Extract<SessionNote, { kind: "answers" }>,
  there: Standing
): boolean {
  const id = sessionNoteKey(each)
  const had = copyHere.held().find((held) => held.id === id)
  return (
    had !== undefined &&
    isItself(each, had.note) &&
    typeof had.revision === "number" &&
    had.revision > there.revision &&
    Date.parse(String(had.writtenAt)) > Date.parse(there.writtenAt)
  )
}

/**
 * Of `going`, those to send now: a set of answers only by what stands on home
 * (above), which `report` says it couldn't read when that ends the run. One
 * that stands there as it is is `answered` by that.
 */
async function answersLast(
  going: ReadonlyArray<SessionNote>,
  send: HomeCall,
  report: LogReport,
  answered: (key: string, said: string) => void
): Promise<ReadonlyArray<SessionNote>> {
  if (!going.some(({ kind }) => kind === "answers")) return going
  const standing = await answersStanding(send, report)
  if (report.unreachable || report.forgotten) return []
  return going.filter((each) => {
    if (each.kind !== "answers") return true
    if (standing === null) return each.isHad !== true
    const there = standing.get(each.key)
    if (there === undefined) return true
    if (canonicalJson(there.body) === canonicalJson(each.note)) {
      answered(sessionNoteKey(each), each.as)
      return false
    }
    return (
      each.isHad !== true ||
      isItself(each, there.body) ||
      isPutBack(each, there)
    )
  })
}

/**
 * Sends `going` (`sendEach`), its answers by what stands on home (above); `answered` hears what `sent.sessionNotes`
 * should remember of each home held or refused.
 */
export async function sendSessionNotes(
  going: ReadonlyArray<SessionNote>,
  send: HomeCall,
  report: LogReport,
  answered: (key: string, said: string) => void
): Promise<void> {
  const how: EachSent<SessionNote> = {
    path: ({ kind, key }) =>
      `/session-notes/${kind}/${encodeURIComponent(key)}`,
    body: ({ note }) => note,
    heldAs: (each, text, body) => {
      if (!entryCarries(body, text)) return Promise.resolve(null)
      const key = sessionNoteKey(each)
      const entry = readAs(ACK, body)?.entry
      if (each.kind !== "paths" && entry !== undefined)
        acked.set(key, { id: key, ...entry, note: each.note })
      return Promise.resolve([key, each.as])
    },
    refused: (each, status) => {
      answered(sessionNoteKey(each), `${REFUSED}${each.as}`)
      untaken(sessionNoteKey(each), status)
    },
    unkept: (each) => {
      untaken(sessionNoteKey(each), 404)
    },
  }
  const now = await answersLast(going, send, report, answered)
  await sendEach(now, how, send, report, answered)
}
