import type { JSX } from "react"
import { createFileRoute } from "@tanstack/react-router"

import { CarBluetooth } from "@/components/settings/car-bluetooth"
import { DeviceLimits } from "@/components/settings/device-limits"
import { ShareWithAgent } from "@/components/settings/device-share-with-agent"
import { SettingsPage } from "@/components/settings/settings-page"
import { WakeAlarm } from "@/components/settings/wake-alarm"

const PhonePage = (): JSX.Element => (
  <SettingsPage id="phone">
    {import.meta.env.VITE_DEVICE_BACKEND === "true" ? (
      <>
        <CarBluetooth />
        <WakeAlarm />
        <ShareWithAgent />
        <DeviceLimits concern="phone" />
      </>
    ) : null}
  </SettingsPage>
)

export const Route = createFileRoute("/_dashboard/_apk/settings/phone")({
  component: PhonePage,
})
