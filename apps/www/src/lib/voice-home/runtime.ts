/**
 * The voice notes on their way home, as one store per page load (LA13): the
 * record (`./model`) kept in this device's storage, the copies' audio on a
 * shelf of their own, and the port `./home`'s exchange reads and answers
 * through. A copy is written before the record names it, and counts only
 * once that record is in storage: otherwise the copy goes and the note is
 * offered again while its own screen still has it. A copy goes once home
 * holds its note: the copy of a note home refused stays, since it may be
 * the only one. `sweep` finishes letting go of a copy (SWP1).
 *
 * The same record keeps the set-aside marks owed to home (`owe`, MIC2) and
 * hands the ones due to `lib/home-link/set-aside` (`marks`). A mark storage
 * would not keep is owed nowhere, and `owe` says so: Let go then sets
 * nothing aside (`lib/voice-marks`, LA13).
 *
 * The record follows the pairing the phone holds (HP1, `./model`) once
 * the home link hands it in (`follow`): each change it says is stepped in,
 * so what home holds is read under that pairing alone.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { createTurns, openRecord, writeRecord } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import type { BlobShelf } from "@some-ui/voice-capture"
import { ShelfFullError } from "@some-ui/voice-capture"

import type { Pairing } from "@/lib/home-link/model"
import { letGoNoted } from "@/lib/sound-let-go"

import type { DeletedPort, Encoded, VoiceHomePort } from "./home"
import type {
  AsidePort,
  CopyEnd,
  VoiceHomeEvent,
  VoiceHomeState,
  VoiceOut,
} from "./model"
import {
  goingStraight,
  INITIAL_VOICE_HOME,
  marksDue,
  parseVoiceHome,
  settled,
  stepVoiceHome,
} from "./model"

const STORAGE_KEY = "some-ui:voice-home"
const QUARANTINE_PREFIX = "some-ui:voice-home.unreadable."

/**
 * The pairing this phone holds (HP1): its id, null for none, undefined
 * while it is still being read; and a way to hear it change.
 */
export type PairingPort = {
  /** Whether this phone is paired (#3152): not known while its record is read. */
  readonly current: () => Pairing
  readonly subscribe: (listener: () => void) => () => void
}

export type VoiceHomePorts = {
  storage: KeyedStorage | null
  shelf: BlobShelf
  encode: (blob: Blob) => Promise<Encoded>
  /** When home's word is heard, noted as the take's "since" (MIC3). */
  now: () => number
}

export type VoiceHome = {
  getSnapshot: () => VoiceHomeState
  subscribe: (listener: () => void) => () => void
  /** `note` has nothing more to do here: copied, held or refused. */
  settled: (id: string) => boolean
  /**
   * Copies `note`'s audio for home, once, and says how that ended. A shelf
   * with no room, or storage that won't keep the record of it, leaves it
   * `roomless`: it goes straight from its store (VO3), and is tried again
   * when it is offered again. A refused note tried again whose copy here
   * holds the same audio keeps that copy as it is, and one whose copy holds
   * other audio stays refused (`unkept`, VO2). Throws what the shelf throws
   * but its lack of room.
   */
  copy: (note: VoiceOut, audio: Blob) => Promise<CopyEnd>
  /**
   * The notes the last copy pass had no room to copy, each with a read of
   * its audio from the store it was recorded in: the exchange sends them
   * straight from there (VO3), so a phone too full for a second copy still
   * sends home what would free its room. Added to what earlier passes
   * said, for as long as each has no room; one copied, held or refused
   * since is passed over.
   */
  goStraight: (notes: ReadonlyArray<StraightNote>) => void
  /** A note with no room for a copy whose store has no recording of it now (VO3). */
  unsendable: (id: string) => void
  /**
   * Tries a refused note again, at the owner's ask (GWB23): its store offers
   * it again on the next pass, and it waits once copied.
   */
  retry: (id: string) => void
  /**
   * A refused note tried again whose store has no recording of it to copy:
   * it stays refused, as before the ask. Nothing for any other note.
   */
  unretry: (id: string) => void
  /**
   * Home said which version it runs: each note another one refused for its
   * fields is tried again, as `retry` does (VO4).
   */
  homeIs: (version: string) => void
  /** The person put away the notice that home didn't take `ids`. */
  told: (ids: ReadonlyArray<string>) => void
  /** What `./home`'s exchange reads and answers through. */
  keeping: VoiceHomePort
  /**
   * The home of `pairing`, asked for the sound of note `id`, gave it or
   * answered it has none (HLS1).
   */
  heardSound: (id: string, pairing: string, has: boolean) => void
  /** The notes home answered deleted for good that this launch holds back. */
  deletedHeldBack: DeletedPort["heldBack"]
  /**
   * The owner set note `id` aside at `at` (ISO 8601): home is owed its mark,
   * once. A note already owed, answered or refused is left as it is, so the
   * first time stands. Says whether the record as storage keeps it now owes
   * the mark, has it answered, or needs none (home refused the note); a mark
   * storage would not keep is owed nowhere, not even in memory.
   */
  owe: (id: string, at: string, from: string) => boolean
  /**
   * Takes back a mark owed for a set-aside write that did not happen, or for
   * a note its store lists as current.
   */
  unowe: (id: string) => void
  /**
   * Forgets the marks owed for `ids`, notes listed nowhere they could be,
   * whose copy neither waits nor is held: they can never be taken.
   */
  forget: (ids: ReadonlyArray<string>) => void
  /** Drops the marks owed for `ids`, held or not (`ASIDE_OWED_MAX`). */
  drop: (ids: ReadonlyArray<string>) => void
  /** What `lib/home-link/set-aside`'s marks read and answer through. */
  marks: AsidePort
  /** Finishes letting go of copies whose removal was cut short (SWP1). */
  sweep: () => void
  /**
   * Follows the pairing `pairing` says, from now on (HP1): the home link's
   * (`lib/home-link/voice-run`, `lib/home-link/voice-watch`).
   */
  follow: (pairing: PairingPort) => void
}

