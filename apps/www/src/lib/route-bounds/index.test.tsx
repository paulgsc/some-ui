/**
 * @vitest-environment jsdom
 *
 * A route's fit as the shell reads it (C2050): page when no matched route
 * says, the one a route declares, and bounded over fills when both are said.
 */
import type { JSX } from "react"
import type { AnyRoute } from "@tanstack/react-router"
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import type { RouteFit } from "@/lib/route-bounds"
import { useDeclaredFit } from "@/lib/route-bounds"

afterEach(cleanup)

const Fit = (): JSX.Element => <p>{useDeclaredFit()}</p>

/** The fit read at `/a/b`, under a layout `/a` and its child `b`. */
async function fitAt(
  layout: Exclude<RouteFit, "page"> | undefined,
  leaf: Exclude<RouteFit, "page"> | undefined
): Promise<string | null> {
  const root = createRootRoute({ component: Outlet })
  const a: AnyRoute = createRoute({
    getParentRoute: () => root,
    path: "a",
    component: Outlet,
    staticData: layout === undefined ? {} : { fit: layout },
  })
  const b = createRoute({
    getParentRoute: () => a,
    path: "b",
    component: Fit,
    staticData: leaf === undefined ? {} : { fit: leaf },
  })
  const router = createRouter({
    routeTree: root.addChildren([a.addChildren([b])]),
    history: createMemoryHistory({ initialEntries: ["/a/b"] }),
  })
  render(<RouterProvider router={router} />)
  return (await screen.findByRole("paragraph")).textContent
}

describe("a route's fit (C2050)", () => {
  it("is a page when no route says", async () => {
    expect(await fitAt(undefined, undefined)).toBe("page")
  })

  it("is what the route declares", async () => {
    expect(await fitAt(undefined, "fills")).toBe("fills")
  })

  it("is bounded over fills, whichever route says which", async () => {
    expect(await fitAt("bounded", "fills")).toBe("bounded")
  })
})
