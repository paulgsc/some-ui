/**
 * Korean's shelf in the Android app: what this phone kept and what its other
 * phone did, as home last listed it (HOME-STATE HS3, #4050; `kinds`' `shelf`,
 * a doc's copy over `lib/home-link/home-copy`). It is the shelf the lesson
 * is handed (`ShelfPort`) in place of the phone's own alone.
 *
 * - **Listed** beside the phone's own, asked of home as a screen showing the
 *   shelf opens and as the app comes back to the front; away from home, as
 *   home last gave it. The copy is the list alone, never a body.
 * - **Played** from the phone where it holds the item, else read from home
 *   on the tap; with home away the row says it couldn't be read.
 * - **Kept** on the phone first, as before; the practice lane sends it.
 * - **Removed by hand, it goes everywhere** (the owner, C2842, C2843): off
 *   this phone at once, off home on the lane's next run
 *   (`home-link/shelf-removals`), and so out of the other phone's list. The
 *   control says so first (`removal`), and only the item it was asked of
 *   goes: not another that took its name meanwhile. On a phone with no home
 *   it goes from the phone, as before.
 *
 * One home no longer holds isn't shown on a phone that sent it (C2532); the
 * phone's row stays, and is let go only when the owner keeps something else
 * under its name, or keeps another while such rows fill the phone's shelf.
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
 *   none: a reset phone) × the shelf full or not × paired or not.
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
 *   is settled; nothing is lost or removed by it. A phone paired afresh
 *   with no memory of what it sent sends what it still holds again. An item
 *   removed while home was away, on a phone paired again before it was
 *   sent, stays on home and shows again. Where the list is out of date,
 *   Keep can say an item is already kept, or the shelf full, by what home
 *   last gave.
 * - Proof: `__tests__/two-phones.test.ts`, through the real drain.
 */
import { localStorageOrNull, readAs } from "@some-ui/core-utils"
import type { ShelfItem, ShelfPort } from "@some-ui/shared"
import { z } from "zod"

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
import type { Removal } from "@/lib/home-link/shelf-removals"
import {
  forgetSettled,
  noteKept,
  noteRemoved,
  onShelfRemoval,
  removalsUnder,
} from "@/lib/home-link/shelf-removals"
import { whileOpen } from "@/lib/home-link/visibility"
import { createShelfClient, ShelfRefusedError } from "@/lib/shelf-client"

const ITEM = z.object({
  key: z.string(),
  contentHash: z.string(),
  savedAt: z.string(),
})
/** Home's list, each item by its key. */
const ANSWER = z
  .object({ items: z.array(ITEM) })
  .transform(({ items }): ReadonlyArray<Held> =>
    items.map((item) => ({ id: item.key, ...item }))
  )

/** An item as `sent` remembers one home holds: its bytes and when it was kept. */
const asIs = (item: ShelfItem): string => `${item.contentHash} ${item.savedAt}`

/** Whether `removal` is of home's `item`: its bytes while it waits, and that keep of it after. */
const isRemoved = (removal: Removal, item: ShelfItem): boolean =>
  removal.key === item.key &&
  (removal.hashes.includes(item.contentHash) ||
    removal.seen.includes(item.savedAt))

/** What the shelf shows: the phone's own, and home's it has none of its own for. */
function shelfView(
  own: ReadonlyArray<ShelfItem>,
  copy: DocCopy,
  removed: ReadonlyArray<Removal>
): {
  readonly own: ReadonlyArray<ShelfItem>
  readonly home: ReadonlyArray<ShelfItem>
} {
  const itemOf = (record: Held): ShelfItem | null =>
    ITEM.safeParse(record).data ?? null
  // What was removed shows nowhere here, whatever this phone has under its name.
  const held = copy.held.filter((record) => {
    const item = itemOf(record)
    return item === null || !removed.some((r) => isRemoved(r, item))
  })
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
    home: view.home.flatMap((record) => itemOf(record) ?? []),
  }
}

/** The phone's own shelf, whatever answers it. */
type OwnShelf = NonNullable<ReturnType<typeof createShelfClient>>

