/**
 * A store of takes as the desks wire one: `heldList` over the one way audio
 * leaves (`lib/audio-leaves`), its takes staying once home holds them.
 */
import type { TakeShelf } from "@some-ui/voice-capture"

import { asLeft, audioLeaves } from "@/lib/audio-leaves"
import type { HeldEntry, HeldList } from "@/lib/held-list"
import { heldList, onItem } from "@/lib/held-list"
import type { SoundShelf } from "@/lib/sound-let-go"

export type Item = {
  readonly id: string
  readonly at: number
  readonly standing?: "earlier" | "set-aside"
  readonly onHome?: true
  readonly waits?: true
  readonly deletedAt?: number
}

export const isItem = (value: unknown): value is Item =>
  typeof value === "object" &&
  value !== null &&
  typeof Reflect.get(value, "id") === "string" &&
  typeof Reflect.get(value, "at") === "number"

export type LeavingStore = HeldList<Item> & {
  /** Keeps a take: its audio and entry, then its row. */
  readonly say: (entry: HeldEntry<Item>) => Promise<void>
  /** Home holds these: their audio leaves, the takes stay shown. */
  readonly letGo: (ids: ReadonlySet<string>) => Promise<void>
  /** Home deleted these for good. */
  readonly letGoDeleted: (ids: ReadonlySet<string>) => Promise<void>
}

export function leavingStore(
  key: string,
  /** The same shelf, each removal through it noted. */
  sound: () => SoundShelf<TakeShelf>,
  shelf: () => TakeShelf
): LeavingStore {
  const list = heldList({
    key,
    max: 40,
    isItem,
    at: ({ at }) => at,
    stands: onItem<Item>(),
    shelf: {
      audio: sound,
      isFresh: () => false,
      marks: (id) => leaves.marks(id),
    },
  })
  const leaves = audioLeaves({
    port: "test",
    sound,
    shelf,
    rows: () =>
      list.read().map(({ id, onHome, waits, deletedAt }) => ({
        id,
        onHome: onHome === true,
        deleted: deletedAt !== undefined,
        waits: waits === true,
      })),
    mark: (ids, deletedAt) =>
      list.update((item) => {
        if (!ids.includes(item.id)) return item
        const isNew = deletedAt !== undefined && item.deletedAt === undefined
        if (item.onHome === true && !isNew) return item
        return { ...item, onHome: true, ...(isNew ? { deletedAt } : {}) }
      }),
    beside: list,
    changed: () => undefined,
    drop: (ids) => void list.remove(ids),
  })
  return {
    ...list,
    say: async (entry): Promise<void> => {
      await sound().put(entry.item.id, new Blob(["v"]), entry)
      list.add(entry)
    },
    read: () => list.read().map((item) => asLeft(item, leaves.left(item.id))),
    remove: (ids): boolean => {
      if (!list.remove(ids)) return false
      leaves.remove(ids).catch(() => undefined)
      return true
    },
    open: async (): Promise<ReadonlySet<string>> => {
      if (!(await leaves.sweep())) throw new Error("the shelf is shut")
      return new Set(await leaves.stored())
    },
    letGo: leaves.letGo,
    letGoDeleted: leaves.letGoDeleted,
  }
}
