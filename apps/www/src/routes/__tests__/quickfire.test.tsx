/**
 * @vitest-environment jsdom
 *
 * Quickfire's way back: All cards leaves one list behind it, so back from
 * the list leaves Quickfire, even when the page was left and returned to
 * with a set open.
 */
import { StrictMode } from "react"
import type { AnyRoute } from "@tanstack/react-router"
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { NOW, TYPESCRIPT } from "@/lib/quickfire/__tests__/fixture"
import { quickfireStore } from "@/lib/quickfire/store"
import { QUICKFIRE_WORDS } from "@/lib/quickfire/words"

vi.stubEnv("VITE_DEVICE_BACKEND", "true")
vi.stubGlobal("scrollTo", vi.fn())
const { Route } = await import("@/routes/_dashboard/_apk/quickfire")

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] })
  quickfireStore(localStorage).hold(TYPESCRIPT)
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
})

const root = createRootRoute()
const elsewhere = createRoute({
  getParentRoute: () => root,
  path: "/elsewhere",
  component: () => <p>Elsewhere</p>,
})
// Placed as the generated tree places it, whose types only that file knows.
const quickfire: AnyRoute = Reflect.apply(Route.update, Route, [
  {
    id: "/_dashboard/_apk/quickfire",
    path: "/quickfire",
    getParentRoute: (): AnyRoute => root,
  },
])
const tree: AnyRoute = root.addChildren([elsewhere, quickfire])

const LIST = /^TypeScript/
const ALL_CARDS = /all cards/i

function shown(entries: Array<string>): {
  readonly go: (to: string) => Promise<void>
  readonly back: () => void
  readonly at: () => string
} {
  const history = createMemoryHistory({ initialEntries: entries })
  const router = createRouter({ routeTree: tree, history })
  render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>
  )
  return {
    go: (to) => act(() => router.navigate({ to })),
    back: () => act(() => history.back()),
    at: () => history.location.href,
  }
}

it("goes back to the one list, and from it out of Quickfire, after leaving and returning", async () => {
  const phone = shown(["/elsewhere", "/quickfire"])
  fireEvent.click(await screen.findByRole("button", { name: LIST }))
  await screen.findByRole("button", { name: ALL_CARDS })
  await phone.go("/elsewhere")
  await screen.findByText("Elsewhere")
  phone.back()
  fireEvent.click(await screen.findByRole("button", { name: ALL_CARDS }))
  await screen.findByRole("button", { name: LIST })
  phone.back()
  await screen.findByText("Elsewhere")
  expect(phone.at()).toBe("/elsewhere")
})

it("puts the list in a set's place when the set was opened by its address", async () => {
  const phone = shown(["/elsewhere", `/quickfire?set=${TYPESCRIPT.id}`])
  fireEvent.click(await screen.findByRole("button", { name: ALL_CARDS }))
  await screen.findByRole("button", { name: LIST })
  phone.back()
  await screen.findByText("Elsewhere")
  expect(phone.at()).toBe("/elsewhere")
})

it("leaves one list behind when an open set's week ends, or it was never here", async () => {
  const phone = shown(["/elsewhere", "/quickfire"])
  fireEvent.click(await screen.findByRole("button", { name: LIST }))
  await screen.findByRole("button", { name: ALL_CARDS })
  vi.setSystemTime(Date.parse("2027-01-18T08:01:00Z"))
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"))
  })
  await screen.findByText(
    QUICKFIRE_WORDS.none({ kind: "unpaired" }, new Date())
  )
  await waitFor(() => expect(phone.at()).toBe("/quickfire"))
  phone.back()
  await screen.findByText("Elsewhere")
  cleanup()

  const lost = shown(["/elsewhere", "/quickfire?set=2027-w01-rust"])
  await waitFor(() => expect(lost.at()).toBe("/quickfire"))
  lost.back()
  await screen.findByText("Elsewhere")
  cleanup()

  // Come back to, once over, after leaving the page with it open.
  const ended = shown([
    "/elsewhere",
    "/quickfire",
    "/quickfire?set=2027-w01-rust&fromList=true",
  ])
  await waitFor(() => expect(ended.at()).toBe("/quickfire"))
  await act(() => new Promise((done) => setTimeout(done, 50)))
  expect(ended.at()).toBe("/quickfire")
})
