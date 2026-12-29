/**
 * Korean's shelf in the Android app: what this phone kept and what its other
 * phone did, as home last listed it (HOME-STATE HS3, #4050; `kinds`' `shelf`,
 * a doc's copy over `lib/home-link/home-copy`). It is the shelf the lesson
 * is handed (`ShelfPort`) in place of the phone's own alone.
 *
 * - **Listed** beside the phone's own, asked of home as a screen showing the
 *   shelf opens and as the app comes back to the front; away from home, as
 *   home last gave it. The copy is the list alone, never a body.
 * - **Played** from the phone: from its own rows, or from the cache of what
 *   home holds, bodies included. One not cached yet is read from home on the
 *   tap; with home away the row says it couldn't be read.
 * - **Kept** on the phone first, as before; the practice lane sends it. Once
 *   home's list has it, it moves from the phone's own rows to the cache
 *   (HOME-STATE HS8, C2939; `./settle`), so the phone keeps only what home
 *   hasn't listed.
 * - **Removed by hand, it goes everywhere** (the owner, C2842, C2843): off
 *   this phone at once, off home on the lane's next run
 *   (`home-link/shelf-removals`), and so out of the other phone's list. The
 *   control says so first (`removal`), and only the item it was asked of
 *   goes: not another that took its name meanwhile. On a phone with no home
 *   it goes from the phone, as before.
 *
 * One home no longer holds isn't shown on a phone that sent it (C2532). One
 * already in the cache leaves it, and so the phone: home's shelf is the store
 * (C2939). One still a row of the phone's own, not moved yet, stays there, and
 * is let go only when the owner keeps something else under its name, or keeps
 * another while such rows fill the phone's shelf.
 * Two phones' different items under one name each show on their own phone,
 * and the one that reached home second goes there once the name is free,
 * which Settings says until then.
 * Kept again, an item is a new keep: its `savedAt` moves, so it shows and
 * goes home again (`home-link/sent`).
 *
 * SHF1 (promise, #4050):
 * - Claim: what the owner keeps on Korean's shelf on one phone shows on the
 *   other at its next read with home answering; what they remove by hand
 *   goes from home and from both phones' lists and doesn't come back unless
 *   kept again; and nothing else is ever removed from home, nor any item
 *   replaced there by another phone's.
 * - Family: which phone kept it, which removed it (one, or both) × the
 *   order of each keep, removal, send and read, something else kept under a
 *   name whose removal waits, or while its removal is asked, among them ×
 *   home answering or away × what home holds under the name (nothing, the
 *   same bytes, a different item the other phone kept, or one kept since
 *   the removal) × what this phone remembers sending (this build's memory,
 *   an older build's by the bytes alone, one of an item no longer here,
 *   none: a reset phone) × the shelf full or not × paired or not, or paired
 *   anew, once or often, while a removal is noted or sent × the app killed at
 *   any write of a removal, of its answer or of a keep after it, with the
 *   page's storage put back as it was last saved (KS1): the item is then
 *   where it was, or its removal is known (`device-backend/shelf-removed`).
 * - Tolerance: a phone still on an older build sends over another's item of
 *   the same name, and never removes on home. Home has no delete or keep
 *   that depends on what it holds, so an item another phone sends in the
 *   moment between the list being read and the answer can be removed or
 *   replaced. An item the other phone had kept and not sent yet when it was
 *   removed here goes home with that phone's next send: its keep stands. An
 *   item removed here can show here again until the next read, where home
 *   no longer listed it when this phone came to send the removal (the other
 *   phone's reached home first, or home's answer to this one's was lost),
 *   or where a list asked for before home let it go lands after the removal
 *   is settled, or where the app was killed before the page's storage was
 *   saved with home's answer; nothing is lost or removed by it. Where the page
 *   has no room as the app starts, a removal put back so waits for a start
 *   that has, and the item shows till then. Killed between home's answer to a
 *   run already under way and the phone's own delete, a moment after the tap,
 *   the item goes from home, and from here once its list is read. A phone paired afresh
 *   with no memory of what it sent sends what it still holds again. An item
 *   whose removal hadn't reached home when the phone paired anew, home away
 *   or the pairing made as it was noted, stays on home and shows again. Where
 *   the list is out of date, Keep can say an item is already kept, or the
 *   shelf full, by what home last gave. An item home answered for and then no longer has (home
 *   restored from an older backup, or an older build's sent over it) leaves
 *   this phone too: it can't be told from one removed on the other phone. A
 *   phone unpaired shows only what home hadn't listed; paired again, what
 *   the new home doesn't list is sent to it, but for what this phone sent to
 *   that same home and account before, which was let go there and stays here
 *   unshown. So one the other phone had kept, and removed meanwhile, comes
 *   back. One cached under the old pairing, whose name the owner has kept
 *   something else under since, waits unshown while that is kept; so does
 *   one the phone's own twenty have no room for. The shelf counts both. A body
 *   there is no room for, and one of a name this phone still has a row of
 *   its own under that home let go of, shows but plays only with home in
 *   reach.
 * - Proof: `__tests__/two-phones.test.ts`, through the real drain.
 */
