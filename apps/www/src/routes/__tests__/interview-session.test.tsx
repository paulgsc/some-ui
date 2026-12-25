/**
 * @vitest-environment jsdom
 *
 * The interview's layout plays the session its address names (`?session=`,
 * a real step's, #3844), and none in its place when this phone doesn't hold
 * it (OPN1).
 */
import type { JSX } from "react"
import { MemoryRouted } from "@/test-support/memory-routed"
import { routeComponent } from "@/test-support/router-stubs"
import { createRootRoute, createRoute } from "@tanstack/react-router"
import { cleanup, render, screen } from "@testing-library/react"
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"

import { STEP, WEEK_2 } from "@/lib/interview-week/__tests__/fixture"
import { heldWeeks } from "@/lib/interview-week/store"
import { INTERVIEW_WORDS as WORDS } from "@/lib/interview-week/words"
import { To } from "@/components/jobs/interview/to"

vi.mock("@/lib/build-profile", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  hasAudience: (audience: string): boolean => audience === "apk",
}))

vi.stubEnv("VITE_DEVICE_BACKEND", "true")
const { Route } = await import("@/routes/_dashboard/_apk/jobs/interview")
const InterviewLayout = routeComponent(Route)

/** The week before, closed, with the same questions and cards by id. */
const CLOSED = {
  ...WEEK_2,
  id: "2026-w46",
  opens: "2026-11-09T00:00:00-08:00",
  due: "2026-11-15T23:59:00-08:00",
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(Date.parse(WEEK_2.opens) + 1)
  heldWeeks(localStorage).hold({
    weeks: [CLOSED, WEEK_2, STEP].map((week) => ({
      week,
      sha256: "a".repeat(64),
    })),
    unread: [],
  })
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

afterAll(() => {
  vi.unstubAllEnvs()
})

const Layout = (): JSX.Element => (
  <>
    <InterviewLayout />
    <p>Drawn</p>
  </>
)

/** A page of the week, with a link to another. */
const Page = (): JSX.Element => (
  <To to={{ page: "questions" }}>Its questions</To>
)

/** The page the layout opens at `session`. */
const opened = async (session?: string): Promise<void> => {
  vi.spyOn(Route, "useSearch").mockReturnValue(
    session === undefined ? {} : { session }
  )
  render(
    <MemoryRouted
      initialTree={() => {
        const root = createRootRoute()
        const layout = createRoute({
          getParentRoute: () => root,
          path: "/jobs/interview",
          component: Layout,
        })
        const page = createRoute({
          getParentRoute: () => layout,
          path: "/",
          component: Page,
        })
        return root.addChildren([layout.addChildren([page])])
      }}
      initialPath="/jobs/interview"
    />
  )
  await screen.findByText("Drawn")
}

describe("the interview's layout (OPN1)", () => {
  it("plays the session asked for, and the week when none is", async () => {
    // A page's links name the session that plays: a step's id, none for the week.
    const questions = (): string | null =>
      screen.getByRole("link", { name: "Its questions" }).getAttribute("href")
    await opened(STEP.id)
    expect(questions()).toBe(`/jobs/interview/questions?session=${STEP.id}`)
    cleanup()
    await opened()
    expect(questions()).toBe("/jobs/interview/questions")
  })

  it("keeps every link in the week a link named, though it has closed (C2833)", async () => {
    await opened(CLOSED.id)
    expect(
      screen.getByRole("link", { name: "Its questions" }).getAttribute("href")
    ).toBe(`/jobs/interview/questions?session=${CLOSED.id}`)
  })

  it("plays none in the place of one this phone doesn't have, and offers those it has", async () => {
    await opened("step-gone")
    expect(screen.getByText(WORDS.notFound)).toBeTruthy()
    expect(screen.getByText(WORDS.wayIn.other(WEEK_2))).toBeTruthy()
    expect(screen.getByText(WORDS.wayIn.other(STEP))).toBeTruthy()
  })

  it("says so too on a phone with no interview at all, and only of one asked for", async () => {
    heldWeeks(localStorage).hold({ weeks: [], unread: [] })
    await opened("step-gone")
    expect(screen.getByText(WORDS.notFound)).toBeTruthy()
    expect(screen.queryByText(WORDS.none.title)).toBeNull()
    cleanup()
    await opened()
    expect(screen.getByText(WORDS.none.title)).toBeTruthy()
    expect(screen.queryByText(WORDS.notFound)).toBeNull()
  })
})
