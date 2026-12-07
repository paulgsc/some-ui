/**
 * The game bites on this phone (GW3), as one store per page load: the
 * record (`./model`) in this device's storage, the audio on a shelf of its
 * own with no cap of its own (only the device's room bounds it), and the
 * `BiteStore` port the recorder keeps bites through.
 *
 * A bite counts as kept only once both are written: the audio first, then
 * the record that names it, and audio the record could not name is taken
 * back. A bite the phone could not keep is held here, by the store and not
 * by the screen that recorded it, and tried again on a timer and whenever
 * the page comes back, for as long as the page is loaded (`unkept`); Undo,
 * and what it was about, apply to it as they do to a kept one, and the
 * listeners hear when a try keeps it (`isKept`). Calls run one after
 * another, in the order made.
 *
 * Nothing here lets a bite go but Undo while it is held back, and no audio
 * goes but that of a bite the record says home holds (`letGo`): there is
 * no sweep. The record lives in
 * this device's storage and the audio in IndexedDB, so a keep cannot write
 * both in one transaction; the bite is noted (`KEEPING_KEY`) before its
 * audio is written, and a launch after the app was killed between the two
 * writes adds it to the record from that note (`recover`). Audio no record
 * or note names stays on the shelf. Once home holds a bite (its voice note
 * and `game_bite` row, kept for good), the record notes since when and the
 * bite's audio leaves the phone; the record of the bite stays (owner,
 * 2026-10-29, #2080; docs/discard-sites.md). An unreadable record is moved
 * aside, never written over, and lets nothing go.
 *
 * The store wakes itself when the earliest hold runs out, so the voice lane
 * copies a bite whose Undo closed with nobody on the screen.
 *
 * Where each bite is across all of these is one closed union
 * (`./lifecycle`, `places`); `ready` and `unkept` are its on-its-way bites
 * and its held ones, read straight from the stores (the walk in
 * `__tests__/lifecycle.test.ts` holds them to the union).
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { openKept, writeRecord } from "@some-ui/core-utils"
import type {
  BiteStore,
  KeptBite,
  SetAside,
  StoredBite,
} from "@some-ui/game-week"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import type { BlobShelf } from "@some-ui/voice-capture"

import type { BitePlace } from "./lifecycle"
import { placesOf } from "./lifecycle"
import type { GameBitesEvent } from "./model"
import {
  isReady,
  parseGameBites,
  readGameBites,
  readIds,
  stepGameBites,
  unreadableEntries,
} from "./model"

const STORAGE_KEY = "some-ui:game-bites"
const QUARANTINE_PREFIX = "some-ui:game-bites.unreadable."
/** The bites whose audio is being written, not yet in the record. */
const KEEPING_KEY = "some-ui:game-bites.keeping"
const KEEPING_QUARANTINE = "some-ui:game-bites.keeping.unreadable."
/**
 * The bites undone here, by id, written before the record lets one go, so a
 * set-aside copy that still names one never brings it back.
 */
const UNDONE_KEY = "some-ui:game-bites.undone"

/** How long a bite the phone could not keep waits before another try. */
export const RETRY_MS = 30_000

export type GameBitesPorts = {
  storage: KeyedStorage | null
  shelf: BlobShelf
  /** Milliseconds since the epoch. */
  now: () => number
  /** Runs `run` once, `ms` from now; returns the cancel. */
  after: (ms: number, run: () => void) => () => void
  /**
   * Calls `listener` with whether the page is hidden now, then on each
   * change. Kept for the page load.
   */
  onVisibility: (listener: (hidden: boolean) => void) => () => void
}

export type GameBites = BiteStore & {
  /** The bites that may start on their way home now, and home doesn't hold. */
  ready: () => ReadonlyArray<KeptBite>
  /**
   * Notes since when home holds each of `homeHolds` this record has on its way,
   * then lets the audio of every bite home holds go: also the let-go of
   * those home deleted for good, which it held first (LA19). False when the
   * record or the shelf refused, said to the log; the next call tries again.
   */
  letGo: (homeHolds: ReadonlySet<string>) => Promise<boolean>
  /** Bites the phone could not keep yet, held by this page load. */
  unkept: () => number
  /** Where each bite on this phone is (`./lifecycle`), once each. */
  places: () => ReadonlyArray<BitePlace>
  /** Entries of the record this build couldn't read, each kept aside on this phone. */
  setAside: () => SetAside
  audio: (id: string) => Promise<Blob | null>
}

class BiteRefusedError extends Error {
  readonly why: string

  constructor(why: string) {
    super(`game bite not changed: ${why}`)
    this.name = "BiteRefusedError"
    this.why = why
  }
}

