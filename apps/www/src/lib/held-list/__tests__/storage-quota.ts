import { vi } from "vitest"

/**
 * A full phone: `localStorage` refuses a write that would leave it larger
 * than it is now by more than `spare` characters, and takes one that fits,
 * as the browser does. `vi.restoreAllMocks` makes room again.
 */
export function fillStorage(spare = 0): void {
  const size = (): number =>
    Object.entries(localStorage).reduce(
      (sum, [key, value]) => sum + key.length + String(value).length,
      0
    )
  const most = size() + spare
  const { setItem } = Storage.prototype
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function set(
    this: Storage,
    key,
    value
  ): void {
    const was = this.getItem(key)
    const without = size() - (was === null ? 0 : key.length + was.length)
    if (without + key.length + value.length > most)
      throw new DOMException("full", "QuotaExceededError")
    Reflect.apply(setItem, this, [key, value])
  })
}
