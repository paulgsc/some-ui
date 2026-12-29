/**
 * A finish home lost, offered to it again (#4243). Two phones set up from one
 * backup can hold one session and one copy of it on home; before SCF1
 * (`lib/tenant/sessions-copy`) the later finish was written over the
 * earlier, and the phone whose finish went still remembers that home holds
 * it (`./sent`), so it never sends it again. As home's sessions are read
 * (`lib/study-sessions/home`), such a session is marked here and nothing is
 * sent: the Practice lane's next run copies it beside the other.
 *
 * What says "written over" is the last copy the phone's receipt names: home
 * still lists it, finished otherwise or not at all (a let go's cut off). One home doesn't list was deleted there, or is another home's,
 * and is not offered; the run asks home for it again before it sends, so a
 * delete since the read holds too. What a run sends leaves a last copy that
 * holds this phone's finish, so only a finish written over that one too is
 * ever offered again. A later read that finds nothing lost takes the mark
 * back.
 *
 * SCF2 (promise):
 * - Claim: a finished session this phone holds and remembers home holds,
 *   whose last copy home lists without its finish, is sent again beside any
 *   other finish by the first run of the Practice lane to reach home
 *   after a read of home's sessions marked it; none is while home lists one made at the same instant that
 *   finished as it did, or once home no longer holds its last copy,
 *   unless it still holds a half-made one, which may be finished.
 * - Family: whose finish home lists (the other phone's, this one's, both,
 *   neither) × what the receipt names (one copy, a second beside it, an
 *   earlier home's, none, one not complete, a create never answered) × the
 *   order of each phone's reads and runs and the owner's deletes on home ×
 *   what moves while home answers (the pairing, the session, its send).
 * - Tolerance: a session let go or cleared here can't be offered. A phone
 *   too full to keep the mark, or whose own sessions can't be read, finds
 *   the finish at a later read. A read during another run that keeps what
 *   was sent (any lane's) may be undone by it, and the next read finds the
 *   finish again. Two phones that hold the very same finish, one sending
 *   after the other's last read, give home it twice; and a phone whose
 *   receipt doesn't name the second copy (another that holds the same
 *   finish, or one set up again from an older backup) sends once more one
 *   deleted on home since. So does a delete that lands between the run's
 *   last look and its write. A finish the owner changed on home itself is
 *   kept there beside the phone's. Paired again with an earlier home, a
 *   session last copied to another isn't offered.
 * - Proof: `__tests__/offer-again.test.ts`, and that the app's own read
 *   offers, `lib/study-sessions/__tests__/offers.test.ts`.
 */
import type { KeyedStorage } from "@some-ui/core-utils"

import { readReceipt } from "@/lib/tenant/copy-receipt"
import type { Receipt } from "@/lib/tenant/copy-receipt"
import { isFinishedOtherwise, sameStamp } from "@/lib/tenant/finish"
import { isSessionRecord } from "@/lib/tenant/sessions-repository"
import type { SessionRecord } from "@/lib/tenant/types"

import type { Pairing } from "./model"
import {
  markOffered,
  offeredIn,
  readSent,
  rememberSent,
  sessionsHeld,
  sessionsToSend,
} from "./sent"

/** Whether home, listing `onHome`, lost `session`'s finish, as above. */
function isLost(
  session: SessionRecord,
  onHome: ReadonlyArray<SessionRecord>,
  receipt: Receipt
): boolean {
  if (session.status !== "completed" || session.completedAt == null)
    return false
  const last = (receipt[session.id] ?? [])
    .filter((copy) => copy.remoteId !== null)
    .at(-1)
  const there = onHome.find((s) => s.id === last?.remoteId)
  return (
    there !== undefined &&
    (there.completedAt == null || isFinishedOtherwise(session, there)) &&
    !onHome.some(
      (s) =>
        sameStamp(s.createdAt, session.createdAt) &&
        s.completedAt != null &&
        !isFinishedOtherwise(session, s)
    )
  )
}

/**
 * Marks each session `answer`, home's whole list read `under` a pairing,
 * shows it lost the finish of, and takes back the mark of one it no longer
 * does. Sends nothing.
 */
export async function offerAgain(
  answer: ReadonlyArray<unknown>,
  under: string,
  ports: {
    readonly own: () => Promise<ReadonlyArray<SessionRecord>>
    readonly storage: () => KeyedStorage | null
    readonly pairing: () => Pairing
  }
): Promise<void> {
  const storage = ports.storage()
  if (storage === null) return
  let own: ReadonlyArray<SessionRecord>
  try {
    own = await ports.own()
  } catch {
    // Ignored: the screen's own read of the same store says it failed, and
    // the next read of home looks again.
    return
  }
  const now = ports.pairing()
  if (now.kind !== "paired" || now.id !== under) return
  const onHome = answer.filter(isSessionRecord)
  const receipt = readReceipt(storage)
  const sent = readSent(storage, under)
  const marked = offeredIn(own, sent)
  // One changed since it was sent goes with the next run anyway, as it is.
  const going = new Set(sessionsToSend(own, sent).map((s) => s.id))
  const lost = (session: SessionRecord): boolean =>
    isLost(session, onHome, receipt)
  markOffered(
    storage,
    under,
    own.filter((s) => !going.has(s.id) && lost(s))
  )
  const back = own.filter((s) => marked.has(s.id) && !lost(s))
  if (back.length > 0)
    rememberSent(storage, readSent(storage, under), {
      sessions: sessionsHeld(back),
    })
}
