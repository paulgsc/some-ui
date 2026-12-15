/**
 * What fills this phone, on the phone (#3976): `./runtime` over the phone's
 * room (`device-backend/storage`), My data's read of its recordings
 * (`readPhone`) and LG1's let-go (`letGoHeld`). Phone-only, like My data.
 */
import { letGoHeld } from "@/lib/home-link/voice-let-go"
import { readPhone } from "@/lib/my-data"

import type { PhoneRoom } from "./runtime"
import { createPhoneRoom } from "./runtime"

export type { Breakdown, KindRoom } from "./model"
export { offersLetGo } from "./model"
export type { PhoneRoom } from "./runtime"

let room: PhoneRoom | null = null

/** Made on first use, so importing this module reads nothing. */
export function phoneRoom(): PhoneRoom {
  room ??= createPhoneRoom({
    parts: async () => {
      const [{ deviceBackend }, { storageUse }] = await Promise.all([
        import("@/lib/device-backend/boot"),
        import("@/lib/device-backend/storage"),
      ])
      const { context } = await deviceBackend()
      return storageUse(context.db, context.budget)
    },
    notes: async () => (await readPhone()).notes,
    letGoHeld,
    wait: (ms) =>
      new Promise((resolve) => {
        setTimeout(resolve, ms)
      }),
  })
  return room
}
