/**
 * The game bites on this phone (GW3), as one store per page load: the
 * record (`./model`) in this device's storage, the audio on a shelf of its
 * own with no cap of its own (only the device's room bounds it), and the
 * `BiteStore` port the recorder keeps bites through.
 *
 * A bite is kept once its audio is on the shelf with the bite beside it, in
 * one write (KS1, `@some-ui/voice-capture`'s `take-shelf.ts`); the record
 * names it next. The record lives in `localStorage`, which the phone may
 * save some seconds later than the shelf, so each change to a bite is noted
 * on the shelf too: an answer or a release beside its audio, an Undo or
 * home's word in the place of audio that goes (`WENT_PREFIX`). A launch
 * takes whichever is the later (`isLater`, `recover`), offers no bite home
 * before it has, and clears a note once the record it opened says the same.
 * A hold running out isn't noted there: a launch reads it off the clock.
 *
 * Once the record is written, a reader or the store's wake that fails is
 * said to the log, and the keep stands (#3733). A bite the record would not
 * take is held here, by the store and not by the screen that recorded it,
 * and tried again on a timer and whenever the page comes back, for as long
 * as the page is loaded: `parked` with its audio on the shelf, where a
 * relaunch finds it (GWB20), or `unkept`, in memory only, when the shelf
 * refused that; Undo, and what it was about, apply to it as they do to a
 * kept one, and the listeners hear when a try keeps it (`isKept`). Calls
 * run one after another, in the order made.
 *
 * Nothing here lets a bite go but Undo while it is held back, and no audio
 * leaves the shelf but that of a bite the record says home holds (`letGo`),
 * or of one home deleted for good, named or not (`letGoDeleted`);
 * a held one's, in memory, goes once home answers it holds it. There is no
 * sweep, and audio nothing names stays on the shelf. Once home holds a bite
 * (its voice note and `game_bite` row, kept for good), the record notes
 * since when and the bite's audio leaves the phone; the record of the bite
 * stays (owner, 2026-10-29, #2080; docs/discard-sites.md). A record or an
 * earlier build's keeping notes (`KEEPING_KEY`) this build can't read whole
 * are copied aside before anything writes over them (GB2); the bites it can
 * read stay, and the rest is counted (`unread`) and never sent. Undo leaves
 * a mark of the bite's id in the record (C1826), and a launch brings back
 * once each readable bite a copy set aside holds that the record names
 * neither as a bite nor as undone, and nothing marks undone: one home
 * doesn't hold yet only with its audio on the shelf.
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
 *   run reaches home, as the screen says (GB2). One home took while
 *   neither storage nor the shelf would note it is offered again after a
 *   relaunch, and home answers it holds it. One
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
import type { TakeShelf } from "@some-ui/voice-capture"

import type { BitePlace } from "./lifecycle"
import { placesOf } from "./lifecycle"
import type { BitesRecord, GameBitesEvent, UndoneMark } from "./model"
import {
  isBite,
  isDue,
  isLater,
  isMark,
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
/** The bites whose audio an earlier build was writing, not yet in its record. */
const KEEPING_KEY = "some-ui:game-bites.keeping"
const KEEPING_QUARANTINE = "some-ui:game-bites.keeping.unreadable."
/** Where an earlier build saved a bite storage refused, beside its audio (GWB20). */
const PARKED_PREFIX = "parked:"
/** Where the shelf keeps what the record says of a bite whose audio went. */
const WENT_PREFIX = "went:"

/** The longest a timer waits (2^31 - 1 ms); a longer one fires at once. */
const LONGEST_WAIT_MS = 2_147_483_647

/** How long a bite the phone could not keep waits before another try. */
export const RETRY_MS = 30_000

