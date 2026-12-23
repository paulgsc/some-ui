import type { BlobShelf } from "@voice-capture/lib/blob-shelf"
import { ShelfFullError } from "@voice-capture/lib/blob-shelf"
import type { HeldShelf, MemoryHold } from "@voice-capture/lib/memory-hold"
import { memoryHold } from "@voice-capture/lib/memory-hold"
import { memoryShelf } from "@voice-capture/lib/pattern-testing"
import { setStorageRoom } from "@voice-capture/lib/room"
import { afterEach, describe, expect, it, vi } from "vitest"

afterEach(() => setStorageRoom(null))

const said = (bytes: number): Blob => new Blob(["x".repeat(bytes)])

/** A shelf refusing what it is given while `full`. */
function phone(maxBytes = 100): {
  readonly hold: MemoryHold
  readonly inner: BlobShelf
  readonly shelf: HeldShelf
  readonly written: Array<string>
  readonly fill: (full: boolean) => void
} {
  let full = true
  const memory = memoryShelf()
  const inner: BlobShelf = {
    ...memory,
    put: (id, blob): Promise<void> =>
      full ? Promise.reject(new ShelfFullError()) : memory.put(id, blob),
  }
  const hold = memoryHold(maxBytes)
  const written: Array<string> = []
  return {
    hold,
    inner,
    shelf: hold.over(inner, (id) => written.push(id)),
    written,
    fill: (now): void => {
      full = now
    },
  }
}

describe("memoryHold", () => {
  it("keeps audio the shelf has no room for, and reads it as any other", async () => {
    const { hold, inner, shelf } = phone()
    const told = vi.fn()
    hold.subscribe(told)
    const blob = said(10)
    await shelf.put("a", blob)

    expect(told).toHaveBeenCalledTimes(1)
    expect(shelf.isHeld("a")).toBe(true)
    expect(await shelf.get("a")).toBe(blob)
    expect(await shelf.ids()).toEqual(["a"])
    expect(await inner.ids()).toEqual([])
    expect(hold.bytes()).toBe(10)
  })

  it("holds nothing the shelf took", async () => {
    const { hold, shelf, fill } = phone()
    fill(false)
    await shelf.put("a", said(10))
    expect(shelf.isHeld("a")).toBe(false)
    expect(hold.bytes()).toBe(0)
  })

  it("refuses what would pass its bound, over every shelf it is on, keeping what it has", async () => {
    const { hold, shelf } = phone(15)
    const other = hold.over(memoryShelf({ full: true }), () => undefined)
    await shelf.put("a", said(10))
    await expect(other.put("b", said(10))).rejects.toBeInstanceOf(
      ShelfFullError
    )
    expect(shelf.isHeld("a")).toBe(true)
    await other.put("c", said(5))
    expect(hold.bytes()).toBe(15)
  })

  it("holds nothing a shelf failed for another reason", async () => {
    const broken = memoryHold(100).over(
      { ...memoryShelf(), put: () => Promise.reject(new Error("broken")) },
      () => undefined
    )
    await expect(broken.put("a", said(1))).rejects.toThrow("broken")
    expect(broken.isHeld("a")).toBe(false)
  })

  it("keeps one id's audio apart between shelves", async () => {
    const { hold, shelf } = phone()
    const other = hold.over(memoryShelf({ full: true }), () => undefined)
    const mine = said(1)
    await shelf.put("a", mine)
    await other.put("a", said(2))
    await other.remove(["a"])
    expect(await shelf.get("a")).toBe(mine)
  })

  it("writes what it holds once there is room, then says so and lets go of it", async () => {
    const { hold, inner, shelf, written, fill } = phone()
    await shelf.put("a", said(1))
    await shelf.put("b", said(2))
    await hold.write()
    expect(written).toEqual([])
    expect(shelf.isHeld("a")).toBe(true)

    fill(false)
    await hold.write()
    expect(written).toEqual(["a", "b"])
    expect(await inner.ids()).toEqual(["a", "b"])
    expect(hold.bytes()).toBe(0)
  })

  it("asks for room quietly, and doesn't try the shelf without it", async () => {
    const { hold, inner, shelf, fill } = phone()
    await shelf.put("a", said(3))
    fill(false)
    const put = vi.spyOn(inner, "put")
    const room = vi.fn(() => Promise.resolve(false))
    setStorageRoom(room)
    await hold.write()
    expect(room.mock.calls).toEqual([[3, "start"]])
    expect(put).not.toHaveBeenCalled()
    expect(shelf.isHeld("a")).toBe(true)
  })

  it("tries again once a sound leaves the phone", async () => {
    const { shelf, written, fill } = phone()
    fill(false)
    await shelf.put("old", said(1))
    fill(true)
    await shelf.put("a", said(1))
    fill(false)
    await shelf.remove(["old"])
    await vi.waitFor(() => expect(written).toEqual(["a"]))
  })

  it("goes round again when room appears while it is writing", async () => {
    let refuse: () => void = () => undefined
    let full = true
    const memory = memoryShelf()
    const inner: BlobShelf = {
      ...memory,
      put: async (id, blob) => {
        if (!full) return memory.put(id, blob)
        await new Promise<void>((resolve) => {
          refuse = resolve
        })
        throw new ShelfFullError()
      },
    }
    const hold = memoryHold(100)
    const written = vi.fn()
    const shelf = hold.over(inner, written)
    const kept = shelf.put("a", said(1))
    refuse()
    await kept

    const first = hold.write()
    // The pass under way is about to be refused; room appears before it is.
    await Promise.resolve()
    await Promise.resolve()
    full = false
    void hold.write()
    refuse()
    await first
    expect(written).toHaveBeenCalledWith("a")
  })

  it.each(["remove", "release"] as const)(
    "leaves nothing behind for one let go while it is being written (%s)",
    async (how) => {
      const memory = memoryShelf()
      let land: () => void = () => undefined
      let full = true
      const inner: BlobShelf = {
        ...memory,
        put: async (id, blob) => {
          if (full) throw new ShelfFullError()
          await new Promise<void>((resolve) => {
            land = resolve
          })
          await memory.put(id, blob)
        },
      }
      const hold = memoryHold(100)
      const written = vi.fn()
      const shelf = hold.over(inner, written)
      await shelf.put("a", said(1))
      full = false
      const writing = hold.write()
      // Under way: its audio still plays from memory.
      expect(await shelf.get("a")).not.toBeNull()
      await shelf[how](["a"])
      land()
      await writing
      expect(written).not.toHaveBeenCalled()
      expect(await shelf.ids()).toEqual([])
    }
  )

  it("lets go of what home has, and leaves the shelf as it is", async () => {
    const { hold, shelf, inner, fill } = phone()
    fill(false)
    await shelf.put("kept", said(1))
    fill(true)
    await shelf.put("a", said(1))
    shelf.release(["a", "kept"])
    expect(hold.bytes()).toBe(0)
    expect(await inner.ids()).toEqual(["kept"])
  })

  it("replaces what it holds under one id, counting it once", async () => {
    const { hold, shelf } = phone(10)
    await shelf.put("a", said(8))
    const later = said(9)
    await shelf.put("a", later)
    expect(await shelf.get("a")).toBe(later)
    expect(hold.bytes()).toBe(9)
  })
})
