/**
 * What this phone notes around a study session, going home as one part of the
 * one drain (`./drain`, LA15; #4281, C2927): each stop (`lib/session-stop`),
 * each session's path counts beside them, and each session's one-tap answers
 * (`lib/session-reflection`), one `PUT /session-notes/:kind/:key` each
 * (paulgsc/server `routes::session_notes`, docs/identity.md invariant 43).
 * Home keeps every version of each, and hands none to the Jobs mailbox.
 *
 * - **Once it has settled.** A stop goes once picked up, called done or
 *   lapsed, and again only when its reason changes; a session's counts once
 *   it isn't being played, and again once it is opened after; its answers as
 *   given, changed or all taken back.
 * - **Held** once home's answer carries the very note sent. Only then may one
 *   leave, past the newest few (`letGoNotes`, `trimOffline`), and one a session
 *   can still add to stays while the session is on this phone.
 * - **Refused** (`409`, `422`): kept here, and not offered again as it is
 *   until home is another version (RFA1, `./sent`).
 * - **A home that keeps none yet** (`404`): they wait, said to the native log
 *   once a launch, and the rest of the drain goes on.
 *
 * A note names its session by this phone's id, which home doesn't keep for
 * the session itself, so the session's start goes with it when known
 * (`sessionCreatedAt`): another phone finds the session by that.
 */
import type { HomeCall } from "@some-ui/core-utils"

import type { Reflection } from "@/lib/session-reflection"
import type { PathCounts, Stop } from "@/lib/session-stop"
import type { SessionRecord } from "@/lib/tenant/types"

import { untakenTold } from "./keyed-send"
import type { EachSent, LogReport } from "./leetype-log"
import { entryCarries, sendEach } from "./leetype-log"
import type { Sent } from "./sent"
import { fingerprintOf } from "./sent"

/** What home's `PUT /session-notes/:kind/:key` takes as `kind`. */
type SessionNoteKind = "stop" | "paths" | "answers"

export type SessionNote = {
  readonly kind: SessionNoteKind
  readonly key: string
  /** The phone's own record, by which home is known to hold it as it is. */
  readonly note: { readonly sessionId: string }
  /** When its session was made, ISO; null when this phone no longer knows. */
  readonly sessionCreatedAt: string | null
}

/** What this phone keeps of them, and its sessions: null while not read. */
export type SessionNotesHere = {
  readonly stops: ReadonlyArray<Stop>
  readonly paths: ReadonlyArray<PathCounts>
  readonly answers: ReadonlyArray<Reflection>
  readonly sessions: ReadonlyArray<SessionRecord> | null
}

const stopKey = (stop: Stop): string =>
  `${stop.sessionId}.${String(Date.parse(stop.stoppedAt))}`

/** The answers as home is told them: none, once all were taken back. */
function answersNote({ body, ...said }: Reflection): SessionNote["note"] {
  const note = { ...said, answers: body.kind === "answers" ? body.answers : {} }
  return note
}

/** Every note here that has settled, as above. */
export function sessionNotesOf(here: SessionNotesHere): Array<SessionNote> {
  const { sessions } = here
  const made = new Map(sessions?.map((s) => [s.id, s]))
  const noteOf = (
    kind: SessionNoteKind,
    key: string,
    note: { readonly sessionId: string }
  ): SessionNote => ({
    kind,
    key,
    note,
    sessionCreatedAt: made.get(note.sessionId)?.createdAt ?? null,
  })
  const isPlayed = (id: string): boolean =>
    sessions !== null && (made.get(id)?.status ?? "completed") === "completed"
  return [
    ...here.stops
      .filter((stop) => stop.outcome !== "open")
      .map((stop) => noteOf("stop", stopKey(stop), stop)),
    ...here.paths
      .filter((counts) => isPlayed(counts.sessionId))
      .map((counts) => noteOf("paths", counts.sessionId, counts)),
    ...here.answers.map((each) =>
      noteOf("answers", each.sessionId, answersNote(each))
    ),
  ]
}

/** `sent.sessionNotes`' key for a note. */
export const sessionNoteKey = ({ kind, key }: SessionNote): string =>
  `${kind}/${key}`

const REFUSED = "refused "

/** Whether what `sent.sessionNotes` remembers of a note is that home holds it. */
export const isNoteHeld = (said: string): boolean => !said.startsWith(REFUSED)

const isHeld = (note: SessionNote, sent: Sent): boolean =>
  sent.sessionNotes[sessionNoteKey(note)] === fingerprintOf(note.note)

const isRefused = (note: SessionNote, sent: Sent): boolean =>
  sent.sessionNotes[sessionNoteKey(note)] ===
  `${REFUSED}${fingerprintOf(note.note)}`

/** Of `notes`, those home neither holds nor refused as they are now. */
export const sessionNotesToSend = (
  notes: ReadonlyArray<SessionNote>,
  sent: Sent
): Array<SessionNote> =>
  notes.filter((note) => !isHeld(note, sent) && !isRefused(note, sent))

/** Of `notes`, those home refused as they are now. */
export const sessionNotesRefused = (
  notes: ReadonlyArray<SessionNote>,
  sent: Sent
): Array<SessionNote> => notes.filter((note) => isRefused(note, sent))

/** What of `here` home holds as it is now, for the stores that may let it go. */
export function sessionNotesHeld(
  here: SessionNotesHere,
  sent: Sent
): {
  readonly stop: (stop: Stop) => boolean
  readonly paths: (counts: PathCounts) => boolean
  /** The ids of the sets of answers. */
  readonly answers: ReadonlySet<string>
} {
  const held = sessionNotesOf(here).filter((note) => isHeld(note, sent))
  const has = new Set(held.map(sessionNoteKey))
  return {
    stop: (stop) => has.has(`stop/${stopKey(stop)}`),
    paths: ({ sessionId }) => has.has(`paths/${sessionId}`),
    answers: new Set(
      here.answers
        .filter(({ sessionId }) => has.has(`answers/${sessionId}`))
        .map(({ id }) => id)
    ),
  }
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
    body: ({ note, sessionCreatedAt }) => ({
      ...note,
      ...(sessionCreatedAt === null ? {} : { sessionCreatedAt }),
    }),
    heldAs: (each, text, body) =>
      Promise.resolve(
        entryCarries(body, text)
          ? [sessionNoteKey(each), fingerprintOf(each.note)]
          : null
      ),
    refused: (each, status) => {
      answered(sessionNoteKey(each), `${REFUSED}${fingerprintOf(each.note)}`)
      untaken(sessionNoteKey(each), status)
    },
    unkept: (each) => {
      untaken(sessionNoteKey(each), 404)
    },
  }
  await sendEach(going, how, send, report, answered)
}