export type GameBitesPorts = {
  storage: KeyedStorage | null
  shelf: TakeShelf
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
   * then lets the audio of every bite home holds go. False when the
   * record or the shelf refused, said to the log; the next call tries again.
   */
  letGo: (
    homeHolds: ReadonlySet<string>,
    stands?: () => boolean
  ) => Promise<boolean>
  /**
   * The same of those home deleted for good, which it held first (LA19), and
   * of any whose sound is here though this build can read no bite of it
   * (#4422, AUL1). False too while the sound of one is still here.
   */
  letGoDeleted: (deleted: ReadonlySet<string>) => Promise<boolean>
  /** Whether what the shelf says beside the record has been read, so `ready` names every bite to send. */
  isRead: () => boolean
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
  /**
   * What the shelf says beside the record: `unread` until this page load has
   * asked it, when the record may say less than the bite is, so nothing is
   * noted of its bites; `refused` when it wouldn't say, asked again with the
   * next retry; and until it is `read` no bite of the record is offered home.
   */
  let beside: "unread" | "refused" | "read" = "unread"
  /** Bites whose audio this page load has already let go. */
  const letGone = new Set<string>()
  /**
   * The bites whose audio is on the shelf, once this page load has read it
   * (`recover`, `letGo`); kept as it puts and removes. Null until then, so a
   * bite home holds reads its audio unread.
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
    if (beside === "unread") return false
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
   * An earlier build's saved copy of `id`: the bite, null for one that reads
   * as another or as none, or `unread` when the shelf won't read it, asked
   * twice.
   */
  async function savedCopy(id: string): Promise<StoredBite | null | "unread"> {
    const read = async (): Promise<StoredBite | null> => {
      const copy = await shelf.get(`${PARKED_PREFIX}${id}`)
      const bite = copy === null ? null : readBite(await copy.text())
      return bite?.id === id ? bite : null
    }
    try {
      return await read().catch(read)
    } catch (error) {
      reportFailure({
        port: "game bites (a bite saved on the shelf)",
        error: toIntentError(error),
      })
      return "unread"
    }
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
   * Writes what the record says of a bite beside its audio, or, once that
   * went, in its place (`WENT_PREFIX`). A shelf that refuses is said to the
   * log: the record has it all the same.
   */
  async function noteBeside(
    key: string,
    entry: StoredBite | UndoneMark
  ): Promise<void> {
    try {
      await shelf.mark(key, entry)
    } catch (error) {
      reportFailure({
        port: "game bites (a bite's entry beside its audio)",
        error: toIntentError(error),
      })
    }
  }

  /**
   * Takes these off the shelf, with `went` in their place, in one write. A
   * phone too full to write that lets them go all the same, since the record
   * says it, and writes it after, where there is room by then.
   */
  async function leave(
    ids: ReadonlyArray<string>,
    went: ReadonlyArray<{
      readonly id: string
      readonly entry: StoredBite | UndoneMark
    }>
  ): Promise<void> {
    try {
      await shelf.leave(ids, went)
    } catch (error) {
      if (went.length === 0) throw error
      await shelf.remove(ids)
      for (const { id, entry } of went) await noteBeside(id, entry)
    }
    onShelf(ids, false)
  }

  /**
   * Keeps `bite`: its audio on the shelf with the bite beside it, in one
   * write, then the record. `saved` when only the record refused, the bite
   * then held here to try again; throws only when the shelf refused, the
   * bite held in memory alone. It is never in no store (`./lifecycle`).
   */
  async function keepNow(bite: KeptBite, audio: Blob): Promise<KeepOutcome> {
    const { id } = bite
    if (bites.some((each) => each.id === id)) {
      queued.delete(id)
      parked.delete(id)
      if (held.some((each) => each.bite.id === id)) {
        unhold(id)
        notify()
      }
      return "kept"
    }
    if (!parked.has(id)) {
      try {
        await shelf.put(id, audio, bite)
      } catch (error) {
        queued.delete(id)
        hold(bite, audio)
        throw error
      }
      onShelf([id], true)
    }
    // Kept the same moment it stops being held, so it is in one store, and
    // as it is by now: its hold may have run out meanwhile.
    const latest = held.find((each) => each.bite.id === id)?.bite ?? bite
    queued.delete(id)
    unhold(id)
    parked.delete(id)
    try {
      apply({ kind: "kept", bite: latest })
      return "kept"
    } catch (error) {
      parked.add(id)
      hold(latest, audio)
      if (!(error instanceof BiteRefusedError))
        reportFailure({ port: "game bites keep", error: toIntentError(error) })
      return "saved"
    }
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
        await shelf.mark(event.id, changed)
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
    if (held.some(({ bite }) => bite.id === event.id)) {
      await applyHeld(event)
      return
    }
    // Asked again if it wouldn't say: the record may be behind the shelf.
    if (beside !== "read") await readBeside()
    const was = bites.find(({ id }) => id === event.id)
    apply(event)
    const now = bites.find(({ id }) => id === event.id)
    if (now === undefined || now === was) return
    // The record may be killed before it is saved so (KS1). A release of a
    // record that may be behind isn't noted, since the shelf may hold a later
    // answer; an answer is later than any there.
    if (beside === "read" || event.kind === "amended")
      await noteBeside(now.id, now)
  }

  function retrySoon(): void {
    if (cancelRetry !== null) return
    if (held.length === 0 && beside !== "refused") return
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
    if (beside !== "read") void inTurn(readBeside).finally(retrySoon)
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
          // Ignored: the bite stays held and is tried again (`retrySoon`), and the
          // screen already said it isn't kept.
        }
      }
    }).finally(retrySoon)
  }

  /** Whether the record names `id`, as a bite or an Undo's mark. */
  const named = (id: string): boolean =>
    bites.some((bite) => bite.id === id) || marks.some((mark) => mark.id === id)

  /**
   * What a launch finds of each bite beside what the record it opened says
   * (KS1): what sits on the shelf with its audio, or in the place of audio
   * that went; an earlier build's saved copies (GWB20) and keeping notes;
   * and what a build set aside whole with its record or its notes (GWB26,
   * #3731). The furthest along is the bite as it was (`isLater`), one
   * undone in any of them stays undone, and one home doesn't hold comes
   * back only with its audio on the shelf.
   *
   * All of it goes to the record in one write. Where storage refuses, a
   * bite on the shelf is held to try again, one set aside whole is shown
   * from its copy, and the notes stay for a later launch. What said it is
   * dropped only once the record this launch opened said the same, or the
   * shelf says it beside the audio.
   */
  async function recover(): Promise<void> {
    const onIt = await readShelf()
    const entries = await shelf.unlisted()
    const undone = new Map<string, UndoneMark>()
    const saved = new Map<string, StoredBite>()
    const consider = (bite: StoredBite): void => {
      const was = saved.get(bite.id)
      if (was === undefined || isLater(bite, was)) saved.set(bite.id, bite)
    }
    for (const { id: key, entry } of entries)
      if (isMark(entry)) {
        if (key === `${WENT_PREFIX}${entry.id}`) undone.set(entry.id, entry)
      } else if (
        isBite(entry) &&
        (key === `${WENT_PREFIX}${entry.id}` ||
          (key === entry.id && onIt.has(key)))
      )
        consider(entry)
    // An earlier build's saved copies: one the shelf won't read now may be
    // the later, so what else names its bite waits with it (GWB29).
    const copies = new Set<string>()
    const unread = new Set<string>()
    for (const key of onIt) {
      if (!key.startsWith(PARKED_PREFIX)) continue
      const id = key.slice(PARKED_PREFIX.length)
      const copy = await savedCopy(id)
      if (copy === "unread") unread.add(id)
      else if (copy !== null) {
        if (onIt.has(id)) consider(copy)
        copies.add(id)
      }
    }
    const notes = readKeeping()
    // Only notes it can clear after: one left behind would bring its bite
    // back at a later launch. Notes left in place stay on the phone, their
    // bites `keeping` (GB2's Tolerance).
    const canClear = writable && notes.length > 0 && keepingWritable()
    const aside = (prefix: string): BitesRecord =>
      splitRecord(
        quarantined(storage, prefix).flatMap(
          (raw) => readBitesRecord(raw)?.value ?? []
        )
      )
    const records = aside(QUARANTINE_PREFIX)
    const noted = aside(KEEPING_QUARANTINE)
    const isUndone = new Set([
      ...marks.map(({ id }) => id),
      ...undone.keys(),
      ...[...records.marks, ...noted.marks].map(({ id }) => id),
    ])

    const base = bites
      .filter(({ id }) => !undone.has(id))
      .map((bite) => {
        const other = saved.get(bite.id)
        return other !== undefined && isLater(other, bite) ? other : bite
      })
    // One held since, while the shelf wouldn't be read, is where it is.
    const names = new Set(
      [...base, ...held.map(({ bite }) => bite)].map(({ id }) => id)
    )
    const isBack = (bite: StoredBite): boolean =>
      !names.has(bite.id) &&
      !isUndone.has(bite.id) &&
      (bite.homeSince !== undefined || onIt.has(bite.id))
    // A note is the bite as it was when kept, so any other copy is later.
    const isOnlyNoted = (bite: StoredBite): boolean =>
      isBack(bite) && !saved.has(bite.id) && !unread.has(bite.id)
    /** Of several copies of one kind, the last as far along as any. */
    const latest = (
      from: ReadonlyArray<StoredBite>
    ): ReadonlyMap<string, StoredBite> => {
      const found = new Map<string, StoredBite>()
      for (const bite of from) {
        const was = found.get(bite.id)
        if (was === undefined || !isLater(was, bite)) found.set(bite.id, bite)
      }
      return found
    }
    // Set aside whole: a record's copy was kept, so it wins a tie.
    const back = new Map(latest(records.bites.filter(isBack)))
    for (const [id, bite] of latest(noted.bites.filter(isOnlyNoted))) {
      const was = back.get(id)
      if (was === undefined || isLater(bite, was)) back.set(id, bite)
    }
    for (const [id, bite] of back) {
      const other = saved.get(id)
      if (other !== undefined && isLater(other, bite)) back.set(id, other)
    }
    const found = canClear
      ? notes.filter((bite) => isOnlyNoted(bite) && !back.has(bite.id))
      : []
    const onShelfOnly = [...saved.values()].filter(
      (bite) => isBack(bite) && !back.has(bite.id)
    )
    const added = [...back.values(), ...found, ...onShelfOnly]
    const nextMarks = [
      ...marks,
      ...[...undone.values()].filter(
        ({ id }) => !marks.some((mark) => mark.id === id)
      ),
    ]
    const isChanged =
      added.length > 0 ||
      nextMarks.length > marks.length ||
      base.length < bites.length ||
      base.some((bite, at) => bite !== bites[at])

    if (isChanged)
      try {
        writeBites([...base, ...added], nextMarks)
      } catch (error) {
        if (!(error instanceof BiteRefusedError)) throw error
        await holdBack([...base, ...back.values()], nextMarks, onShelfOnly)
        beside = "read"
        return
      }
    beside = "read"

    // Beside the audio first: the record may be killed before it is saved.
    for (const bite of added)
      if (onIt.has(bite.id)) await shelf.mark(bite.id, bite)
    if (canClear)
      writeKeeping(notes.filter(({ id }) => unread.has(id) && !named(id)))
    const going = [...copies].filter(named).map((id) => `${PARKED_PREFIX}${id}`)
    if (going.length > 0) {
      await shelf.remove(going)
      onShelf(going, false)
    }
    // Said by the record as this launch opened it, so saved with it.
    const isSaid = (entry: unknown): boolean => {
      const isMarked = (id: string): boolean =>
        kept.marks.some((mark) => mark.id === id)
      if (isMark(entry)) return isMarked(entry.id)
      if (!isBite(entry)) return false
      const was = kept.bites.find(({ id }) => id === entry.id)
      return was === undefined ? isMarked(entry.id) : !isLater(entry, was)
    }
    await shelf.listed(
      entries.filter(({ entry }) => isSaid(entry)).map(({ id }) => id)
    )
  }

  /**
   * Reads what the shelf says beside the record (`recover`), unless it has:
   * at launch, then with each retry until the shelf answers. Never throws.
   */
  async function readBeside(): Promise<void> {
    if (beside === "read") return
    try {
      await recover()
    } catch (error) {
      reportFailure({ port: "game bites recover", error: toIntentError(error) })
    }
    // Set by `recover` once it has read them, whatever it then couldn't tidy.
    if (beside === "unread") beside = "refused"
    // Whether or not it failed, the launch notes what is on its way: a page
    // opened hidden has no page coming back to do it.
    settleSafely()
    notify()
  }

  /** Whether the shelf has said what it knows; asked again after a wait. */
  const isRead = (): boolean => beside === "read"

  /**
   * A launch storage refused: `shown` is the record from the next write it
   * takes, and each of `onShelf` is held here to try again, its audio beside
   * what it says on the shelf (GWB20).
   */
  async function holdBack(
    shown: ReadonlyArray<StoredBite>,
    nextMarks: ReadonlyArray<UndoneMark>,
    saved: ReadonlyArray<StoredBite>
  ): Promise<void> {
    bites = shown
    marks = nextMarks
    isAhead = true
    for (const bite of saved) {
      try {
        const audio =
          bite.homeSince === undefined ? await shelf.get(bite.id) : null
        if (audio === null) {
          bites = [...bites, bite]
          continue
        }
        held = [...held, { bite, audio }]
        parked.add(bite.id)
      } catch (error) {
        reportFailure({
          port: "game bites (a bite saved on the shelf)",
          error: toIntentError(error),
        })
      }
    }
    // A hold still to come wakes the store as a write's would.
    wakeAtNextHold()
    notify()
    retrySoon()
  }

  /**
   * Notes what home now holds, then lets go the audio of every bite home
   * holds that this page load has not let go yet, so a removal a stopped
   * app left undone is done at the next call. Only after the record says
   * so, and never a bite the record does not name: one held here joins the
   * record first, as one home holds (GWB30). False when storage takes no
   * record: what home holds is then held here no more, and nothing leaves
   * the shelf. False too, noting nothing, once that word no longer `stands`:
   * the phone was paired anew as this waited on the shelf (HP1).
   */
  async function letGoNow(
    homeHolds: ReadonlySet<string>,
    stands: () => boolean
  ): Promise<boolean> {
    // Nothing leaves while the record may be behind what the shelf says.
    if (beside !== "read") await readBeside()
    if (!isRead() || !stands()) return false
    const now = ports.now()
    const arrived = held
      .filter(({ bite }) => isReady(bite) && homeHolds.has(bite.id))
      .map(({ bite }) => ({ ...bite, homeSince: now }))
    if (arrived.length > 0) {
      // Said on the shelf first, so a launch that finds it there while
      // storage takes no record knows home has it.
      for (const bite of arrived)
        await noteBeside(`${WENT_PREFIX}${bite.id}`, bite)
      if (!stands()) {
        await shelf.listed(arrived.map(({ id }) => `${WENT_PREFIX}${id}`))
        return false
      }
      const ids = new Set(arrived.map(({ id }) => id))
      held = held.filter(({ bite }) => !ids.has(bite.id))
      for (const id of ids) if (parked.delete(id)) copiesLeft.add(id)
      bites = [
        ...bites,
        ...arrived.filter(({ id }) => !bites.some((each) => each.id === id)),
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
    // The record may be killed before it is saved saying home holds them
    // (KS1), so that is said in the audio's place as it goes.
    const went = due
      .filter(({ id }) => onIt.has(id))
      .map((entry) => ({ id: `${WENT_PREFIX}${entry.id}`, entry }))
    if (ids.length > 0)
      try {
        await leave(ids, went)
      } finally {
        // Gone from here, or still here: its row says which (#4348).
        notify()
      }
    for (const { id } of due) letGone.add(id)
    return true
  }

  /** `letGoNow` of those home deleted for good, whatever names them. */
  async function letGoDeletedNow(
    deleted: ReadonlySet<string>
  ): Promise<boolean> {
    if (!(await letGoNow(deleted, () => true))) return false
    const onIt = await readShelf()
    const here = [...deleted].filter((id) => onIt.has(id))
    const listed = new Set(
      [...bites, ...held.map(({ bite }) => bite)].map(({ id }) => id)
    )
    const rowless = here.filter((id) => !listed.has(id))
    // With an earlier build's saved copy, which would bring it back.
    const ids = rowless.flatMap((id) => [id, `${PARKED_PREFIX}${id}`])
    if (ids.length > 0) {
      await shelf.remove(ids)
      onShelf(ids, false)
    }
    return here.length === rowless.length
  }

  void inTurn(readBeside).finally(retrySoon)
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
      ...bites.filter(
        (bite) =>
          beside === "read" && bite.homeSince === undefined && isReady(bite)
      ),
      ...held.flatMap(({ bite }) =>
        isReady(bite) && !bites.some(({ id }) => id === bite.id) ? [bite] : []
      ),
    ],
    owed: () =>
      bites.filter(
        ({ id, homeSince }) =>
          isRead() && homeSince !== undefined && shelved?.has(id) === true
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
    letGoDeleted: (deleted) =>
      inTurn(() => letGoDeletedNow(deleted)).catch((error: unknown) => {
        reportFailure({
          port: "game bites (let go once home deleted them)",
          error: toIntentError(error),
        })
        return false
      }),
    unkept: () => held.filter(({ bite }) => !parked.has(bite.id)).length,
    parked: () => parked.size,
    isRead,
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
      return inTurn(() => keepNow(bite, audio).finally(retrySoon))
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
          // Asked again if it wouldn't say: home may have it by now.
          if (!isRead()) await readBeside()
          // Refused, changing nothing, unless the bite may still be undone.
          const step = stepGameBites(bites, { kind: "undone", id }, ports.now())
          if (typeof step === "string") throw new BiteRefusedError(step)
          // A saved copy or a keeping note left behind (an earlier build's, or a note
          // clear refused) goes first: a kill after the record lets the
          // bite go must find nothing to bring it back from. Refused,
          // changing nothing, if either can't go.
          await shelf.remove([`${PARKED_PREFIX}${id}`])
          dropNote(id)
          apply({ kind: "undone", id })
          // Undone from here: audio the shelf won't let go stays, and is
          // said to the log. Its mark goes with it in one write, so a record
          // killed before it was saved never names a bite with no sound.
          try {
            await leave(
              [id],
              marks
                .filter((mark) => mark.id === id)
                .map((entry) => ({ id: `${WENT_PREFIX}${id}`, entry }))
            )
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
