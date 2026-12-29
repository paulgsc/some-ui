/**
 * A session to study again, copied on this device: one it holds as the store
 * duplicates it, and one it holds none of from its plan as home gives it.
 */
import type { SessionRecord } from "@/lib/tenant"
import { sessionsRepository } from "@/lib/tenant/queries"

import { atHomeAs } from "./at-home"

export async function studyAgain(
  session: SessionRecord,
  /** An older one read whole from home (`./older`). */
  whole: (line: SessionRecord, homeId: string) => Promise<SessionRecord>,
  /** Whether one of this phone's own left it for home since it was shown (`./leave`). */
  hasLeft: (id: string) => Promise<boolean>
): Promise<SessionRecord> {
  // By what it was handed, not by what the list has now: that can have let it
  // go for room since, with its page still open.
  const home = atHomeAs(session)
  if (home === null && !(await hasLeft(session.id)))
    return sessionsRepository.duplicate(session.id)
  const from =
    home?.isLine === true ? await whole(session, home.homeId) : session
  return sessionsRepository.create({
    name: `${from.name} (copy)`,
    activities: from.activities,
    scenes: from.scenes,
    layoutMode: from.layoutMode,
    ...(from.layout === undefined ? {} : { layout: from.layout }),
  })
}
