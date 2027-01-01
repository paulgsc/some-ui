/**
 * @vitest-environment jsdom
 *
 * VC4 (`@some-ui/voice-capture`, `lib/take-pattern.ts`), #4756: a study
 * reminder tapped over the app turns the page in the app. The page is never
 * hidden and never reloaded, which lost what was being recorded: the screen
 * it leaves ends and keeps it, as on any other way off it. Over the real tap,
 * the real router, and Clock's "Say your day" for the screen that records.
 */
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import type { JSX } from "react"
import { microphoneOwner } from "@some-ui/voice-capture"
import { simulatedMicrophone, SPEAKING } from "@some-ui/voice-capture/testing"
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  useSearch,
} from "@tanstack/react-router"
import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { minuteOf } from "@/lib/clock/time"
import { dayOf } from "@/lib/clock/types"

import { DaySaid } from "@/components/clock/day-said"

const at = vi.hoisted(
  (): { tapped: ((event: unknown) => void) | null; takes: unknown } => ({
    tapped: null,
    takes: null,
  })
)
vi.mock("virtual:build-profile", () => ({
  profile: "native-test",
  audiences: [],
  hasAudience: (): boolean => true,
}))
vi.mock("@capacitor/local-notifications", () => ({
  LocalNotifications: {
    addListener: (_name: string, listener: (event: unknown) => void): void => {
      at.tapped = listener
    },
  },
}))
vi.mock("@/lib/day-takes", async (actual) => ({
  ...(await actual<object>()),
  phoneDayTakes: (): unknown => at.takes,
}))

const { openTappedReminders } = await import("@/lib/study-nudge/taps")
const { patternPort } = await import("@/lib/takes-desk")
const { testDesk } = await import("@/lib/takes-desk/__tests__/desk")

const NOT_TODAY = { actionId: "not-today", notification: { extra: {} } }
const SESSION = {
  actionId: "tap",
  notification: { extra: { url: "/sessions/s1" } },
}

const Practice = (): JSX.Element => {
  const { say }: { say?: string } = useSearch({ strict: false })
  return <p>Practice, {say}</p>
}

/** The app at `path`, its router answering taps as main.tsx has it. */
async function app(path: string): Promise<{ show: () => void }> {
  const root = createRootRoute()
  const under = { getParentRoute: (): typeof root => root }
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ ...under, path: "/", component: () => <p>Start</p> }),
      createRoute({
        ...under,
        path: "/clock",
        component: () => (
          <DaySaid
            day={dayOf(minuteOf(new Date()))}
            onSaved={() => undefined}
          />
        ),
      }),
      createRoute({ ...under, path: "/practice", component: Practice }),
      createRoute({
        ...under,
        path: "/sessions/$sessionId",
        component: () => <p>The session</p>,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  openTappedReminders((href) => void router.navigate({ href }))
  await vi.waitFor(() => expect(at.tapped).not.toBeNull())
  return { show: () => void render(<RouterProvider router={router} />) }
}

const pass = (ms: number): Promise<unknown> =>
  act(() => vi.advanceTimersByTimeAsync(ms))

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2027, 0, 1, 10, 30) })
  localStorage.clear()
  at.tapped = null
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it("keeps what the screen it leaves was recording", async () => {
  const desk = testDesk(
    simulatedMicrophone({ now: Date.now, fallback: SPEAKING }),
    microphoneOwner(),
    { max: 40, maxMs: 180_000 }
  )
  at.takes = patternPort({ phone: () => desk.phone })
  const { show } = await app("/clock")
  show()
  await pass(50)
  act(() => desk.phone.pattern.tap("2027-01-01"))
  await pass(4_000)
  expect(desk.phone.pattern.getSnapshot().take.kind).toBe("recording")

  at.tapped?.(SESSION)
  await pass(1_000)
  expect(screen.getByText("The session")).toBeTruthy()
  expect(desk.listed().map(({ line }) => line)).toEqual(["2027-01-01"])
  expect(desk.phone.pattern.getSnapshot().take.kind).toBe("idle")
})

it.each([
  ["a session", SESSION, "The session"],
  ["Not today", NOT_TODAY, "Practice, not-today"],
] as const)(
  "opens what it names where the tap started the app, before anything is drawn: %s",
  async (_what, tapped, shown) => {
    const { show } = await app("/")
    at.tapped?.(tapped)
    show()
    await pass(50)
    expect(screen.getByText(shown)).toBeTruthy()
    expect(screen.queryByText("Start")).toBeNull()
  }
)

it("says it was a reminder before the page turns, so that page is reached by one", async () => {
  const order: Array<string> = []
  const entry = await import("@/lib/practice-entry")
  const mark = vi.spyOn(entry, "markReminder").mockImplementation((href) => {
    order.push(`a reminder of ${href}`)
  })
  openTappedReminders((href) => order.push(`to ${href}`))
  await vi.waitFor(() => expect(at.tapped).not.toBeNull())
  at.tapped?.(SESSION)
  mark.mockRestore()
  expect(order).toEqual(["a reminder of /sessions/s1", "to /sessions/s1"])
})

it("goes nowhere for one that names nothing", async () => {
  const { show } = await app("/")
  show()
  await pass(50)
  at.tapped?.({ actionId: "tap", notification: {} })
  await pass(50)
  expect(screen.getByText("Start")).toBeTruthy()
})

it("reloads the page from one place alone", () => {
  const src = join(process.cwd(), "src")
  const sources = readdirSync(src, { recursive: true, encoding: "utf8" })
    .map((path) => path.replaceAll("\\", "/"))
    .filter(
      (path) =>
        /\.tsx?$/.test(path) &&
        !/(^|\/)__tests__\/|\.test\.tsx?$|^test-support\//.test(path)
    )
  expect(sources.length).toBeGreaterThan(500)
  const reloads = sources.filter((path) =>
    /\blocation\.(?:assign|replace|reload)\(|\blocation(?:\.href)?\s=\s/.test(
      readFileSync(join(src, path), "utf8")
    )
  )
  expect(reloads).toEqual(["lib/auth/enter.ts"])
})
