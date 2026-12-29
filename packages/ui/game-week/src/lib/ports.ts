/**
 * What the recorder needs from outside itself, apart from the microphone and
 * the clock: where bites are kept until home holds them, what of them is
 * still on the phone, and the person's own choices.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { isRecord, openRecord, writeRecord } from "@some-ui/core-utils"
import { reportNotKept } from "@some-ui/intent-kit"
import type { TakeKept } from "@some-ui/voice-capture"

import type { KeptBite } from "./bite"
import type { ModeId } from "./modes"
import { DEFAULT_MODE, isModeId } from "./modes"

/**
 * A bite as the store keeps it: kept on this phone, and since when a home
 * holds it (ms since the epoch) once one does: the first that took it, which
 * need not be the one paired with now (HP1). The record stays when its sound
 * has left for home (#2080).
 */
export type StoredBite = KeptBite & {
  readonly homeSince?: number
  /**
   * When the store noted it on its way home, its hold run out (GWB25): at
   * whichever of the store's steps comes first once it has (its wake, a
   * launch, a retry, any write, a release). From then on it stays on its
   * way, whatever the clock.
   */
  readonly wentAt?: number
  /** When what it was about was last said again, so the later of two copies is known. */
  readonly amendedAt?: number
}

/** What became of an answer: noted, or too late, the bite already on its way. */
type AmendOutcome = "noted" | "on-its-way"

/**
 * Where a bite `keep` resolved: kept, or saved on this phone with its audio
 * but not yet among its bites (storage refused it), the store trying again.
 */
export type KeepOutcome = "kept" | "saved"

/** What became of an Undo: thrown away, or too late, the bite already on its way. */
export type UndoOutcome = "undone" | "on-its-way"

/**
 * Where bites wait on the phone until home holds them (GW3). Calls run in
 * the order they are made, so an `amend` or `undo` made right after a
 * `keep` finds the bite. Every call rejects, changing nothing, when it
 * cannot do what it says. Nothing here lets a bite go but `undo`, and that
 * only while the bite is held back.
 *
 * A bite `keep` rejects is held by the store and tried again; `amend`,
 * `release` and `undo` reach it there, and `isKept` turns true, with the
 * listeners called, once a try succeeds.
 */
export type BiteStore = {
  /**
   * Keeps `bite` and its audio, both or neither, held back until
   * `bite.holdUntil`. Resolves `"saved"` when it could only save them on
   * this phone, and rejects when it could not even do that, the bite held
   * in memory only; either way it holds the bite and tries again.
   */
  keep: (bite: KeptBite, audio: Blob) => Promise<KeepOutcome>
  /**
   * Says again what a held-back bite is about, held back until `holdUntil`.
   * Resolves `"on-its-way"`, changing nothing, once the bite is no longer
   * held back.
   */
  amend: (
    id: string,
    fields: Readonly<Record<string, string>>,
    holdUntil: number
  ) => Promise<AmendOutcome>
  /** Lets a held-back bite start on its way home now. */
  release: (id: string) => Promise<void>
  /**
   * Throws a held-back bite away. Resolves `"on-its-way"`, changing nothing,
   * once the bite is no longer held back; rejects, changing nothing, when
   * the phone wouldn't let it go.
   */
  undo: (id: string) => Promise<UndoOutcome>
  /** A kept bite's audio while this phone has it; null once it has gone. */
  audio: (id: string) => Promise<Blob | null>
  /** Every bite kept on this phone, of every game, home's or not yet. */
  getSnapshot: () => ReadonlyArray<StoredBite>
  /** Whether the bite `id` is kept, on this phone or on home since, not only held to try again. */
  isKept: (id: string) => boolean
  /** Calls `listener` after each change to what is kept; returns the unsubscribe. */
  subscribe: (listener: () => void) => () => void
}

/**
 * What of the record of bites this build couldn't read, kept aside on this
 * phone and never sent: bites in a shape it doesn't know (a newer build's),
 * and whole copies it can't read at all (a write cut short), whose bites
 * can't be counted.
 */
export type Unread = { readonly bites: number; readonly whole: number }

