/**
 * A store's start, which finds what its shelf says beside its list (KS1).
 * Until one has read that, the list may lack a take, or say less of it than
 * it came to, so what a store is told of a take waits for `read`.
 */
export type ShelfStart = {
  /** Runs the start, though one has read; never rejects. */
  readonly begin: () => Promise<boolean>
  /** Whether a start has read the shelf: now, once one under way ends, or by one of its own. */
  readonly read: () => Promise<boolean>
  readonly isRead: () => boolean
}

/** `sweep` says whether it read the shelf; one that couldn't is run again when next asked. */
export function shelfStart(sweep: () => Promise<boolean>): ShelfStart {
  let state: Promise<boolean> | "read" | null = null
  const begin = (): Promise<boolean> => {
    const reading = sweep().then((ok) => {
      if (state === reading) state = ok ? "read" : null
      return ok
    })
    state = reading
    return reading
  }
  return {
    begin,
    read: () => (state === "read" ? Promise.resolve(true) : (state ?? begin())),
    isRead: () => state === "read",
  }
}
