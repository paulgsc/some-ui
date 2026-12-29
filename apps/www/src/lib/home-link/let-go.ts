/**
 * How a session leaves this phone by hand, on home's word: once home has read it back
 * as the phone holds it (LA23, LG1). Its two callers are the
 * clear of finished sessions home holds (`./clear`) and the study list's
 * "Let it go" of one session (`./study-let-go`). Each is by hand, so a
 * finished one is remembered as let go here and stays gone from this phone's
 * screens. An older one that leaves on its own is
 * `lib/study-sessions/leave`'s.
 *
 * SLG1 (promise, #4506):
 * - Claim: a finished study session let go by hand on this phone stays off its
 *   screens and out of its export wherever the app is closed: the phone's
 *   database notes it as let go in the very transaction that deletes its row
 *   (`removeUnchanged`), so it is on the phone as it was, or known to be let
 *   go. What the page's storage remembers (`lib/study-sessions/let-go`) is a
 *   copy, for once that note is forgotten.
 * - Family: when the app is killed (before the transaction, in it, after it),
 *   with the page's storage as last saved × what lets it go (home's word on
 *   one or many, the plain delete of a phone that isn't paired) × the session
 *   as it goes (unchanged, saved since, left on its own meanwhile, not
 *   finished) × room in the page's storage.
 * - Tolerance: the database remembers the newest made 5,000 that left, by
 *   hand or on their own (`sessions-left`): one made before them is known by
 *   the page's copy alone, so it shows again, as another phone's, where the
 *   page had no room for that or was killed before saving it. One let go unfinished isn't remembered (TWP1).
 * - Proof: `__tests__/let-go-killed.test.ts`, over the phone's own database;
 *   what the screens make of such a note, in random orders,
 *   `study-sessions/__tests__/leave-random.test.ts`.
 */
import { localStorageOrNull } from "@some-ui/core-utils"

import { deviceBackend } from "@/lib/device-backend/boot"
import { removeUnchanged } from "@/lib/device-backend/handlers/sessions"
import { DeviceStorageError, storageCode } from "@/lib/device-backend/sql"
import { FileHostResponseError } from "@/lib/file-host-config/client"
import { clearDurableFailure } from "@/lib/intent/durable-failure"
import { noteLetGo, oneRemoval } from "@/lib/study-sessions/let-go"
import { forgetCopies } from "@/lib/tenant/copy-receipt"
import { sessionsRepository } from "@/lib/tenant/queries"
import type { SessionRecord } from "@/lib/tenant/types"

/** A session as home read it back: what `letGoUnchanged` checks. */
export type SessionAsOf = Readonly<
  Pick<SessionRecord, "id" | "updatedAt" | "createdAt" | "status">
>

/**
 * Lets go of the phone's copy of each of `held`, which home has read back,
 * only if it is unchanged since home read it. Returns how many are gone from it: one that left on its own
 * meanwhile (`lib/study-sessions/leave`) is, and stays let go.
 */
export async function letGoUnchanged(
  held: ReadonlyArray<SessionAsOf>
): Promise<number> {
  if (held.length === 0) return 0
  return oneRemoval(() => remove(held))
}

/**
 * Deletes `id` from a phone that isn't paired. A home it was paired with
 * before may hold it, so it is remembered as let go here too, and stays gone
 * once the phone is paired with that home again. So is one that has left on
 * its own by then.
 */
export async function deleteHere(id: string): Promise<void> {
  try {
    await oneRemoval(async () => {
      const session = await sessionsRepository.get(id)
      // As it is now: nothing was read back to match it with.
      if (session !== null) await remove([session], () => null)
      else
        await removeUnchanged((await deviceBackend()).context.db, [
          { id, updatedAt: null },
        ])
    })
  } catch (error) {
    // Its own delete is said as the backend's other writes are.
    if (error instanceof DeviceStorageError)
      throw new FileHostResponseError(503, "/sessions", storageCode(error))
    throw error
  }
}

/**
 * Removes `sessions`, each only as `asOf` says it was, in its caller's turn
 * (`oneRemoval`), and what the phone kept about each that left: its autosave
 * failure and its copy receipt (SL1, #2268). Then copies which finished ones
 * are gone to the page's storage, those another removal had taken among them:
 * the database has noted them, so a page too full to take the copy keeps none
 * here. Returns how many are gone.
 */
async function remove(
  sessions: ReadonlyArray<SessionAsOf>,
  asOf: (session: SessionAsOf) => string | null = ({ updatedAt }) => updatedAt
): Promise<number> {
  const { context } = await deviceBackend()
  const left = await removeUnchanged(
    context.db,
    sessions.map((session) => ({ id: session.id, updatedAt: asOf(session) }))
  )
  const gone =
    left.length === sessions.length ? sessions : await notHere(sessions, left)
  noteLetGo(
    localStorageOrNull(),
    gone.filter(({ status }) => status === "completed")
  )
  for (const id of left) clearDurableFailure(id)
  forgetCopies(left)
  return gone.length
}

/** Those of `sessions` with no row here; `left` alone where that can't be read. */
async function notHere(
  sessions: ReadonlyArray<SessionAsOf>,
  left: ReadonlyArray<string>
): Promise<ReadonlyArray<SessionAsOf>> {
  try {
    const here = new Set((await sessionsRepository.list()).map(({ id }) => id))
    return sessions.filter(({ id }) => !here.has(id))
  } catch {
    // Ignored: those that went here are the ones known to be gone.
    return sessions.filter(({ id }) => left.includes(id))
  }
}
