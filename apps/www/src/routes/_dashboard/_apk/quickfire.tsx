import type { JSX } from "react"
import { useState } from "react"
import { createFileRoute } from "@tanstack/react-router"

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
  usePlace(ON_SCREEN, set === undefined ? "sets" : "cards")
  return (
    <QuickfireScreen
      quickfire={quickfire}
      takes={phoneQuickfireTakes()}
      open={set ?? null}
      onOpen={(id) => void navigate({ search: id === null ? {} : { set: id } })}
    />
  )
}

export const Route = createFileRoute("/_dashboard/_apk/quickfire")({
  validateSearch: ({ set }: Record<string, unknown>): { set?: string } =>
    typeof set === "string" ? { set } : {},
  component: PhoneQuickfire,
})
