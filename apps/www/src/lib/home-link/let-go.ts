/**
 * How a session leaves this phone on home's word: once home has read it back
 * as the phone holds it (LA23, LG1). Its two callers are the
 * clear of finished sessions home holds (`./clear`) and the study list's
 * "Let it go" of one session (`./study-let-go`). Each is by hand, so a
 * finished one is remembered as let go here (`lib/study-sessions/let-go`)
 * and stays gone from this phone's screens.
 */
import { localStorageOrNull } from "@some-ui/core-utils"

import { deviceBackend } from "@/lib/device-backend/boot"
import { removeUnchanged } from "@/lib/device-backend/handlers/sessions"
import { clearDurableFailure } from "@/lib/intent/durable-failure"
import { forgetLetGo, noteLetGo } from "@/lib/study-sessions/let-go"
import { forgetCopies } from "@/lib/tenant/copy-receipt"
import { sessionsRepository } from "@/lib/tenant/queries"
import type { SessionRecord } from "@/lib/tenant/types"

/** A session as home read it back: what `letGoUnchanged` checks. */
export type SessionAsOf = Readonly<
  Pick<SessionRecord, "id" | "updatedAt" | "createdAt" | "status">
>

/**
 * Lets go of the phone's copy of each of `held`, which home has read back,
 * only if it is unchanged since home read it, and of what the phone kept
 * about each one that left: its autosave failure and its copy receipt
 * (SL1, #2268). Returns how many left.
 */
export async function letGoUnchanged(
  held: ReadonlyArray<SessionAsOf>
): Promise<number> {
  if (held.length === 0) return 0
  const { context } = await deviceBackend()
  const storage = localStorageOrNull()
  // First, so an app closed as they go still knows them as let go; while a
  // row is here it shows all the same.
  const finished = held.filter(({ status }) => status === "completed")
  const isNoted = noteLetGo(storage, finished)
  const left = new Set(await removeUnchanged(context.db, held))
  forgetLetGo(
    storage,
    finished.filter(({ id }) => !left.has(id))
  )
  for (const id of left) clearDurableFailure(id)
  forgetCopies([...left])
  // On the room that made, where the phone had none for it.
  if (!isNoted)
    noteLetGo(
      storage,
      finished.filter(({ id }) => left.has(id))
    )
  return left.size
}

/**
 * Deletes `id` from a phone that isn't paired. A home it was paired with
 * before may hold it, so a finished one is remembered as let go here too, and
 * stays gone once the phone is paired with that home again.
 */
export async function deleteHere(id: string): Promise<void> {
  const storage = localStorageOrNull()
  const session = await sessionsRepository.get(id)
  const noted = session?.status === "completed" ? [session] : []
  noteLetGo(storage, noted)
  try {
    await sessionsRepository.remove(id)
  } catch (error) {
    forgetLetGo(storage, noted)
    throw error
  }
}
