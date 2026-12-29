/**
 * Asks home, as the study-context export is made (`lib/agent-export`, #4465),
 * for what the phones noted of the sessions: the written reflections, stops
 * and one-tap answers into this phone's copies, which the stores show beside
 * its own, and the counts, which no copy keeps. What has left this phone
 * since home holds it (SS3, LA23) is in the export by this.
 */
import { homeLink, pairing } from "./index"
import { readReflectionsNow } from "./reflections-copy"
import { countsAtHome, readNotesNow } from "./session-notes-copy"

export type NotesFromHome = {
  /** Whether home gave all it has of each just now; else the copies are as last read. */
  readonly gave: {
    readonly reflections: boolean
    readonly stopsAndAnswers: boolean
    readonly counts: boolean
  }
  /** Each session's counts as home holds them, unread; none where it didn't give them. */
  readonly counts: ReadonlyArray<unknown>
}

/**
 * Null on a phone that isn't paired: there is no home to have them. The
 * person asked, so a hold away from home ends first (AW1); where home still
 * doesn't answer, the first ask starts it again and the others end at once.
 */
export async function readNotesForExport(): Promise<NotesFromHome | null> {
  if (pairing().kind === "unpaired") return null
  homeLink().lookAgain()
  const written = await readReflectionsNow()
  const noted = await readNotesNow()
  const counts = await countsAtHome()
  return {
    gave: {
      reflections: written,
      stopsAndAnswers: noted,
      counts: counts !== null,
    },
    counts: counts ?? [],
  }
}
