import type { JSX } from "react"
import { createFileRoute } from "@tanstack/react-router"

import { BriefScreen } from "@/components/jobs/brief"

type BriefSearch = { card?: number; plan?: boolean }

/** A job's brief, or its plan (`plan`), at card `card` (JOBMAIL-BRIEF). */
const BriefRoute = (): JSX.Element | null => {
  const { outcomeId } = Route.useParams()
  const { card, plan } = Route.useSearch()
  const navigate = Route.useNavigate()
  return import.meta.env.VITE_DEVICE_BACKEND === "true" ? (
    <BriefScreen
      outcomeId={outcomeId}
      plan={plan === true}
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
  component: BriefRoute,
  validateSearch: (search): BriefSearch => ({
    ...(typeof search.card === "number" &&
    Number.isInteger(search.card) &&
    search.card >= 0
      ? { card: search.card }
      : {}),
    ...(search.plan === true ? { plan: true } : {}),
  }),
})
