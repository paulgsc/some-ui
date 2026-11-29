/**
 * The listeners a snapshot store tells when its value changes: the
 * subscribe/notify half of a store that `useSyncExternalStore` reads (#2112).
 * The store keeps its own value and calls `notify()` after changing it; a
 * component subscribes with `add`, whose return is the unsubscribe React
 * expects, so `subscribe: listeners.add` is the whole wiring.
 *
 * - **Every listener is told.** Each runs under its own `try`, so one that
 *   throws does not stop the rest; the first error is thrown again once all
 *   have run, so it still reaches whoever called `notify`.
 * - **The set is read once per `notify`.** A listener added while listeners
 *   are being told waits for the next change; one removed is still told this
 *   once, as React allows.
 * - **Adding the same function twice keeps one,** as a `Set` does, and either
 *   unsubscribe removes it.
 */
export type Listeners = {
  /** Starts telling `listener` of each change; returns what stops it. */
  readonly add: (listener: () => void) => () => void
  /** Tells every listener, each under its own `try`. */
  readonly notify: () => void
  /** Stops telling anyone, as a store's `dispose()` does. */
  readonly clear: () => void
  /** How many listen now, for a store that starts work for its first one. */
  readonly size: () => number
}

export function createListeners(): Listeners {
  // One-owner (SN1): the one hand-written listener set, which the rest call.
  const listeners = new Set<() => void>()
  return {
    add: (listener) => {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    notify: (): void => {
      let failed: { error: unknown } | null = null
      for (const listener of [...listeners]) {
        try {
          listener()
        } catch (error) {
          failed ??= { error }
        }
      }
      if (failed !== null) throw failed.error
    },
    clear: (): void => {
      listeners.clear()
    },
    size: () => listeners.size,
  }
}
