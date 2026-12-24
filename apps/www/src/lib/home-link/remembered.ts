/**
 * What the phone keeps of its home between visits (Settings › Home's block,
 * and the welcome, which starts from its address): the typed
 * address and the last sync's and shelf send's lines. Empty
 * when storage refuses. A write it refuses is said by its caller where the
 * person chose what it holds; one noted by itself (a pairing seen, a sync's
 * line) is not.
 */
import { localStorageOrNull } from "@some-ui/core-utils"

/** The home address typed last in Settings › Home, where the welcome starts too. */
export const HOME_ADDRESS_KEY = "some-ui.device.home-server.v1"

export function remembered(key: string): string {
  return localStorageOrNull()?.getItem(key) ?? ""
}

/** Keeps `value`; false when this phone would not. */
export function remember(key: string, value: string): boolean {
  const storage = localStorageOrNull()
  if (storage === null) return false
  try {
    storage.setItem(key, value)
    return true
  } catch {
    return false
  }
}