import { localStorageOrNull, readAs } from "@some-ui/core-utils"
import type { ShelfItem, ShelfPort } from "@some-ui/shared"
import { z } from "zod"

import { deviceBackend } from "@/lib/device-backend/boot"
import type { ShelfCache } from "@/lib/device-backend/shelf-cache"
import { shelfCache } from "@/lib/device-backend/shelf-cache"
import { pairing } from "@/lib/home-link"
import { COPIES } from "@/lib/home-link/copy-keys"
import type { DocCopy, Held } from "@/lib/home-link/home-copy"
import { docView, homeDocs } from "@/lib/home-link/home-copy"
import { askHome } from "@/lib/home-link/home-read"
import { whenPairingKnown } from "@/lib/home-link/pairing-known"
import { phoneCopy } from "@/lib/home-link/phone-copy"
import type { Sent } from "@/lib/home-link/sent"
import { forgetShelfItem, heldUnder } from "@/lib/home-link/sent"
import { askShelf, askShelfItem } from "@/lib/home-link/shelf-read"
import type { Removal, RemovalNotes } from "@/lib/home-link/shelf-removals"
import {
  forgetSettled,
  noteKept,
  noteRemoved,
  onShelfRemoval,
  PAIRINGS_KEPT,
  removalOf,
  removalsUnder,
  takeBack,
} from "@/lib/home-link/shelf-removals"
import { phoneRemovals } from "@/lib/home-link/shelf-removals-kept"
import { whileOpen } from "@/lib/home-link/visibility"
import { createShelfClient, ShelfRefusedError } from "@/lib/shelf-client"

import { asIs, isRemoved, ITEM, itemsIn } from "./items"
import type { Settler } from "./settle"
import { createSettler } from "./settle"

/** Home's list, each item by its key. */
const ANSWER = z
  .object({ items: z.array(ITEM) })
  .transform(({ items }): ReadonlyArray<Held> =>
    items.map((item) => ({ id: item.key, ...item }))
  )

/** What the shelf shows: the phone's own, and home's it has none of its own for. */
function shelfView(
  own: ReadonlyArray<ShelfItem>,
  copy: DocCopy,
  removed: ReadonlyArray<Removal>
): {
  readonly own: ReadonlyArray<ShelfItem>
  readonly home: ReadonlyArray<ShelfItem>
} {
  // What was removed shows nowhere here, whatever this phone has under its name.
  const held = copy.held.filter(
    (record) =>
      !itemsIn([record]).some((item) =>
        removed.some((removal) => isRemoved(removal, item))
      )
  )
  const view = docView(
    own,
    { ...copy, held },
    {
      keyOf: (record) => record.id,
      ownKey: (item) => item.key,
      asIs,
      left: () => false,
    }
  )
  return {
    own: view.own,
    home: itemsIn(view.home),
  }
}

/** The phone's own shelf, whatever answers it. */
type OwnShelf = NonNullable<ReturnType<typeof createShelfClient>>

export type ShelfPorts = {
  readonly own: OwnShelf
  readonly storage: () => ReturnType<typeof localStorageOrNull>
  /** The database's word on what was removed by hand (`home-link/shelf-removals`). */
  readonly notes: RemovalNotes
  /** The pairing's id, once it is read; null on a phone with none. */
  readonly pairing: () => Promise<string | null>
  readonly copy: ReturnType<typeof shelfCopy>
  /** What the phone caches of home's, bodies included. */
  readonly cache: ShelfCache
  /** What moves between the two as home's list comes (`./settle`). */
  readonly settler: Pick<Settler, "subscribe">
  /** One kept body from home as it was kept, on the tap that plays it; null when home doesn't give it. */
  readonly body: (key: string) => Promise<string | null>
  /** What Remove says it does, or null on a phone with no home. */
  readonly removal: (key: string) => string | null
}

