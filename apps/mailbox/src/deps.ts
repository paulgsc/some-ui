/**
 * What `handle` is given: the secrets, the store, the clock, the logger and
 * the bell, so the mailbox's logic has no I/O of its own and runs unchanged in
 * Node tests against an in-memory `Store`.
 */

import type { BellPort } from "./ring"
import type { Tokens } from "./roles"
import type { Store } from "./store"

export type Deps = {
  readonly tokens: Tokens
  readonly store: Store
  readonly now: () => Date
  /** Told of a storage failure, or a ring that could not be sent. */
  readonly report: (error: unknown) => void
  readonly bell: BellPort
}
