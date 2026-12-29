/**
 * How a session leaves this phone by hand, on home's word: once home has read it back
 * as the phone holds it (LA23, LG1). Its two callers are the
 * clear of finished sessions home holds (`./clear`) and the study list's
 * "Let it go" of one session (`./study-let-go`). Each is by hand, so a
 * finished one is remembered as let go here (`lib/study-sessions/let-go`)
 * and stays gone from this phone's screens. An older one that leaves on its
 * own is `lib/study-sessions/leave`'s.
 */
import { localStorageOrNull } from "@some-ui/core-utils"
import type { IntentError } from "@some-ui/intent-kit"
import { reportFailure } from "@some-ui/intent-kit"

import { deviceBackend } from "@/lib/device-backend/boot"
import { removeUnchanged } from "@/lib/device-backend/handlers/sessions"
import { clearDurableFailure } from "@/lib/intent/durable-failure"
import { ForeignCallError } from "@/lib/intent/foreign"
import { forgetLetGo, noteLetGo, oneRemoval } from "@/lib/study-sessions/let-go"
import { forgetCopies } from "@/lib/tenant/copy-receipt"
import { sessionsRepository } from "@/lib/tenant/queries"
import type { SessionRecord } from "@/lib/tenant/types"

/** Why a session stayed where the phone has no room to remember it was let go. */
export const NO_ROOM =
  "This phone is full, so the session stays. Make room, then try again."

/** A session as home read it back: what `letGoUnchanged` checks. */
export type SessionAsOf = Readonly<
  Pick<SessionRecord, "id" | "updatedAt" | "createdAt" | "status">
>

/**
 * Lets go of the phone's copy of each of `held`, which home has read back,
 * only if it is unchanged since home read it, and of what the phone kept
 * about each one that left: its autosave failure and its copy receipt
 * (SL1, #2268). Returns how many are gone from it: one that left on its own
 * meanwhile (`lib/study-sessions/leave`) is, and stays let go.
 */
export async function letGoUnchanged(
  held: ReadonlyArray<SessionAsOf>
): Promise<number> {
  if (held.length === 0) return 0
  const { context } = await deviceBackend()
  const left = await removeNoted(held, () => removeUnchanged(context.db, held))
  for (const id of left) clearDurableFailure(id)
  forgetCopies(left)
  if (left.length === held.length) return left.length
  try {
    const here = new Set((await sessionsRepository.list()).map(({ id }) => id))
    return held.filter(({ id }) => !here.has(id)).length
  } catch {
    // Ignored: those that went here are the ones known to be gone.
    return left.length
  }
}

/**
 * Deletes `id` from a phone that isn't paired. A home it was paired with
 * before may hold it, so it is remembered as let go here too, and stays gone
 * once the phone is paired with that home again.
 */
export async function deleteHere(id: string): Promise<void> {
  await oneRemoval(async () => {
    const session = await sessionsRepository.get(id)
    return noteAndRemove(session === null ? [] : [session], async () => {
      await sessionsRepository.remove(id)
      return [id]
    })
  })
}

/**
 * Runs `remove`, which answers the ids that went, with each finished one of
 * `sessions` remembered as let go first: an app closed as they go still knows
 * them for that, and while a row is here it shows all the same. One whose
 * row stayed is forgotten again; one `remove` didn't answer because another
 * removal had already taken it is not. Where the phone can't remember them,
 * nothing is removed: they would show again from home.
 *
 * In turn (`oneRemoval`), so what one finds still here isn't leaving under
 * another.
 */
const removeNoted = (
  sessions: ReadonlyArray<SessionAsOf>,
  remove: () => Promise<Array<string>>
): Promise<Array<string>> => oneRemoval(() => noteAndRemove(sessions, remove))

async function noteAndRemove(
  sessions: ReadonlyArray<SessionAsOf>,
  remove: () => Promise<Array<string>>
): Promise<Array<string>> {
  const storage = localStorageOrNull()
  const finished = sessions.filter(({ status }) => status === "completed")
  if (!noteLetGo(storage, finished)) {
    const error: IntentError = {
      kind: "rejected",
      retryable: true,
      summary: NO_ROOM,
      cause: null,
    }
    // Said here, since a `ForeignCallError` is taken for one said already.
    reportFailure({ port: "study sessions (let go)", error })
    throw new ForeignCallError(error)
  }
  let left: Array<string> = []
  try {
    left = await remove()
    return left
  } finally {
    const others = finished.filter(({ id }) => !left.includes(id))
    if (others.length > 0) forgetLetGo(storage, await stillHere(others))
  }
}

/**
 * Those of `sessions` whose row is on the phone. None where it can't be
 * read: a row here shows whatever is remembered of it.
 */
async function stillHere(
  sessions: ReadonlyArray<SessionAsOf>
): Promise<ReadonlyArray<SessionAsOf>> {
  try {
    const here = new Set((await sessionsRepository.list()).map(({ id }) => id))
    return sessions.filter(({ id }) => here.has(id))
  } catch {
    return []
  }
}