/** Home's list as a copy, over what the app uses or a test hands in. */
export const shelfCopy = (
  ports: Pick<
    Parameters<typeof homeDocs<"topik">>[0],
    | "key"
    | "ask"
    | "heard"
    | "heldAsIs"
    | "storage"
    | "inFront"
    | "pairing"
    | "watchPairing"
  >
): ReturnType<typeof homeDocs<"topik">> =>
  homeDocs<"topik">({
    ...ports,
    pages: ["topik"],
    onPage: () => true,
    answer: ANSWER,
    keyOf: (record) => record.id,
    // Home holding something else there now, this phone's was removed: no
    // phone sends over another's (`home-link/shelf`'s `withoutReplacing`).
    same: (record, was) => was.startsWith(`${String(record.contentHash)} `),
    takes: () => true,
    order: (record) => Date.parse(String(record.savedAt)) || 0,
    maxBytes: COPIES.shelf.bytes,
  })

/**
 * Of `own`, and of what waits from another pairing, those `sent` says home
 * holds as they are now, and all it `cached`. What waits is among them, so
 * one this same home let go of meanwhile never shows as it comes back.
 */
export const shelfHeldAsIs = (
  own: ReadonlyArray<ShelfItem>,
  sent: Sent | null,
  cached: ReadonlyArray<ShelfItem>,
  waiting: ReadonlyArray<ShelfItem>
): Record<string, string> => {
  const isSent = (item: ShelfItem): boolean =>
    sent?.shelf[`topik/${item.key}`] === asIs(item)
  return Object.fromEntries(
    [...waiting.filter(isSent), ...cached, ...own.filter(isSent)].map(
      (item) => [item.key, asIs(item)]
    )
  )
}

/** "changed" is what the list reads (`ShelfPort`'s `remove`). */
class ShelfChangedError extends Error {
  readonly reason = "changed"
}

export function shelfWithHome(ports: ShelfPorts): ShelfPort {
  const { own, copy, settler } = ports
  const { keep: keepOwn } = own
  const look = async (): Promise<{
    readonly under: string | null
    /** What the phone keeps that home hasn't answered for, or let go of. */
    readonly items: ReadonlyArray<ShelfItem>
    readonly cap: number
    /** How many cached under another pairing wait: for home to be heard, for room here, or for their name to be free. */
    readonly waiting: number
    readonly view: ReturnType<typeof shelfView>
  }> => {
    const under = await ports.pairing()
    if (under !== null) await ports.notes.recall()
    // The phone's own before the cache: one moving there between the two
    // reads is in both, never in neither.
    const { items, cap } = await own.list()
    const cached = under === null ? [] : await ports.cache.items(under)
    const removed = under === null ? [] : removalsUnder(ports.storage(), under)
    if (under !== null)
      forgetSettled(ports.storage(), under, itemsIn(copy.docs().held))
    const keys = new Set(items.map((item) => item.key))
    const mine = [
      ...items,
      ...cached.filter(
        (item) =>
          !keys.has(item.key) &&
          !removed.some((removal) => isRemoved(removal, item))
      ),
    ]
    // One home let go of, though this phone had sent it, never shows again.
    const { over } = copy.docs()
    const others =
      under === null
        ? []
        : (await ports.cache.waiting(under)).filter(
            (item) => over[item.key] !== asIs(item)
          )
    const bytesOf = (item: ShelfItem): string =>
      `${item.contentHash} ${item.key}`
    const has = new Set(mine.map(bytesOf))
    return {
      under,
      items,
      cap,
      waiting: new Set(others.map(bytesOf).filter((item) => !has.has(item)))
        .size,
      view: shelfView(mine, copy.docs(), removed),
    }
  }
  return {
    list: async (): ReturnType<ShelfPort["list"]> => {
      const { cap, view, waiting } = await look()
      return {
        items: [...view.own, ...view.home].sort((a, b) =>
          a.savedAt.localeCompare(b.savedAt)
        ),
        cap,
        ...(waiting === 0 ? {} : { waiting }),
      }
    },
    read: async (key): Promise<unknown> => {
      const { under, view, items } = await look()
      const item = view.own.find((mine) => mine.key === key)
      if (item !== undefined && items.includes(item))
        try {
          return await own.read(key)
        } catch (error) {
          // It may have moved to the cache since the look, home holding it.
          if (under === null) throw error
        }
      const kept =
        under !== null && item !== undefined
          ? await ports.cache.body(under, key)
          : null
      const body = readAs(z.unknown(), kept ?? (await ports.body(key)) ?? "")
      if (body === null) throw new Error("home didn't give the kept item")
      return body
    },
    keep: async (key, body): ReturnType<ShelfPort["keep"]> => {
      const { items, cap, view } = await look()
      const shown = [...view.own, ...view.home]
      // Full as the list says it is: home holds no more than that for all
      // the owner's phones, and removing any one of them makes room.
      if (shown.length >= cap && !shown.some((item) => item.key === key))
        throw new ShelfRefusedError("full")
      // Rows home let go of, which no longer show: this one's first, so it is
      // a keep of its own, or the oldest where they fill the phone's shelf.
      const unshown = items.filter((item) => !view.own.includes(item))
      // One whose name home lists stays: a phone on an older build may have
      // sent over it, and this row be its last copy.
      const listed = new Set(view.home.map((item) => item.key))
      const makesRoom =
        unshown.find((item) => item.key === key) ??
        (items.length >= cap
          ? unshown.find((item) => !listed.has(item.key))
          : undefined)
      if (makesRoom !== undefined) await own.remove(makesRoom.key)
      const kept = await keepOwn(key, body)
      // The same item kept again is no longer removed; something else under
      // its name leaves that removal to go first, which frees the name.
      const under = await ports.pairing()
      if (under !== null)
        await noteKept(ports.storage(), ports.notes, under, kept.item)
      return kept
    },
    remove: async (key, contentHash): Promise<void> => {
      const under = await ports.pairing()
      if (under !== null) {
        const { view, items } = await look()
        const item = [...view.own, ...view.home].find((i) => i.key === key)
        // No longer listed: there is nothing here for home to hear of.
        if (item === undefined) return
        // Another took its name since it was shown: that one was never chosen.
        if (item.contentHash !== contentHash) throw new ShelfChangedError()
        const isOwn = items.includes(item)
        const was = removalOf(ports.storage(), under, key)
        const kept = noteRemoved(ports.storage(), under, item, !isOwn)
        // Not kept, home would never hear of it: nothing is removed.
        if (!kept) throw new Error("the phone couldn't keep the removal")
        try {
          await ports.cache.remove(under, item, isOwn, PAIRINGS_KEPT)
        } catch (error) {
          // It is here as it was, so home isn't told.
          takeBack(ports.storage(), was, item)
          throw error
        }
        // Last: a run before would send again what is being removed.
        if (view.own.includes(item))
          forgetShelfItem(ports.storage(), under, `topik/${key}`)
        return
      }
      await ports.cache.forget(key, contentHash)
      await own.remove(key)
    },
    subscribe: (listener) => {
      const stops = [
        copy.subscribe(listener),
        onShelfRemoval(listener),
        settler.subscribe(listener),
        whileOpen(copy.refresh),
      ]
      return (): void => {
        for (const stop of stops) stop()
      }
    },
    removal: ports.removal,
  }
}

