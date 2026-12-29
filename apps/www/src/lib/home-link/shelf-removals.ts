/**
 * What the owner removed from Korean's shelf by hand on this phone, for home
 * to remove too, so it goes from their other phone (the owner, C2842). Each
 * is kept from the tap until home has answered, and sent by the practice
 * lane before anything the shelf keeps (`./drain`), one `DELETE` each.
 *
 * **Only a tap on Remove is ever here** (`lib/shelf-home`'s `remove`): never
 * an item a cap, a reset or another phone took off this one, and never one
 * merely missing.
 *
 * **Only what was removed goes.** A removal names the bytes the shelf showed
 * (`hashes`), and home's list is read just before: something else the other
 * phone kept under the same name stays, and so do those bytes kept again
 * since home was asked for them and its answer never came.
 *
 * Once home has answered for it, the entry stays with nothing waiting
 * (`hashes` empty), naming home's copies it was removed from by when each was
 * kept (`seen`), so this phone's older copy of home's list doesn't show it
 * again. It goes once this phone's copy of that list no longer has it
 * (`forgetSettled`). One home no longer listed when it came to be sent gains
 * no `seen`, and one can be let go before a list already asked for lands: the
 * item can then show here until the next read (SHF1's Tolerance,
 * `lib/shelf-home`).
 *
 * This is the screens' copy, in the page's storage, which a killed app can
 * find put back as it was a moment before. What waits is the database's to
 * say (`device-backend/shelf-removed`), written with the delete of the item:
 * each move here is made there first, and `recall` puts this right from it
 * once, as the app starts, before anything reads it.
 */
import type { HomeCall, KeyedStorage } from "@some-ui/core-utils"
import {
  createListeners,
  isRecord,
  onJson,
  openKept,
  salvageList,
  writeKept,
} from "@some-ui/core-utils"
import type { ShelfItem } from "@some-ui/shared"

import type { Asking, RemovedItem } from "@/lib/device-backend/shelf-removed"
import {
  askingFor,
  forgetItemsRemoved,
  itemsRemoved,
  takeOverRemoved,
} from "@/lib/device-backend/shelf-removed"
import type { SqlDriver } from "@/lib/device-backend/sql"

import type { SendReport } from "./shelf"
import { answered, listOnHome } from "./shelf"

const REMOVED_KEY = "some-ui.home.shelf-removed.v1"

export type Removal = {
  /** The pairing it was removed under: another home is never told. */
  readonly pairing: string
  readonly key: string
  /**
   * What still waits for home: the SHA-256 of each body removed under `key`,
   * two where another was kept there and removed before home answered.
   */
  readonly hashes: ReadonlyArray<string>
  /** When each copy of home's that was removed had been kept there. */
  readonly seen: ReadonlyArray<string>
}

const areStrings = (v: unknown): v is ReadonlyArray<string> =>
  Array.isArray(v) && v.every((each) => typeof each === "string")

const isRemoval = (v: unknown): v is Removal =>
  isRecord(v) &&
  typeof v.pairing === "string" &&
  typeof v.key === "string" &&
  areStrings(v.hashes) &&
  areStrings(v.seen)

const read = onJson(salvageList(isRemoval))

const listeners = createListeners()
/** Hears each removal kept, answered or let go. */
export const onShelfRemoval = listeners.add

type Store = KeyedStorage | null

const all = (storage: Store): ReadonlyArray<Removal> =>
  openKept<ReadonlyArray<Removal>>(storage, REMOVED_KEY, read, []).value

/** The removals made under `pairing`. */
export const removalsUnder = (
  storage: Store,
  pairing: string
): ReadonlyArray<Removal> => all(storage).filter((r) => r.pairing === pairing)

/** How many wait for home. */
export const removalsWaiting = (storage: Store, pairing: string): number =>
  removalsUnder(storage, pairing).filter((r) => r.hashes.length > 0).length

/**
 * How many pairings' removals are kept, the last written to: this one's, and
 * those of the few before it a run or a tap could still be ending under. An
 * older one's can never be sent, waiting or not.
 */
export const PAIRINGS_KEPT = 3

/**
 * Keeps `next` as the removal of its key; whether the phone kept that.
 * Another pairing's stay as they are (`PAIRINGS_KEPT`): a run or a tap from
 * before the phone paired anew can end after it, and must not take the new
 * one's with it.
 */
