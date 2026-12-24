/**
 * The game bites on this phone (GW3), as one store per page load: the
 * record (`./model`) in this device's storage, the audio on a shelf of its
 * own with no cap of its own (only the device's room bounds it), and the
 * `BiteStore` port the recorder keeps bites through.
 *
 * A bite counts as kept only once both are written: the audio first, then
 * the record that names it, and audio the record could not name is taken
 * back; once the record is written, a reader or the store's wake that
 * fails is said to the log, and the keep stands (#3733). A bite the
 * phone could not keep is held here, by the store and not by the screen
 * that recorded it, and tried again on a timer and whenever the page comes
 * back, for as long as the page is loaded (`unkept`); Undo,
 * and what it was about, apply to it as they do to a kept one, and the
 * listeners hear when a try keeps it (`isKept`). Calls run one after
 * another, in the order made.
 *
 * Nothing here lets a bite go but Undo while it is held back, and no audio
 * leaves the shelf but that of a bite the record says home holds (`letGo`);
 * a held one's, in memory, goes once home answers it holds it. There is no
 * sweep. The record lives in
 * this device's storage and the audio in IndexedDB, so a keep cannot write
 * both in one transaction; the bite is noted (`KEEPING_KEY`) before its
 * audio is written, and a launch after the app was killed between the two
 * writes adds it to the record from that note (`recover`). Audio no record
 * or note names stays on the shelf. Once home holds a bite (its voice note
 * and `game_bite` row, kept for good), the record notes since when and the
 * bite's audio leaves the phone; the record of the bite stays (owner,
 * 2026-10-29, #2080; docs/discard-sites.md). A record or keeping notes
 * this build can't read whole are copied aside before anything writes over
 * them (GB2); the bites it can read stay, and the rest is counted (`unread`)
 * and never sent. Undo leaves a mark of the bite's id in the record
 * (C1826), and a launch brings back once each readable bite a copy set
 * aside holds that the record names neither as a bite nor as undone, and
 * no copy marks undone: one home doesn't hold yet only with its audio on
 * the shelf (`restoreCopies`).
 *
 * GWB30 (promise, #4250): a bite the phone has no room for goes home.
 * - Claim: a bite held here (refused by storage, the shelf or both), its
 *   Undo closed, is offered to the voice lane as a kept one is, its audio
 *   read from memory, so a run that reaches home while the app is open sends
 *   it; and it is held until home answers that it holds it, or the phone
 *   keeps it.
 * - Family: what has no room (the audio, storage, both; found so at the
 *   keep, or at a launch from its saved copy) × home (in reach, away, then
 *   in reach) × when its Undo closes (before the run, after) × what comes
 *   between (room again, a relaunch, an Undo, the clock going back).
 * - Tolerance: a bite in memory alone is lost if the app closes before a
 *   run reaches home, as the screen says (GB2). While storage takes no
 *   record, a bite home came to hold is known so only until the app closes;
 *   its saved copy then offers it again, and home answers it holds it. One
 *   home refuses stays held, and the screen says it is held and goes home,
 *   not that home refused it, until home takes it (VO4).
 * - Proof: `lib/home-link/__tests__/voice-held-bites.test.ts`, through the
 *   lane's own run; `__tests__/held.test.ts`, what else changes it as its
 *   Undo closes; and GB2's walk (`__tests__/lifecycle.test.ts`).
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
import {
  createListeners,
  openKept,
  quarantined,
  writeKept,
} from "@some-ui/core-utils"
import type {
  BiteStore,
  KeepOutcome,
  KeptBite,
  StoredBite,
  UndoOutcome,
  Unread,
} from "@some-ui/game-week"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import type { BlobShelf } from "@some-ui/voice-capture"

import type { BitePlace } from "./lifecycle"
import { placesOf } from "./lifecycle"
import type { BitesRecord, GameBitesEvent, UndoneMark } from "./model"
import {
  isDue,
  isReady,
  readBite,
  readBitesRecord,
  readGameBites,
  splitRecord,
  stepGameBites,
  unreadableEntries,
} from "./model"

const STORAGE_KEY = "some-ui:game-bites"
const QUARANTINE_PREFIX = "some-ui:game-bites.unreadable."
/** The bites whose audio is being written, not yet in the record. */
const KEEPING_KEY = "some-ui:game-bites.keeping"
const KEEPING_QUARANTINE = "some-ui:game-bites.keeping.unreadable."
/** Where a bite storage refused is saved on the shelf, beside its audio (GWB20). */
const PARKED_PREFIX = "parked:"

const parkedBlob = (bite: KeptBite): Blob =>
  new Blob([JSON.stringify(bite)], { type: "application/json" })