type Held = { bite: KeptBite; audio: Blob }

export function createGameBites(ports: GameBitesPorts): GameBites {
  const { storage, shelf } = ports
  // What can't be read is copied aside first; every bite that can stays.
  const opened = openKept(
    storage,
    STORAGE_KEY,
    readGameBites,
    [],
    QUARANTINE_PREFIX
  )
  let bites: ReadonlyArray<StoredBite> = opened.value
  // Storage that threw, or a record that could not be copied aside, is
  // written to by no one: a keep then fails, and the bite is held here.
  const writable = opened.writable
  const copies = storage === null ? [] : slotsOf(storage, QUARANTINE_PREFIX)
  const setAside = unreadableIn(copies)
  const undone = (): ReadonlySet<string> =>
    new Set(
      storage === null
        ? []
        : openKept(
            storage,
            UNDONE_KEY,
            readIds,
            [],
            `${UNDONE_KEY}.unreadable.`
          ).value
    )
  const listeners = new Set<() => void>()
  let held: ReadonlyArray<Held> = []
  /** Bites handed to `keep`, waiting for their turn. */
  const queued = new Map<string, KeptBite>()
  let queue: Promise<unknown> = Promise.resolve()
  let cancelWake: (() => void) | null = null
  let cancelRetry: (() => void) | null = null
  /** Bites whose audio this page load has already let go. */
  const letGone = new Set<string>()
  /**
   * The bites whose audio is on the shelf, once this page load has read it
   * (`recover` when it has notes to match, `letGo` when a bite is due to
   * go); kept as it puts and removes. Null until then, so a bite home holds
   * reads its audio unread.
   */
  let shelved: Set<string> | null = null

  const onShelf = (ids: ReadonlyArray<string>, on: boolean): void => {
    for (const id of ids)
      if (on) shelved?.add(id)
      else shelved?.delete(id)
  }

  const places = (): ReadonlyArray<BitePlace> =>
    placesOf(
      {
        record: bites,
        keeping: readKeeping(),
        unkept: held.map(({ bite }) => bite),
        queued: [...queued.values()],
        shelved,
      },
      ports.now()
    )

  const notify = (): void => {
    for (const listener of listeners) listener()
  }

  /** Runs `work` after every call made before it. */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const turn = queue.then(work, work)
    // Ignored: the caller of `work` gets its failure from `turn`; the queue
    // only waits for it to end.
    queue = turn.catch(() => undefined)
    return turn
  }

  /** Wakes the listeners when the earliest hold still to come runs out. */
  function wakeAtNextHold(): void {
    cancelWake?.()
    cancelWake = null
    const now = ports.now()
    const next = Math.min(
      ...bites.map(({ holdUntil }) => holdUntil).filter((at) => at > now)
    )
    if (!Number.isFinite(next)) return
    cancelWake = ports.after(next - now, () => {
      cancelWake = null
      notify()
      wakeAtNextHold()
    })
  }

  function writeBites(next: ReadonlyArray<StoredBite>): void {
    if (
      storage === null ||
      !writable ||
      !writeRecord(storage, STORAGE_KEY, JSON.stringify(next), parseGameBites)
    ) {
      throw new BiteRefusedError("storage would not keep it")
    }
    bites = next
    // Written: nothing after it may throw, or a keep would take back audio
    // the record names.
    try {
      wakeAtNextHold()
      notify()
    } catch (error: unknown) {
      reportFailure({
        port: "game bites (after a write)",
        error: toIntentError(error),
      })
    }
  }

  /** Steps the record and writes it; throws, changing nothing, if either refuses. */
  function apply(event: GameBitesEvent): void {
    const next = stepGameBites(bites, event, ports.now())
    if (typeof next === "string") throw new BiteRefusedError(next)
    if (next !== bites) writeBites(next)
  }

  const openKeeping = (): { value: Array<KeptBite>; writable: boolean } =>
    openKept(storage, KEEPING_KEY, readGameBites, [], KEEPING_QUARANTINE)

  function readKeeping(): ReadonlyArray<KeptBite> {
    return openKeeping().value
  }

  /** Writes the notes; false when storage refused, or the notes there couldn't be copied aside. */
  function writeKeeping(notes: ReadonlyArray<KeptBite>): boolean {
    return (
      storage !== null &&
      openKeeping().writable &&
      writeRecord(storage, KEEPING_KEY, JSON.stringify(notes), parseGameBites)
    )
  }

  const unhold = (id: string): void => {
    held = held.filter((each) => each.bite.id !== id)
  }

  async function readShelf(): Promise<ReadonlySet<string>> {
    const read = new Set(await shelf.ids())
    shelved = read
    return read
  }

  /** Holds `bite` here to try again, once. */
  function hold(bite: KeptBite, audio: Blob): void {
    if (held.some((each) => each.bite.id === bite.id)) return
    held = [...held, { bite, audio }]
    notify()
  }

  /**
   * Keeps `bite` and its audio, both or neither; throws if not, the bite
   * held here first, so it is never in no store (`./lifecycle`).
   */
  async function keepNow(bite: KeptBite, audio: Blob): Promise<void> {
    const refused = (): never => {
      hold(bite, audio)
      throw new BiteRefusedError("storage would not keep it")
    }
    if (!writable) refused()
    if (bites.some(({ id }) => id === bite.id)) {
      unhold(bite.id)
      return
    }
    const notes = readKeeping().filter(({ id }) => id !== bite.id)
    if (!writeKeeping([...notes, bite])) refused()
    try {
      await shelf.put(bite.id, audio)
      onShelf([bite.id], true)
      try {
        // Kept the same moment it stops being held, so it is in one store.
        unhold(bite.id)
        apply({ kind: "kept", bite })
      } catch (error) {
        await shelf.remove([bite.id])
        onShelf([bite.id], false)
        throw error
      }
    } catch (error) {
      // Before the note is cleared, which `finally` does after this.
      hold(bite, audio)
      throw error
    } finally {
      writeKeeping(readKeeping().filter(({ id }) => id !== bite.id))
    }
  }

  /** Steps a bite held here; throws if it is not held or the step is refused. */
  function applyHeld(
    event: Exclude<GameBitesEvent, { kind: "kept" | "home-holds" }>
  ): void {
    const at = held.findIndex(({ bite }) => bite.id === event.id)
    if (at < 0) throw new BiteRefusedError("unknown")
    const entry = held[at]
    const next = stepGameBites([entry.bite], event, ports.now())
    if (typeof next === "string") throw new BiteRefusedError(next)
    held =
      next.length === 0
        ? held.filter((_, i) => i !== at)
        : held.map((each, i) => (i === at ? { ...each, bite: next[0] } : each))
    notify()
  }

  /** Applies `event` to the record, or to the held bite it names. */
  function change(
    event: Exclude<GameBitesEvent, { kind: "kept" | "home-holds" }>
  ): void {
    if (held.some(({ bite }) => bite.id === event.id)) applyHeld(event)
    else apply(event)
  }

  function retrySoon(): void {
    if (cancelRetry !== null || held.length === 0) return
    cancelRetry = ports.after(RETRY_MS, () => {
      cancelRetry = null
      retry()
    })
  }

  /** Tries every held bite again, in the order they were held. */
  function retry(): void {
    if (held.length === 0) return
    void inTurn(async () => {
      for (const { bite } of held) {
        // Read again each time: Undo or an answer may have changed it.
        const entry = held.find((each) => each.bite.id === bite.id)
        if (entry === undefined) continue
        try {
          await keepNow(entry.bite, entry.audio)
        } catch {
          // Ignored: the bite stays held and is tried again (`retrySoon`),
          // and the screen already said it isn't kept.
        }
      }
    }).finally(retrySoon)
  }

  /**
   * Adds to the record every bite noted as being kept whose audio reached
   * the shelf: the app was stopped between the two writes. A note whose
   * audio never arrived names nothing to keep.
   */
  async function recover(): Promise<void> {
    const notes = readKeeping()
    // Notes an earlier build set aside whole, never read back since.
    const asideNotes =
      storage === null ? [] : bitesIn(slotsOf(storage, KEEPING_QUARANTINE))
    if (!writable || (notes.length === 0 && asideNotes.length === 0)) return
    // The first work in turn, so nothing puts or removes while it reads.
    const read = await readShelf()
    const gone = undone()
    const found = [...notes, ...asideNotes].filter(
      (bite, at, all) =>
        read.has(bite.id) &&
        !gone.has(bite.id) &&
        !bites.some(({ id }) => id === bite.id) &&
        all.findIndex(({ id }) => id === bite.id) === at
    )
    if (found.length > 0) writeBites([...bites, ...found])
    if (notes.length > 0) writeKeeping([])
  }

  /**
   * Notes what home now holds, then lets go the audio of every bite home
   * holds that this page load has not let go yet, so a removal a stopped
   * app left undone is done at the next call. Only after the record says
   * so, and never a bite the record does not name.
   */
  async function letGoNow(homeHolds: ReadonlySet<string>): Promise<void> {
    if (!writable) return
    apply({ kind: "home-holds", ids: homeHolds })
    const due = bites.filter(
      (bite) => bite.homeSince !== undefined && !letGone.has(bite.id)
    )
    if (due.length === 0) return
    const onIt = await readShelf()
    const ids = due.map(({ id }) => id).filter((id) => onIt.has(id))
    if (ids.length > 0) await shelf.remove(ids)
    onShelf(ids, false)
    for (const { id } of due) letGone.add(id)
  }

  // A copy set aside whole holds bites an earlier build never read back:
  // each goes back into the record unless it was undone here. Read at every
  // launch; a bite already in the record is left as the record says.
  if (writable) {
    const gone = undone()
    const missing = bitesIn(copies).filter(
      (bite) => !gone.has(bite.id) && !bites.some(({ id }) => id === bite.id)
    )
    try {
      if (missing.length > 0) writeBites([...bites, ...missing])
    } catch (error: unknown) {
      reportFailure({ port: "game bites salvage", error: toIntentError(error) })
    }
  }
  inTurn(recover).catch((error: unknown) => {
    reportFailure({ port: "game bites recover", error: toIntentError(error) })
  })
  wakeAtNextHold()
  ports.onVisibility((hidden) => {
    if (hidden) return
    cancelRetry?.()
    cancelRetry = null
    retry()
  })

  return {
    getSnapshot: () => bites,
    subscribe(listener): () => void {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    ready: () =>
      bites.filter(
        (bite) => bite.homeSince === undefined && isReady(bite, ports.now())
      ),
    letGo: (homeHolds) =>
      inTurn(async () => {
        if (!writable) return false
        await letGoNow(homeHolds)
        return true
      }).catch((error: unknown) => {
        reportFailure({
          port: "game bites (let go once home holds them)",
          error: toIntentError(error),
        })
        return false
      }),
    unkept: () => held.length,
    places,
    setAside: () => setAside,
    isKept: (id) => bites.some((bite) => bite.id === id),
    audio: (id) => shelf.get(id),
    keep: (bite, audio): Promise<void> => {
      queued.set(bite.id, bite)
      return inTurn(async () => {
        // Noted, held or kept in the same step, so never in no store.
        queued.delete(bite.id)
        try {
          await keepNow(bite, audio)
        } catch (error) {
          retrySoon()
          throw error
        }
      })
    },
    amend: (id, fields, holdUntil) =>
      inTurn(() => {
        try {
          change({ kind: "amended", id, fields, holdUntil })
        } catch (error) {
          if (error instanceof BiteRefusedError && error.why === "on-its-way")
            return Promise.resolve("on-its-way" as const)
          throw error
        }
        return Promise.resolve("noted" as const)
      }),
    release: (id) =>
      inTurn(() => {
        change({ kind: "released", id })
        return Promise.resolve()
      }),
    undo: (id) =>
      inTurn(async () => {
        if (held.some(({ bite }) => bite.id === id)) {
          applyHeld({ kind: "undone", id })
          return
        }
        // Its tombstone first, so no set-aside copy brings it back; refused
        // with the bite where it was when storage won't take it.
        const gone = undone()
        if (
          !gone.has(id) &&
          (storage === null ||
            !writeRecord(
              storage,
              UNDONE_KEY,
              JSON.stringify([...gone, id]),
              (raw) => readIds(raw)?.whole === true || null
            ))
        )
          throw new BiteRefusedError("storage would not keep it")
        apply({ kind: "undone", id })
        await shelf.remove([id])
        onShelf([id], false)
      }),
  }
}

