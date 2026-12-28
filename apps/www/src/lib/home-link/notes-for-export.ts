/**
 * Asks home, as the study-context export is made (`lib/agent-export`, #4465),
 * for what the phones noted of the sessions: the written reflections, stops
 * and one-tap answers into this phone's copies, which the stores show beside
 * its own, and the counts, which no copy keeps. What has left this phone
 * since home holds it (SS3, LA23) is in the export by this.
 */
import { pairing } from "./index"
import { readReflectionsNow } from "./reflections-copy"
import { countsAtHome, readNotesNow } from "./session-notes-copy"

export type NotesFromHome = {
  /** Whether home gave all of them just now; else the copies are as last read. */
  readonly isWhole: boolean
  /** Each session's counts as home holds them, unread; none where it didn't give them. */
  readonly counts: ReadonlyArray<unknown>
}

/** Null on a phone that isn't paired: there is no home to have them. */
export async function readNotesForExport(): Promise<NotesFromHome | null> {
  if (pairing().kind === "unpaired") return null
  const written = await readReflectionsNow()
  const noted = await readNotesNow()
  const counts = await countsAtHome()
  return { isWhole: written && noted && counts !== null, counts: counts ?? [] }
}
