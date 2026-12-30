/**
 * @vitest-environment jsdom
 *
 * The Dashboards page (#4562): each card opens its own dashboard, and none
 * opens anything where Grafana's address can't be known.
 */
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import { Route } from "@/routes/_dashboard/_lan/dashboards"
import { DASHBOARD_GROUPS, DASHBOARDS_WORDS } from "@/lib/home-dashboards"

const dashboards = DASHBOARD_GROUPS.flatMap((group) => group.dashboards)

function open(origin: string): void {
  vi.stubGlobal("location", { origin })
  const Page = Route.options.component
  if (!Page) throw new Error("the page has no component")
  render(<Page />)
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it("opens each card's own dashboard on home's Grafana", () => {
  open("https://www.home.example")
  expect(
    screen.getAllByRole("link").map((link) => link.getAttribute("href"))
  ).toEqual(
    dashboards.map(({ uid }) => `https://grafana.home.example/d/${uid}`)
  )
})

it("says why the cards don't open where Grafana's address isn't known", () => {
  open("http://localhost:5173")
  expect(screen.queryAllByRole("link")).toEqual([])
  expect(screen.getByText(DASHBOARDS_WORDS.unknown)).toBeTruthy()
  expect(screen.getAllByRole("listitem")).toHaveLength(dashboards.length)
})
