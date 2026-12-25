/** What a tap chose, and a drama's place, are told when this device won't keep them (#2122). */
import type { KeyedStorage } from "@some-ui/core-utils"
import { givesWay } from "@some-ui/core-utils"
import type { NotKept } from "@some-ui/intent-kit"
import { onNotKept } from "@some-ui/intent-kit"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import { createPastedLessonStore } from "@topik/lib/topik/adapter/pasted-lesson"
import { createPortionOrderStore } from "@topik/lib/topik/adapter/portion-order"
import {
  createArrivedStore,
  createOpenedStore,
} from "@topik/lib/topik/adapter/routine-files"
import { createSoundControl } from "@topik/lib/topik/adapter/sound-port"
import { createServedPointStore } from "@topik/lib/topik/adapter/tree-feed"
import { expect, it, vi } from "vitest"

it("tells each choice refused, and a drama's place once", () => {
  vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
  const told: Array<NotKept> = []
  const stop = onNotKept((thing) => told.push(thing))
  const storage = memoryStorage()
  const sound = createSoundControl(storage)
  const order = createPortionOrderStore(storage)
  const points = createServedPointStore(storage)
  const write = (): void => {
    sound.set(true)
    order.save({ portion: "snack", freshness: "new" })
    points.set("tree", 1)
  }
  write()
  expect(told).toEqual([])
  storage.full = true
  write()
  write()
  expect(told).toEqual(["choice", "choice", "drama", "choice", "choice"])
  // It is so for this page all the same.
  expect(sound.state()).toBe("on")
  stop()
})

it("tells a choice of a device with no storage at all", () => {
  vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
  const told: Array<NotKept> = []
  const stop = onNotKept((thing) => told.push(thing))
  told.length = 0
  createSoundControl(null).set(true)
  createPortionOrderStore(null).save({ portion: "snack", freshness: "new" })
  createOpenedStore(null).markOpened("a.json")
  expect(told).toEqual(["choice", "choice", "opened"])
  stop()
})

it("keeps a choice, what was opened and a pasted lesson on a phone full of copies that give way (KR2, #4274)", () => {
  givesWay(["copy"])
  for (const write of [
    (storage: KeyedStorage): void => createSoundControl(storage).set(true),
    (storage: KeyedStorage): void =>
      createOpenedStore(storage).markOpened("a.json"),
    (storage: KeyedStorage): void =>
      createArrivedStore(storage).markArrived(["a.json"]),
    (storage: KeyedStorage): void => createPastedLessonStore(storage).clear(),
  ]) {
    const storage = memoryStorage([["copy", "home's"]])
    const { setItem } = storage
    // Full for as long as the copy is there.
    storage.setItem = (key, value): void => {
      storage.full = storage.map.has("copy")
      setItem(key, value)
    }
    write(storage)
    expect(storage.map.has("copy")).toBe(false)
    expect(storage.map.size).toBe(1)
  }
})
