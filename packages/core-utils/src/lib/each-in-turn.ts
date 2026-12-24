/**
 * The items of one step of a run with home, sent one after another (ITEM1,
 * #4349), as `./steps` runs the steps.
 *
 * **ITEM1 (promise): an item home fails at holds back no item that doesn't
 * need it for good.**
 * - _Claim:_ `eachInTurn` goes on past an item home fails at, and ends as the
 *   first that failed did. Items under one key need each other in order: once
 *   one of them doesn't go, the rest of that key wait. A second failure with
 *   nothing gone between them is home's trouble rather than the item's, and
 *   ends the step; what failed is the last the next run asks for
 *   (`./turns`), so what stood behind it goes then.
 * - _Family:_ which items fail, and how each ends (went, passed over, waits,
 *   failed, the end of the step, thrown) × which share a key × the runs of
 *   one page load.
 * - _Proof:_ `__tests__/each-in-turn.test.ts` runs every such ending of four
 *   items, keys shared or not, and every set of items that never go until
 *   the rest have gone, keys shared or not.
 * - _Tolerance:_ the order is a page load's. An app closed after each single
 *   run asks for the same two first every time.
 */
import type { HomeExchanged } from "./home-exchange"
import { unexpectedAnswer } from "./home-exchange"
import type { Turns } from "./turns"

/** How one item went. */
export type ItemEnd =
  /** Home took it. */
  | { readonly kind: "went" }
  /** It is dealt with, by a refusal or with nothing asked of home. */
  | { readonly kind: "passed" }
  /** It goes on a later run, by no fault of home's; what needs it waits too. */
  | { readonly kind: "waits" }
  /** Home answered in a way that says nothing of the item: it goes again. */
  | { readonly kind: "failed"; readonly why: string }
  /**
   * Nothing more of this step is worth asking: it ends as `ended`. That says
   * nothing of the item, which keeps its turn, unless it may be `itsOwn`.
   */
  | {
      readonly kind: "ends"
      readonly ended: HomeExchanged
      readonly itsOwn?: true
    }

export const WENT: ItemEnd = { kind: "went" }
export const PASSED: ItemEnd = { kind: "passed" }
export const FORGOTTEN_HERE: ItemEnd = {
  kind: "ends",
  ended: { kind: "forgotten" },
}

/**
 * An answer a send of `what` did not expect. A `429` ends the step: home is
 * busy, whatever the item. Any other fails the item, a `503` too, since home
 * overloaded reads as a `429` from there on (apps/www's `home-link/answers`)
 * and its other `503`s can last.
 */
export function unexpectedOf(what: string, status: number): ItemEnd {
  const ended = unexpectedAnswer(what, status)
  return status === 429 || ended.kind !== "failed"
    ? { kind: "ends", ended }
    : ended
}

/**
 * Sends `items` through `one`, those home failed at before in `turns` (made
 * with no limit, `createTurns(Infinity)`) last, and says how the step ended
 * (ITEM1). Throws what `one` throws.
 */
export async function eachInTurn<T>(
  turns: Turns,
  items: ReadonlyArray<T>,
  keyOf: (item: T) => string,
  one: (item: T) => Promise<ItemEnd>
): Promise<HomeExchanged> {
  const under = new Map<string, Array<T>>()
  for (const item of items) {
    const key = keyOf(item)
    under.set(key, [...(under.get(key) ?? []), item])
  }
  let first: HomeExchanged | null = null
  let failedLast = false
  for (const key of turns.next([...under.keys()])) {
    const wasLeft = turns.isWaiting(key)
    // Before its answer: one that never comes is asked for last next time.
    turns.asked(key)
    let isLeft = false
    for (const item of under.get(key) ?? []) {
      const end = await one(item)
      if (end.kind === "ends") {
        if (!wasLeft && end.itsOwn !== true) turns.had(key)
        return end.ended.kind === "forgotten" ? end.ended : (first ?? end.ended)
      }
      if (end.kind === "failed") {
        first ??= end
        if (failedLast) return first
        failedLast = true
        isLeft = true
        break
      }
      if (end.kind === "waits") break
      if (end.kind === "went") failedLast = false
    }
    if (!isLeft) turns.had(key)
  }
  return first ?? { kind: "synced" }
}
