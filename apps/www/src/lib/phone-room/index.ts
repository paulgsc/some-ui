/**
 * What fills this phone, on the phone (#3976): `./runtime` over the phone's
 * room (`device-backend/storage-view`) and My data's read of its recordings,
 * read again once their places are known. Phone-only, like My data.
 */
import { deviceStorage } from "@/lib/device-backend/storage-view"
import { placesKnown, readPhone } from "@/lib/my-data"
import type { PhoneRead } from "@/lib/my-data/model"

import type { PhoneRoom } from "./runtime"
import { createPhoneRoom } from "./runtime"

export type { Breakdown, KindRoom } from "./model"
export type { PhoneRoom } from "./runtime"

let room: PhoneRoom | null = null

/** Made on first use, so importing this module reads nothing. */
export function phoneRoom(): PhoneRoom {
  room ??= createPhoneRoom({
    use: () => deviceStorage.measure(),
    phone: async (): Promise<PhoneRead> => {
      const phone = await readPhone()
      if (phone.unread.includes("all"))
        throw new Error("this phone's recordings could not be read")
      return phone
    },
    placesKnown,
  })
  return room
}
