/**
 * What fills this phone, on the phone (#3976): `./runtime` over the phone's
 * room as the app's storage view reads it (`device-backend/storage-view`)
 * and My data's read of its recordings, read again once their places are
 * known. Phone-only, like My data.
 */
import { deviceStorage } from "@/lib/device-backend/storage-view"
import { placesKnown, readPhone } from "@/lib/my-data"

import type { PhoneRoom } from "./runtime"
import { createPhoneRoom } from "./runtime"

export type { Breakdown, KindRoom } from "./model"
export type { PhoneRoom } from "./runtime"

let room: PhoneRoom | null = null

/** Made on first use, so importing this module reads nothing. */
export function phoneRoom(): PhoneRoom {
  room ??= createPhoneRoom({
    use: async () => {
      await deviceStorage.check()
      const view = deviceStorage.getSnapshot()
      if (view === null) throw new Error("this phone's room isn't read")
      return view.use
    },
    phone: readPhone,
    placesKnown,
  })
  return room
}
