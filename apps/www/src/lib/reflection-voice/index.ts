/**
 * Voice reflections on the phone: a session's takes on the take pattern
 * (`./runtime`) on the phone's microphone, their audio on a shelf of its own,
 * where each is kept (`reflectionNotesKept`), and letting reflections go with
 * their audio. Phone-only (`build.paths.ts`).
 */
import { localStorageOrNull } from "@some-ui/core-utils"
import { SOUNDBITE_BITS_PER_SECOND } from "@some-ui/soundbites/contract"
import type {
  BlobShelf,
  StartRecording,
  TakeKept,
  TakeShelf,
} from "@some-ui/voice-capture"
import { micRecorder, ON_PHONE, savingShelf } from "@some-ui/voice-capture"

import type { AudioLeaves } from "@/lib/audio-leaves"
import { audioLeaves } from "@/lib/audio-leaves"
import type { Stands } from "@/lib/held-list"
import { heldList } from "@/lib/held-list"
import type { Reflection } from "@/lib/session-reflection"
import {
  isReflection,
  reflections,
  REFLECTIONS_KEY,
  unreadReflections,
} from "@/lib/session-reflection"
import type { SoundShelf } from "@/lib/sound-let-go"
import { letGoNoted } from "@/lib/sound-let-go"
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

// No way back from home until the voice lane wires one.
let back: ((id: string) => Promise<Blob | null>) | null = null

/** Where a reflection whose audio is not on this phone is heard from: home's. */
export function reflectionAudioFrom(
  next: (id: string) => Promise<Blob | null>
): void {
  back = next
}

/** A spoken reflection says how it stands in its body; no other stands aside. */
const inBody: Stands<Reflection> = {
  of: ({ body }) =>
    body.kind === "voice"
      ? { standing: body.standing, setAsideAt: body.setAsideAt }
      : {},
  to: (reflection, { standing, setAsideAt }) => {
    if (reflection.body.kind !== "voice") return reflection
    const { standing: _was, setAsideAt: _when, ...body } = reflection.body
    return {
      ...reflection,
      body: {
        ...body,
        ...(standing === undefined ? {} : { standing }),
        ...(typeof setAsideAt === "string" ? { setAsideAt } : {}),
      },
    }
  },
  both: (went, row) =>
    went.body.kind === "voice" && row.body.kind === "voice"
      ? { ...row, ...went, body: { ...row.body, ...went.body } }
      : went,
}

/** Whether its recording left this phone: home holds it, or deleted it for good. */
const away = ({ body }: Reflection): boolean =>
  body.kind === "voice" &&
  (body.onHome === true || body.deletedAt !== undefined)

/** The voice reflections' audio on one shelf, and what is done with it. */
export type ReflectionVoice = {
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
   * list would not store the removal. Audio that fails to go is left for the
   * next start's sweep, its removal noted (SWP1).
   */
  readonly letGoReflections: (ids: ReadonlyArray<string>) => boolean
  /**
   * Lets the audio of each spoken reflection go: of those home holds
   * (`letGo`, LG1), and of those it deleted for good (`letGoDeleted`, LA19,
   * HEARD4). The reflection stays in its session. Its `sweep` finishes what
   * was cut short and lets go of a reflection whose audio never landed.
   */
  readonly audio: AudioLeaves
}

/**
 * The voice reflections over `shelf`: the phone's own below, a shelf in
 * memory in a test (MIC7c). From here on the reflections' store reads the
 * spoken ones its list lacks from beside their audio (KS1).
 */
export function reflectionVoice(
  shelf: ReturnType<typeof savingShelf>
): ReflectionVoice {
  let onShelf: SoundShelf<TakeShelf> | null = null
  const sound = (): SoundShelf<TakeShelf> =>
    (onShelf ??= letGoNoted(localStorageOrNull, "reflections", shelf.shelf()))

  let changed = (): void => undefined
  const held = heldList({
    key: REFLECTIONS_KEY,
    // The offline set bounds the written ones (LA23), nothing the spoken.
    max: Number.POSITIVE_INFINITY,
    isItem: isReflection,
    at: ({ createdAt }) => Date.parse(createdAt),
    stands: inBody,
    shelf: {
      audio: sound,
      isFresh: shelf.isFresh,
      marks: (id) => audio.marks(id),
    },
    changed: () => changed(),
    unread: unreadReflections,
  })
  reflections.over((tell) => {
    changed = tell
    return held
  })

  function phoneVoiceNote(
    sessionId: string,
    startRecording: StartRecording = micRecorder({
      bitsPerSecond: SOUNDBITE_BITS_PER_SECOND,
    })
  ): ReflectionTakes {
    return createVoiceNote(
      {
        startRecording,
        audio: sound(),
        read: () => reflections.getSnapshot().kept,
        subscribe: (listener) => {
          keptListeners.add(listener)
          const stop = reflections.subscribe(listener)
          return (): void => {
            keptListeners.delete(listener)
            stop()
          }
        },
        add: (entry) => {
          held.add(entry)
          changed()
        },
        // LA13: set aside only once its mark is owed (`lib/voice-marks`).
        setAside: (id) => {
          const at = new Date().toISOString()
          return setAsideOwing(id, "reflection", at, () =>
            reflections.standAside(id, "set-aside", at)
          )
        },
        saving: shelf.saving,
        now: () => Date.now(),
        newId: () => crypto.randomUUID(),
        kept: (id) => where(id),
        back: (id) => back?.(id) ?? Promise.resolve(null),
      },
      sessionId
    )
  }

  function letGoReflections(ids: ReadonlyArray<string>): boolean {
    if (!reflections.letGo(ids)) return false
    audio
      .remove(ids)
      // Ignored: audio that fails to go is left for the next start's sweep.
      .catch(() => undefined)
    return true
  }

  const audio = audioLeaves({
    port: "reflection voice sweep",
    sound,
    shelf: shelf.shelf,
    // As the list says, not as the store shows it: that has read this.
    rows: () =>
      held.read().flatMap((reflection) =>
        reflection.body.kind === "voice"
          ? [
              {
                id: reflection.id,
                onHome: away(reflection),
                deleted: reflection.body.deletedAt !== undefined,
              },
            ]
          : []
      ),
    mark: (ids, deletedAt) =>
      reflections.markOnHome(
        ids,
        deletedAt === undefined ? undefined : new Date(deletedAt).toISOString()
      ),
    beside: held,
    changed: reflections.leftMoved,
    drop: (ids) => reflections.letGo(ids),
  })
  reflections.readingLeft(audio.left)

  return {
    reflectionAudio: sound,
    phoneVoiceNote,
    letGoReflections,
    audio,
  }
}

export const {
  reflectionAudio,
  phoneVoiceNote,
  letGoReflections,
  audio: reflectionsLeaving,
} = reflectionVoice(
  savingShelf({
    dbName: "some-ui.reflection-audio",
    maxBytes: REFLECTION_AUDIO_MAX_BYTES,
  })
)