/** The raw set-aside copies under `prefix`, from slot 1 to the first empty one. */
function slotsOf(storage: KeyedStorage, prefix: string): ReadonlyArray<string> {
  const found: Array<string> = []
  for (let n = 1; ; n++) {
    const raw = readOrNull(storage, `${prefix}${String(n)}`)
    if (raw === null) return found
    found.push(raw)
  }
}

/** What `key` holds, or null when it holds nothing or storage threw. */
function readOrNull(storage: KeyedStorage, key: string): string | null {
  try {
    return storage.getItem(key)
  } catch {
    return null
  }
}

/** Every bite the copies hold that this build can read, each once, the earliest copy's. */
function bitesIn(copies: ReadonlyArray<string>): ReadonlyArray<StoredBite> {
  const found = new Map<string, StoredBite>()
  for (const raw of copies)
    for (const bite of readGameBites(raw)?.value ?? [])
      if (!found.has(bite.id)) found.set(bite.id, bite)
  return [...found.values()]
}

/** What the copies hold that this build can't read (`OutboxView`'s `setAside`). */
function unreadableIn(copies: ReadonlyArray<string>): SetAside {
  const entries = new Set<string>()
  let whole = 0
  for (const raw of copies) {
    const found = unreadableEntries(raw)
    if (found === null) whole += 1
    else for (const key of found) entries.add(key)
  }
  return { bites: entries.size, whole }
}
