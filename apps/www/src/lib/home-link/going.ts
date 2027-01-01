/**
 * What this phone holds for the drain (`./drain`): its sessions and kept
 * shelf items, its finished LeetType sessions, Studio's sittings and
 * answers, its written reflections, its asks for the next scene, the study
 * notes (`./notes`) and the grammar-lens record (`./lens-record`), each read
 * from the phone alone, and the LeetType, Studio, reflection, ask, note and
 * lens parts already narrowed to what home does not hold as it is now
 * (`./sent`) and what is asked of it again as it leaves, or before it may
 * (LOA1, `./ask-ahead`). Nothing here sends; it lets go of a written reflection
 * (`letGoHeldReflections`, LA23), of a sitting's answer home gave back
 * (`studioGoing`, SFL1) and of an ask home holds, with the scene
 * notes it named (`letGoHeldPrompts`, LA23).
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { nextToLeave } from "@some-ui/core-utils"
import type { HomeSession } from "@some-ui/leetype"
import type { KoreanEntry } from "@some-ui/topik"

import { deviceBackend } from "@/lib/device-backend/boot"
import type { Kept } from "@/lib/device-backend/handlers/shelf"
import { everyKept } from "@/lib/device-backend/handlers/shelf"
import { everyCached } from "@/lib/device-backend/shelf-cache"
import type { PendingAsk } from "@/lib/scene-ask"
import { sceneAsks } from "@/lib/scene-ask"
import { phoneSceneVoice } from "@/lib/scene-voice"
import { reflections } from "@/lib/session-reflection"
import { soundbiteKeeping } from "@/lib/soundbite-keeping"
import { studioKeeping } from "@/lib/studio-keeping"
import { sessionsRepository } from "@/lib/tenant/queries"
import type { SessionRecord } from "@/lib/tenant/types"

import { ASKED_AHEAD, askedUnder } from "./ask-ahead"
import { pairing as pairedWith } from "./index"
import { koreanEntries, koreanKey, koreanToSend } from "./korean-record"
import type { Answers } from "./leave-on-answer"
import { finishedOnPhone } from "./leetype-log"
import type { LensEntry } from "./lens-record"
import { lensDigest, lensKey, lensToSend } from "./lens-record"
import type { StudyNote } from "./notes"
import { notesOf, notesOnPhone, notesToSend, studyNoteKey } from "./notes"
import { heldPrompts, promptsPending, promptsToSend } from "./prompts"
import type { Written } from "./reflections"
import { heldWritten, writtenGoing, writtenToSend } from "./reflections"
import type { KeyedGoing, Sent } from "./sent"
import { logToSend, readSent, shelfHeld } from "./sent"
import { phoneRemovals } from "./shelf-removals-kept"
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
  cached: ReadonlyArray<string>
}> {
  const local = await sessionsRepository.list()
  const { context } = await deviceBackend()
  // What waits to be removed is counted beside them.
  await phoneRemovals.recall()
  // The phone's own first: an item moving to the cache between the two reads
  // is in both.
  const kept = await everyKept(context.db)
  return { local, kept, cached: await everyCached(context.db) }
}

/** Each kept shelf item on this phone as it is now (`shelfHeld`), by key. */
export async function shelfOnPhone(): Promise<
  Readonly<Record<string, string>>
