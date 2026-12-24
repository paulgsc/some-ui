/**
 * The wing bar over pages that scroll, in the shell itself
 * (`src/routes/_dashboard.tsx`), for `../wing-bar-fit.spec.ts`: Studio on a
 * page far longer than the phone, Game day with its bubble that floats above
 * the bar, and Studio on a page too short to scroll. The router keeps each
 * page's scroll as the app's does (`src/main.tsx`). Drawn into the body, not
 * the fit page's column: under the shell the document is what scrolls, and
 * that column is a box of its own.
 */

import type { JSX } from "react"
import { useState } from "react"
import { Route as Dashboard } from "@/routes/_dashboard"
import { routeComponent } from "@/test-support/router-stubs"
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  useRouter,
} from "@tanstack/react-router"
import { createPortal } from "react-dom"

import { ROUNDS_FIXTURES } from "./rounds"

/** Forty lines a thumb scrolls through, the last one marked. */
const Lines = (): JSX.Element => (
  <ol>
    {Array.from({ length: 40 }, (_, line) => (
      <li
        key={line}
        data-last={line === 39 ? "" : undefined}
        style={{ height: 60 }}
      >
        Note {line + 1}
      </li>
    ))}
  </ol>
)

const Short = (): JSX.Element => <p data-last="">One note.</p>

const Game = ROUNDS_FIXTURES["rounds-game-week"]

/** Game day, a page of lines under it, and Android's back as a button. */
const GameDay = (): JSX.Element => {
  const { history } = useRouter()
  return (
    <>
      <button type="button" onClick={() => void history.back()}>
        Android back
      </button>
      <Game />
      <Lines />
    </>
  )
}

const routerOver = (
  studio: () => JSX.Element
): ReturnType<typeof createRouter> => {
  const root = createRootRoute({ component: routeComponent(Dashboard) })
  const under = { getParentRoute: (): typeof root => root }
  return createRouter({
    routeTree: root.addChildren([
      createRoute({ ...under, path: "/journal", component: studio }),
      createRoute({ ...under, path: "/game-week", component: GameDay }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/journal"] }),
    scrollRestoration: true,
    scrollRestorationBehavior: "instant",
  })
}

const inShell = (studio: () => JSX.Element): (() => JSX.Element) => {
  const InShell = (): JSX.Element => {
    const [router] = useState(() => routerOver(studio))
    return createPortal(<RouterProvider router={router} />, document.body)
  }
  return InShell
}

export const WING_BAR_FIXTURES = {
  "wing-bar": inShell(Lines),
  "wing-bar-short": inShell(Short),
}
