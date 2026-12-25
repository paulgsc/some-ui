/**
 * What tells home, and another phone, which session this phone's id names, on
 * each note kept around one: a stop, its counts (`lib/session-stop`) and its
 * quick answers (`lib/session-reflection`). Pure: it reads and sends nothing.
 */
export type SessionMatch = {
  /** When the session was made, ISO: home keeps it for the session too. */
  sessionCreatedAt?: string
  /** The ids home has for it, as this phone's copies of it were answered. */
  homeSessionIds?: ReadonlyArray<string>
}

/** `kept`, its session named by `match` too; itself when that adds nothing. */
export function withMatch<T extends SessionMatch>(
  kept: T,
  match: SessionMatch
): T {
  const ids = [
    ...new Set([
      ...(kept.homeSessionIds ?? []),
      ...(match.homeSessionIds ?? []),
    ]),
  ]
  const madeAt = kept.sessionCreatedAt ?? match.sessionCreatedAt
  if (
    madeAt === kept.sessionCreatedAt &&
    ids.length === (kept.homeSessionIds ?? []).length
  )
    return kept
  return {
    ...kept,
    ...(madeAt === undefined ? {} : { sessionCreatedAt: madeAt }),
    ...(ids.length === 0 ? {} : { homeSessionIds: ids }),
  }
}
