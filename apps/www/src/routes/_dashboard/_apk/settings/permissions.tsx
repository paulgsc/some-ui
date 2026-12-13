import type { JSX } from "react"
import { createFileRoute } from "@tanstack/react-router"

import { PhonePermissions } from "@/components/settings/phone-permissions"
import { SettingsPage } from "@/components/settings/settings-page"

const PermissionsPage = (): JSX.Element => (
  <SettingsPage id="permissions">
    <PhonePermissions />
  </SettingsPage>
)

export const Route = createFileRoute("/_dashboard/_apk/settings/permissions")({
  component: PermissionsPage,
})
