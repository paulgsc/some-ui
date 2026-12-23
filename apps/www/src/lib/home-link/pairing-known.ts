/**
 * One wait for whether this phone is paired (PO1, #3152), for a reader that
 * looked while the record of it was still being read: where each take is
 * kept (`./voice-held`) and the work tracker's spans (`./rust-spans`).
 */
import { homeLink, pairing } from "./index"

/**
 * Calls `listener` once the pairing record has been read, at once if it has.
 * Returns the unsubscribe.
 */
export function whenPairingKnown(listener: () => void): () => void {
  const link = homeLink()
  const known = (): boolean => pairing(link.getSnapshot()).kind !== "reading"
  if (known()) {
    listener()
    return (): void => undefined
  }
  let heard = false
  const stop = link.subscribe(() => {
    if (heard || !known()) return
    heard = true
    stop()
    listener()
  })
  return stop
}
