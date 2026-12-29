/**
 * Which session records came from home, by what id, and which are an older
 * one's line (C2940), whose scenes the phone doesn't keep. Marked beside the
 * record, so nothing that copies or exports it carries the mark: a session can
 * be whole with no scenes, as one home proposed, and the list can lose one its
 * page still has open.
 */
import type { SessionRecord } from "@/lib/tenant/types"

type AtHome = {
  /** Home's id for it. */
  readonly homeId: string
  /** Whether it is a line, which needs its scenes from home. */
  readonly isLine: boolean
}

const MARKS = new WeakMap<SessionRecord, AtHome>()

/** `session`, marked as home's. */
export function fromHomeAs(
  session: SessionRecord,
  mark: AtHome
): SessionRecord {
  MARKS.set(session, mark)
  return session
}

/** What `session` is at home; null for one of this phone's own store. */
export const atHomeAs = (session: SessionRecord): AtHome | null =>
  MARKS.get(session) ?? null
