/**
 * Topik's `SceneVoice` port on the take pattern (`@some-ui/voice-capture`'s
 * `takePattern`): each kept take a note of the draft, its audio on a shelf
 * and its entry in a list, with when it was kept (`at`), which home is told
 * it by (LA13), whether an ask home holds carried it (`prompted`, LA18), and
 * where it stands in the draft (`standing`).
 *
 * - **Up to `SCENE_NOTES_MAX` notes in the draft**, beside each other, each
 *   played on its own. Redo makes the new note the draft's and keeps the one
 *   it supersedes, out of the draft (D2); Let go sets a note aside, kept
 *   (D3), and the scene's Let go sets every note in the draft aside at once.
 *   An ask names only the draft's notes.
 * - **Nothing the person does removes a note** (#2265, MIC5). Its audio
 *   leaves this phone once home holds it (LG1, `letGo`, #4276), and the note
 *   with it once home holds the ask that carried it, or it is out of the
 *   draft; one still in the draft stays, and plays from home. The phone keeps
 *   `SCENE_NOTES_KEPT` at most, and refuses a new one past them (`noRoom`).
 * - **Where each note is kept**, and since when, is read from the voice
 *   lane (`kept`, MIC3).
 */
import {
  SOUNDBITE_MAX_MS,
  SOUNDBITE_MIN_MS,
} from "@some-ui/soundbites/contract"
import type { SceneNote, SceneVoice, SceneVoiceSnapshot } from "@some-ui/topik"
import type {
  BlobShelf,
  MicOwner,
  NoRoom,
  PatternTake,
  Player,
  StartRecording,
  TakeDeadlines,
  TakeKept,
  TakePatternOptions,
} from "@some-ui/voice-capture"
import {
  noRoomWhile,
  ONE_TAKE,
  shelveTake,
  takePattern,
} from "@some-ui/voice-capture"

import { makesRoom, takeAtHome } from "@/lib/takes-desk/runtime"
import type { MarkOwing } from "@/lib/voice-marks"
import { setAsideOwing } from "@/lib/voice-marks"

import { SCENE_NOTES_KEPT, SCENE_NOTES_MAX } from "./budget"

/**
 * A note as the phone keeps it: topik's, when it was kept (ISO 8601; a note
 * kept before the phone noted that has none), whether an ask home holds
 * carried it, and, once out of the draft, why: a Redo superseded it (D2) or
 * it was set aside (D3).
 */
export type KeptSceneNote = SceneNote & {
  readonly at?: string
  readonly prompted?: boolean
  readonly standing?: "earlier" | "set-aside"
  /**
   * When it was set aside, ISO 8601, written with its standing and never
   * after: home's mark is sent with it (MIC2). Absent on one not set aside,
   * and on one set aside before the phone noted when.
   */
  readonly setAsideAt?: string
  /**
   * True once its audio left this phone, home holding it while it is
   * still in the draft (LG1, #4276): the note stays, and plays from home.
   */
  readonly onHome?: true
}

/** Topik's port, and what the voice lane and the drain tell it. */
export type PhoneSceneVoice = SceneVoice & {
  /** Topik's, its audio leaving only while home's word still `stands` (HP1). */
  letGo: (
    homeHolds: ReadonlySet<string>,
    stands?: () => boolean
  ) => Promise<void>
  /** An ask home holds carried these notes (`lib/home-link/going`, LA18). */
  prompted: (ids: ReadonlyArray<string>) => void
  /** Where notes are kept has changed: each row says it again. */
  recount: () => void
  /**
   * Lets these notes go, with their audio: the sweep's, for a note whose
   * audio never landed.
   */
  remove: (ids: ReadonlyArray<string>) => boolean
}

/** What every note of the draft answers: the ref home is told it by. */
export const NEXT_SCENE = "next-scene"

/** The scene's choice of the pattern's options. */
const SCENE_OPTIONS: TakePatternOptions = {
  ...ONE_TAKE,
  takes: { per: "many", max: SCENE_NOTES_MAX, full: "refuse" },
  limits: { minMs: SOUNDBITE_MIN_MS, maxMs: SOUNDBITE_MAX_MS },
}

export type SceneVoicePorts = {
  startRecording: StartRecording
  audio: BlobShelf
  /** The draft's notes, oldest first. */
  notes: {
    read: () => Array<KeptSceneNote>
    /**
     * Lists `note`, and marks the note it supersedes out of the draft, in
     * one write. Says whether the device stored it.
     */
    add: (note: KeptSceneNote, supersedes: string | null) => boolean
    remove: (ids: ReadonlyArray<string>) => boolean
    /** Marks these notes carried by an ask home holds; says whether it stored. */
    prompted: (ids: ReadonlyArray<string>) => boolean
    /**
     * Marks these notes set aside at `at` (ISO 8601), keeping them; one set
     * aside already keeps its first time. Says whether it stored.
     */
    setAside: (ids: ReadonlyArray<string>, at: string) => boolean
  }
  /** A note whose audio is being written, and when done. */
  saving: (id: string, inFlight: boolean) => void
  now: () => number
  newId: () => string
  /** Where this note is kept, from what home told this phone (`lib/home-link`). */
  kept: (id: string) => TakeKept
  /** Lets go of the audio of the notes home holds, which stay listed. */
  letGoAudio: (
    homeHolds: ReadonlySet<string>,
    stands?: () => boolean
  ) => Promise<void>
  /** A note's audio from home, for one this phone does not hold now. */
  back: (id: string) => Promise<Blob | null>
  /** What owes home a note's set-aside mark; the phone's unless a test gives its own. */
  marks?: MarkOwing | undefined
  /** The kit's `audioPlayer` unless a test gives its own. */
  player?: Player | undefined
  /** The phone's one microphone unless a test gives its own. */
  owner?: MicOwner | undefined
  /** The microphone's deadlines unless a test gives its own. */
  deadlines?: TakeDeadlines | undefined
}

