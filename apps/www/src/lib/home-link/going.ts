/**
 * What this phone holds for the drain (`./drain`): its sessions and kept
 * shelf items, its finished LeetType sessions, Studio's sittings and
 * answers, its written reflections, its asks for the next scene, the study
 * notes (`./notes`) and the grammar-lens record (`./lens-record`), each read
 * from the phone alone, and the LeetType, Studio, reflection, ask, note and
 * lens parts already narrowed to what home does not hold as it is now
 * (`./sent`). Nothing here sends; it lets go of a written reflection
 * (`letGoHeldReflections`, LA16), of a sitting's answer home gave back
 * (`studioGoing`, SFL1) and of an ask home holds, with the scene
 * notes it named (`letGoHeldPrompts`, LA18).
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import type { HomeSession } from "@some-ui/leetype"
import type { KoreanEntry } from "@some-ui/topik"

import { deviceBackend } from "@/lib/device-backend/boot"
import type { Kept } from "@/lib/device-backend/handlers/shelf"
import { everyKept } from "@/lib/device-backend/handlers/shelf"
import type { PendingAsk } from "@/lib/scene-ask"
import { sceneAsks } from "@/lib/scene-ask"
import { phoneSceneVoice } from "@/lib/scene-voice"
import { reflections } from "@/lib/session-reflection"
import { isCleared } from "@/lib/session-reflection/policy"
import { allPathCounts, allStops, letGoNotes } from "@/lib/session-stop"
import { soundbiteKeeping } from "@/lib/soundbite-keeping"
import { studioKeeping } from "@/lib/studio-keeping"
import { sessionsRepository } from "@/lib/tenant/queries"
import type { SessionRecord } from "@/lib/tenant/types"

import { pairing as pairedWith } from "./index"
import { koreanKey, koreanToSend } from "./korean-record"
import { finishedOnPhone } from "./leetype-log"
import type { LensEntry } from "./lens-record"
import { lensKey, lensToSend } from "./lens-record"
import type { StudyNote } from "./notes"
import { notesOf, notesOnPhone, notesToSend } from "./notes"
import { heldPrompts, promptsToSend } from "./prompts"
import type { Written } from "./reflections"
import { heldWritten, writtenToSend } from "./reflections"
import type { KeyedGoing, Sent } from "./sent"
import { logToSend, readSent } from "./sent"
import type { SessionNote, SessionNotesHere } from "./session-notes"
import {
  sessionNoteKey,
  sessionNotesHeld,
  sessionNotesOf,
  sessionNotesToSend,
} from "./session-notes"
import type { StudioGoing } from "./studio-log"
import {
  letGoReports,
  NO_STUDIO,
  studioReportsOnPhone,
  studioToSend,
} from "./studio-log"

/** This phone's sessions and kept items. Reads only this phone. */
export async function readPhone(): Promise<{
  local: Array<SessionRecord>
  kept: Array<Kept>
}> {
  const local = await sessionsRepository.list()
  const { context } = await deviceBackend()
  return { local, kept: await everyKept(context.db) }
}

/**
 * What a run under `pairing` carries of this phone's finished LeetType
 * sessions, in their home form: what home doesn't hold as it is now; none
 * when the session log can't be read. Reads only this phone.
 */
export async function logGoing(
  pairing: string,
  storage: KeyedStorage | null
): Promise<Array<HomeSession>> {
  return logToSend(
    finishedOnPhone(await import("@some-ui/leetype")),
    readSent(storage, pairing)
  )
}

/**
 * What a run under `pairing` carries of Studio's time log and answers:
 * the sittings home doesn't hold as they are now, and every answer still
 * here, each let go once home gives it back (SFL1). Sends nothing.
 */
export async function studioGoing(
  pairing: string,
  storage: KeyedStorage | null
): Promise<StudioGoing> {
  const studio = studioKeeping()
  if (studio === null) return NO_STUDIO
  return {
    ...studioToSend(
      studio.timeLog(),
      await studioReportsOnPhone(studio),
      readSent(storage, pairing)
    ),
    letGo: (held) =>
      letGoReports(studio, held, () => {
        const now = pairedWith()
        return now.kind === "paired" && now.id === pairing
      }),
  }
}

/**
 * The written reflections a run under `pairing` carries: what home doesn't
 * hold as it is now. Reads only this phone.
 */
export function reflectionsGoing(
  pairing: string,
  storage: KeyedStorage | null
): Array<Written> {
  return writtenToSend(
    reflections.getSnapshot().kept,
    readSent(storage, pairing)
  )
}

/**
 * Lets go of the written reflections past the offline set that `sent` says
 * home holds as they are (LA16). Spoken reflections stay, and so does every
 * one home does not hold; the one-tap answers are `letGoHeldSessionNotes`'.
 */
export function letGoHeldReflections(sent: Sent): void {
  reflections.trimOffline(heldWritten(reflections.getSnapshot().kept, sent))
}

/** What this phone keeps noted around its sessions (`./session-notes`). */
export const sessionNotesHere = (
  sessions: ReadonlyArray<SessionRecord> | null
): SessionNotesHere => ({
  stops: allStops(),
  paths: allPathCounts(),
  answers: reflections.answerSets(),
  sessions,
})

