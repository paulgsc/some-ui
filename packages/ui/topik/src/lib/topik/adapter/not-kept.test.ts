/** What a tap chose, and a drama's place, are told when this device won't keep them (#2122). */
import type { NotKept } from "@some-ui/intent-kit"
import { onNotKept } from "@some-ui/intent-kit"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import { createPortionOrderStore } from "@topik/lib/topik/adapter/portion-order"
import { createOpenedStore } from "@topik/lib/topik/adapter/routine-files"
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
