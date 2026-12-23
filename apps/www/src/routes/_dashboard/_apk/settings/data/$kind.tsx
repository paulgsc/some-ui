import type { JSX } from "react"
import { ABOUT_STORES } from "@/routes/_dashboard/_apk/-about-stores"
import { keepStudioUseStores } from "@/routes/_dashboard/_apk/-studio-use-stores"
import { createFileRoute } from "@tanstack/react-router"

import { takeAbout } from "@/lib/take-about"
import { DeviceRecordings } from "@/components/settings/device-my-data-recordings"

// Studio's stores for what uses each take (INUSE): an `if` statement, which
// the route's code splitting keeps in both its chunks; an expression
// statement (`env && keep()`) it would drop.
if (import.meta.env.VITE_DEVICE_BACKEND === "true") keepStudioUseStores()

/** What each take was said for, in the Android app alone (`build.paths.ts`). */
const ABOUT =
  import.meta.env.VITE_DEVICE_BACKEND === "true"
    ? takeAbout(ABOUT_STORES)
    : null

/**
 * My data's recordings, as a figure counts them (MY-DATA MD2, #2476; EDGES,
 * C2779): of the kind the address names, or of every kind (`all`), narrowed
 * by `?show=`, `?week=`, `?arrived=`, `?place=` and `?copy=` (`lib/my-data/collection`), and taken
 * apart by `?by=` first. `?note=<id>` opens the delete sheet on that
 * recording when home marks it deletable (MD3, #2477): the way another
 * screen's "Delete…" opens My data on a record rather than deleting it in
 * place.
 */
const RecordingsPage = (): JSX.Element => {
  const { kind } = Route.useParams()
  const asked = Route.useSearch()
  const { note, by, ...search } = asked
  const navigate = Route.useNavigate()
  return (
    <div className="max-w-xl space-y-4">
      {import.meta.env.VITE_DEVICE_BACKEND === "true" && ABOUT !== null ? (
        <DeviceRecordings
          kind={kind}
          search={search}
          by={by}
          onBy={(next) => {
            // In place, so back leaves the page rather than its last chip.
            void navigate({
              search: { ...asked, by: next },
              replace: true,
              resetScroll: false,
            })
          }}
          note={note}
          about={ABOUT}
        />
      ) : null}
    </div>
  )
}

const APART = ["kind", "week", "arrived", "place", "copy"] as const
const WORDS = ["note", "show", "week", "arrived", "place", "copy"] as const

type RecordingsSearch = Partial<Record<(typeof WORDS)[number], string>> & {
  by?: (typeof APART)[number]
}

function validateRecordingsSearch(
  search: Record<string, unknown>
): RecordingsSearch {
  const said: RecordingsSearch = {}
  for (const word of WORDS) {
    const value = search[word]
    if (typeof value === "string" && value !== "") said[word] = value
  }
  const by = APART.find((name) => name === search.by)
  return by === undefined ? said : { ...said, by }
}

export const Route = createFileRoute("/_dashboard/_apk/settings/data/$kind")({
  validateSearch: validateRecordingsSearch,
  component: RecordingsPage,
})
