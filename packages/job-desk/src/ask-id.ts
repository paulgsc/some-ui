/**
 * The id of an ask read from mail. The first a message makes is
 * `mail-<Gmail message id>`, as it was when a message made one; each after
 * it adds `-a2` to `-a9` (C3084). So everything keyed by a reply's id (its
 * answer, its settlement, its deck) is keyed by the ask.
 */
const ASK_ID = /^mail-([0-9a-f]+)(?:-a[2-9])?$/

/**
 * The Gmail message an ask was read from, or null for an id that names none
 * (one the phone recorded). Whatever trashes a message must find it here,
 * never by cutting `mail-` off, and only once every ask of it may go.
 */
export function messageOf(id: string): string | null {
  return ASK_ID.exec(id)?.[1] ?? null
}

/** What is wrong with the id of a file read from mail: every reader finds its message by it. */
export const askIdFindings = (id: string): ReadonlyArray<string> =>
  messageOf(id) === null
    ? ["The id must be mail- and the Gmail message's id, then -a2 to -a9."]
    : []
