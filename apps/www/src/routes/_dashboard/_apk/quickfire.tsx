import type { JSX } from "react"
import { useRef, useState } from "react"
import { createFileRoute, useRouter } from "@tanstack/react-router"

import { usePlace } from "@/lib/engagement-places"
import { phoneQuickfire, phoneQuickfireTakes } from "@/lib/quickfire"
import { QuickfireScreen } from "@/components/quickfire"

/** Quickfire on screen, its root (`@some-ui/engagement`'s `quickfire` pipeline). */
const ON_SCREEN = {
  pipeline: "quickfire",
  affordance: "screen",
  surface: "apk",
} as const

/**
 * Quickfire (#4471), opened from Practice Home's card: the week's sets, or
 * the one `set` names, so Back goes from a set to the list.
 */
const PhoneQuickfire = (): JSX.Element => {
  const [quickfire] = useState(phoneQuickfire)
  const { set } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { history } = useRouter()
  // Opened from the list here, a set is one entry on top of it: All cards
  // pops it, so back from the list still leaves Quickfire. Opened by its
  // address, the list takes its place.
  const onTop = useRef(false)
  const open = (id: string | null): void => {
    if (id !== null) {
      onTop.current = true
      void navigate({ search: { set: id } })
      return
    }
    const pops = onTop.current && history.canGoBack()
    onTop.current = false
    if (pops) history.back()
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
  validateSearch: ({ set }: Record<string, unknown>): { set?: string } =>
    typeof set === "string" ? { set } : {},
  component: QuickfireRoute,
})
