import type { JSX } from "react"
import { createFileRoute } from "@tanstack/react-router"

import { BriefScreen } from "@/components/jobs/brief"

type BriefSearch = { card?: number }

/**
 * A next step's deck, at card `card` (JOBMAIL-STEP). It fills the screen
 * (`lib/route-bounds`, C2050): the deck grows to the foot of what is visible,
 * so all of it swipes.
 */
const BriefRoute = (): JSX.Element | null => {
  const { outcomeId } = Route.useParams()
  const { card } = Route.useSearch()
  const navigate = Route.useNavigate()
  return import.meta.env.VITE_DEVICE_BACKEND === "true" ? (
    // A screen of its own for each ask, since one leads to another.
    <BriefScreen
      key={outcomeId}
      outcomeId={outcomeId}
      card={card ?? 0}
      onCard={(to) =>
        void navigate({
          search: (prev: BriefSearch) => ({ ...prev, card: to }),
          replace: true,
        })
      }
    />
  ) : null
}

export const Route = createFileRoute("/_dashboard/_apk/jobs/brief/$outcomeId")({
  staticData: { fit: "fills" },
  component: BriefRoute,
  validateSearch: (search): BriefSearch => ({
    ...(typeof search.card === "number" &&
    Number.isInteger(search.card) &&
    search.card >= 0
      ? { card: search.card }
      : {}),
  }),
})