/** The longest a timer waits (2^31 - 1 ms); a longer one fires at once. */
const LONGEST_WAIT_MS = 2_147_483_647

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
  /**
   * The bites that may start on their way home now, and home doesn't hold,
   * those the phone couldn't keep among them (GWB30).
   */
  ready: () => ReadonlyArray<KeptBite>
  /**
   * Those a home had whose audio is still here, once this page load has read
   * the shelf: the home paired with now may not be that one, so they are
   * offered to it as well (HP1, #4300). The lane skips what it holds.
   */
  owed: () => ReadonlyArray<KeptBite>
  /** Whether `id`'s sound is on this phone's shelf; null until this page load has read it. */
  shelved: (id: string) => boolean | null
  /**
   * Notes since when home holds each of `homeHolds` this record has on its way,
   * then lets the audio of every bite home holds go: also the let-go of
   * those home deleted for good, which it held first (LA19). False when the
   * record or the shelf refused, said to the log; the next call tries again.
   */
  letGo: (
    homeHolds: ReadonlySet<string>,
    stands?: () => boolean
  ) => Promise<boolean>
  /** Bites the phone could not keep yet, held only in this page load's memory: closing the app loses them. */
  unkept: () => number
  /** Bites storage refused, saved on the shelf with their audio until a try keeps them. */
  parked: () => number
  /** Where each bite on this phone is (`./lifecycle`), once each. */
  places: () => ReadonlyArray<BitePlace>
  /** What of the record and the keeping notes this build couldn't read, kept aside on this phone. */
  unread: () => Unread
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

type Held = { bite: StoredBite; audio: Blob }

