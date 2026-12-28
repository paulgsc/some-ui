/**
 * A session to study again, copied on this device: one it holds as the store
 * duplicates it, and one it holds none of from its plan as home gives it.
 */
import type { SessionRecord } from "@/lib/tenant"
import { sessionsRepository } from "@/lib/tenant/queries"

import type { StudySessions } from "./home"

export async function studyAgain(
  session: SessionRecord,
  { fromHome, lines }: Pick<StudySessions, "fromHome" | "lines">,
  /** An older one read whole from home (`./older`). */
  whole: (line: SessionRecord, homeId: string) => Promise<SessionRecord>
): Promise<SessionRecord> {
  const homeId = fromHome.get(session.id)
  if (homeId === undefined) return sessionsRepository.duplicate(session.id)
  // Its page hands it over whole already.
  const isShort = lines.has(session.id) && session.scenes.length === 0
  const from = isShort ? await whole(session, homeId) : session
  return sessionsRepository.create({
    name: `${from.name} (copy)`,
    activities: from.activities,
    scenes: from.scenes,
    layoutMode: from.layoutMode,
    ...(from.layout === undefined ? {} : { layout: from.layout }),
  })
}
