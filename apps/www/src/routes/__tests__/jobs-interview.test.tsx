/**
 * @vitest-environment jsdom
 *
 * Interview's own page leads with what is booked (#4555, gates 7 and 8), over
 * the week's practice.
 */
import type * as ReactRouter from "@tanstack/react-router"
import { act, cleanup, render, screen } from "@testing-library/react"
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest"

import { routeComponent, withReadableLink } from "@/test-support/router-stubs"

vi.mock("@/lib/build-profile", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  hasAudience: (audience: string): boolean => audience === "apk",
}))
vi.mock("@tanstack/react-router", async (importOriginal) =>
  withReadableLink(await importOriginal<typeof ReactRouter>())
)
vi.mock("@/components/jobs/interview/week", () => ({
  InterviewPage: (): React.JSX.Element => <h2>The week</h2>,
}))
vi.mock("@/lib/jobs", async () => {
  const { createJobsRuntime } = await import("@/lib/jobs/runtime")
  const { ports } = await import("@/lib/jobs/__tests__/fixture")
  const runtime = createJobsRuntime(ports({ now: () => new Date() }))
  return { phoneJobs: (): typeof runtime => runtime }
})

vi.stubEnv("VITE_DEVICE_BACKEND", "true")

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date("2026-12-30T17:00:00Z"))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

afterAll(() => {
  vi.unstubAllEnvs()
})

const headings = (): ReadonlyArray<string | null> =>
  screen.getAllByRole("heading").map((h) => h.textContent)

it("shows my appointments first, and with none the week alone", async () => {
  const { Route } =
    await import("@/routes/_dashboard/_apk/jobs/interview/index")
  const Interview = routeComponent(Route)
  render(<Interview />)
  expect(headings()).toEqual(["The week"])
  cleanup()
  const { phoneJobs } = await import("@/lib/jobs")
  const { seedAppointments } = await import("@/test-support/jobs-asks")
  act(() => seedAppointments(phoneJobs()))
  render(<Interview />)
  expect(headings()).toEqual([
    "Your appointments",
    "Their day has passed",
    "The week",
  ])
})
