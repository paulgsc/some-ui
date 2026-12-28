/**
 * Which session records are an older one's line (C2940): the phone keeps no
 * scenes of it. Marked, not told by having none, since a session can be whole
 * with no scenes, as one home proposed; and beside the record, so nothing that
 * copies or exports it carries the mark.
 */
import type { SessionRecord } from "@/lib/tenant/types"

const LINES = new WeakSet<SessionRecord>()

export function asLine(session: SessionRecord): SessionRecord {
  LINES.add(session)
  return session
}

export const isLine = (session: SessionRecord): boolean => LINES.has(session)
