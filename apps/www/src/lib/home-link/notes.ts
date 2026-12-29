/**
 * The study notes part of the one drain (`./drain`, LA15; HF5 #2180): the
 * text this phone keeps beside a soundbite (its record) and beside a
 * LeetType spoken answer (its note), each PUT once to home's study notes
 * (paulgsc/server `routes::study_notes`, docs/identity.md invariant 30) and
 * counted as home's only when home's answer names the very bytes sent, by
 * their SHA-256, or its own record says all that was noted (SNH1). What was
 * noted never changes on the phone, so `sent.notes` holding its key is home
 * holding it. Their audio goes as voice notes (`./voice-copy`).
 *
 * **SNH1 (promise): a soundbite's record home holds is counted as home's,
 * whatever this phone has marked on the soundbite since.**
 *
 * - _Claim:_ home keeps a record once and refuses other bytes under its id
 *   (`409`). A soundbite's is sent with its marks (`IS_MARK`), which change;
 *   refused, it is read back, and held when home's says all that was noted.
 *   So it leaves this phone and makes room (LG1, HF5), and home's stays as it
 *   was first sent.
 * - _Family:_ why this phone doesn't know home holds it (its answer lost,
 *   paired afresh) × the marks as it was first sent × the marks now × how
 *   home answers the read (its records, none served, unreadable, no answer) ×
 *   whether home's says the same of what was noted.
 * - _Proof:_ `__tests__/notes.test.ts`.
 * - _Tolerance:_ home doesn't hear that one was redone after its record was
 *   first sent, as of any soundbite. Home lists its newest 1,000. One past
 *   those, or on a home that doesn't serve the read, stays on the phone,
 *   refused, as before.
 *
 * Phone to home only, but for that read. What home holds is what may leave
 * the phone to make room at a store's cap (`notesAtHome`, which
 * `./voice-held` hands the stores); nothing here lets anything go.
 */
import type { HomeCall } from "@some-ui/core-utils"
import {
  canonicalJson,
  isRecord,
  jsonOf,
  localStorageOrNull,
  readAs,
  sha256Hex,
} from "@some-ui/core-utils"
import type { Soundbite } from "@some-ui/soundbites"
import type { HomeHolds } from "@some-ui/voice-capture"
import { z } from "zod"

import type { LeetypeTakeNote } from "@/lib/leetype-takes"

import { askedUnder } from "./ask-ahead"
import { pairing } from "./index"
import type { EachSent, LogReport } from "./leetype-log"
import { sendEach } from "./leetype-log"
import type { Sent } from "./sent"
import { homeHolds, sentUnder } from "./sent"
import { answerOrEnd } from "./shelf"

/** What home's `PUT /study-notes/:kind/:id` takes as `kind`. */
export type NoteKind = "soundbite" | "leetype"

/** One note as home is told it: its body is the phone's own record. */
export type StudyNote = {
  readonly kind: NoteKind
  readonly id: string
  readonly body: unknown
}

/** `sent.notes`' key for a note. */
const noteKey = (kind: NoteKind, id: string): string => `${kind}:${id}`

/** The same, of a note. */
export const studyNoteKey = ({ kind, id }: StudyNote): string =>
  noteKey(kind, id)

/** Each soundbite's record and each answer's note, as home is told them. */
export function notesOf(
  bites: ReadonlyArray<Soundbite>,
  answers: ReadonlyArray<LeetypeTakeNote>
): Array<StudyNote> {
  return [
    ...bites.map((bite) => ({
      kind: "soundbite" as const,
      id: bite.id,
      body: bite,
    })),
    ...answers.map((note) => ({
      kind: "leetype" as const,
      id: note.id,
      body: note,
    })),
  ]
}

/** The notes home does not hold yet. */
export function notesToSend(
  notes: ReadonlyArray<StudyNote>,
  sent: Sent
): Array<StudyNote> {
  return notes.filter((note) => !(noteKey(note.kind, note.id) in sent.notes))
}

/**
 * Whether a key `sent.notes` remembers names a note still on the phone: one
 * of `notes`, or any soundbite's while their store is unread (`bitesRead`
 * false: their page not loaded in this run, or their list failed).
 */
export function notesOnPhone(
  notes: ReadonlyArray<StudyNote>,
  bitesRead: boolean
): (key: string) => boolean {
  const keys = new Set(notes.map((note) => noteKey(note.kind, note.id)))
  const bite = noteKey("soundbite", "")
  return (key) => keys.has(key) || (!bitesRead && key.startsWith(bite))
}