function put(storage: Store, next: Removal): boolean {
  const others = all(storage)
  const pairings = new Set([
    next.pairing,
    ...others.map(({ pairing }) => pairing).reverse(),
  ])
  const stay = new Set([...pairings].slice(0, PAIRINGS_KEPT))
  const rest = others.filter(
    ({ pairing, key }) =>
      stay.has(pairing) && (pairing !== next.pairing || key !== next.key)
  )
  const isEmpty = next.hashes.length === 0 && next.seen.length === 0
  const kept = writeKept(
    storage,
    REMOVED_KEY,
    isEmpty ? rest : [...rest, next],
    read
  )
  if (kept) listeners.notify()
  return kept
}

/** The removal of `key` under `pairing`, one with nothing in it where there is none. */
export const removalOf = (
  storage: Store,
  pairing: string,
  key: string
): Removal =>
  removalsUnder(storage, pairing).find((r) => r.key === key) ?? {
    pairing,
    key,
    hashes: [],
    seen: [],
  }

/** The owner removed `item`: whether the phone kept that for home. `home` says it is home's copy that showed. */
export function noteRemoved(
  storage: Store,
  pairing: string,
  item: ShelfItem,
  home: boolean
): boolean {
  const was = removalOf(storage, pairing, item.key)
  return put(storage, {
    ...was,
    hashes: [...new Set([...was.hashes, item.contentHash])],
    seen: home ? [...new Set([...was.seen, item.savedAt])] : was.seen,
  })
}

/** Says a removal noted is made: a run that met it before that passed it over. */
export const removalMade = (): void => {
  listeners.notify()
}

/**
 * Takes back what `noteRemoved` added to `was` for `item`, which the phone
 * couldn't remove: from the record as it is now, since home can have answered
 * for another of its name meanwhile.
 */
export function takeBack(
  storage: Store,
  was: Removal,
  { key, contentHash, savedAt }: ShelfItem
): void {
  const now = removalOf(storage, was.pairing, key)
  put(storage, {
    ...now,
    hashes: now.hashes.filter(
      (h) => h !== contentHash || was.hashes.includes(h)
    ),
    seen: now.seen.filter((at) => at !== savedAt || was.seen.includes(at)),
  })
}

/** The database's word on what waits. */
export type RemovalNotes = {
  /** Puts the page's copy right, once in the app's life. Throws where the store can't be read. */
  readonly recall: () => Promise<void>
  /** Whether to ask home for its copy kept at `savedAt` (`askingFor`). */
  readonly asking: (
    item: Omit<RemovedItem, "seenAt">,
    savedAt: string
  ) => Promise<Asking>
  /** `hashes` of `key` no longer wait. */
  readonly settled: (
    pairing: string,
    key: string,
    hashes: ReadonlyArray<string>
  ) => Promise<void>
}

export function removalNotes(
  storage: () => Store,
  db: () => Promise<SqlDriver>
): RemovalNotes {
  let recalled: Promise<void> | null = null
  const recall = async (): Promise<void> => {
    const store = storage()
    const waiting = await itemsRemoved(await db())
    if (waiting === null)
      await takeOverRemoved(
        await db(),
        all(store).flatMap(({ pairing, key, hashes }) =>
          hashes.map((contentHash) => ({
            pairing,
            key,
            contentHash,
            seenAt: null,
          }))
        )
      )
    else {
      const next = asNoted(all(store), waiting)
      if (JSON.stringify(next) === JSON.stringify(all(store))) return
      writeKept(store, REMOVED_KEY, next, read)
      listeners.notify()
    }
  }
  return {
    recall: () =>
      (recalled ??= recall().catch((error: unknown) => {
        recalled = null
        throw error
      })),
    asking: async (item, savedAt) => askingFor(await db(), item, savedAt),
    settled: async (pairing, key, hashes) =>
      forgetItemsRemoved(await db(), pairing, key, hashes),
  }
}

/**
 * `here` with what `waiting` says waits, and nothing else waiting. One that
 * waits here alone was never made, the app closed before its item went, or is
 * answered for: home's copy it names shows again, till home's list is read
 * where that has gone.
 */
