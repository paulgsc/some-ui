/**
 * The id of an ask read from mail. The first a message makes is
 * `mail-<Gmail message id>`, as it was when a message made one; each after
 * it adds `-a2`, `-a3` and on (C3084). So everything keyed by a reply's id
 * (its answer, its settlement, its deck) is keyed by the ask.
 */
export const MAX_ASKS_PER_MESSAGE = 9

const ASK_ID = /^mail-([0-9a-f]+)(?:-a([2-9]))?$/

/** The id of the `nth` ask, from 1, of the Gmail message `messageId`. */
export function askId(messageId: string, nth = 1): string {
  return nth === 1 ? `mail-${messageId}` : `mail-${messageId}-a${String(nth)}`
}

/**
 * The Gmail message an ask was read from, or null for an id that names none
 * (one the phone recorded). Whatever trashes a message finds it here, never
 * by cutting `mail-` off.
 */
export function messageOf(id: string): string | null {
  return ASK_ID.exec(id)?.[1] ?? null
}