/** The SHA-256 home's answer names for the note it holds, if any. */
function heldSha(body: string): string | null {
  const answer = jsonOf(body)
  if (!isRecord(answer) || !isRecord(answer.note)) return null
  return typeof answer.note.sha256 === "string" ? answer.note.sha256 : null
}

/**
 * Which of a soundbite's fields the phone marks on it after it is kept; the
 * others are what was noted as it was said. Typed by field, so a new one
 * says which it is.
 */
const IS_MARK: Readonly<Record<keyof Soundbite, boolean>> = {
  id: false,
  recordedAt: false,
  durationMs: false,
  mimeType: false,
  bytes: false,
  context: false,
  standing: true,
  setAsideAt: true,
  deletedAt: true,
  onHome: true,
}
const MARKS: ReadonlySet<string> = new Set(
  Object.entries(IS_MARK).flatMap(([field, mark]) => (mark ? [field] : []))
)

/** What a soundbite's record says was noted, its marks left out; null when it is no record. */
const notedIn = (body: unknown): string | null =>
  isRecord(body)
    ? canonicalJson(
        Object.fromEntries(
          Object.entries(body).filter(([field]) => !MARKS.has(field))
        )
      )
    : null

/** `GET /study-notes/soundbite`: each record as its phone sent it. */
const RECORDS = z.object({
  notes: z.array(z.object({ id: z.string(), note: z.unknown() })),
})

/** What home's records of the soundbites say was noted, by id; null when home gave none to read, or didn't answer (`report`). */
async function notedOnHome(
  send: HomeCall,
  report: LogReport
): Promise<ReadonlyMap<string, string | null> | null> {
  const answer = await answerOrEnd(
    send,
    report,
    "GET",
    "/study-notes/soundbite"
  )
  if (answer?.status !== 200) return null
  const records = readAs(RECORDS, answer.body)
  return records === null
    ? null
    : new Map(records.notes.map(({ id, note }) => [id, notedIn(note)]))
}

/**
 * How one run of `sendEach` sends a note: counted held once home names its
 * bytes or, for a soundbite's home refused, holds all that was noted (SNH1),
 * by one read of home's records.
 */
export const noteSent = (): EachSent<StudyNote> => {
  let read: ReturnType<typeof notedOnHome> | null = null
  return {
    path: (note): string =>
      `/study-notes/${note.kind}/${encodeURIComponent(note.id)}`,
    body: (note): unknown => note.body,
    heldAs: async (note, text, body): Promise<[string, string] | null> => {
      const sha = await sha256Hex(text)
      return heldSha(body) === sha ? [noteKey(note.kind, note.id), sha] : null
    },
    heldAlready: async (
      note,
      text,
      send,
      report
    ): Promise<[string, string] | null> => {
      if (note.kind !== "soundbite") return null
      read ??= notedOnHome(send, report)
      const noted = notedIn(note.body)
      return noted !== null && (await read)?.get(note.id) === noted
        ? [noteKey(note.kind, note.id), await sha256Hex(text)]
        : null
    },
  }
}

/** Sends `going` (`sendEach`), several sends of one run by one `as`; `held` hears each key `sent.notes` should remember. */
export async function sendNotes(
  going: ReadonlyArray<StudyNote>,
  send: HomeCall,
  report: LogReport,
  held: (key: string, digest: string) => void,
  as: EachSent<StudyNote> = noteSent()
): Promise<void> {
  await sendEach(going, as, send, report, held)
}

/**
 * Whether the paired home holds each note of `kind`, as this phone last
 * heard: none while unpaired. One reading, made once per look at a store.
 */
export function notesAtHome(kind: NoteKind): (id: string) => HomeHolds {
  const sent = sentUnder(localStorageOrNull(), pairing())
  return (id) => homeHolds(sent, (memory) => noteKey(kind, id) in memory.notes)
}

/**
 * Whether the paired home has said it holds each note of `kind` since the app
 * started (AHD1), and nothing it said since takes that back. Asked as
 * `notesAtHome` is.
 */
export function notesSaidAtHome(kind: NoteKind): (id: string) => boolean {
  const paired = pairing()
  if (paired.kind !== "paired") return () => false
  const asked = askedUnder(paired.id)
  const holds = notesAtHome(kind)
  return (id) => asked.has(noteKey(kind, id)) && holds(id) === "held"
}
