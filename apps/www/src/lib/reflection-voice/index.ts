/**
 * Voice reflections on the phone: a session's takes on the take pattern
 * (`./runtime`) on the phone's microphone, their audio on a shelf of its own,
 * where each is kept (`reflectionNotesKept`), and letting reflections go with
 * their audio. Phone-only (`build.paths.ts`).
 */
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import { SOUNDBITE_BITS_PER_SECOND } from "@some-ui/soundbites/contract"
import type {
  BlobShelf,
  StartRecording,
  TakeKept,
} from "@some-ui/voice-capture"
import { micRecorder, ON_PHONE, savingShelf } from "@some-ui/voice-capture"

import { reflections } from "@/lib/session-reflection"
import { setAsideOwing } from "@/lib/voice-marks"

import { REFLECTION_AUDIO_MAX_BYTES } from "./budget"
import type { ReflectionTakes } from "./runtime"
import { createVoiceNote } from "./runtime"

export type { ReflectionTakes } from "./runtime"

// On this phone until the voice lane says otherwise.
let where: (id: string) => TakeKept = () => ON_PHONE
const keptListeners = new Set<() => void>()

/**
 * Where each spoken reflection is kept, from the voice lane
 * (`lib/home-link/voice-held`, MIC3): what each row says.
 */
export function reflectionNotesKept(next: (id: string) => TakeKept): void {
  where = next
  for (const listener of keptListeners) listener()
}

/** The voice reflections' audio on one shelf, and what is done with it. */
export type ReflectionVoice = {
  /** Whether `id`'s audio is still being written: not ready to share. */
  readonly isSaving: (id: string) => boolean
  /**
   * Tells `listener` each time a take's audio is written, or given up on: the
   * reflection itself is kept before its audio, so its list says nothing then.
   */
  readonly onAudioSettled: (listener: () => void) => () => void
  /** The shelf the reflections' audio is kept on. */
  readonly reflectionAudio: () => BlobShelf
  /**
   * One screen's takes of session `sessionId`: made once per mount, on the
   * phone's microphone unless a test gives its own.
   */
  readonly phoneVoiceNote: (
    sessionId: string,
    startRecording?: StartRecording
  ) => ReflectionTakes
  /**
   * Lets these go, and their audio with them; false, keeping both, if the
   * list would not store the removal (`sweepOrphans` takes audio that fails
   * to go).
   */
  readonly letGoReflections: (ids: ReadonlyArray<string>) => boolean
  /**
   * Lets the audio of each spoken reflection named go, once home deleted its
   * recording for good (LA19, HEARD4), keeping the reflection, marked.
   */
  readonly letGoDeletedReflections: (ids: ReadonlyArray<string>) => boolean
  /** Clears each half without the other, so the shelf and the list agree. */
  readonly sweepOrphans: () => void
}

/**
 * The voice reflections over `shelf`: the phone's own below, a shelf in
 * memory in a test (MIC7c).
 */