function asNoted(
  here: ReadonlyArray<Removal>,
  waiting: ReadonlyArray<RemovedItem>
): ReadonlyArray<Removal> {
  const idOf = ({ pairing, key }: Pick<Removal, "pairing" | "key">): string =>
    JSON.stringify([pairing, key])
  const noted = new Set(
    waiting.map((item) => `${idOf(item)} ${item.contentHash}`)
  )
  const next = new Map<string, Removal>(
    here.map((removal) => {
      const id = idOf(removal)
      const isNoted = removal.hashes.every((h) => noted.has(`${id} ${h}`))
      return [id, { ...removal, hashes: [], seen: isNoted ? removal.seen : [] }]
    })
  )
  for (const item of waiting) {
    const { pairing, key, contentHash, seenAt } = item
    const was = next.get(idOf(item)) ?? { pairing, key, hashes: [], seen: [] }
    next.set(idOf(item), {
      ...was,
      hashes: [...was.hashes, contentHash],
      seen: seenAt === null ? was.seen : [...new Set([...was.seen, seenAt])],
    })
  }
  return [...next.values()].filter(
    ({ hashes, seen }) => hashes.length > 0 || seen.length > 0
  )
}

/** The owner kept `item`: the same bytes are no longer removed; anything else removed there still goes. */
export async function noteKept(
  storage: Store,
  notes: RemovalNotes,
  pairing: string,
  { key, contentHash }: ShelfItem
): Promise<void> {
  // Whatever the page's copy says: it can lack one it had no room for.
  await notes.settled(pairing, key, [contentHash])
  if (removalOf(storage, pairing, key).hashes.includes(contentHash))
    without(storage, pairing, key, [contentHash])
}

/** Takes `hashes` out of what waits of `key`, as it is now; `seen`, home's copy they were removed from. */
function without(
  storage: Store,
  pairing: string,
  key: string,
  hashes: ReadonlyArray<string>,
  seen: ReadonlyArray<string> = []
): void {
  const now = removalOf(storage, pairing, key)
  put(storage, {
    ...now,
    hashes: now.hashes.filter((h) => !hashes.includes(h)),
    seen: [...new Set([...now.seen, ...seen])],
  })
}

/** Lets go of each removal home has answered for that `shown`, home's list as last read, no longer has. */
export function forgetSettled(
  storage: Store,
  pairing: string,
  shown: ReadonlyArray<ShelfItem>
): void {
  for (const removal of removalsUnder(storage, pairing)) {
    const isShown = shown.some(
      (item) => item.key === removal.key && removal.seen.includes(item.savedAt)
    )
    if (removal.hashes.length === 0 && !isShown)
      put(storage, { ...removal, seen: [] })
  }
}

/**
 * Sends each removal waiting under `pairing`, into `report`. Home's list is
 * read once first; with no answer they all wait. Nothing is retried.
 */
export async function sendRemovals(
  send: HomeCall,
  report: SendReport,
  storage: Store,
  notes: RemovalNotes,
  pairing: string
): Promise<void> {
  await notes.recall()
  const waiting = removalsUnder(storage, pairing).filter(
    (r) => r.hashes.length > 0
  )
  if (waiting.length === 0) return
  const list = await listOnHome(send, report, "topik")
  if (list === null) {
    report.other += waiting.length
    return
  }
  for (const { key } of waiting) {
    // As it is now: the same item kept again since is no longer removed.
    const removal = removalOf(storage, pairing, key)
    if (removal.hashes.length === 0) continue
    const there = list.find((item) => item.key === removal.key)
    if (there === undefined || !removal.hashes.includes(there.contentHash)) {
      await notes.settled(pairing, key, removal.hashes)
      without(storage, pairing, key, removal.hashes)
      continue
    }
    const { contentHash, savedAt } = there
    const asking = await notes.asking({ pairing, key, contentHash }, savedAt)
    // The phone is removing it yet, or couldn't: a run after says.
    if (asking === "not-made") continue
    if (asking === "kept-since") {
      await notes.settled(pairing, key, [contentHash])
      without(storage, pairing, key, [contentHash])
      continue
    }
    const answer = await answered(report, () =>
      send("DELETE", `/shelf/topik/${encodeURIComponent(removal.key)}`)
    )
    if (answer === null) return
    if (answer.status !== 204) {
      report.other += 1
      continue
    }
    // What was removed while home answered still waits.
    await notes.settled(pairing, key, [contentHash])
    without(storage, pairing, key, [contentHash], [savedAt])
  }
}