> {
  const { context } = await deviceBackend()
  await phoneRemovals.recall()
  return shelfHeld(await everyKept(context.db))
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
 * hold as it is now, and what may leave, to be asked again. Reads only this
 * phone.
 */
export function reflectionsGoing(
  pairing: string,
  storage: KeyedStorage | null
): Array<Written> {
  return writtenGoing(
    reflections.getSnapshot().kept,
    readSent(storage, pairing)
  )
}

/** Those of them that wait: what home doesn't hold as it is now. */
export const reflectionsWaiting = (sent: Sent): ReadonlyArray<Written> =>
  writtenToSend(reflections.getSnapshot().kept, sent)

/**
 * Lets go of the written reflections past the offline set that home said, in
 * this run (`answers`), it holds as they are (LA23, LOA1). Spoken reflections stay, and the one-tap
 * answers leave by `./session-notes`; so does every one home does not hold.
 */
export function letGoHeldReflections(answers: Answers): void {
  reflections.trimOffline(heldWritten(reflections.getSnapshot().kept, answers))
}

/** The asks for the next scene a run carries (`promptsPending`). Reads only this phone. */
export const promptsGoing = (): Array<PendingAsk> =>
  promptsPending(sceneAsks.kept())

/** Those of them that wait: what home doesn't hold as it is now. */
export const promptsWaiting = (sent: Sent): ReadonlyArray<PendingAsk> =>
  promptsToSend(sceneAsks.kept(), sent)

/**
 * Lets go of the asks home said, in this run (`answers`), it holds as they
 * were sent (LA23, LOA1): the
 * scene notes each named are marked carried first (`prompted`), so the
 * draft lets each go once home holds it too, then the asks are marked held,
 * the store keeping the newest to say so. Every ask home does not hold
 * stays.
 */
export function letGoHeldPrompts(answers: Answers): void {
  const held = heldPrompts(sceneAsks.kept(), answers)
  if (held.length === 0) return
  phoneSceneVoice().prompted(held.flatMap((prompt) => prompt.notes))
  sceneAsks.held(new Set(held.map((prompt) => prompt.stamp)))
}

/** Of `items`, those home hasn't answered for since the app started, asked ahead (AHD1). */
const notAsked = <T>(
  pairing: string,
  items: ReadonlyArray<T>,
  keyOf: (item: T) => string
): Array<T> => {
  const asked = askedUnder(pairing)
  return items.filter((item) => !asked.has(keyOf(item)))
}

/**
 * What a run under `pairing` carries of the soundbites' records and
 * LeetType's answer notes: those home doesn't hold yet, those next in line to
 * leave, asked again once a launch (AHD1), and which notes are
 * still on the phone. Reads only this phone; a store it cannot read carries
 * none.
 */
export async function notesGoing(
  pairing: string,
  storage: KeyedStorage | null
): Promise<KeyedGoing<StudyNote>> {
  const { leetypeNotes, LEETYPE_TAKES_MAX } =
    await import("@/lib/leetype-takes")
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
  const sent = readSent(storage, pairing)
  const isHeld = (note: StudyNote): boolean => studyNoteKey(note) in sent.notes
  // No soundbite makes room now (C3202), but their store goes once home holds
  // each record, so each is asked about until then.
  const leaving = [
    ...notesOf(bites ?? [], []).filter(isHeld),
    ...notesOf(
      [],
      nextToLeave(
        leetypeNotes(),
        LEETYPE_TAKES_MAX,
        ASKED_AHEAD,
        (note) => notesOf([], [note]).every(isHeld),
        ({ notedAt }) => notedAt
      )
    ),
  ]
  return {
    going: notesToSend(notes, sent),
    ahead: notAsked(pairing, leaving, studyNoteKey),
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

/**
 * The grammar-lens entries home doesn't hold as they are, and which are on
 * the phone, for a count of what waits.
 */
export const lensWaiting = (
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
 * What a run carries of the grammar-lens record (`./lens-record`), and those
 * next in line to leave it, asked again once a launch (AHD1).
 */
export async function lensGoing(
  pairing: string,
  storage: KeyedStorage | null
): Promise<KeyedGoing<LensEntry>> {
  const waiting = await lensWaiting(pairing, storage)
  if (waiting.unread === true) return waiting
  const { LENS_RECORD_MAX, lensRecordForExport, lensRecordKept } =
    await import("@some-ui/topik")
  const { lens } = readSent(storage, pairing)
  const { entries } = lensRecordForExport()
  // Those this build can't read take room as well.
  const unread = lensRecordKept() - entries.length
  const leaving = nextToLeave(
    entries,
    LENS_RECORD_MAX - unread,
    ASKED_AHEAD,
    (entry) => lens[lensKey(entry)] === lensDigest(entry),
    ({ closedAt }) => Date.parse(closedAt)
  )
  return {
    ...waiting,
    ahead: notAsked(pairing, leaving, lensKey),
  }
}

/**
 * What this phone has of the rest of Korean's record that home doesn't hold
 * as it is (`./korean-record`), for a count of what waits: the paces and
 * tally rows a run holds back until home's are read among them. One home
 * knows more of, where the phone had no room to keep them joined, counts here
 * though it is never sent: too many said to wait, never too few.
 */
export const koreanWaiting = (
  pairing: string,
  storage: KeyedStorage | null
): Promise<KeyedGoing<KoreanEntry>> =>
  keyedGoing(
    pairing,
    storage,
    async () => (await import("@some-ui/topik")).readAloudForHome(storage),
    koreanKey,
    koreanToSend
  )

/**
 * What a run carries of the rest of Korean's record (`./korean-record`,
 * KH3): the word sets, single documents, and the paces and tally rows once
 * home's are read (`koreanEntries`).
 */
export const koreanGoing = async (
  pairing: string,
  storage: KeyedStorage | null
): Promise<KeyedGoing<KoreanEntry>> => {
  const joined = await keyedGoing(
    pairing,
    storage,
    () => koreanEntries(pairing, storage),
    koreanKey,
    koreanToSend
  )
  // What home holds is remembered of all the phone has, held back or not.
  const all = await koreanWaiting(pairing, storage)
  return joined.unread === true ? joined : { ...joined, onPhone: all.onPhone }
}
