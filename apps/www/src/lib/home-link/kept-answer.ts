/**
 * The last answer home gave to one ask, kept on the phone (CLK8's season,
 * Clock's signals from every phone): asked each time a screen opens, and
 * kept in the page's storage, so a screen opened away from home still shows
 * what home last said. An answer home doesn't give (not paired, away, busy,
 * a refusal) or one `parse` can't read leaves the last one; of two asks in
 * flight only the later one's answer can replace it. Home's answer is the
 * record, not the phone's, so a newer one replaces the one before.
 */
import type { Salvaged } from "@some-ui/core-utils"
import {
  canonicalJson,
  createListeners,
  jsonOf,
  localStorageOrNull,
  openKept,
  writeKept,
} from "@some-ui/core-utils"

import type { Asked } from "./while-busy"

export type KeptAnswer<T> = {
  /** The answer last kept, or `empty` before one. */
  readonly value: () => T
  readonly subscribe: (listener: () => void) => () => void
  /** Asks home and keeps what it says, as above. */
  readonly refresh: () => Promise<void>
}

export function keptAnswer<T>(spec: {
  /** The page's storage key. */
  readonly key: string
  /** Reads the kept value back, salvaging what it can. */
  readonly read: (raw: string) => Salvaged<T> | null
  readonly empty: T
  readonly ask: () => Promise<Asked>
  /** Home's answer as the value, or null when it isn't one. */
  readonly parse: (body: unknown) => T | null
}): KeptAnswer<T> {
  const listeners = createListeners()
  let kept: T | null = null
  let asking = 0
  const value = (): T => {
    kept ??= openKept(
      localStorageOrNull(),
      spec.key,
      spec.read,
      spec.empty
    ).value
    return kept
  }
  const refresh = async (): Promise<void> => {
    const mine = ++asking
    const asked = await spec.ask()
    if (mine !== asking) return
    if (asked.kind !== "answered" || asked.answer.status !== 200) return
    const next = spec.parse(jsonOf(asked.answer.body))
    if (next === null) return
    if (canonicalJson(next) === canonicalJson(value())) return
    writeKept(localStorageOrNull(), spec.key, next, spec.read)
    kept = next
    listeners.notify()
  }
  return { value, subscribe: listeners.add, refresh }
}
