import type { JSX } from "react"
import { ABOUT_STORES } from "@/routes/_dashboard/_apk/-about-stores"
import { createFileRoute } from "@tanstack/react-router"

import { takeAbout } from "@/lib/take-about"
import { DeviceMyDataReceipts } from "@/components/settings/device-my-data-receipts"

/** What each take was said for, in the Android app alone (`build.paths.ts`). */
const ABOUT =
  import.meta.env.VITE_DEVICE_BACKEND === "true"
    ? takeAbout(ABOUT_STORES)
    : null

/**
 * My data's Deleted page (MY-DATA MD3, #2477): the receipt of each
 * recording deleted for good, newest first, kept on home for good.
 */
const DeletedPage = (): JSX.Element => (
  <div className="max-w-xl space-y-4">
    {import.meta.env.VITE_DEVICE_BACKEND === "true" && ABOUT !== null ? (
      <DeviceMyDataReceipts about={ABOUT} />
    ) : null}
  </div>
)

export const Route = createFileRoute("/_dashboard/_apk/settings/data/deleted")({
  component: DeletedPage,
})
