/**
 * A session copied, for the phone's study list's Duplicate: the copy is
 * made, then `copied` tells the list to read again, so the copy shows if it
 * is made, whether or not the person still waits on it (`./words`'
 * `STUDY_LIST.duplicating` says so). The phone's Duplicate runs it through
 * `useAsyncIntent`, whose way out drops a late result, never the copy.
 */
import type { SessionRecord } from "@/lib/tenant"
import { sessionsRepository } from "@/lib/tenant/queries"

export function duplicateSession(
  id: string,
  copied: () => void
): Promise<SessionRecord> {
  return sessionsRepository.duplicate(id).then((copy) => {
    copied()
    return copy
  })
}