const inDraft = (note: KeptSceneNote): boolean => note.standing === undefined

export function createSceneVoice(ports: SceneVoicePorts): PhoneSceneVoice {
  const listeners = new Set<() => void>()

  const listed = (
    notes: ReadonlyArray<KeptSceneNote>
  ): ReadonlyArray<PatternTake> =>
    notes.map((note): PatternTake => ({
      id: note.id,
      answers: NEXT_SCENE,
      durationMs: note.durationMs,
      // A note kept before the phone noted when sorts as the oldest.
      recordedAt: note.at ?? new Date(0).toISOString(),
      standing: note.standing ?? "current",
      kept: ports.kept(note.id),
      ...(note.onHome === true ? { away: true as const } : {}),
    }))

  /** A note home holds may leave the phone once out of the draft, or asked with. */
  const leaves = (note: KeptSceneNote): boolean =>
    note.prompted === true || !inDraft(note)
  /**
   * The note a new one makes room by letting go at the phone's cap, if any:
   * one home holds whose own leaving the phone hasn't stored yet.
   */
  const roomFor = (
    held: (id: string) => boolean = (id) =>
      takeAtHome(ports.kept(id)) === "held"
  ): KeptSceneNote | null => {
    const notes = ports.notes.read()
    return makesRoom(
      notes,
      SCENE_NOTES_KEPT,
      (id) =>
        notes.some(
          (note) =>
            note.id === id && leaves(note) && (note.onHome === true || held(id))
        ),
      (note) => Date.parse(note.at ?? new Date(0).toISOString())
    )
  }
  const noRoom = (): NoRoom | null =>
    ports.notes.read().length < SCENE_NOTES_KEPT
      ? null
      : noRoomWhile<string>(
          (held) => roomFor(held) !== null,
          (id) => takeAtHome(ports.kept(id))
        )

  const pattern = takePattern(
    {
      screen: "topik.scene-voice",
      startRecording: ports.startRecording,
      now: ports.now,
      owner: ports.owner,
      deadlines: ports.deadlines,
      player: ports.player,
      keep: (take, _answers, supersedes, done) => {
        if (noRoom() !== null) {
          done({ outcome: "full" })
          return
        }
        // RM1: a room not made keeps nothing, so the list never drops a
        // note at its cap to fit this one.
        const room = roomFor()
        if (room !== null && !remove([room.id])) {
          done({ outcome: "failed" })
          return
        }
        const id = ports.newId()
        const entry: KeptSceneNote = {
          id,
          durationMs: Math.round(take.durationMs),
          mimeType: take.mimeType,
          at: new Date(ports.now()).toISOString(),
        }
        shelveTake(
          ports,
          id,
          take,
          () => {
            const kept = ports.notes.add(entry, supersedes)
            if (kept) publish()
            return kept
          },
          (outcome) =>
            done(
              outcome === "kept"
                ? { outcome, id }
                : { outcome: outcome === "full" ? "full" : "failed" }
            )
        )
      },
      // LA13: set aside only once its mark is owed (`lib/voice-marks`).
      setAside: (id, done) => {
        const at = new Date(ports.now()).toISOString()
        const stored = setAsideOwing(
          id,
          "scene",
          at,
          () => ports.notes.setAside([id], at),
          ports.marks
        )
        if (stored) publish()
        done(stored)
      },
      audio: async (id) => (await ports.audio.get(id)) ?? ports.back(id),
    },
    SCENE_OPTIONS
  )

  const snapshotOf = (): SceneVoiceSnapshot => {
    const notes = ports.notes.read()
    return {
      notes: notes
        .filter(inDraft)
        .map(({ id, durationMs, mimeType }) => ({ id, durationMs, mimeType })),
      takes: listed(notes),
      taking: pattern.getSnapshot().take.kind !== "idle",
      noRoom: noRoom(),
    }
  }
  let snapshot = snapshotOf()
  const publish = (): void => {
    snapshot = snapshotOf()
    for (const listener of listeners) listener()
  }
  pattern.subscribe(() => {
    if (snapshot.taking !== (pattern.getSnapshot().take.kind !== "idle")) {
      publish()
    }
  })

  /** Lets these notes go, with their audio; says whether the list stored it. */
  const remove = (ids: ReadonlyArray<string>): boolean => {
    if (ids.length === 0) return true
    if (!ports.notes.remove(ids)) return false
    // Ignored: its removal is noted, so the next sweep finishes one that failed.
    ports.audio.remove(ids).catch(() => undefined)
    publish()
    return true
  }

  return {
    pattern,
    answers: NEXT_SCENE,
    getSnapshot: () => snapshot,
    subscribe(listener): () => void {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    letGoScene(): void {
      for (const note of ports.notes.read().filter(inDraft)) {
        pattern.letGo(note.id, ports.kept(note.id).place)
      }
    },
    letGo(homeHolds, stands?: () => boolean): Promise<void> {
      remove(
        ports.notes
          .read()
          .filter(
            (note) =>
              (homeHolds.has(note.id) || note.onHome === true) && leaves(note)
          )
          .map(({ id }) => id)
      )
      // Those still in the draft: their audio alone.
      return ports.letGoAudio(homeHolds, stands)
    },
    prompted(ids): void {
      if (ids.length > 0 && ports.notes.prompted(ids)) publish()
    },
    recount: publish,
    remove,
  }
}
