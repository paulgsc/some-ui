/**
 * Which of the sessions the export lists a note is of (SEX1, `./index`). Two
 * phones can know one session by two ids: this phone's own notes and its copy
 * receipt name home's ids for it, and a note home gives may name them too.
 * Pure.
 */
import type { SessionMatch } from "@/lib/session-match"

export type Note = SessionMatch & { readonly sessionId: string }

export type OfSession = {
  /** The listed session `note` is of, by any id either names; null where it is of none. */
  readonly listedAs: (note: Note) => string | null
  /** `note` under the id its session is listed by; itself where that is none, or its own. */
  readonly asListed: <T extends Note>(note: T) => T
}

/** By `sessions`, the listed ones' ids, and `named`: what this phone knows of home's ids for each. */
export function ofSession(
  sessions: ReadonlyArray<string>,
  named: ReadonlyArray<Note>
): OfSession {
  const by = new Map(sessions.map((id) => [id, id]))
  for (const { sessionId, homeSessionIds = [] } of named) {
    const listed = by.get(sessionId)
    if (listed === undefined) continue
    // An id that is itself listed stays its own.
    for (const id of homeSessionIds) if (!by.has(id)) by.set(id, listed)
  }
  const listedAs: OfSession["listedAs"] = ({
    sessionId,
    homeSessionIds = [],
  }) => {
    const id = [sessionId, ...homeSessionIds].find((each) => by.has(each))
    return id === undefined ? null : (by.get(id) ?? null)
  }
  return {
    listedAs,
    asListed: <T extends Note>(note: T): T => {
      const listed = listedAs(note)
      return listed === null || listed === note.sessionId
        ? note
        : { ...note, sessionId: listed }
    },
  }
}