export type ShelfPorts = {
  readonly own: OwnShelf
  readonly storage: () => ReturnType<typeof localStorageOrNull>
  /** The pairing's id, once it is read; null on a phone with none. */
  readonly pairing: () => Promise<string | null>
  readonly copy: ReturnType<typeof shelfCopy>
  /** One kept body from home; rejects when home doesn't give it. */
  readonly body: (key: string) => Promise<unknown>
  /** What Remove says it does, or null on a phone with no home. */
  readonly removal: (key: string) => string | null
}

/** Home's list as a copy, over what the app uses or a test hands in. */
export const shelfCopy = (
  ports: Pick<
    Parameters<typeof homeDocs<"topik">>[0],
    | "key"
    | "ask"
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

/** Of `own`, those `sent` says home holds as they are now. */
export const shelfHeldAsIs = (
  own: ReadonlyArray<ShelfItem>,
  sent: Sent | null
): Record<string, string> =>
  Object.fromEntries(
    own
      .filter((item) => sent?.shelf[`topik/${item.key}`] === asIs(item))
      .map((item) => [item.key, asIs(item)])
  )

/** "changed" is what the list reads (`ShelfPort`'s `remove`). */
class ShelfChangedError extends Error {
  readonly reason = "changed"
}

export function shelfWithHome(ports: ShelfPorts): ShelfPort {
  const { own, copy } = ports
  const { keep: keepOwn } = own
  const look = async (): Promise<{
    readonly items: ReadonlyArray<ShelfItem>
    readonly cap: number
    readonly view: ReturnType<typeof shelfView>
  }> => {
    const { items, cap } = await own.list()
    const under = await ports.pairing()
    const removed = under === null ? [] : removalsUnder(ports.storage(), under)
    if (under !== null)
      forgetSettled(
        ports.storage(),
        under,
        copy.docs().held.flatMap((r) => ITEM.safeParse(r).data ?? [])
      )
    return { items, cap, view: shelfView(items, copy.docs(), removed) }
  }
  return {
    list: async (): ReturnType<ShelfPort["list"]> => {
      const { cap, view } = await look()
      return {
        items: [...view.own, ...view.home].sort((a, b) =>
          a.savedAt.localeCompare(b.savedAt)
        ),
        cap,
      }
    },
    read: async (key): Promise<unknown> => {
      const { view } = await look()
      return view.own.some((item) => item.key === key)
        ? own.read(key)
        : ports.body(key)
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
      if (under !== null) noteKept(ports.storage(), under, kept.item)
      return kept
    },
    remove: async (key, contentHash): Promise<void> => {
      const under = await ports.pairing()
      if (under !== null) {
        const { view } = await look()
        const item = [...view.own, ...view.home].find((i) => i.key === key)
        // No longer listed: there is nothing here for home to hear of.
        if (item === undefined) return
        // Another took its name since it was shown: that one was never chosen.
        if (item.contentHash !== contentHash) throw new ShelfChangedError()
        const kept = noteRemoved(
          ports.storage(),
          under,
          item,
          view.home.includes(item)
        )
        // Not kept, home would never hear of it: nothing is removed.
        if (!kept) throw new Error("the phone couldn't keep the removal")
        // Home's was removed: a row of this phone's under its name is another
        // item, on no screen, and stays.
        if (!view.own.includes(item)) return
        await own.remove(key)
        // Not before: a run between would send again what is being removed.
        forgetShelfItem(ports.storage(), under, `topik/${key}`)
        return
      }
      await own.remove(key)
    },
    subscribe: (listener) => {
      const stops = [
        copy.subscribe(listener),
        onShelfRemoval(listener),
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
  return shelfWithHome({
    own,
    storage: localStorageOrNull,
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
      heldAsIs: async () => {
        // Read before the shelf, as the sessions' is (`lib/study-sessions`).
        const sent = heldUnder(localStorageOrNull(), pairing())
        try {
          return shelfHeldAsIs((await own.list()).items, sent)
        } catch {
          // Ignored: the list's own read of the same store says it failed.
          return null
        }
      },
    }),
    body: async (key) => {
      const got = await askHome(() => askShelfItem(key))
      const body =
        got.kind === "answered" && got.answer.status === 200
          ? readAs(z.unknown(), got.answer.body)
          : null
      if (body === null) throw new Error("home didn't give the kept item")
      return body
    },
    removal: (key) =>
      pairing().kind === "unpaired" ? null : removeEverywhere(key),
  })
}