/**
 * What a run under `pairing` carries of what is noted around `sessions`: what
 * home neither holds nor refused as it is now. Reads only this phone.
 */
export function sessionNotesGoing(
  pairing: string,
  storage: KeyedStorage | null,
  sessions: ReadonlyArray<SessionRecord>
): KeyedGoing<SessionNote> {
  const notes = sessionNotesOf(sessionNotesHere(sessions))
  const keys = new Set(notes.map(sessionNoteKey))
  return {
    going: sessionNotesToSend(notes, readSent(storage, pairing)),
    onPhone: (key) => keys.has(key),
  }
}

/**
 * Lets go of what is noted around a session that `sent` says home holds as it
 * is: the stops and counts past the newest (`letGoNotes`, SS3), and the
 * one-tap answers past the offline set (LA16). A session's counts and answers
 * stay while it is one of `sessions`, this phone's, since either can still
 * change and home is sent them whole; its answers all taken back don't.
 */
export function letGoHeldSessionNotes(
  sent: Sent,
  sessions: ReadonlyArray<SessionRecord>
): void {
  const here = sessionNotesHere(sessions)
  const held = sessionNotesHeld(here, sent)
  const ids = new Set(sessions.map((session) => session.id))
  const onPhone = (sessionId: string): boolean => ids.has(sessionId)
  letGoNotes(held, onPhone)
  reflections.trimOffline(
    new Set(
      here.answers
        .filter((r) => held.answers.has(r.id))
        .filter((r) => isCleared(r) || !onPhone(r.sessionId))
        .map((r) => r.id)
    )
  )
}

/**
 * The asks for the next scene a run under `pairing` carries: what home
 * doesn't hold as it is now. Reads only this phone.
 */
export function promptsGoing(
  pairing: string,
  storage: KeyedStorage | null
): Array<PendingAsk> {
  return promptsToSend(sceneAsks.kept(), readSent(storage, pairing))
}

/**
 * Lets go of the asks `sent` says home holds as they were sent (LA18): the
 * scene notes each named are marked carried first (`prompted`), so the
 * draft lets each go once home holds it too, then the asks are marked held,
 * the store keeping the newest to say so. Every ask home does not hold
 * stays.
 */
export function letGoHeldPrompts(sent: Sent): void {
  const held = heldPrompts(sceneAsks.kept(), sent)
  if (held.length === 0) return
  phoneSceneVoice().prompted(held.flatMap((prompt) => prompt.notes))
  sceneAsks.held(new Set(held.map((prompt) => prompt.stamp)))
}

/**
 * What a run under `pairing` carries of the soundbites' records and
 * LeetType's answer notes: those home doesn't hold yet, and which notes are
 * still on the phone. Reads only this phone; a store it cannot read carries
 * none.
 */
export async function notesGoing(
  pairing: string,
  storage: KeyedStorage | null
): Promise<KeyedGoing<StudyNote>> {
  const { leetypeNotes } = await import("@/lib/leetype-takes")
  const kept = soundbiteKeeping()
  const bites =
    kept === null
      ? null
      : await kept.store.list().catch(() => {
          // Ignored: the voice lane reports a store it can't list
          // (`./voice-candidates`), and unread, every soundbite's key stays.
          return null
        })
  const notes = notesOf(bites ?? [], leetypeNotes())
  return {
    going: notesToSend(notes, readSent(storage, pairing)),
    onPhone: notesOnPhone(notes, bites !== null),
  }
}

/**
 * What a run under `pairing` carries of a record `sent` remembers by key:
 * what home doesn't hold as it is now (`toSend`), and which keys are still
 * on the phone. Reads only this phone; none when it can't load.
 */
async function keyedGoing<T>(
  pairing: string,
  storage: KeyedStorage | null,
  read: () => Promise<ReadonlyArray<T>>,
  keyOf: (item: T) => string,
  toSend: (items: ReadonlyArray<T>, sent: Sent) => Array<T>
): Promise<KeyedGoing<T>> {
  try {
    const items = await read()
    const keys = new Set(items.map(keyOf))
    return {
      going: toSend(items, readSent(storage, pairing)),
      onPhone: (key) => keys.has(key),
    }
  } catch {
    // Unread: any entry `sent` remembers may still be on the phone.
    return { going: [], onPhone: () => true, unread: true }
  }
}

/** What a run carries of the grammar-lens record (`./lens-record`). */
export const lensGoing = (
  pairing: string,
  storage: KeyedStorage | null
): Promise<KeyedGoing<LensEntry>> =>
  keyedGoing(
    pairing,
    storage,
    async () => (await import("@some-ui/topik")).lensRecordForExport().entries,
    lensKey,
    lensToSend
  )

/**
 * What a run carries of the rest of Korean's record (`./korean-record`,
 * KH3): the word sets, paces, tally rows and single documents.
 */
export const koreanGoing = (
  pairing: string,
  storage: KeyedStorage | null
): Promise<KeyedGoing<KoreanEntry>> =>
  keyedGoing(
    pairing,
    storage,
    async () => (await import("@some-ui/topik")).readAloudForHome(),
    koreanKey,
    koreanToSend
  )
