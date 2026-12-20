/**
 * The page's visibility as a port: what a recorder or a store on the phone
 * watches to finish a take when the screen goes, or to try again when it
 * comes back.
 */

/**
 * Calls `listener` at once with whether the page is hidden now, then on
 * each change. Returns the unsubscribe. Where there is no `document`, it
 * answers "shown" once and watches nothing.
 */
export function onPageVisibility(
  listener: (hidden: boolean) => void
): () => void {
  if (typeof document === "undefined") {
    listener(false)
    return () => undefined
  }
  const onChange = (): void => listener(document.visibilityState === "hidden")
  document.addEventListener("visibilitychange", onChange)
  // Now, not only on the next change: a page can mount already hidden.
  onChange()
  return () => document.removeEventListener("visibilitychange", onChange)
}

/**
 * Watches `page` while `read` (a take's audio being read) is pending (VC4):
 * if the page is hidden first, `left` is called once, after the run of
 * effects that started the read, and the screen stops what it was about to
 * play. Watching ends when the read settles or the page is hidden. Returns
 * `read`, so a screen wraps its read where it makes it.
 */
export function readWhileShown<T>(
  read: Promise<T>,
  left: () => void,
  page: (listener: (hidden: boolean) => void) => () => void = onPageVisibility
): Promise<T> {
  let pending = true
  let unwatch: (() => void) | null = null
  const settle = (): void => {
    pending = false
    unwatch?.()
    unwatch = null
  }
  unwatch = page((hidden) => {
    if (!hidden) return
    // After the run of effects that started the read, never within it.
    queueMicrotask(() => {
      if (!pending) return
      settle()
      left()
    })
  })
  // Settled either way: an answer or a failure is the screen's to step.
  read.then(settle, settle)
  return read
}
