/**
 * A session to study again, copied on this device: one it holds as the store
 * duplicates it, and one it holds none of from its plan as home gives it.
 */
import type { SessionRecord } from "@/lib/tenant"
import { sessionsRepository } from "@/lib/tenant/queries"

import type { StudySessions } from "./home"
import { isLine } from "./line"

export async function studyAgain(
  session: SessionRecord,
  { fromHome }: Pick<StudySessions, "fromHome">,
  /** An older one read whole from home (`./older`). */
  whole: (line: SessionRecord, homeId: string) => Promise<SessionRecord>
): Promise<SessionRecord> {
  const homeId = fromHome.get(session.id)
  if (homeId === undefined) return sessionsRepository.duplicate(session.id)
  // By what it was handed, not by what the list has now: a line, however old
  // the tap, has no scenes to copy, and its page hands it over whole.
  const from = isLine(session) ? await whole(session, homeId) : session
  return sessionsRepository.create({
    name: `${from.name} (copy)`,
    activities: from.activities,
    scenes: from.scenes,
    layoutMode: from.layoutMode,
    ...(from.layout === undefined ? {} : { layout: from.layout }),
  })
}
