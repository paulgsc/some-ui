/**
 * What was said on a phone with no room for it (#4253): a shelf's audio kept
 * in memory when the shelf refuses it for want of room, and written once
 * there is some. A shelf it wraps reads as any other: `get`, `ids` and
 * `remove` see what is held, so its take plays, goes home and is let go like
 * the rest. What the phone keeps for good is the shelf's alone: `isHeld`
 * says which audio closing the app would lose.
 *
 * One hold is shared by every shelf on the phone, so its bound is on memory
 * as a whole. It holds nothing it wasn't told to keep, and lets go of audio
 * only once the shelf has it (`write`), its owner removed it, or its owner
 * says home has it (`release`).
 */
import { createListeners } from "@some-ui/core-utils"

import type { BlobShelf } from "./blob-shelf"
import { ShelfFullError } from "./blob-shelf"
import { roomFor } from "./room"

export type MemoryHold = {
  /**
   * `shelf`, whose refused audio is held here. `written` hears each id whose
   * audio the shelf came to have, so its list can name it for good.
   */
  readonly over: (shelf: BlobShelf, written: (id: string) => void) => HeldShelf
  /** Moves with every change to what is held. */
  readonly getSnapshot: () => number
  readonly subscribe: (listener: () => void) => () => void
  /** Bytes held. */
  readonly bytes: () => number
  /**
   * Writes what is held to its shelves, oldest first, as far as there is
   * room; asked quietly, so nothing tells the person the phone is full
   * again. Best effort: what doesn't fit stays held.
   */
  readonly write: () => Promise<void>
}

export type HeldShelf = BlobShelf & {
  /** Whether `id`'s audio is in memory alone, lost if the app closes. */
  readonly isHeld: (id: string) => boolean
  /** Home has these: memory lets go of them, and the shelf is left as it is. */
  readonly release: (ids: ReadonlyArray<string>) => void
}

/** One audio held, and the shelf it is for. The object is its identity. */
type Held = {
  readonly blob: Blob
  readonly id: string
  readonly shelf: BlobShelf
  readonly written: (id: string) => void
}

export function memoryHold(maxBytes: number): MemoryHold {
  // In the order they were said.
  const held = new Set<Held>()
  const listeners = createListeners()
  let version = 0
  let writing: Promise<void> | null = null
  /** Writes asked for: one more while a pass runs may have found new room. */
  let asks = 0

  const changed = (): void => {
    version += 1
    listeners.notify()
  }
  const bytes = (): number =>
    [...held].reduce((sum, { blob }) => sum + blob.size, 0)

  const pass = async (): Promise<void> => {
    for (const each of [...held]) {
      // Let go while another was written.
      if (!held.has(each)) continue
      if (!(await roomFor(each.blob.size))) continue
      try {
        await each.shelf.put(each.id, each.blob)
      } catch {
        // Ignored: still held, and tried again at the next write.
        continue
      }
      if (held.delete(each)) {
        each.written(each.id)
        changed()
        continue
      }
      // Let go while it was being written, or said anew under its id.
      const anew = [...held].some(
        ({ id, shelf }) => id === each.id && shelf === each.shelf
      )
      // Ignored: nothing names it, so it only takes room.
      if (!anew) await each.shelf.remove([each.id]).catch(() => undefined)
    }
  }

  const write = (): Promise<void> => {
    asks += 1
    if (writing !== null) return writing
    if (held.size === 0) return Promise.resolve()
    const run = async (): Promise<void> => {
      let answered: number
      do {
        answered = asks
        await pass()
      } while (answered !== asks && held.size > 0)
    }
    writing = run().finally(() => {
      writing = null
    })
    return writing
  }

  return {
    over(shelf, written): HeldShelf {
      const find = (id: string): Held | undefined =>
        [...held].find((each) => each.shelf === shelf && each.id === id)
      const release = (ids: ReadonlyArray<string>): void => {
        const going = ids.flatMap((id) => find(id) ?? [])
        if (going.length === 0) return
        for (const each of going) held.delete(each)
        changed()
      }
      return {
        async put(id, blob): Promise<void> {
          try {
            await shelf.put(id, blob)
            release([id])
          } catch (error) {
            const freed = find(id)?.blob.size ?? 0
            if (
              !(error instanceof ShelfFullError) ||
              bytes() - freed + blob.size > maxBytes
            )
              throw error
            const before = find(id)
            if (before !== undefined) held.delete(before)
            held.add({ id, blob, shelf, written })
            changed()
          }
        },
        // Memory first: a shelf mid-write may not have it yet.
        get: async (id) => find(id)?.blob ?? shelf.get(id),
        async remove(ids): Promise<void> {
          release(ids)
          await shelf.remove(ids)
          // Room left: what is held may fit now.
          void write()
        },
        async ids(): Promise<Array<string>> {
          const stored = await shelf.ids()
          // Read after the wait: one held meanwhile is among them.
          const here = [...held].filter((each) => each.shelf === shelf)
          return [...new Set([...stored, ...here.map(({ id }) => id)])]
        },
        isHeld: (id) => find(id) !== undefined,
        release,
      }
    },
    getSnapshot: () => version,
    subscribe: (listener) => listeners.add(listener),
    bytes,
    write,
  }
}
