/**
 * The rows of a store's list that a build moved aside, since it couldn't read
 * the list whole (`openKept`): what `openShelf` looks in for audio nothing
 * names (KS1, #4416).
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { isRecord, jsonOf, quarantined } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

/** An entry from a list moved aside, which doesn't say what it superseded. */
type AsideEntry<T> = {
  readonly item: T
  readonly supersedes: null
  readonly aside: true
}

/**
 * Finds a take's entry in the lists under `prefix`: the newest whose row of
 * it this build can read says, `unread` when one has it and none can be read.
 * The lists are read the first time one is asked for.
 */
export function rowsAside<T extends object>({
  storage,
  prefix,
  rows = (list): unknown => list,
  read,
}: {
  readonly storage: KeyedStorage | null
  readonly prefix: string
  /** The rows in what was moved aside; the whole of it when not given. */
  readonly rows?: (list: unknown) => unknown
  readonly read: (row: unknown) => T | null
}): (id: string) => AsideEntry<T> | "unread" | null {
  let lists: ReadonlyArray<{ raw: string; rows: unknown }> | null = null
  return (id) => {
    lists ??= quarantined(storage, prefix)
      .map((raw) => ({ raw, rows: rows(jsonOf(raw)) }))
      .reverse()
    let isThere = false
    for (const list of lists) {
      if (!Array.isArray(list.rows)) {
        isThere ||= list.raw.includes(JSON.stringify(id))
        continue
      }
      const row: unknown = list.rows.find(
        (each: unknown) => isRecord(each) && each.id === id
      )
      if (row === undefined) continue
      const item = read(row)
      if (item !== null) return { item, supersedes: null, aside: true }
      isThere = true
    }
    return isThere ? "unread" : null
  }
}

/** Says in the phone's log that `count` recordings are kept and can't be shown. */
export function reportUnread(port: string, count: number): void {
  const [some, them] =
    count === 1 ? ["recording is", "it"] : ["recordings are", "them"]
  reportFailure({
    port,
    error: {
      ...toIntentError(new Error("a row moved aside can't be read")),
      summary: `${String(count)} ${some} on this phone, and this version can't read what the phone noted of ${them}.`,
    },
  })
}
