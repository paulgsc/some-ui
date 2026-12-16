/**
 * My data's Korean word sets page (MY-DATA MD7, #2496): the state it shows
 * and its pure step. Each set the phone keeps for Read aloud, newest first,
 * and whether home has a copy. A set is a cache (call C2415, which moves
 * C232): at the cap the oldest home holds leaves when a new one comes in,
 * and nothing here lets one go. `./word-sets-runtime` owns the store;
 * `./words`' `WORD_SETS` says it.
 */
import { assertNever } from "@some-ui/core-utils"
import type { WordSetsList } from "@some-ui/topik"

export type WordSetsState =
  | { readonly kind: "reading" }
  /** The phone's word sets couldn't be read. */
  | { readonly kind: "unread" }
  | { readonly kind: "read"; readonly list: WordSetsList }

export type WordSetsEvent =
  | { readonly type: "read"; readonly list: WordSetsList }
  | { readonly type: "unread" }

export const READING: WordSetsState = { kind: "reading" }

export function stepWordSets(
  state: WordSetsState,
  event: WordSetsEvent
): WordSetsState {
  switch (event.type) {
    case "read": {
      return { kind: "read", list: event.list }
    }
    case "unread": {
      // A list already read stays shown; a drag down says it failed.
      return state.kind === "read" ? state : { kind: "unread" }
    }
    default: {
      return assertNever(event)
    }
  }
}