/** What of the kept bites is still only on this phone, in the person's terms. */
export type OutboxView = {
  /**
   * Recorded here but not kept yet, held only in the app's memory: the
   * phone refused them, so closing the app loses them. The app tries
   * again while it is open, and they go home from there.
   */
  readonly notKept: number
  /**
   * Saved on this phone with their audio, not yet among its bites: storage
   * refused them, and the app tries again. They go home from there.
   */
  readonly saved: number
  /** What of this phone's record of bites the app couldn't read, kept aside on it. */
  readonly unread: Unread
  /** Kept here, not yet held by home. */
  readonly waiting: number
  /** Home said it can't take these; each stays on this phone. */
  readonly refused: number
  /**
   * Kept on the home this phone is paired with, so it lets their sound go:
   * how many, and when it first heard so of one (ms since the epoch); null for none.
   */
  readonly onHome: { readonly count: number; readonly since: number } | null
  /**
   * Whether this phone sends voice notes home at all; null while that isn't
   * known yet (the phone still reading its pairing), so nothing is said of it.
   */
  readonly sending: boolean | null
}

/**
 * The bites that wait for home no more (GWR1, #2264), though the store may
 * keep them: home holds them, home refused them and nobody tried again, or
 * their recording is gone from this phone. They don't count against the
 * bites' limit (`./room`).
 */
export type DoneWaitingPort = {
  getSnapshot: () => ReadonlySet<string>
  subscribe: (listener: () => void) => () => void
}

/** No bites: the one empty set the screen starts from. */
export const NO_BITES: ReadonlySet<string> = new Set()

/** No bite done waiting, ever: for a screen with no home (the fit page, tests). */
export const NONE_DONE_WAITING: DoneWaitingPort = {
  getSnapshot: () => NO_BITES,
  subscribe: () => (): void => undefined,
}

/** Where a bite is kept: what home's word makes of it, and whether its sound is on this phone. */
export type BiteKept = {
  readonly kept: TakeKept
  /** Null while its store hasn't read whether it is. */
  readonly here: boolean | null
}

/**
 * Where each bite is kept, as home's word reaches this phone and as its store
 * has its sound (#4348). The snapshot is a new function each time one moves.
 */
export type BitesKeptPort = {
  getSnapshot: () => (id: string) => BiteKept
  subscribe: (listener: () => void) => () => void
}

export type OutboxPort = {
  getSnapshot: () => OutboxView
  subscribe: (listener: () => void) => () => void
}

/** The person's choices on this screen: a convenience, kept per phone. */
export type Prefs = {
  readonly mode: ModeId
  /** The game last picked, if any. */
  readonly gameId: string | null
  /** Games the person says they are not watching; every other one, they are. */
  readonly notWatching: ReadonlyArray<string>
}

export const INITIAL_PREFS: Prefs = {
  mode: DEFAULT_MODE,
  gameId: null,
  notWatching: [],
}

export type PrefsPort = {
  read: () => Prefs
  save: (prefs: Prefs) => void
}

const PREFS_KEY = "some-ui:game-week.prefs"
const PREFS_QUARANTINE = "some-ui:game-week.prefs.unreadable."

const isString = (value: unknown): value is string => typeof value === "string"

/** The stored choices, or null for a value this build cannot read. */
export function parsePrefs(raw: string): Prefs | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (
    !isRecord(value) ||
    !isModeId(value.mode) ||
    !(value.gameId === null || isString(value.gameId)) ||
    !Array.isArray(value.notWatching) ||
    !value.notWatching.every(isString)
  ) {
    return null
  }
  return {
    mode: value.mode,
    gameId: value.gameId,
    notWatching: value.notWatching,
  }
}

/**
 * The choices in `storage`; without it (or with storage that throws) they
 * last as long as the page.
 */
export function storedPrefs(storage: KeyedStorage | null): PrefsPort {
  let memory = INITIAL_PREFS
  return {
    read(): Prefs {
      if (storage === null) return memory
      const opened = openRecord(
        storage,
        PREFS_KEY,
        parsePrefs,
        PREFS_QUARANTINE
      )
      return opened.kind === "kept" ? opened.value : memory
    },
    save(prefs): void {
      memory = prefs
      if (
        storage === null ||
        !writeRecord(storage, PREFS_KEY, JSON.stringify(prefs), parsePrefs)
      )
        reportNotKept("choice")
    },
  }
}
