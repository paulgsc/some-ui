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
 * - **Refused** (`409`, `422`): kept here, and not offered again as it is
 *   until home is another version (RFA1, `./sent`).
 * - **A home that keeps none yet** (`404`): they wait, said to the native log
 *   once a launch, and the rest of the drain goes on.
 */
import type { HomeCall, KeyedStorage } from "@some-ui/core-utils"
import { fingerprintOf, localStorageOrNull } from "@some-ui/core-utils"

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
  letGoNotes,
  nameNotes,
  olderNotes,
} from "@/lib/session-stop"
import { homeIdsOf, readReceipt } from "@/lib/tenant/copy-receipt"
import type { SessionRecord } from "@/lib/tenant/types"

import { pairing } from "./index"
import { untakenTold } from "./keyed-send"
import type { Answers } from "./leave-on-answer"
import type { EachSent, LogReport } from "./leetype-log"
import { entryCarries, sendEach } from "./leetype-log"
import type { KeyedGoing, Sent } from "./sent"
import { readSent, wasPaired } from "./sent"

/** A session's answers as home is told them: none, once all are taken back. */
type AnswersNote = Omit<Reflection, "body"> & { readonly answers: Given }

/** One note as home is told it: `note` is the phone's own record. */
export type SessionNote = {
  readonly key: string
  /** `note`'s fingerprint, by which `./sent` knows it. */
  readonly as: string
} & (
  | { readonly kind: "stop"; readonly note: Stop }
  | { readonly kind: "paths"; readonly note: PathCounts }
  | { readonly kind: "answers"; readonly note: AnswersNote }
)

const stopNote = (note: Stop): SessionNote => ({
  kind: "stop",
  key: `${note.sessionId}.${String(Date.parse(note.stoppedAt))}`,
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
  return {
    kind: "answers",
    key: note.sessionId,
    as: fingerprintOf(note),
    note,
  }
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
    const last = stops.find((stop) => stop.sessionId === sessionId)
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
  answers[sessionNoteKey(note)] === note.as

const isRefused = (note: SessionNote, answers: Answers): boolean =>
  answers[sessionNoteKey(note)] === `${REFUSED}${note.as}`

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
 * Names the session of each note here by what this phone knows of it: when it
 * was made, from `sessions`, and home's ids for it, from the copy receipt.
 */
export function nameSessionNotes(
  storage: KeyedStorage | null,
  sessions: ReadonlyArray<SessionRecord>
): void {
  const made = new Map(sessions.map((s) => [s.id, s.createdAt]))
  const receipt = storage === null ? {} : readReceipt(storage)
  const matchOf = (sessionId: string): SessionMatch => {
    const sessionCreatedAt = made.get(sessionId)
    return {
      ...(sessionCreatedAt === undefined ? {} : { sessionCreatedAt }),
      homeSessionIds: homeIdsOf(receipt, sessionId),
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
    ...answers.given.map(answersNote),
    ...answers.owed.map(answersNote),
  ].filter((note) => isHeld(note, sent.sessionNotes))
  return {
    going: [...sessionNotesToSend(notes, sent), ...leaving],
    onPhone: (key) => keys.has(key),
  }
}

const isOneOf = (
  sessions: ReadonlyArray<SessionRecord>
): ((sessionId: string) => boolean) => {
  const ids = new Set(sessions.map((session) => session.id))
  return (sessionId) => ids.has(sessionId)
}

/**
 * Lets go of the older of those home said, in this run (`answers`), it holds
 * as they are now (SS3).
 */
export function letGoHeldSessionNotes(
  answers: Answers,
  sessions: ReadonlyArray<SessionRecord>
): void {
  letGoNotes(
    {
      stop: (stop) => isHeld(stopNote(stop), answers),
      paths: (counts) => isHeld(pathsNote(counts), answers),
    },
    isOneOf(sessions)
  )
  const isAnswersHeld = (set: Parameters<typeof answersNote>[0]): boolean =>
    isHeld(answersNote(set), answers)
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

/**
 * Sends `going` (`sendEach`); `answered` hears what `sent.sessionNotes`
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
    heldAs: (each, text, body) =>
      Promise.resolve(
        entryCarries(body, text) ? [sessionNoteKey(each), each.as] : null
      ),
    refused: (each, status) => {
      answered(sessionNoteKey(each), `${REFUSED}${each.as}`)
      untaken(sessionNoteKey(each), status)
    },
    unkept: (each) => {
      untaken(sessionNoteKey(each), 404)
    },
  }
  await sendEach(going, how, send, report, answered)
}
