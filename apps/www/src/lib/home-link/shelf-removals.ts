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
 * phone kept under the same name stays.
 *
 * Once home has answered for it, the entry stays with nothing waiting
 * (`hashes` empty), naming home's copies it was removed from by when each was
 * kept (`seen`), so this phone's older copy of home's list doesn't show it
 * again. It goes once this phone's copy of that list no longer has it
 * (`forgetSettled`). One home no longer listed when it came to be sent gains
 * no `seen`, and one can be let go before a list already asked for lands: the
 * item can then show here until the next read (SHF1's Tolerance,
 * `lib/shelf-home`).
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

const of = (storage: Store, pairing: string, key: string): Removal =>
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
  const was = of(storage, pairing, item.key)
  return put(storage, {
    ...was,
    hashes: [...new Set([...was.hashes, item.contentHash])],
    seen: home ? [...new Set([...was.seen, item.savedAt])] : was.seen,
  })
}

/** The owner kept `item`: the same bytes are no longer removed; anything else removed there still goes. */
export function noteKept(
  storage: Store,
  pairing: string,
  item: ShelfItem
): void {
  const was = of(storage, pairing, item.key)
  if (!was.hashes.includes(item.contentHash)) return
  put(storage, {
    ...was,
    hashes: was.hashes.filter((h) => h !== item.contentHash),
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
  pairing: string
): Promise<void> {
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
    const removal = of(storage, pairing, key)
    if (removal.hashes.length === 0) continue
    const there = list.find((item) => item.key === removal.key)
    if (there === undefined || !removal.hashes.includes(there.contentHash)) {
      put(storage, { ...removal, hashes: [] })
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
    // As it is now: what was removed while home answered still waits.
    const now = of(storage, pairing, key)
    put(storage, {
      ...now,
      hashes: now.hashes.filter((h) => h !== there.contentHash),
      seen: [...new Set([...now.seen, there.savedAt])],
    })
  }
}