export function reflectionVoice(
  shelf: ReturnType<typeof savingShelf>
): ReflectionVoice {
  const isSaving = shelf.isSaving

  const settledListeners = new Set<() => void>()

  /**
   * Tells `listener` each time a take's audio is written, or given up on: the
   * reflection itself is kept before its audio, so its list says nothing then.
   */
  function onAudioSettled(listener: () => void): () => void {
    settledListeners.add(listener)
    return (): void => {
      settledListeners.delete(listener)
    }
  }

  function saving(id: string, writing: boolean): void {
    shelf.saving(id, writing)
    if (!writing) for (const listener of settledListeners) listener()
  }

  const reflectionAudio = shelf.shelf

  /**
   * One screen's takes of session `sessionId`: made once per mount, on the
   * phone's microphone unless a test gives its own.
   */
  function phoneVoiceNote(
    sessionId: string,
    startRecording: StartRecording = micRecorder({
      bitsPerSecond: SOUNDBITE_BITS_PER_SECOND,
    })
  ): ReflectionTakes {
    return createVoiceNote(
      {
        startRecording,
        audio: reflectionAudio(),
        read: () => reflections.getSnapshot().kept,
        subscribe: (listener) => {
          keptListeners.add(listener)
          const stop = reflections.subscribe(listener)
          return (): void => {
            keptListeners.delete(listener)
            stop()
          }
        },
        keep: (reflection) => reflections.keep(reflection),
        supersede: (id) => reflections.standAside(id, "earlier"),
        // LA13: set aside only once its mark is owed (`lib/voice-marks`).
        setAside: (id) => {
          const at = new Date().toISOString()
          return setAsideOwing(id, "reflection", at, () =>
            reflections.standAside(id, "set-aside", at)
          )
        },
        letGo: (ids) => reflections.letGo(ids),
        saving,
        now: () => Date.now(),
        newId: () => crypto.randomUUID(),
        kept: (id) => where(id),
      },
      sessionId
    )
  }

  /**
   * Lets these go, and their audio with them; false, keeping both, if the list
   * would not store the removal. Audio that fails to go is left for
   * `sweepOrphans`: once its reflection is gone, nothing names it.
   */
  function letGoReflections(ids: ReadonlyArray<string>): boolean {
    if (!reflections.letGo(ids)) return false
    reflectionAudio()
      .remove(ids)
      // Ignored: audio that fails to go is left for `sweepOrphans` (above).
      .catch(() => undefined)
    return true
  }

  /**
   * Lets the audio of each spoken reflection `ids` names go, once home deleted
   * its recording for good (LA19, HEARD4): the reflection stays in its
   * session, marked first, so it never reads as one whose audio never landed.
   * False, keeping both, if the list would not store the mark. Audio that
   * fails to go is left for `sweepOrphans`, which clears a marked one's.
   */
  function letGoDeletedReflections(ids: ReadonlyArray<string>): boolean {
    const named = new Set(ids)
    const spoken = reflections
      .getSnapshot()
      .kept.filter((r) => named.has(r.id) && r.body.kind === "voice")
      .map((r) => r.id)
    if (spoken.length === 0) return true
    if (!reflections.markDeleted(spoken, new Date().toISOString())) return false
    reflectionAudio()
      .remove(spoken)
      // Ignored: audio that fails to go is left for `sweepOrphans` (below).
      .catch(() => undefined)
    return true
  }

  /**
   * Each half without the other, cleared so the shelf and the list agree:
   * audio no reflection names (the app closed between the two removals) or
   * whose recording home deleted for good (`letGoDeletedReflections`), and a
   * voice reflection whose audio never landed (its save failed, and so did
   * taking it back out). Best effort, and nothing waits on it.
   */
  function sweepOrphans(): void {
    const audio = reflectionAudio()
    audio
      .ids()
      .then(async (ids) => {
        // Read after the ids: a reflection kept meanwhile names its audio.
        const { kept } = reflections.getSnapshot()
        const named = new Set(
          kept
            .filter(
              (r) => r.body.kind !== "voice" || r.body.deletedAt === undefined
            )
            .map((r) => r.id)
        )
        const stored = new Set(ids)
        await audio.remove(ids.filter((id) => !named.has(id)))
        // Saving now, or saved since the ids were read: not silent. A save
        // starts with its reflection kept, so one in `kept` is past that.
        const silent: Array<string> = []
        for (const r of kept) {
          if (
            r.body.kind !== "voice" ||
            r.body.deletedAt !== undefined ||
            stored.has(r.id) ||
            isSaving(r.id)
          )
            continue
          if ((await audio.get(r.id)) === null) silent.push(r.id)
        }
        if (silent.length > 0) reflections.letGo(silent)
      })
      .catch((error: unknown) => {
        reportFailure({
          port: "reflection voice sweep",
          error: toIntentError(error),
        })
      })
  }

  return {
    isSaving,
    onAudioSettled,
    reflectionAudio,
    phoneVoiceNote,
    letGoReflections,
    letGoDeletedReflections,
    sweepOrphans,
  }
}

export const {
  isSaving,
  onAudioSettled,
  reflectionAudio,
  phoneVoiceNote,
  letGoReflections,
  letGoDeletedReflections,
  sweepOrphans,
} = reflectionVoice(
  savingShelf({
    dbName: "some-ui.reflection-audio",
    maxBytes: REFLECTION_AUDIO_MAX_BYTES,
  })
)
