/**
 * When two records of one session finished alike: what the copy
 * (`lib/tenant/sessions-copy`, SCF1) never writes over, and what the phone
 * offers home again once it was (`lib/home-link/offer-again`, SCF2).
 */
import type { SessionRecord } from "@/lib/tenant/types"

/**
 * The same instant, however each side spells it; or both absent. One that
 * names no instant is the same as its own text.
 */
export function sameStamp(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  if (a == null || b == null) return a == null && b == null
  return a === b || Date.parse(a) === Date.parse(b)
}

/**
 * Whether `there`, a session of the account the receipt or its content says
 * is `session`'s copy, finished otherwise than `session` did (SCF1). Any
 * other difference (a rename, a finish not sent yet) is this device's to
 * catch up.
 */
export const isFinishedOtherwise = (
  session: SessionRecord,
  there: SessionRecord
): boolean =>
  there.completedAt != null &&
  (!sameStamp(session.completedAt, there.completedAt) ||
    (session.finalElapsedMs ?? null) !== (there.finalElapsedMs ?? null))
