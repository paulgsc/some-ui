/**
 * LeetType's way to the session files the paired home holds (#1916, LA8), in
 * the Android app: there only while the phone is paired, keyed by the
 * pairing, and asking nothing until the picker's person taps. Phone-only
 * (`build.paths.ts`); `session-viewport.tsx` reaches it only in the device
 * build. Beside it, the sessions other phones on that home played (HS4,
 * #4050).
 */
import { useMemo } from "react"
import type { HomeSessionFiles } from "@some-ui/leetype"

import { useHomeLink } from "@/lib/home-link"
import { homeSessionFiles } from "@/lib/leetype-files/home"

export { leetypeFromHome } from "@/lib/home-link/leetype-copy"

export function useHomeSessionFiles(): HomeSessionFiles | undefined {
  const { link } = useHomeLink()
  const key = link.kind === "paired" ? link.id : null
  return useMemo(
    () => (key === null ? undefined : homeSessionFiles(key)),
    [key]
  )
}
