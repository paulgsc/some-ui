// A test's own import: nothing here ships.
// oxlint-disable-next-line lazy-registry/no-eager-registry-import
import { createSessionLogStore } from "@some-ui/leetype"
/**
 * This phone's own record comes before its copies of home's (HS4, C2852):
 * on a full phone the copies go, and the next step of a session is kept.
 */
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import { expect, it } from "vitest"

import { COPY_KEYS } from "@/lib/home-link/copy-keys"
// What the app's shell loads, which names them.
import "@/lib/home-link/lanes"

it("keeps a session's next step on a full phone, in place of every copy of home's", () => {
  const storage = memoryStorage()
  for (const key of Object.values(COPY_KEYS)) storage.setItem(key, "{}")
  const { removeItem } = storage
  // Full until something goes.
  storage.full = true
  storage.removeItem = (key): void => {
    storage.full = false
    removeItem(key)
  }
  const store = createSessionLogStore(storage)
  const kept = store.append({
    id: "a-0",
    at: "2026-12-23T09:00:00.000Z",
    session: "a",
    type: "started",
    file: "thread-1",
    form: "full",
    declaredMinutes: 10,
  })
  expect(kept).toBe(true)
  expect(createSessionLogStore(storage).getSnapshot().log).toHaveLength(1)
  for (const key of Object.values(COPY_KEYS))
    expect(storage.map.has(key)).toBe(false)
})
