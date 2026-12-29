/**
 * What of Korean's shelf leaves this phone's own store once home holds it,
 * and what the phone caches of home's (HOME-STATE HS8, #4277, C2939): the
 * phone keeps what home doesn't hold, and a cache of what it does, bodies
 * included, to play away from home.
 *
 * It acts on home's own list alone, as each answer comes (`heard`), under
 * the pairing it was read under, and never where home didn't answer:
 *
 * - **An item home lists with those very bytes** moves from the phone's own
 *   to the cache, in one step (`device-backend/shelf-cache`), where home had
 *   answered for that very keep of it before the list was asked for
 *   (`heldAsIs`). One kept again since is a new keep: the list may be older
 *   than its removal, so it stays the phone's own until it is sent too.
 * - **One home doesn't list so** leaves the cache: removed on the other
 *   phone, or something else kept there under its name since.
 * - **What was cached under another pairing** is this one's where this home
 *   lists it, and the phone's own again where it doesn't: sent, unless this
 *   phone remembers that same home and account holding it (MP1), which has
 *   let it go since. Where the phone's own twenty are full, it waits in the
 *   cache and goes back as room frees.
 * - **What another phone kept** is then read, once each, and cached. A body
 *   that isn't what the list says, or there is no room for, is left on home
 *   and not asked for again until a screen next opens the shelf.
 * - **One being removed by hand** is never cached, and leaves the cache:
 *   asked again after each body, since a removal can come while it is read.
 */
import { createListeners, sha256Hex } from "@some-ui/core-utils"
import type { ShelfItem } from "@some-ui/shared"

import type { ShelfCache } from "@/lib/device-backend/shelf-cache"
import type { Held } from "@/lib/home-link/home-copy"
import type { Removal } from "@/lib/home-link/shelf-removals"

import { asIs, isRemoved, itemsIn } from "./items"

export type SettlePorts = {
  readonly cache: ShelfCache
  /** The phone's own items. */
  readonly own: () => Promise<ReadonlyArray<ShelfItem>>
  /** What the owner removed by hand under a pairing, as it stands (`home-link/shelf-removals`). */
  readonly removals: (under: string) => ReadonlyArray<Removal>
  /** Settles once `removals` can be told (`RemovalNotes`' `recall`). */
  readonly recalled: () => Promise<void>
  /** One kept body from home, as it was kept; null when home doesn't give it. */
  readonly bodyAtHome: (key: string) => Promise<string | null>
}

export type Settler = {
  /** Settles what home's whole list, read under `under`, says. Never throws. */
  readonly heard: (
    list: ReadonlyArray<Held>,
    under: string,
    heldAsIs: Readonly<Record<string, string>>
  ) => Promise<void>
  /** Once every body asked for so far has come, or been given up. */
  readonly read: () => Promise<void>
  readonly subscribe: (listener: () => void) => () => void
}

export function createSettler({
  cache,
  own,
  removals,
  recalled,
  bodyAtHome,
}: SettlePorts): Settler {
  const moves = createListeners()
  const leftOnHome = new Set<string>()
  let lists = 0

  const isLeaving = (item: ShelfItem, under: string): boolean =>
    removals(under).some((removal) => isRemoved(removal, item))

  const moveBy = async (
    listed: ReadonlyMap<string, ShelfItem>,
    under: string,
    heldAsIs: Readonly<Record<string, string>>
  ): Promise<void> => {
    const holds = ({ key, contentHash }: ShelfItem): boolean =>
      listed.get(key)?.contentHash === contentHash
    await cache.adopt(under, holds)
    for (const item of await cache.items(under))
      if (!holds(item) || isLeaving(item, under))
        await cache.drop(under, item.key)
    for (const item of await own())
      if (
        holds(item) &&
        heldAsIs[item.key] === asIs(item) &&
        !isLeaving(item, under)
      )
        await cache.take(under, item)
    // What just moved may have made room for one waiting.
    await cache.adopt(under, holds)
  }

  const readBodies = async (
    listed: ReadonlyMap<string, ShelfItem>,
    under: string,
    list: number
  ): Promise<void> => {
    const here = new Set(
      [...(await own()), ...(await cache.items(under))].map(({ key }) => key)
    )
    for (const item of listed.values()) {
      if (here.has(item.key) || leftOnHome.has(asIs(item))) continue
      if (isLeaving(item, under)) continue
      const body = await bodyAtHome(item.key)
      // Home away or busy, or a newer list is in: what is left is the next's.
      if (body === null || list !== lists) return
      const isIt = (await sha256Hex(body)) === item.contentHash
      const isKept = isIt && (await cache.keep(under, item, body))
      // A newer list came as it was kept, and may no longer have it: that
      // list's own reading, next in line, keeps it again if it does.
      if (list !== lists) {
        if (isKept) await cache.drop(under, item.key)
        return
      }
      if (!isKept) leftOnHome.add(asIs(item))
      // Removed by hand while it was read, or as it was kept.
      if (isLeaving(item, under)) await cache.drop(under, item.key)
      if (isKept) moves.notify()
    }
  }

  let reading: Promise<void> = Promise.resolve()
  return {
    heard: async (list, under, heldAsIs): Promise<void> => {
      const now = (lists += 1)
      const listed = new Map(itemsIn(list).map((item) => [item.key, item]))
      try {
        await recalled()
        await moveBy(listed, under, heldAsIs)
      } catch {
        // Ignored: nothing moved but whole; the next list settles the rest,
        // and a store the phone can't read is said by the list's own read.
      }
      moves.notify()
      reading = reading
        .then(() =>
          now === lists ? readBodies(listed, under, now) : undefined
        )
        .catch(() => {
          // Ignored: a body not cached is on home, and the next list asks for it.
        })
    },
    read: () => reading,
    subscribe: moves.add,
  }
}
