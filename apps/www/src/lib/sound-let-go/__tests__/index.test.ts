/**
 * SWP1: sound goes from the phone only when it was let go by name, and a
 * removal cut short is finished at a later start.
 */
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import type { BlobShelf } from "@some-ui/voice-capture"
import { memoryShelf } from "@some-ui/voice-capture/testing"
import { describe, expect, it, vi } from "vitest"

import type { SoundShelf } from "@/lib/sound-let-go"
import { letGoNoted } from "@/lib/sound-let-go"

const KEY = "some-ui:sound-let-go:desk"

async function phone(): Promise<{
  storage: ReturnType<typeof memoryStorage>
  shelf: BlobShelf
  start: () => SoundShelf
}> {
  const storage = memoryStorage()
  const shelf = memoryShelf()
  for (const id of ["a", "b", "c"]) await shelf.put(id, new Blob(["v"]))
  return {
    storage,
    shelf,
    start: () => letGoNoted(() => storage, "desk", shelf),
  }
}
const none = (): ReadonlyArray<string> => []

describe("letGoNoted (SWP1)", () => {
  it("notes a removal before it is made, and forgets it once it is", async () => {
    const { storage, shelf, start } = await phone()
    const going = start().remove(["a"])
    expect(storage.getItem(KEY)).toBe('["a"]')
    await going
    expect(storage.getItem(KEY)).toBe("[]")
    expect(await shelf.ids()).toEqual(["b", "c"])
  })

  it("finishes at a later start a removal that failed, and removes nothing else", async () => {
    const { shelf, start } = await phone()
    vi.spyOn(shelf, "remove").mockRejectedValueOnce(new Error("idb"))
    await expect(start().remove(["a"])).rejects.toThrow("idb")
    await start().finish(none)
    expect(await shelf.ids()).toEqual(["b", "c"])
  })

  it("keeps what its record still names, and doesn't ask again", async () => {
    const { storage, shelf, start } = await phone()
    storage.setItem(KEY, '["a","b"]')
    await start().finish(() => ["a"])
    expect(await shelf.ids()).toEqual(["a", "c"])
    expect(storage.getItem(KEY)).toBe("[]")
  })

  it("never removes a sound put again under an id let go before, by this run or another", async () => {
    const { shelf, start } = await phone()
    vi.spyOn(shelf, "remove").mockRejectedValueOnce(new Error("idb"))
    await expect(start().remove(["a"])).rejects.toThrow("idb")
    // Another tab, or the next run, keeps a sound under the same id.
    await start().put("a", new Blob(["again"]))
    await start().finish(none)
    expect(await (await shelf.get("a"))?.text()).toBe("again")
  })

  it("keeps a sound put again while its removal is under way", async () => {
    const { shelf, start } = await phone()
    const on = start()
    await Promise.all([on.remove(["a"]), on.put("a", new Blob(["again"]))])
    await start().finish(none)
    expect(await shelf.ids()).toContain("a")
  })

  it("loses no note of two removals under way at once", async () => {
    const { storage, shelf, start } = await phone()
    vi.spyOn(shelf, "remove").mockRejectedValue(new Error("idb"))
    await Promise.allSettled([start().remove(["a"]), start().remove(["b"])])
    expect(storage.getItem(KEY)).toBe('["a","b"]')
  })

  it("removes nothing at the first start after a build that kept no notes, nor with storage that throws", async () => {
    const { shelf, start } = await phone()
    await start().finish(none)
    const shut = {
      ...memoryStorage(),
      getItem: (): string => {
        throw new Error("shut")
      },
    }
    await letGoNoted(() => shut, "desk", shelf).finish(none)
    expect(await shelf.ids()).toEqual(["a", "b", "c"])
  })

  it("opens no shelf at a start with nothing noted", async () => {
    const { shelf, start } = await phone()
    const opens = [vi.spyOn(shelf, "ids"), vi.spyOn(shelf, "remove")]
    await start().finish(none)
    for (const open of opens) expect(open).not.toHaveBeenCalled()
  })

  it("still removes what it is told to when the note can't be kept", async () => {
    const { shelf } = await phone()
    await letGoNoted(() => null, "desk", shelf).remove(["a"])
    expect(await shelf.ids()).toEqual(["b", "c"])
  })
})
