/**
 * When home last answered this phone (#3845, C2133): home's name answers only
 * on the home network (AW1), so an answer says the phone is there. The link
 * tells it each answer through its `onAnswer` port; Clock reads it as where
 * the owner is. Only the latest is held, in memory, for this page load.
 */
import { createListeners } from "@some-ui/core-utils"

const listeners = createListeners()
let last: number | null = null

/** Home answered at `at`, the wall clock's milliseconds. */
export function noteAnswer(at: number): void {
  if (last !== null && at <= last) return
  last = at
  listeners.notify()
}

/** When home last answered, or null since the page loaded. */
export const lastAnswer = (): number | null => last

export const subscribeAnswers = listeners.add
