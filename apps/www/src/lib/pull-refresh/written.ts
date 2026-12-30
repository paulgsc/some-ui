/**
 * Which queries were read before this phone last wrote to home (HERD5), so
 * what they show doesn't answer a pull. Counted in the reads each query has
 * landed, never by the clock, which can be set back; a read out as the phone
 * wrote may be from before the write, though it lands after it.
 */
import type { Refreshers } from "./refreshers"

/**
 * A query, as far as its reads go: `dataUpdateCount` moves as each lands, or
 * as each part of a streamed one does (a clip's frames, which never change).
 */
type Reading = {
  readonly state: {
    readonly dataUpdateCount: number
    readonly fetchStatus: string
  }
}

/** The last landing of each query that may be from before the latest write. */
const oldUntil = new WeakMap<Reading, number>()

/** Notes where each query of `cache` stands at each write `refreshers` is told of, until stopped. */
export const followWrites = (
  cache: { readonly getAll: () => ReadonlyArray<Reading> },
  refreshers: Pick<Refreshers, "onChanged">
): (() => void) =>
  refreshers.onChanged(() => {
    for (const query of cache.getAll()) {
      const { dataUpdateCount, fetchStatus } = query.state
      oldUntil.set(query, dataUpdateCount + (fetchStatus === "idle" ? 0 : 1))
    }
  })

/** Whether what `query` shows may be from before the phone last wrote to home. */
export const writtenSince = (query: Reading): boolean =>
  query.state.dataUpdateCount <= (oldUntil.get(query) ?? -1)
