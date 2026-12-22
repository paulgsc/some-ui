/**
 * The phone's storage as the app asks about it (`device-backend/storage`):
 * after a session save was refused, which session it could remove to make
 * room, until the offer is settled; and the room, measured when asked.
 */
import { createListeners } from "@some-ui/core-utils"

import { deviceBackend } from "@/lib/device-backend/boot"
import type { RemovableSession } from "@/lib/device-backend/handlers/sessions"
import { oldestRemovable } from "@/lib/device-backend/handlers/sessions"
import type { StorageUse } from "@/lib/device-backend/storage"
import { onSaveRefused, storageUse } from "@/lib/device-backend/storage"

/** A save was refused: the session that would make room, or null for none. */
export type PhoneFull = { removable: RemovableSession | null }

let full: PhoneFull | null = null
const listeners = createListeners()

function show(next: PhoneFull | null): void {
  full = next
  listeners.notify()
}

onSaveRefused((spare) => {
  void (async (): Promise<void> => {
    let removable: RemovableSession | null = null
    try {
      const { context } = await deviceBackend()
      removable = await oldestRemovable(context.db, context.now(), spare)
    } catch {
      // Ignored: with no session to offer, the prompt names the page that
      // makes room.
    }
    show({ removable })
  })()
})

export const deviceStorage = {
  subscribe: listeners.add,
  getSnapshot: (): PhoneFull | null => full,
  /** The room now (What fills this phone, `lib/phone-room`); rejects when it could not be read. */
  async measure(): Promise<StorageUse> {
    const { context } = await deviceBackend()
    return storageUse(context.db, context.budget)
  },
  /** Room was made, or the person declined: stop asking until the next refusal. */
  settle(): void {
    show(null)
  },
}
