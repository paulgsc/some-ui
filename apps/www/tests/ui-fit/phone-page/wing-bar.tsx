/**
 * The wing bar over pages that scroll, in the shell itself
 * (`src/routes/_dashboard.tsx`), for `../wing-bar-fit.spec.ts`: Studio, a
 * page far longer than the phone with a second view by its search, Game day,
 * whose bubble floats above the bar, and a request of Jobs' with a sheet over
 * it, for Speak (#4724). The router keeps each page's scroll
 * as the app's does. Drawn into the body, not the fit page's column: under
 * the shell the document is what scrolls, and that column is a box of its own.
 */

import type { JSX } from "react"
import { Route as Dashboard } from "@/routes/_dashboard"
import { Route as Aph } from "@/routes/_dashboard/_apk/aph"
import { Route as AphIndex } from "@/routes/_dashboard/_apk/aph/index"
import { Route as Foyer } from "@/routes/_dashboard/_apk/foyer"
import { Route as Jobs } from "@/routes/_dashboard/_apk/jobs"
import { MemoryRouted } from "@/test-support/memory-routed"
import { routeComponent } from "@/test-support/router-stubs"
import { AphHistory, AphLog } from "@some-ui/aph"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@some-ui/shared"
import type { AnyRoute } from "@tanstack/react-router"
import { createRootRoute, createRoute, useRouter } from "@tanstack/react-router"
import { createPortal } from "react-dom"

import { PAGE_SCROLL } from "@/lib/page-scroll"
import { JobsScout } from "@/components/jobs/scout"

import { MochiGrid } from "./cast"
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

/** A page with a sheet from the bottom over it. */
const Request = (): JSX.Element => (
  <>
    <Sheet>
      <SheetTrigger>Open the sheet</SheetTrigger>
      <SheetContent side="bottom" className="rounded-t-3xl px-5 pt-6 pb-8">
        <SheetHeader>
          <SheetTitle>A sheet</SheetTitle>
        </SheetHeader>
        <button type="button">The last button</button>
      </SheetContent>
    </Sheet>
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

/** aph's own clock: 7:05 on a Friday, so Log opens on the 7:00 checkpoint. */
const MORNING = new Date(2026, 10, 6, 7, 5)
const Log = (): JSX.Element => <AphLog now={MORNING} />

const tree = (): AnyRoute => {
  const root = createRootRoute({ component: routeComponent(Dashboard) })
  const under = { getParentRoute: (): typeof root => root }
  const aph = createRoute({
    ...under,
    path: "/aph",
    component: routeComponent(Aph),
  })
  const jobs = createRoute({
    ...under,
    path: "/jobs",
    component: routeComponent(Jobs),
  })
  return root.addChildren([
    createRoute({ ...under, path: "/cast", component: MochiGrid }),
    createRoute({ ...under, path: "/foyer", component: routeComponent(Foyer) }),
    aph.addChildren([
      createRoute({
        getParentRoute: () => aph,
        path: "/",
        component: Log,
        staticData: AphIndex.options.staticData,
      }),
      createRoute({
        getParentRoute: () => aph,
        path: "/history",
        component: () => <AphHistory now={MORNING} />,
      }),
    ]),
    jobs.addChildren([
      createRoute({ getParentRoute: () => jobs, path: "/", component: Lines }),
      createRoute({
        getParentRoute: () => jobs,
        path: "/scout",
        component: JobsScout,
      }),
    ]),
    createRoute({ ...under, path: "/journal", component: Studio }),
    createRoute({ ...under, path: "/game-week", component: GameDay }),
    createRoute({
      ...under,
      path: "/jobs/brief/$outcomeId",
      component: Request,
    }),
  ])
}

const openedOn =
  (path: string): (() => JSX.Element) =>
  () =>
    createPortal(
      <MemoryRouted
        initialTree={tree}
        initialPath={path}
        initialScroll={PAGE_SCROLL}
      />,
      document.body
    )

export const WING_BAR_FIXTURES = {
  "wing-bar": openedOn("/journal"),
  speak: openedOn("/jobs/brief/mail-1"),
  "bar-aph": openedOn("/aph"),
  "bar-aph-history": openedOn("/aph/history"),
  "bar-scout": openedOn("/jobs/scout"),
  "bar-cast": openedOn("/cast"),
  "bar-foyer": openedOn("/foyer"),
  "speak-over-float": openedOn("/game-week"),
}