/** A note with no room for a copy, and its audio where it was recorded (VO3). */
export type StraightNote = {
  readonly note: VoiceOut
  readonly audio: () => Promise<Blob | null>
}

/** `record` owes `id`'s mark, has it answered, or needs none (refused). */
function owes(record: VoiceHomeState, id: string): boolean {
  const { owed, answered } = record.aside
  return (
    answered.includes(id) ||
    owed.some((mark) => mark.id === id) ||
    record.refused.some((refusal) => refusal.id === id)
  )
}

export function createVoiceHome(ports: VoiceHomePorts): VoiceHome {
  const { storage } = ports
  const shelf = letGoNoted(() => storage, "voice-home", ports.shelf)
  const opened =
    storage === null
      ? null
      : openRecord(storage, STORAGE_KEY, parseVoiceHome, QUARANTINE_PREFIX)
  let state = opened?.kind === "kept" ? opened.value : INITIAL_VOICE_HOME
  // Storage that threw is written to by no one: the record stays in memory.
  const writable = storage !== null && opened?.kind !== "unreadable"
  // The record as storage last kept it; with none writable, nothing is.
  let stored = writable ? state : INITIAL_VOICE_HOME
  const listeners = new Set<() => void>()

  /**
   * Steps the record; false when the step could not be kept in storage. A
   * step that adds what must outlast the launch (a copy, a mark owed) is
   * taken only once storage kept it: refused, it is neither held in memory
   * nor told to anyone, so nothing listening can act on it or step again
   * in answer. A step that only takes away, or that records home's word,
   * is held in memory even when storage refused it: the next kept write
   * carries it, and until then the record only sends less.
   */
  const apply = (event: VoiceHomeEvent): boolean => {
    const next = stepVoiceHome(state, event)
    if (next === state) return true
    const kept =
      writable &&
      writeRecord(storage, STORAGE_KEY, JSON.stringify(next), parseVoiceHome)
    // A copy the record cannot name for good is no copy: a later launch
    // would never send it, though the person may have let the note go. A mark the
    // record cannot keep is owed nowhere, and Let go sets nothing aside.
    if (!kept && (event.kind === "copied" || event.kind === "aside")) {
      return false
    }
    state = next
    if (kept) stored = next
    for (const listener of listeners) listener()
    return kept
  }

  const copying = new Set<string>()
  /** Why notes were refused, as the log has it this launch. */
  const logged = new Set<string>()
  /** The notes going straight from their own store (VO3), by id. */
  let straight: ReadonlyMap<string, StraightNote> = new Map()
  /** Those still to send (`goingStraight`), each with its store's audio. */
  const straightNow = (): ReadonlyArray<StraightNote> =>
    goingStraight(state).flatMap((id) => {
      const each = straight.get(id)
      return each === undefined ? [] : [each]
    })

  let followed: { port: PairingPort; stop: () => void } | null = null

  return {
    getSnapshot: () => state,
    subscribe(listener): () => void {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    settled: (id) => settled(state, id),
    async copy(note, audio): Promise<CopyEnd> {
      // A copy under way is another caller's to say how it ended.
      if (settled(state, note.id) || copying.has(note.id)) return "copied"
      copying.add(note.id)
      try {
        // A refused note tried again: its copy here is copied over only by
        // the same audio (GWB23). Other audio leaves it refused, as it was.
        const retrying = state.refused.some(({ id }) => id === note.id)
        const kept = retrying ? await shelf.get(note.id) : null
        if (
          kept !== null &&
          (await ports.encode(kept)).sha256 !==
            (await ports.encode(audio)).sha256
        ) {
          apply({ kind: "unretried", id: note.id })
          reportFailure({
            port: "voice notes (a copy under another recording's name)",
            error: toIntentError(
              new Error("another recording is kept under its id")
            ),
          })
          return "unkept"
        }
        // The same audio a refusal's copy already holds is that copy: never
        // written again, nor taken away when the record can't be kept.
        if (kept === null) await shelf.put(note.id, audio)
        if (apply({ kind: "copied", note })) {
          // Home came to hold it while this copy was made: it goes at once.
          if (state.held.includes(note.id)) {
            // Ignored: its removal is noted, so `sweep` finishes one that failed.
            await shelf.remove([note.id]).catch(() => undefined)
          }
          return "copied"
        }
        // Storage won't note the copy: it goes from its store, as one with
        // no room for a copy does (VO3).
        if (kept === null) await shelf.remove([note.id])
        apply({ kind: "roomless", id: note.id })
        return "roomless"
      } catch (error) {
        if (!(error instanceof ShelfFullError)) throw error
        apply({ kind: "roomless", id: note.id })
        return "roomless"
      } finally {
        copying.delete(note.id)
      }
    },
    goStraight(notes): void {
      // Merged, never replaced: a later pass that didn't reach a note (an
      // unpairing, a store not read) leaves the run sending it its audio.
      const next = new Map(
        [...straight].filter(([id]) => state.roomless.includes(id))
      )
      for (const each of notes) next.set(each.note.id, each)
      straight = next
    },
    unsendable(id): void {
      apply({ kind: "unsendable", id })
    },
    retry(id): void {
      apply({ kind: "retried", id })
    },
    unretry(id): void {
      apply({ kind: "unretried", id })
    },
    homeIs(version): void {
      apply({ kind: "home-is", version })
    },
    told(ids): void {
      apply({ kind: "told", ids })
    },
    heardSound(id, pairing, has): void {
      apply({ kind: has ? "sound" : "no-sound", id, pairing })
    },
    deletedHeldBack: new Map(),
    keeping: {
      turns: createTurns(Infinity),
      // Each copy waiting, then each note going straight from its store.
      state: (): VoiceHomeState => {
        const extra = straightNow()
        return extra.length === 0
          ? state
          : {
              ...state,
              waiting: [...state.waiting, ...extra.map(({ note }) => note)],
            }
      },
      async audio(id): Promise<Blob | null> {
        const copy = await shelf.get(id)
        if (copy !== null) return copy
        const from = straight.get(id)
        if (from === undefined || !state.roomless.includes(id)) return null
        const audio = await from.audio()
        // Gone from its store (deleted where it was recorded): nothing to
        // send, and no refusal home never gave (VO3).
        if (audio === null) {
          straight = new Map([...straight].filter(([each]) => each !== id))
          apply({ kind: "unsendable", id })
          // One tried again stays refused, its Try again offered again (VO2).
          apply({ kind: "unretried", id })
        }
        return audio
      },
      encode: ports.encode,
      answered(answer): void {
        apply(
          answer.kind === "held"
            ? { ...answer, at: new Date(ports.now()).toISOString() }
            : answer
        )
        // The row says why in words; the log, home's own (#4250), once a
        // launch for each reason: a batch refused alike is one line.
        if (answer.kind === "refused" && !logged.has(answer.why)) {
          logged.add(answer.why)
          reportFailure({
            port: "voice notes (one that won't go home)",
            error: {
              ...toIntentError(new Error(answer.why)),
              summary: `A ${answer.note?.of ?? "voice"} note won't go home: ${answer.why}`,
            },
          })
        }
        // Only once this pairing's home holds it (HP1).
        if (answer.kind === "held" && state.held.includes(answer.id)) {
          // Ignored: its removal is noted, so `sweep` finishes one that failed.
          shelf.remove([answer.id]).catch(() => undefined)
        }
      },
    },
    owe(id, at, from): boolean {
      // Refused, the step is taken nowhere: nothing to take back.
      apply({ kind: "aside", id, at, from })
      return owes(stored, id)
    },
    unowe(id): void {
      apply({ kind: "unowed", id })
    },
    forget(ids): void {
      if (ids.length > 0) apply({ kind: "gone", ids })
    },
    drop(ids): void {
      if (ids.length > 0) apply({ kind: "overflow", ids })
    },
    marks: {
      due: (away) => marksDue(state, away),
      answered(kind, id): void {
        apply({ kind, id })
      },
    },
    follow(port): void {
      if (followed?.port === port) return
      followed?.stop()
      const step = (): void => {
        const now = port.current()
        // Not known yet: what home holds is read once the pairing is.
        if (now.kind === "reading") return
        apply({
          kind: "paired",
          pairing: now.kind === "paired" ? now.id : null,
        })
      }
      step()
      followed = { port, stop: port.subscribe(step) }
    },
    sweep(): void {
      shelf
        .finish(() => [
          ...[...state.waiting, ...state.refused].map(({ id }) => id),
          ...copying,
        ])
        .catch((error: unknown) => {
          reportFailure({
            port: "voice copy sweep",
            error: toIntentError(error),
          })
        })
    },
  }
}
