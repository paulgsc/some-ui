/**
 * The wing bar over pages that scroll, in the shell itself
 * (`src/routes/_dashboard.tsx`), for `../wing-bar-fit.spec.ts`: Studio, a
 * page far longer than the phone with a second view by its search, and Game
 * day, whose bubble floats above the bar. The router keeps each page's scroll
 * as the app's does. Drawn into the body, not the fit page's column: under
 * the shell the document is what scrolls, and that column is a box of its own.
 */

import type { JSX } from "react"
import { Route as Dashboard } from "@/routes/_dashboard"
import { MemoryRouted } from "@/test-support/memory-routed"
import { routeComponent } from "@/test-support/router-stubs"
import type { AnyRoute } from "@tanstack/react-router"
import { createRootRoute, createRoute, useRouter } from "@tanstack/react-router"
import { createPortal } from "react-dom"

import { PAGE_SCROLL } from "@/lib/page-scroll"

import { ROUNDS_FIXTURES } from "./rounds"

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

/** Android's back, and Studio's other view, as buttons. */
const Ways = (): JSX.Element => {
  const { history } = useRouter()
  return (
    <>
      <button type="button" onClick={() => void history.back()}>
        Android back
      </button>
      <button type="button" onClick={() => void history.push("/journal?v=2")}>
        Other view
      </button>
    </>
  )
}

const Studio = (): JSX.Element => (
  <>
    <Ways />
    <Lines />
  </>
)

const Game = ROUNDS_FIXTURES["rounds-game-week"]

const GameDay = (): JSX.Element => (
  <>
    <Ways />
    <Game />
    <Lines />
  </>
)

const tree = (): AnyRoute => {
  const root = createRootRoute({ component: routeComponent(Dashboard) })
  const under = { getParentRoute: (): typeof root => root }
  return root.addChildren([
    createRoute({ ...under, path: "/journal", component: Studio }),
    createRoute({ ...under, path: "/game-week", component: GameDay }),
  ])
}

export const WING_BAR_FIXTURES = {
  "wing-bar": (): JSX.Element =>
    createPortal(
      <MemoryRouted
        initialTree={tree}
        initialPath="/journal"
        initialScroll={PAGE_SCROLL}
      />,
      document.body
    ),
}
