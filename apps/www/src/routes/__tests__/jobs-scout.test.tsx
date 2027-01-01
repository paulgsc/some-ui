/**
 * @vitest-environment jsdom
 *
 * Jobs › Scout's address (#4721): the suggested jobs it names, the form for
 * one's posting, and never the names of those that may have turned me down.
 */
import type * as ReactRouter from "@tanstack/react-router"
import { cleanup, render, screen } from "@testing-library/react"
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest"

import { routeComponent, withReadableLink } from "@/test-support/router-stubs"

vi.mock("@/lib/build-profile", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  hasAudience: (audience: string): boolean => audience === "apk",
}))
vi.mock("@tanstack/react-router", async (importOriginal) =>
  withReadableLink(await importOriginal<typeof ReactRouter>())
)
vi.mock("@/lib/jobs", async () => {
  const { createJobsRuntime } = await import("@/lib/jobs/runtime")
  const { ports } = await import("@/lib/jobs/__tests__/fixture")
  const runtime = createJobsRuntime(ports())
  return { phoneJobs: (): typeof runtime => runtime }
})

vi.stubEnv("VITE_DEVICE_BACKEND", "true")

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date("2026-10-18T17:00:00Z"))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})
afterAll(() => {
  vi.unstubAllEnvs()
})

it("opens what it names, and never one whose answer isn't here", async () => {
  const { phoneJobs } = await import("@/lib/jobs")
  // Of no digest this phone holds, so it is counted and not named.
  phoneJobs().keeping.merged(
    [
      {
        id: "mail-a",
        at: "2026-10-17T15:00:00Z",
        type: "suggested",
        company: "Alder Freight",
        title: "Backend Engineer",
        location: "Not stated",
        pay: null,
        board: "other",
        on: "2026-10-17",
        source: "mail",
      },
    ],
    false,
    0
  )
  const { Route } = await import("@/routes/_dashboard/_apk/jobs/scout")
  const Scout = routeComponent(Route)
  const opened = (search: { suggested?: string; paste?: string }): void => {
    cleanup()
    vi.spyOn(Route, "useSearch").mockReturnValue(search)
    render(<Scout />)
  }
  opened({ suggested: "unread" })
  expect(screen.getByRole("heading").textContent).toBe("Couldn’t be read")
  for (const suggested of ["unknown", "had", "what", undefined]) {
    opened(suggested === undefined ? {} : { suggested })
    expect(
      screen.getByRole("heading", { name: "Found one yourself?" })
    ).toBeTruthy()
    expect(screen.getByText("Not known on this phone")).toBeTruthy()
    expect(screen.queryByText(/Alder Freight/)).toBeNull()
  }
  // Nor in the form for its posting, until its answer is here.
  opened({ paste: "mail-a" })
  expect(screen.queryByDisplayValue(/Alder Freight/)).toBeNull()
  const { digest } = await import("@/lib/jobs/__tests__/fixture")
  phoneJobs().keeping.fetched([digest("2026-10-17")])
  opened({ paste: "mail-a" })
  expect(
    screen.getByDisplayValue("Backend Engineer · Alder Freight")
  ).toBeTruthy()
  expect(screen.queryByDisplayValue("Not stated")).toBeNull()
})
