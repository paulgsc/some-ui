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

/**
 * The body every writer puts home at `PUT /routine/prompts/:stamp`, one
 * type for the one home kind `prompts` (C2563): the reflections routine's
 * ask for the next scene (its stamp and markdown, LA18), or the Rust Rounds
 * routine's ask (what it asks, when it is due, and the take or paste it is
 * about, never a copy of it; C2561). Home tells them apart by the stamp;
 * the compiler, by their keys.
 */
export type RoutineAskBody =
  | { readonly stamp: string; readonly text: string }
  | {
      readonly stamp: string
      readonly ask: "try" | "focus" | "reading"
      /** When the routine should answer it, ISO 8601 in UTC to the millisecond. */
      readonly due: string
      /** The line of the take or paste it is about. */
      readonly ref: string
    }

/** The Rust Rounds routine's ask (`RoutineAskBody`'s second member). */
export type RustAskBody = Extract<RoutineAskBody, { readonly ask: unknown }>

/** The reflections routine's ask for the next scene (`RoutineAskBody`'s first member). */
export type SceneAskBody = Extract<RoutineAskBody, { readonly text: unknown }>
