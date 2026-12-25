/**
 * A session's spoken reflections on the take pattern (`@some-ui/voice-capture`'s
 * `takePattern`): each kept take a reflection of its session, its audio on a
 * shelf beside the reflections' list under the reflection's id. It decides
 * nothing but what a keep writes.
 *
 * - **Up to `REFLECTION_LIMIT` a session**, beside each other, each played
 *   on its own. Redo makes the new take the session's and keeps the one it
 *   records again, out of view (D2); Let go sets one aside, kept (D3). Both
 *   stay listed, and go home as every spoken reflection does; neither
 *   removes anything (#2265, MIC5).
 * - **Its audio leaves once home holds it** (LG1, #4276): the reflection
 *   stays, and plays from home (`back`).
 * - **Kept once its audio is stored** (KS1, `@some-ui/voice-capture`'s
 *   `take-shelf.ts`): what the list says of a take is written beside its
 *   audio, in one write, so it is kept though the list has no room for it.
 * - **Where each is kept**, and since when, is read from the voice lane
 *   (`kept`, MIC3).
 */
import { SOUNDBITE_TAKE_LIMITS } from "@some-ui/soundbites/contract"
import type {
  MicOwner,
  PatternTake,
  Player,
  StartRecording,
  TakeDeadlines,
  TakeKept,
  TakePattern,
  TakePatternOptions,
  TakeShelf,
} from "@some-ui/voice-capture"
import { ONE_TAKE, shelveTake, takePattern } from "@some-ui/voice-capture"

import type { HeldEntry } from "@/lib/held-list"
import type { Reflection } from "@/lib/session-reflection"
import { REFLECTION_LIMIT } from "@/lib/session-reflection"

/** The reflections' choice of the pattern's options. */
const REFLECTION_TAKE_OPTIONS: TakePatternOptions = {
  ...ONE_TAKE,
  takes: { per: "many", max: REFLECTION_LIMIT, full: "refuse" },
  limits: SOUNDBITE_TAKE_LIMITS,
}

export type VoicePorts = {
  startRecording: StartRecording
  audio: TakeShelf
  /** Every reflection kept, as the list holds them. */
  read: () => ReadonlyArray<Reflection>
  /** Tells `listener` when the list, or where its notes are kept, changes. */
  subscribe: (listener: () => void) => () => void
  /** Lists a take whose audio and entry are stored, and the one it supersedes earlier (D2). */
  add: (entry: HeldEntry<Reflection>) => void
  /** Marks a spoken reflection set aside (D3); says whether it stored. */
  setAside: (id: string) => boolean
  /** A take whose audio is about to be written. */
  saving: (id: string) => void
  /** Milliseconds since the epoch. */
  now: () => number
  newId: () => string
  /** Where a spoken reflection is kept, from what home told this phone. */
  kept: (id: string) => TakeKept
  /**
   * A spoken reflection's audio from home, for one this phone does not hold
   * now (LG1); null when home doesn't give it.
   */
  back: (id: string) => Promise<Blob | null>
  /** The kit's `audioPlayer` unless a test gives its own. */
  player?: Player | undefined
  /** The phone's one microphone unless a test gives its own. */
  owner?: MicOwner | undefined
  /** The microphone's deadlines unless a test gives its own. */
  deadlines?: TakeDeadlines | undefined
}

export type ReflectionTakes = {
  readonly pattern: TakePattern
  /**
   * D1: starts a take said `atMs` into the session (null after it ended),
   * superseding `supersedes` once kept (D2), or stops the one under way.
   */
  readonly tap: (atMs: number | null, supersedes?: string | null) => void
  /** The session's spoken reflections as the pattern lists them; the same array while nothing changed. */
  readonly getSnapshot: () => ReadonlyArray<PatternTake>
  readonly subscribe: (listener: () => void) => () => void
}

export function createVoiceNote(
  ports: VoicePorts,
  sessionId: string
): ReflectionTakes {
  // How far into the session the take under way was started: one at a time.
  let startedAt: number | null = null

  const pattern = takePattern(
    {
      screen: "reflection.voice",
      startRecording: ports.startRecording,
      now: ports.now,
      owner: ports.owner,
      deadlines: ports.deadlines,
      player: ports.player,
      keep: (take, _answers, supersedes, done) => {
        const id = ports.newId()
        const item: Reflection = {
          id,
          sessionId,
          createdAt: new Date(ports.now()).toISOString(),
          atMs: startedAt,
          body: {
            kind: "voice",
            durationMs: Math.round(take.durationMs),
            mimeType: take.mimeType,
            bytes: take.blob.size,
          },
        }
        const entry = { item, supersedes }
        shelveTake(ports, id, take, entry, () => ports.add(entry), done)
      },
      // A Let go the phone won't store: the pattern takes its line back.
      setAside: (id, done) => {
        done(ports.setAside(id))
      },
      audio: async (id) => (await ports.audio.get(id)) ?? ports.back(id),
    },
    REFLECTION_TAKE_OPTIONS
  )

  let from: ReadonlyArray<Reflection> | null = null
  let listed: ReadonlyArray<PatternTake> = []
  let stale = true
  const read = (): ReadonlyArray<PatternTake> => {
    const kept = ports.read()
    if (stale || kept !== from) {
      from = kept
      stale = false
      listed = kept.flatMap((reflection): Array<PatternTake> => {
        const { body } = reflection
        if (reflection.sessionId !== sessionId || body.kind !== "voice") {
          return []
        }
        return [
          {
            id: reflection.id,
            answers: sessionId,
            durationMs: body.durationMs,
            recordedAt: reflection.createdAt,
            standing: body.standing ?? "current",
            // Its recording home deleted for good is on neither (HEARD4).
            ...(body.deletedAt === undefined
              ? {
                  kept: ports.kept(reflection.id),
                  ...(body.onHome === true ? { away: true as const } : {}),
                }
              : { kept: null, deleted: body.deletedAt }),
          },
        ]
      })
    }
    return listed
  }

  return {
    pattern,
    tap: (atMs, supersedes = null): void => {
      if (pattern.getSnapshot().take.kind === "idle") startedAt = atMs
      pattern.tap(sessionId, supersedes)
    },
    getSnapshot: read,
    subscribe: (listener) =>
      ports.subscribe(() => {
        // Where a note is kept can move while the list stays the same.
        stale = true
        listener()
      }),
  }
}
