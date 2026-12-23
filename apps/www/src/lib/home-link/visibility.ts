/** Whether the app is in front; so with no document, as in a test. */
export const inFront = (): boolean =>
  typeof document === "undefined" || document.visibilityState === "visible"

/**
 * The app coming back to the front, for what a screen reads of home when it
 * shows again (TP1); not called for the state it is in now.
 */
export function onFront(
  listener: () => void,
  doc: Document = document
): () => void {
  const changed = (): void => {
    if (doc.visibilityState === "visible") listener()
  }
  doc.addEventListener("visibilitychange", changed)
  return () => doc.removeEventListener("visibilitychange", changed)
}

/**
 * The app going to the background, for the runtime's stop (LA8): a sync
 * that starts while the app is already hidden (it went there while the
 * phone's database opened) is stopped at once, not at the next change.
 */
export function onHidden(
  listener: () => void,
  doc: Document = document
): () => void {
  const changed = (): void => {
    if (doc.visibilityState === "hidden") listener()
  }
  doc.addEventListener("visibilitychange", changed)
  changed()
  return () => doc.removeEventListener("visibilitychange", changed)
}
