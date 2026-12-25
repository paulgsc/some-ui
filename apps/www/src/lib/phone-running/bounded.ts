/** The longest one part of the report is waited for. */
export const PART_MS = 20_000

/**
 * What `read` found, or null when it failed or hadn't ended in `ms`: a store
 * that hangs costs the report its own part, never the rest (#4345). The read
 * itself goes on, and nothing hears it.
 */
export function orNull<T>(
  read: () => T | Promise<T>,
  ms: number = PART_MS
): Promise<T | null> {
  return new Promise((resolve) => {
    const late = setTimeout(() => resolve(null), ms)
    const end = (found: T | null): void => {
      clearTimeout(late)
      resolve(found)
    }
    const run = async (): Promise<void> => {
      try {
        end(await read())
      } catch {
        // Ignored: whoever owns the store reports it; here it is a part not
        // known, and said so.
        end(null)
      }
    }
    void run()
  })
}
