/** One item of Korean's shelf, and what is said of it (`./index`). Pure. */
import type { ShelfItem } from "@some-ui/shared"
import { z } from "zod"

import type { Held } from "@/lib/home-link/home-copy"
import type { Removal } from "@/lib/home-link/shelf-removals"

export const ITEM = z.object({
  key: z.string(),
  contentHash: z.string(),
  savedAt: z.string(),
})

/** Home's records as items; one this build can't read is passed over. */
export const itemsIn = (held: ReadonlyArray<Held>): ReadonlyArray<ShelfItem> =>
  held.flatMap((record) => ITEM.safeParse(record).data ?? [])

/** An item as `sent` remembers one home holds: its bytes and when it was kept. */
export const asIs = (item: ShelfItem): string =>
  `${item.contentHash} ${item.savedAt}`

/** Whether `removal` is of home's `item`: its bytes while it waits, and that keep of it after. */
export const isRemoved = (removal: Removal, item: ShelfItem): boolean =>
  removal.key === item.key &&
  (removal.hashes.includes(item.contentHash) ||
    removal.seen.includes(item.savedAt))
