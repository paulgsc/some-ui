/**
 * The next scene said aloud, on the phone (`./runtime`, on the take
 * pattern): the microphone, its audio on a shelf of its own, and the draft's
 * notes in a list, those set aside or recorded again among them until home
 * holds them. One runtime per page load, so the draft and a take under way
 * outlive the screen that shows them. Phone-only (`build.paths.ts`).
 */
import { localStorageOrNull } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import { SOUNDBITE_BITS_PER_SECOND } from "@some-ui/soundbites/contract"
import type { TakeKept, TakeShelf } from "@some-ui/voice-capture"
import { micRecorder, ON_PHONE, savingShelf } from "@some-ui/voice-capture"

import { asLeft, audioLeaves } from "@/lib/audio-leaves"
import { heldList, onItem } from "@/lib/held-list"
import type { SoundShelf } from "@/lib/sound-let-go"
import { letGoNoted } from "@/lib/sound-let-go"

import { SCENE_AUDIO_MAX_BYTES, SCENE_NOTES_KEPT } from "./budget"
import type { KeptSceneNote, PhoneSceneVoice, SceneVoicePorts } from "./runtime"
import { createSceneVoice } from "./runtime"

export type { KeptSceneNote } from "./runtime"

const STANDINGS: ReadonlyArray<unknown> = [undefined, "earlier", "set-aside"]

const isNote = (value: unknown): value is KeptSceneNote =>
  typeof value === "object" &&
  value !== null &&
  typeof Reflect.get(value, "id") === "string" &&
  typeof Reflect.get(value, "durationMs") === "number" &&
  typeof Reflect.get(value, "mimeType") === "string" &&
  ["string", "undefined"].includes(typeof Reflect.get(value, "at")) &&
  ["boolean", "undefined"].includes(typeof Reflect.get(value, "prompted")) &&
  STANDINGS.includes(Reflect.get(value, "standing")) &&
  ["string", "undefined"].includes(typeof Reflect.get(value, "setAsideAt"))

const shelf = savingShelf({
  dbName: "some-ui.scene-voice",
  maxBytes: SCENE_AUDIO_MAX_BYTES,
})

let onShelf: SoundShelf<TakeShelf> | null = null
const sound = (): SoundShelf<TakeShelf> =>
  (onShelf ??= letGoNoted(localStorageOrNull, "scene-voice", shelf.shelf()))

const list = heldList({
  key: "some-ui:scene-voice",
  max: SCENE_NOTES_KEPT,
  isItem: isNote,
  // A note kept before the phone noted when sorts as the oldest.
  at: ({ at }) => (at === undefined ? 0 : Date.parse(at)),
  stands: onItem<KeptSceneNote>(),
  shelf: {
    audio: () => sound(),
    isFresh: shelf.isFresh,
    marks: (id) => leaving.marks(id),
  },
  changed: () => voice?.recount(),
})

/** What a note's own mark beside its audio says, once it has left (AUL1). */
const withLeft = (note: KeptSceneNote): KeptSceneNote =>
  asLeft(note, leaving.left(note.id))

/** The notes, oldest first (the list keeps the newest first). */
const notes: SceneVoicePorts["notes"] = {
  read: (): Array<KeptSceneNote> => list.read().map(withLeft).reverse(),
  add: (item, supersedes): void => list.add({ item, supersedes }),
  remove: list.remove,
  prompted: (ids): boolean =>
    list.update((note) =>
      ids.includes(note.id) ? { ...note, prompted: true } : note
    ),
  setAside: (ids, at): boolean =>
    list.update((note) =>
      ids.includes(note.id) && note.standing !== "set-aside"
        ? { ...note, standing: "set-aside", setAsideAt: at }
        : note
    ),
}

/** How many scene notes this phone keeps now that home doesn't hold. */
export const keptSceneNotes = (): number =>
  notes
    .read()
    .filter(({ id, onHome }) => onHome !== true && where(id).place !== "home")
    .length

/** Letting go of a note's audio while the note stays in the draft (LG1). */
const leaving = audioLeaves({
  port: "scene voice sweep",
  sound,
  shelf: shelf.shelf,
  rows: () =>
    list.read().map(({ id, onHome }) => ({
      id,
      onHome: onHome === true,
      deleted: false,
    })),
  // Home deleting one for good takes the note with it (`remove`).
  mark: (ids) =>
    list.update((note) =>
      ids.includes(note.id) ? { ...note, onHome: true } : note
    ),
  beside: list,
  changed: () => voice?.recount(),
  // Through the runtime, so a screen showing the draft sees it go.
  drop: (ids) => phoneSceneVoice().remove(ids),
})

// No way back from home until the voice lane wires one.
let back: ((id: string) => Promise<Blob | null>) | null = null

/** Where a note whose audio is not on this phone is heard from: home's. */
export function sceneNotesFrom(
  next: (id: string) => Promise<Blob | null>
): void {
  back = next
}

let voice: PhoneSceneVoice | null = null
// On this phone until the voice lane says otherwise.
let where: (id: string) => TakeKept = () => ON_PHONE

/**
 * Where each note is kept, from the voice lane (`lib/home-link/voice-held`,
 * MIC3): what each row says. Builds no runtime that is not there yet.
 */
export function sceneNotesKept(next: (id: string) => TakeKept): void {
  where = next
  voice?.recount()
}

export function phoneSceneVoice(): PhoneSceneVoice {
  voice ??= createSceneVoice({
    startRecording: micRecorder({ bitsPerSecond: SOUNDBITE_BITS_PER_SECOND }),
    audio: { ...sound(), remove: leaving.remove },
    notes,
    saving: shelf.saving,
    now: () => Date.now(),
    newId: () => crypto.randomUUID(),
    kept: (id) => where(id),
    letGoAudio: (homeHolds, stands) =>
      leaving.letGo(homeHolds, stands).catch((error: unknown) => {
        reportFailure({
          port: "scene voice (audio home has)",
          error: toIntentError(error),
        })
      }),
    back: (id) => back?.(id) ?? Promise.resolve(null),
  })
  return voice
}

/**
 * Finishes letting go of audio whose removal was cut short, and lets go of a
 * note whose audio never landed (`lib/audio-leaves`). Best effort, and
 * nothing waits on it.
 */
export function sweepSceneVoice(): void {
  void leaving.sweep()
}

/**
 * Lets go of the notes `deleted` names, which home deleted for good (LA19),
 * once a start has read the shelf, which may hold one the list lacks (KS1).
 * False when it couldn't, or the device wouldn't store it.
 */
export async function letGoDeletedScene(
  deleted: ReadonlySet<string>
): Promise<boolean> {
  if (!(await leaving.read())) return false
  const isGone = phoneSceneVoice().remove(
    notes
      .read()
      .map(({ id }) => id)
      .filter((id) => deleted.has(id))
  )
  // Then the audio of one no note this build can read names (#4416).
  if (isGone) await leaving.letGoDeleted(deleted)
  return isGone
}

/**
 * The notes as the phone keeps them, oldest first, those out of the draft
 * among them, and each one's audio, for the voice lane
 * (`lib/home-link/voice-candidates`, LA13). A note is listed only once its audio
 * is on the shelf, and one in the draft stays once that has left for home.
 */
export const sceneNotes = {
  read: notes.read,
  audio: (id: string): Promise<Blob | null> => sound().get(id),
}
