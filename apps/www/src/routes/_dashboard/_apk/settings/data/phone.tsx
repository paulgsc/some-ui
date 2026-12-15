import type { JSX } from "react"
import { createFileRoute } from "@tanstack/react-router"

import { DevicePhoneRoom } from "@/components/settings/device-phone-room"

/**
 * My data's What fills this phone (#3976): "Everything on this phone" as a
 * table of what holds it, each row with its way to send, let go or delete.
 */
const PhoneRoomPage = (): JSX.Element => (
  <div className="max-w-xl space-y-4">
    {import.meta.env.VITE_DEVICE_BACKEND === "true" ? (
      <DevicePhoneRoom />
    ) : null}
  </div>
)

export const Route = createFileRoute("/_dashboard/_apk/settings/data/phone")({
  component: PhoneRoomPage,
})
