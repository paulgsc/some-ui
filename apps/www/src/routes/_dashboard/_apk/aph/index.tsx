import type { JSX } from "react"
import type { Side } from "@some-ui/aph"
import { AphLog } from "@some-ui/aph"
import { createFileRoute, useNavigate } from "@tanstack/react-router"

import { useMinuteClock } from "@/lib/clock"
import { useScreenVisit } from "@/lib/screen-visit"

/**
 * `?side=theirs` opens the logger on their figure, and `?entry=` names the
 * entry it is for, which is how History's "Enter their figure" arrives.
 * `?day=` opens mine on a day I missed, which is how History's "not logged"
 * arrives.
 */
type LogSearch = { side?: Side; entry?: string; day?: string }

const LogRoute = (): JSX.Element => {
  const { side, entry, day } = readSearch(Route.useSearch())
  const navigate = useNavigate()
  const now = useMinuteClock()
  const visit = useScreenVisit()

  return (
    <AphLog
      now={now}
      // A new arrival (another entry, the other side) is a fresh form.
      key={`${side ?? "mine"}:${entry ?? ""}:${day ?? ""}`}
      initialSide={side}
      initialTarget={entry ?? null}
      initialDay={day ?? null}
      // To History, which lists what was just saved. aph is Self's Home
      // (lib/wings), so there is no other Home to go back to.
      visit={visit}
      onSaved={() => void navigate({ to: "/aph/history" })}
    />
  )
}

/**
 * The search as the route validated it. Takes `unknown`: www declares no
 * router `Register`, so `useSearch` is untyped and this is where it is
 * narrowed.
 */
function readSearch(search: unknown): LogSearch {
  return typeof search === "object" && search !== null
    ? validateSearch(Object.fromEntries(Object.entries(search)))
    : {}
}

function validateSearch(search: Record<string, unknown>): LogSearch {
  return {
    ...(search.side === "mine" || search.side === "theirs"
      ? { side: search.side }
      : {}),
    ...(typeof search.entry === "string" ? { entry: search.entry } : {}),
    ...(typeof search.day === "string" ? { day: search.day } : {}),
  }
}

export const Route = createFileRoute("/_dashboard/_apk/aph/")({
  validateSearch,
  component: LogRoute,
  // Its keypad gives up height before its Save would go under the bar.
  staticData: { fit: "fills" },
})