export function createGameBites(ports: GameBitesPorts): GameBites {
  const { storage, shelf } = ports
  // What can't be read is copied aside first; every bite that can stays.
  const opened = openKept(
    storage,
    STORAGE_KEY,
    readBitesRecord,
    [],
    QUARANTINE_PREFIX
  )
  const kept = splitRecord(opened.value)
  let bites: ReadonlyArray<StoredBite> = kept.bites
  /** The marks of the bites undone (C1826): kept, never shown or sent. */
  let marks: ReadonlyArray<UndoneMark> = kept.marks
  /** Whether `bites` says more than storage took: written with the next write. */
  let isAhead = false
  // Storage that threw, or a record that could not be copied aside, is
  // written to by no one: a keep then fails, and the bite is held here.
  const writable = opened.writable
  const listeners = createListeners()
  let held: ReadonlyArray<Held> = []
  /** The held bites saved on the shelf with their audio, so a relaunch finds them. */
  const parked = new Set<string>()
  /** Held bites being changed, whose hold `settleHolds` leaves until that is done. */
  const changing = new Set<string>()
  /** Bites home came to hold from here, whose saved copy goes with their audio. */
  const copiesLeft = new Set<string>()
  /** Bites handed to `keep`, waiting for their turn. */
  const queued = new Map<string, KeptBite>()
  let queue: Promise<unknown> = Promise.resolve()
  let cancelWake: (() => void) | null = null
  let cancelRetry: (() => void) | null = null
  /** Bites whose audio this page load has already let go. */
  const letGone = new Set<string>()
  /**
   * The bites whose audio is on the shelf, once this page load has read it
   * (as it starts, when it has notes to match or a home held a bite, or
   * `letGo`, when a home held one); kept as it puts and removes. Null until
   * then, so a bite home holds reads its audio unread.
   */
  let shelved: Set<string> | null = null

  const onShelf = (ids: ReadonlyArray<string>, on: boolean): void => {
    for (const id of ids)
      if (on) shelved?.add(id)
      else shelved?.delete(id)
  }

  const places = (): ReadonlyArray<BitePlace> =>
    placesOf({
      record: bites,
      keeping: readKeeping(),
      unkept: held.flatMap(({ bite }) => (parked.has(bite.id) ? [] : [bite])),
      parked: held.flatMap(({ bite }) => (parked.has(bite.id) ? [bite] : [])),
      queued: [...queued.values()],
      shelved,
    })

  /**
   * Tells the readers. One that fails is said to the log, never thrown to
   * the store's own work: a keep it follows stands (#3733).
   */
  const notify = (): void => {
    try {
      listeners.notify()
    } catch (error) {
      reportFailure({ port: "game bites readers", error: toIntentError(error) })
    }
  }

  /** Runs `work` after every call made before it. */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const turn = queue.then(work, work)
    // Ignored: the caller of `work` gets its failure from `turn`; the queue
    // only waits for it to end.
    queue = turn.catch(() => undefined)
    return turn
  }

  /**
   * Notes on its way every bite whose hold has run out (GWB25): written once,
   * so the clock going back after it changes nothing. Storage that won't
   * keep it notes them here, so they still go, and the record keeps them
   * from the next write it takes; a relaunch before that reads the clock
   * again (GB2's Tolerance). Says whether it noted any, which told the
   * readers.
   */
  function settleHolds(): boolean {
    const now = ports.now()
    // A held one is noted in memory: it may go home from here (GWB30), so
    // the clock can't take it back, and its Undo is over.
    const isOver = ({ bite }: Held): boolean =>
      isDue(bite, now) && !changing.has(bite.id)
    const isHeldDue = held.some(isOver)
    if (isHeldDue)
      held = held.map((each) =>
        isOver(each) ? { ...each, bite: { ...each.bite, wentAt: now } } : each
      )
    if (!bites.some((bite) => isDue(bite, now))) {
      if (isHeldDue) notify()
      return isHeldDue
    }
    try {
      apply({ kind: "went" })
    } catch (error) {
      if (!(error instanceof BiteRefusedError)) throw error
      // Noted here all the same, so it goes, and the clock can't take it
      // back while the page is open; the record keeps it from the next
      // write storage takes. Said to the log, as storage refusing is.
      const next = stepGameBites(bites, { kind: "went" }, now)
      if (typeof next !== "string") {
        bites = next
        isAhead = true
      }
      reportFailure({
        port: "game bites (on its way)",
        error: toIntentError(error),
      })
      notify()
    }
    return true
  }

  /** `settleHolds`, a failure said to the log and never thrown to the caller's work. */
  function settleSafely(): void {
    try {
      settleHolds()
    } catch (error) {
      reportFailure({
        port: "game bites (on its way)",
        error: toIntentError(error),
      })
    }
  }

  /**
   * Sets a timer through the port; one that can't be set is said to the
   * log as `port`, never thrown to the store's own work (#3733), and null.
   */
  function timer(
    ms: number,
    run: () => void,
    port: string
  ): (() => void) | null {
    try {
      return ports.after(ms, run)
    } catch (error) {
      reportFailure({ port, error: toIntentError(error) })
      return null
    }
  }

  /**
   * Wakes the listeners when the earliest hold still to come runs out. A
   * bite already on its way has no hold left to wait for, whatever the
   * clock says, so it sets no wake. A hold a clock set far back puts
   * weeks away is waited for in steps a timer can take
   * (`LONGEST_WAIT_MS`), never one it overflows into firing at once. A
   * timer that can't be set is said to the log (`timer`): the next write,
   * or the page coming back, sets it again.
   */
  function wakeAtNextHold(): void {
    cancelWake?.()
    cancelWake = null
    let now: number
    try {
      now = ports.now()
    } catch (error) {
      // Never thrown to the store's own work (#3733): the next write, wake
      // or the page coming back sets it again.
      reportFailure({ port: "game bites wake", error: toIntentError(error) })
      return
    }
    const next = Math.min(
      ...[...bites, ...held.map(({ bite }) => bite)]
        .filter((bite) => !isReady(bite))
        .map(({ holdUntil }) => holdUntil)
        .filter((at) => at > now)
    )
    if (!Number.isFinite(next)) return
    // A timer can't wait longer than this; past it, the wake comes early,
    // notes nothing, and is set again.
    cancelWake = timer(
      Math.min(next - now, LONGEST_WAIT_MS),
      () => {
        cancelWake = null
        try {
          // A write tells the readers itself.
          if (!settleHolds()) notify()
        } catch (error) {
          reportFailure({
            port: "game bites wake",
            error: toIntentError(error),
          })
        } finally {
          // Set again whatever went wrong.
          wakeAtNextHold()
        }
      },
      "game bites wake"
    )
  }

  function writeBites(
    next: ReadonlyArray<StoredBite>,
    nextMarks: ReadonlyArray<UndoneMark> = marks
  ): void {
    // `writeKept` opens the record again first: nothing is written over
    // what can't be read and copied aside, whatever this page load found.
    if (
      !writable ||
      !writeKept(
        storage,
        STORAGE_KEY,
        [...next, ...nextMarks],
        readBitesRecord,
        QUARANTINE_PREFIX
      )
    ) {
      throw new BiteRefusedError("storage would not keep it")
    }
    bites = next
    marks = nextMarks
    isAhead = false
    // Written: the record names it from here, and neither of these throws
    // back to the keep to take its audio back (#3733).
    wakeAtNextHold()
    notify()
  }

  /**
   * Steps the record and writes it; throws, changing nothing, if either
   * refuses.
   */
  function apply(event: GameBitesEvent): void {
    const now = ports.now()
    const next = stepGameBites(bites, event, now)
    if (typeof next === "string") throw new BiteRefusedError(next)
    if (next === bites) return
    // An Undo leaves its mark in the same write (C1826).
    writeBites(
      next,
      event.kind === "undone"
        ? [...marks, { id: event.id, undoneAt: now }]
        : marks
    )
  }

  const readKeeping = (): ReadonlyArray<KeptBite> =>
    openKept(storage, KEEPING_KEY, readGameBites, [], KEEPING_QUARANTINE).value

  const keepingWritable = (): boolean =>
    openKept(storage, KEEPING_KEY, readGameBites, [], KEEPING_QUARANTINE)
      .writable

  /** Writes the notes; false when storage refused, or the notes there couldn't be copied aside. */
  const writeKeeping = (notes: ReadonlyArray<KeptBite>): boolean =>
    writeKept(storage, KEEPING_KEY, notes, readGameBites, KEEPING_QUARANTINE)

  const unhold = (id: string): void => {
    held = held.filter((each) => each.bite.id !== id)
  }

  async function readShelf(): Promise<ReadonlySet<string>> {
    const read = new Set(await shelf.ids())
    shelved = read
    return read
  }

  /**
   * What the shelf holds as `id`'s saved copy (`read` its keys): `saved`,
   * one that reads as that bite, which `recoverParked` holds with what was
   * said of it since; `not`, none, or one that reads as another bite or as
   * none, which `recoverParked` passes over; or `unread`, one the shelf
   * won't read now, which may be the newer.
   */
  async function savedCopy(
    id: string,
    read: ReadonlySet<string>
  ): Promise<"saved" | "not" | "unread"> {
    const key = `${PARKED_PREFIX}${id}`
    if (!read.has(key)) return "not"
    try {
      const copy = await shelf.get(key)
      return copy !== null && readBite(await copy.text())?.id === id
        ? "saved"
        : "not"
    } catch {
      // Ignored: said as `unread`, for which each caller keeps what it has;
      // `recoverParked` tries the copy again and says a failure to the log.
      return "unread"
    }
  }

  /**
   * Which of `ids` a note is not to bring back: those with a saved copy
   * that reads as that bite, and those whose copy the shelf won't read now
   * (it may be the newer; the note stays in its set-aside copy). While the
   * shelf won't read it, launch after launch, the bite shows nowhere but
   * the log (GB2's Tolerance), and nothing of it goes.
   */
  async function savedOf(
    ids: Iterable<string>,
    read: ReadonlySet<string>
  ): Promise<ReadonlySet<string>> {
    const saved = new Set<string>()
    for (const id of ids)
      if ((await savedCopy(id, read)) !== "not") saved.add(id)
    return saved
  }

  /** Holds `bite` here to try again, once. */
  function hold(bite: KeptBite, audio: Blob): void {
    if (held.some((each) => each.bite.id === bite.id)) return
    held = [...held, { bite, audio }]
    // Its hold, if still to come, wakes the store as a kept one's does; one
    // that ran out while it was being kept is noted now.
    wakeAtNextHold()
    notify()
    settleSafely()
  }

  /**
   * Saves a held bite and its audio on the shelf, so a relaunch finds it
   * (GWB20); false when the shelf refused, the bite then in memory only.
   */
  async function park(bite: KeptBite, audio: Blob): Promise<boolean> {
    try {
      await shelf.put(bite.id, audio)
      onShelf([bite.id], true)
      await shelf.put(`${PARKED_PREFIX}${bite.id}`, parkedBlob(bite))
    } catch {
      // Said on the screen: the bite is held in memory only. Its audio,
      // which nothing would name, goes back off the shelf if it got there.
      await shelf.remove([bite.id]).then(
        () => {
          onShelf([bite.id], false)
        },
        () => undefined
      )
      return false
    }
    parked.add(bite.id)
    notify()
    return true
  }

  /** Takes a kept bite's saved copy off the shelf; its audio stays, the record naming it. */
  async function unpark(id: string): Promise<void> {
    if (!parked.delete(id)) return
    notify()
    try {
      await shelf.remove([`${PARKED_PREFIX}${id}`])
    } catch (error) {
      // Left on the shelf: the next launch finds it in the record and
      // takes it off then (`recoverParked`).
      reportFailure({ port: "game bites unpark", error: toIntentError(error) })
    }
  }

  /**
   * Keeps `bite` and its audio, both or neither, and throws only if neither,
   * the bite held here first, so it is never in no store
   * (`./lifecycle`).
   */
  async function keepNow(bite: KeptBite, audio: Blob): Promise<void> {
    const refused = (): never => {
      hold(bite, audio)
      throw new BiteRefusedError("storage would not keep it")
    }
    if (!writable) refused()
    if (bites.some(({ id }) => id === bite.id)) {
      if (held.some((each) => each.bite.id === bite.id)) {
        unhold(bite.id)
        notify()
      }
      await unpark(bite.id)
      return
    }
    const notes = readKeeping().filter(({ id }) => id !== bite.id)
    if (!writeKeeping([...notes, bite])) refused()
    let latest: StoredBite = bite
    try {
      await shelf.put(bite.id, audio)
      onShelf([bite.id], true)
      try {
        // Kept the same moment it stops being held, so it is in one store,
        // and as it is by now: its hold may have run out meanwhile.
        latest = held.find((each) => each.bite.id === bite.id)?.bite ?? bite
        unhold(bite.id)
        apply({ kind: "kept", bite: latest })
      } catch (error) {
        // A parked bite's audio stays: its saved copy names it.
        if (!parked.has(bite.id)) {
          await shelf.remove([bite.id])
          onShelf([bite.id], false)
        }
        throw error
      }
    } catch (error) {
      // Before the note is cleared, which `finally` does after this.
      hold(latest, audio)
      throw error
    } finally {
      writeKeeping(readKeeping().filter(({ id }) => id !== bite.id))
    }
    await unpark(bite.id)
  }

  /**
   * Drops a keeping note left for `id` (a keep whose note clear storage
   * refused), so an Undo leaves nothing a later launch's `recover` would
   * bring the bite back from; throws, changing nothing, if storage won't.
   */
  function dropNote(id: string): void {
    const notes = readKeeping()
    if (
      notes.some((note) => note.id === id) &&
      !writeKeeping(notes.filter((note) => note.id !== id))
    )
      throw new BiteRefusedError("storage would not let it go")
  }

  /**
   * Steps a bite held here, and its saved copy on the shelf first; throws,
   * changing nothing, if it is not held, the step is refused, or the shelf
   * refused the copy (so a relaunch never finds an undone bite, or one
   * held back again after its release).
   */
  async function applyHeld(
    event: Exclude<GameBitesEvent, { kind: "kept" | "home-holds" | "went" }>
  ): Promise<void> {
    // Its hold running out while the shelf writes would put another entry
    // in its place, and the change would find none.
    changing.add(event.id)
    try {
      await applyHeldNow(event)
    } finally {
      changing.delete(event.id)
      settleSafely()
      // One put back by an Undo the shelf refused wakes the store again.
      wakeAtNextHold()
    }
  }

  /** `applyHeld`'s steps, while nothing else changes the bite. */
  async function applyHeldNow(
    event: Exclude<GameBitesEvent, { kind: "kept" | "home-holds" | "went" }>
  ): Promise<void> {
    const entry = held.find(({ bite }) => bite.id === event.id)
    if (entry === undefined) throw new BiteRefusedError("unknown")
    const next = stepGameBites([entry.bite], event, ports.now())
    if (typeof next === "string") throw new BiteRefusedError(next)
    const changed = next.at(0)
    if (changed === undefined) dropNote(event.id)
    if (parked.has(event.id)) {
      if (changed === undefined) {
        // Gone from the moment its copy starts to go; back as it was if the
        // shelf refused, the Undo refused with it.
        const at = held.indexOf(entry)
        held = held.filter((each) => each !== entry)
        parked.delete(event.id)
        try {
          await shelf.remove([`${PARKED_PREFIX}${event.id}`, event.id])
        } catch (error) {
          // It alone, in its place: another's hold may have run out since.
          held = [...held.slice(0, at), entry, ...held.slice(at)]
          parked.add(event.id)
          notify()
          throw error
        }
        onShelf([event.id], false)
      } else if (changed !== entry.bite) {
        await shelf.put(`${PARKED_PREFIX}${event.id}`, parkedBlob(changed))
      }
    }
    held =
      changed === undefined
        ? held.filter((each) => each !== entry)
        : held.map((each) =>
            each === entry ? { ...each, bite: changed } : each
          )
    wakeAtNextHold()
    notify()
  }

  /** Applies `event` to the record, or to the held bite it names. */
  async function change(
    event: Exclude<GameBitesEvent, { kind: "kept" | "home-holds" | "went" }>
  ): Promise<void> {
    if (held.some(({ bite }) => bite.id === event.id)) await applyHeld(event)
    else apply(event)
  }

  function retrySoon(): void {
    if (cancelRetry !== null || held.length === 0) return
    cancelRetry = timer(
      RETRY_MS,
      () => {
        cancelRetry = null
        retry()
      },
      "game bites retry"
    )
  }

  /** Tries every held bite again, in the order they were held. */
  function retry(): void {
    settleSafely()
    if (held.length === 0) return
    void inTurn(async () => {
      for (const { bite } of held) {
        // Read again each time: Undo or an answer may have changed it.
        const entry = held.find((each) => each.bite.id === bite.id)
        if (entry === undefined) continue
        try {
          await keepNow(entry.bite, entry.audio)
        } catch {
          // The bite stays held and is tried again (`retrySoon`), and the
          // screen already said it isn't kept. One in memory only is saved
          // on the shelf if it has room now.
          if (!parked.has(entry.bite.id)) await park(entry.bite, entry.audio)
        }
      }
    }).finally(retrySoon)
  }

  /** Whether the record names `id`, as a bite or an Undo's mark. */
  const named = (id: string): boolean =>
    bites.some((bite) => bite.id === id) || marks.some((mark) => mark.id === id)

  /**
   * Adds to the record every bite noted as being kept whose audio reached
   * the shelf: the app was stopped between the two writes. A note whose
   * audio never arrived names nothing to keep.
   */
  async function recover(): Promise<void> {
    const notes = readKeeping()
    try {
      // Only notes it can clear after: a note left behind brings its bite
      // back into the record at a later launch if an Undo since was cut
      // short before its audio went. Notes left in place stay on the
      // phone, their bites `keeping` (GB2's Tolerance).
      if (writable && notes.length > 0 && keepingWritable()) {
        // The first work in turn, so nothing puts or removes while it reads.
        const read = await readShelf()
        // A bite saved on the shelf is `recoverParked`'s: its copy carries
        // what was said of it since this note was written. A copy that
        // isn't that bite's leaves the note to bring it back (GWB29,
        // #3769), and one the shelf won't read now keeps its note for a
        // later launch to weigh again, unless the record names the bite
        // (kept or undone), when the note can do nothing.
        const copies = new Map<string, "saved" | "not" | "unread">()
        for (const { id } of notes) copies.set(id, await savedCopy(id, read))
        const found = notes.filter(
          (bite) =>
            read.has(bite.id) &&
            copies.get(bite.id) === "not" &&
            !named(bite.id)
        )
        if (found.length > 0) writeBites([...bites, ...found])
        writeKeeping(
          notes.filter(({ id }) => copies.get(id) === "unread" && !named(id))
        )
      }
    } finally {
      // Whatever the notes did: a refused record write here must not hide
      // the bites an earlier build set aside, or those saved on the shelf,
      // for the whole launch.
      try {
        await restoreCopies()
      } finally {
        await recoverParked()
      }
    }
  }

  /**
   * Brings back into the record, once, every bite a build set aside whole
   * with its record or its keeping notes (GWB26, #3731: any it couldn't
   * read whole, though only one with entries it could read, such as one
   * holding a newer build's entry, gives bites back) that
   * this build can read, the record doesn't name, and no copy marks undone;
   * one not yet held by home only with its audio on the shelf, as a keep
   * needs. Once back, the record names it, so a later launch adds nothing.
   * A record storage won't write holds them here, kept in their copy, until
   * the next write it takes; the copies stay as they were.
   */
  async function restoreCopies(): Promise<void> {
    const read = (raws: ReadonlyArray<string>): BitesRecord =>
      splitRecord(raws.flatMap((raw) => readBitesRecord(raw)?.value ?? []))
    const records = read(quarantined(storage, QUARANTINE_PREFIX))
    const notes = read(quarantined(storage, KEEPING_QUARANTINE))
    const undone = new Set(
      [...records.marks, ...notes.marks].map(({ id }) => id)
    )
    const fromRecords = new Set(records.bites)
    const candidates = [...records.bites, ...notes.bites].filter(
      (bite) => !named(bite.id) && !undone.has(bite.id)
    )
    if (candidates.length === 0) return
    const shelved = await readShelf()
    const saved = await savedOf(
      new Set(notes.bites.map(({ id }) => id)),
      shelved
    )
    // A bite in more than one copy comes back as far along as any says:
    // held by home, else on its way, else the last record copy's, or the
    // last note's when only notes hold it. A note is the bite as it was
    // when kept, so it wins no tie with a record's copy, which has what
    // was said of it since.
    const along = (bite: StoredBite): number =>
      bite.homeSince !== undefined ? 2 : isReady(bite) ? 1 : 0
    const back = new Map<string, StoredBite>()
    for (const bite of candidates) {
      if (bite.homeSince === undefined && !shelved.has(bite.id)) continue
      // A note with a saved copy on the shelf is `recoverParked`'s, as a
      // live one is in `recover`: the saved copy came after the note, with
      // what was said of it since. A record's copy was kept, so a saved
      // copy beside it is only a leftover.
      if (!fromRecords.has(bite) && saved.has(bite.id)) continue
      const was = back.get(bite.id)
      const ahead =
        was === undefined ||
        along(bite) > along(was) ||
        (along(bite) === along(was) &&
          (fromRecords.has(bite) || !fromRecords.has(was)))
      if (ahead) back.set(bite.id, bite)
    }
    if (back.size === 0) return
    const next = [...bites, ...back.values()]
    try {
      writeBites(next)
    } catch (error) {
      if (!(error instanceof BiteRefusedError)) throw error
      // Kept in the copy all the same: held here, and in the record from
      // the next write storage takes (none, while the record can't be). Its
      // hold, if one is still to come, wakes the store as a write's would.
      bites = next
      isAhead = true
      wakeAtNextHold()
      notify()
    }
  }

  /**
   * Holds again, to try again, every bite saved on the shelf that the
   * record still lacks (GWB20); takes off the copy of one it names, kept
   * or undone. A copy this build can't read, or whose audio is gone,
   * stays as found, and one the shelf won't read is passed over, the rest
   * read all the same.
   */
  async function recoverParked(): Promise<void> {
    const keys = (await shelf.ids()).filter((key) =>
      key.startsWith(PARKED_PREFIX)
    )
    for (const key of keys) {
      const id = key.slice(PARKED_PREFIX.length)
      try {
        if (named(id)) {
          // Only a copy that reads as that bite is a keep's leftover; one
          // this build can't read stays as found.
          const left = await shelf.get(key)
          const copy = left === null ? null : readBite(await left.text())
          if (copy?.id === id) await shelf.remove([key])
          continue
        }
        const saved = await shelf.get(key)
        const bite = saved === null ? null : readBite(await saved.text())
        const audio = await shelf.get(id)
        if (bite?.id !== id || audio === null) continue
        held = [...held, { bite, audio }]
        parked.add(id)
      } catch (error) {
        reportFailure({
          port: "game bites (a bite saved on the shelf)",
          error: toIntentError(error),
        })
      }
    }
    if (parked.size > 0) {
      wakeAtNextHold()
      notify()
      retrySoon()
    }
  }

  /**
   * Notes what home now holds, then lets go the audio of every bite home
   * holds that this page load has not let go yet, so a removal a stopped
   * app left undone is done at the next call. Only after the record says
   * so, and never a bite the record does not name: one held here joins the
   * record first, as one home holds (GWB30). False when storage takes no
   * record: what home holds is then held here no more, and nothing leaves
   * the shelf.
   */
  async function letGoNow(
    homeHolds: ReadonlySet<string>,
    stands: () => boolean
  ): Promise<boolean> {
    const arrived = held.filter(
      ({ bite }) => isReady(bite) && homeHolds.has(bite.id)
    )
    if (arrived.length > 0) {
      const now = ports.now()
      held = held.filter((each) => !arrived.includes(each))
      for (const { bite } of arrived)
        if (parked.delete(bite.id)) copiesLeft.add(bite.id)
      bites = [
        ...bites,
        ...arrived
          .filter(({ bite }) => !bites.some(({ id }) => id === bite.id))
          .map(({ bite }) => ({ ...bite, homeSince: now })),
      ]
      isAhead = true
      notify()
    }
    if (!writable) return false
    apply({ kind: "home-holds", ids: homeHolds })
    // Whatever storage refused before goes with this, or nothing is let go.
    if (isAhead) writeBites(bites)
    // The stamp says a home had it, not which: only one the home paired with
    // now holds goes (HP1, #4300).
    const stamped = bites.filter(
      (bite) => bite.homeSince !== undefined && !letGone.has(bite.id)
    )
    if (stamped.length === 0) return true
    const first = shelved === null
    const onIt = await readShelf()
    // The phone can be paired anew while the shelf is read (HP1).
    // One still here is the new home's to be sent (`owed`).
    if (!stands()) {
      notify()
      return false
    }
    for (const { id } of stamped) if (!onIt.has(id)) letGone.add(id)
    const due = stamped.filter(({ id }) => homeHolds.has(id))
    // Any other still here is this home's to be sent (`owed`).
    if (stamped.some(({ id }) => onIt.has(id) && !homeHolds.has(id))) notify()
    // With its saved copy, for one that was held from here (GWB20): any
    // other copy is another build's, left as found.
    const ids = due
      .flatMap(({ id }) =>
        copiesLeft.has(id) ? [id, `${PARKED_PREFIX}${id}`] : [id]
      )
      .filter((id) => onIt.has(id))
    try {
      if (ids.length > 0) await shelf.remove(ids)
      onShelf(ids, false)
    } finally {
      // Gone from here, or still here: its row says which (#4348).
      if (first || ids.length > 0) notify()
    }
    for (const { id } of due) letGone.add(id)
    return true
  }

  inTurn(async () => {
    await recover().catch((error: unknown) => {
      reportFailure({ port: "game bites recover", error: toIntentError(error) })
    })
    // One a home had can still be here, and owed to the home paired with now
    // (`owed`): only the shelf says so, whatever this home holds (#4300).
    if (bites.some((bite) => bite.homeSince !== undefined))
      await (shelved === null ? readShelf() : Promise.resolve())
        .then(notify)
        .catch((error: unknown) => {
          reportFailure({
            port: "game bites (still here)",
            error: toIntentError(error),
          })
        })
    // Whether or not recovery failed, the launch notes what is on its way:
    // a page opened hidden has no page coming back to do it.
    settleHolds()
  }).catch((error: unknown) => {
    reportFailure({
      port: "game bites (on its way)",
      error: toIntentError(error),
    })
  })
  wakeAtNextHold()
  ports.onVisibility((hidden) => {
    if (hidden) return
    // Back: the wake is set again, in case it couldn't be before (#3733).
    // A WebView in the background runs no timers, so a hold may have run
    // out with nobody woken: `retry` notes it on its way, which tells the
    // readers, as a write does.
    wakeAtNextHold()
    cancelRetry?.()
    cancelRetry = null
    retry()
  })

  return {
    getSnapshot: () => bites,
    subscribe: (listener) => listeners.add(listener),
    ready: () => [
      ...bites.filter((bite) => bite.homeSince === undefined && isReady(bite)),
      ...held.flatMap(({ bite }) =>
        isReady(bite) && !bites.some(({ id }) => id === bite.id) ? [bite] : []
      ),
    ],
    owed: () =>
      bites.filter(
        ({ id, homeSince }) =>
          homeSince !== undefined && shelved?.has(id) === true
      ),
    shelved: (id) => shelved?.has(id) ?? null,
    letGo: (homeHolds, stands = (): boolean => true) =>
      // Its turn can come once the phone is paired anew: that word is no more.
      inTurn(() =>
        stands() ? letGoNow(homeHolds, stands) : Promise.resolve(false)
      ).catch((error: unknown) => {
        reportFailure({
          port: "game bites (let go once home holds them)",
          error: toIntentError(error),
        })
        return false
      }),
    unkept: () => held.filter(({ bite }) => !parked.has(bite.id)).length,
    parked: () => parked.size,
    places,
    // Read each time: a copy can be made after launch (`recover` copies
    // the keeping notes in its turn).
    // The live keys too: what couldn't be copied aside stays there.
    unread: () =>
      unreadableIn([
        ...[STORAGE_KEY, KEEPING_KEY].flatMap((key) => {
          const raw = readOrNull(storage, key)
          return raw === null ? [] : [raw]
        }),
        ...quarantined(storage, QUARANTINE_PREFIX),
        ...quarantined(storage, KEEPING_QUARANTINE),
      ]),
    isKept: (id) => bites.some((bite) => bite.id === id),
    // One held is in memory, whatever the shelf took of it.
    audio: async (id) =>
      held.find(({ bite }) => bite.id === id)?.audio ?? (await shelf.get(id)),
    keep: (bite, audio): Promise<KeepOutcome> => {
      queued.set(bite.id, bite)
      return inTurn(async () => {
        // Noted, held or kept in the same step, so never in no store.
        queued.delete(bite.id)
        try {
          await keepNow(bite, audio)
          return "kept" as const
        } catch (error) {
          retrySoon()
          if (await park(bite, audio)) return "saved" as const
          throw error
        }
      })
    },
    amend: (id, fields, holdUntil) =>
      inTurn(async () => {
        try {
          await change({ kind: "amended", id, fields, holdUntil })
        } catch (error) {
          if (error instanceof BiteRefusedError && error.why === "on-its-way")
            return "on-its-way" as const
          throw error
        }
        return "noted" as const
      }),
    release: (id) => inTurn(() => change({ kind: "released", id })),
    undo: (id) =>
      inTurn(async (): Promise<UndoOutcome> => {
        try {
          if (held.some(({ bite }) => bite.id === id)) {
            await applyHeld({ kind: "undone", id })
            return "undone"
          }
          // Refused, changing nothing, unless the bite may still be undone.
          const step = stepGameBites(bites, { kind: "undone", id }, ports.now())
          if (typeof step === "string") throw new BiteRefusedError(step)
          // A saved copy or a keeping note left behind (`unpark` or a note
          // clear refused) goes first: a kill after the record lets the
          // bite go must find nothing to bring it back from. Refused,
          // changing nothing, if either can't go.
          await shelf.remove([`${PARKED_PREFIX}${id}`])
          dropNote(id)
          apply({ kind: "undone", id })
          // Undone from here: audio the shelf won't let go stays, named by
          // nothing, and is said to the log.
          try {
            await shelf.remove([id])
            onShelf([id], false)
          } catch (error) {
            reportFailure({
              port: "game bites (an undone bite's audio)",
              error: toIntentError(error),
            })
          }
          return "undone"
        } catch (error) {
          if (error instanceof BiteRefusedError && error.why === "on-its-way")
            return "on-its-way"
          throw error
        }
      }),
  }
}

/** What the copies hold that this build can't read (`OutboxView`'s `unread`). */
function unreadableIn(copies: ReadonlyArray<string>): Unread {
  const entries = new Set<string>()
  // A value still in place and its copy aside are one value.
  const whole = new Set<string>()
  for (const raw of copies) {
    const found = unreadableEntries(raw)
    if (found === null) whole.add(raw)
    else for (const key of found) entries.add(key)
  }
  return { bites: entries.size, whole: whole.size }
}

/** What `key` holds, or null when nothing, or storage threw. */
function readOrNull(storage: KeyedStorage | null, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null
  } catch {
    return null
  }
}