/** What Remove says on a paired phone, before it does it. */
export const removeEverywhere = (key: string): string =>
  `“${key}” goes from this phone, from home and from your other phone, for good. If home is out of reach, it goes from there later.`

/** The app's own: undefined in a build that keeps no shelf. */
export function phoneShelf(): ShelfPort | undefined {
  const own = createShelfClient("topik")
  if (own === undefined) return undefined
  const cache = shelfCache(async () => (await deviceBackend()).context)
  const bodyAtHome =
    (by: "tap" | "itself") =>
    async (key: string): Promise<string | null> => {
      const got = await askHome(() => askShelfItem(key, by))
      return got.kind === "answered" && got.answer.status === 200
        ? got.answer.body
        : null
    }
  const settler = createSettler({
    cache,
    own: async () => (await own.list()).items,
    removals: (under) => removalsUnder(localStorageOrNull(), under),
    recalled: phoneRemovals.recall,
    bodyAtHome: bodyAtHome("itself"),
  })
  return shelfWithHome({
    own,
    storage: localStorageOrNull,
    notes: phoneRemovals,
    pairing: () =>
      new Promise((resolve) => {
        whenPairingKnown(() => {
          const now = pairing()
          resolve(now.kind === "paired" ? now.id : null)
        })
      }),
    copy: shelfCopy({
      ...phoneCopy("shelf"),
      ask: askShelf,
      heard: settler.heard,
      heldAsIs: async () => {
        // Read before the shelf, as the sessions' is (`lib/study-sessions`).
        const under = pairing()
        const sent = heldUnder(localStorageOrNull(), under)
        try {
          const { items } = await own.list()
          if (under.kind !== "paired") return shelfHeldAsIs(items, sent, [], [])
          const cached = await cache.items(under.id)
          return shelfHeldAsIs(
            items,
            sent,
            cached,
            await cache.waiting(under.id)
          )
        } catch {
          // Ignored: the list's own read of the same store says it failed.
          return null
        }
      },
    }),
    cache,
    settler,
    body: bodyAtHome("tap"),
    removal: (key) =>
      pairing().kind === "unpaired" ? null : removeEverywhere(key),
  })
}
