import type { JSX } from "react"
import { useState } from "react"
import { createFileRoute, useRouter } from "@tanstack/react-router"

import { usePlace } from "@/lib/engagement-places"
import { askHeard } from "@/lib/home-link/heard"
import { quickfireAtHome } from "@/lib/home-link/quickfire-copy"
import { askCame } from "@/lib/home-link/readings-asked"
import { phoneQuickfire, phoneQuickfireTakes } from "@/lib/quickfire"
import { QuickfireScreen } from "@/components/quickfire"

/** Quickfire on screen, its root (`@some-ui/engagement`'s `quickfire` pipeline). */
const ON_SCREEN = {
  pipeline: "quickfire",
  affordance: "screen",
  surface: "apk",
} as const

/** Which set is open, and whether it was opened from the list. */
type QuickfireSearch = {
  set?: string
  fromList?: boolean
}

/**
 * Quickfire (#4471), opened from Practice Home's card: the week's sets, or
 * the one `set` names, so Back goes from a set to the list.
 */
const PhoneQuickfire = (): JSX.Element => {
  const [quickfire] = useState(() =>
    phoneQuickfire({ home: quickfireAtHome, hear: askHeard, came: askCame })
  )
  const { set, fromList } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { history } = useRouter()
  // Opened from the list, a set is one entry on top of it: All cards pops
  // it, so back from the list still leaves Quickfire. The address says so,
  // which outlives leaving the page and coming back. Opened by its address,
  // the list takes its place.
  const open = (id: string | null): void => {
    if (id !== null) void navigate({ search: { set: id, fromList: true } })
    else if (fromList === true && history.canGoBack()) history.back()
    else void navigate({ search: {}, replace: true })
  }
  usePlace(ON_SCREEN, set === undefined ? "sets" : "cards")
  return (
    <QuickfireScreen
      quickfire={quickfire}
      takes={phoneQuickfireTakes()}
      open={set ?? null}
      onOpen={open}
    />
  )
}

/**
 * The phone's alone: the flag is read inline, so other builds drop the
 * cards' storage and microphone (vite-env.d.ts, VITE_DEVICE_BACKEND).
 */
const QuickfireRoute = (): JSX.Element | null =>
  import.meta.env.VITE_DEVICE_BACKEND === "true" ? <PhoneQuickfire /> : null

export const Route = createFileRoute("/_dashboard/_apk/quickfire")({
  validateSearch: ({
    set,
    fromList,
  }: Record<string, unknown>): QuickfireSearch =>
    typeof set !== "string"
      ? {}
      : fromList === true || fromList === "true"
        ? { set, fromList: true }
        : { set },
  component: QuickfireRoute,
})
