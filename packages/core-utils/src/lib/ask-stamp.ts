/**
 * The stamp of an ask for a routine (C2561): the routine it is for, then the
 * moment it was asked in UTC to the millisecond, compact
 * (`drama-20261031T071503120Z`, `rust-20261220T180501234Z`). The Jobs
 * mailbox names each ask's file for it, and a drama answers its ask under
 * the same stamp.
 */

/** The routines an ask is for: the reflections routine's scenes, and Rust Rounds'. */
export type AskFor = "drama" | "rust"

/** The stamp of an ask for `askFor` made at `at`. */
export const askStamp = (askFor: AskFor, at: Date): string =>
  `${askFor}-${at.toISOString().replace(/[-:.]/g, "")}`
