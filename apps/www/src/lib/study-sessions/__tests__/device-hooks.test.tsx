import { sessionRecord } from "@/test-support/session-record"
/**
 * @vitest-environment jsdom
 *
 * The study screens' hooks (HS3, TWP1) over a link whose pairing is read
 * after the sessions are: a session this phone let go stays gone, however
 * the two land, and home is asked as a read of the screen's own (AW1).
 */
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import type { Pairing } from "@/lib/home-link"
import type { SessionRecord } from "@/lib/tenant"

type Link = {
  state: Pairing
  readonly listeners: Set<() => void>
  sessions: ReadonlyArray<SessionRecord>
  options: Array<unknown>
  own: ReadonlyArray<SessionRecord> | undefined
}
const link = vi.hoisted((): Link => ({
  state: { kind: "reading" },
  listeners: new Set(),
  sessions: [],
  options: [],
  own: undefined,
}))

vi.mock("@/lib/home-link/index", async () => {
  const { useSyncExternalStore } = await import("react")
  const subscribe = (listener: () => void): (() => void) => {
    link.listeners.add(listener)
    return (): void => {
      link.listeners.delete(listener)
    }
  }
  return {
    pairing: (state: Pairing = link.state): Pairing => state,
    usePairing: (): Pairing =>
      useSyncExternalStore(subscribe, () => link.state),
    homeLink: (): unknown => ({
      subscribe,
      keep: async (
        run: (send: () => Promise<unknown>) => Promise<unknown>,
        options: unknown
      ): Promise<unknown> => {
        link.options.push(options)
        return {
          kind: "done",
          value: await run(() =>
            Promise.resolve({
              status: 200,
              body: JSON.stringify(link.sessions),
            })
          ),
        }
      },
    }),
  }
})
vi.mock("@/lib/tenant/queries", () => ({
  sessionsRepository: {
    list: (): Promise<Array<never>> => Promise.resolve([]),
  },
}))

vi.mock("@/lib/tenant", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSessions: (): unknown => ({ data: link.own }),
}))

const finished = (name: string, createdAt: string): SessionRecord =>
  sessionRecord({ id: `home-${name}`, name, status: "completed", createdAt })

beforeEach(() => {
  // The page keeps one copy as it loads: each test starts a page.
  vi.resetModules()
  localStorage.clear()
  link.state = { kind: "reading" }
  link.options = []
  link.own = undefined
})
afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

it("asks home as a session's own page opens, and lets one deleted there go from it", async () => {
  vi.stubEnv("VITE_DEVICE_BACKEND", "true")
  link.state = { kind: "paired", id: "p2" }
  link.sessions = [finished("other", "2026-12-23T10:00:00.000Z")]
  const { useHomeStudySession } = await import("@/lib/study-sessions")
  const { result } = renderHook(() => useHomeStudySession("home-other"))
  await waitFor(() => expect(result.current?.name).toBe("other"))
  link.sessions = []
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"))
  })
  await waitFor(() => expect(result.current).toBeNull())
})

it("opens nothing at the address of a session let go here, whose id home has too (C2875)", async () => {
  vi.stubEnv("VITE_DEVICE_BACKEND", "true")
  link.state = { kind: "paired", id: "p2" }
  const gone = finished("gone", "2026-12-23T09:00:00.000Z")
  link.sessions = [gone, finished("other", "2026-12-23T10:00:00.000Z")]
  const { rememberSent, readSent, sessionsHeld } =
    await import("@/lib/home-link/sent")
  rememberSent(localStorage, readSent(localStorage, "p2"), {
    sessions: sessionsHeld([gone]),
  })
  const { useHomeStudySession } = await import("@/lib/study-sessions")
  const { result } = renderHook(() => [
    useHomeStudySession("home-gone"),
    useHomeStudySession("home-other"),
  ])
  await waitFor(() => expect(result.current[1]?.name).toBe("other"))
  expect(result.current[0]).toBeNull()
})

it("opens home's other finish at its own address while this phone's row is here", async () => {
  vi.stubEnv("VITE_DEVICE_BACKEND", "true")
  link.state = { kind: "paired", id: "p2" }
  const mine = finished("mine", "2026-12-23T09:00:00.000Z")
  link.own = [mine]
  link.sessions = [
    { ...mine, id: "home-copy", completedAt: "2026-12-23T10:00:00.000Z" },
  ]
  const { RECEIPT_KEY } = await import("@/lib/tenant/copy-receipt")
  localStorage.setItem(
    RECEIPT_KEY,
    JSON.stringify({ [mine.id]: [{ remoteId: "home-copy", complete: true }] })
  )
  const { useHomeStudySession } = await import("@/lib/study-sessions")
  const { result } = renderHook(() => useHomeStudySession("home-copy"))
  await waitFor(() => expect(result.current?.name).toBe("mine"))
})

const OWN: ReadonlyArray<SessionRecord> = []

it("keeps a session let go here gone when the pairing is read after the list, and shows the rest", async () => {
  const gone = finished("gone", "2026-12-23T09:00:00.000Z")
  const other = finished("other", "2026-12-23T10:00:00.000Z")
  link.sessions = [gone, other]
  localStorage.setItem(
    "some-ui:study-sessions-home-copy",
    JSON.stringify({
      held: link.sessions,
      over: {},
      through: null,
      pairing: "p1",
    })
  )
  const { rememberHeld } = await import("@/lib/home-link/sent")
  rememberHeld(localStorage, { kind: "paired", id: "p1" }, [gone])
  const { useHomeRead, useWithHome } =
    await import("@/lib/study-sessions/device-hooks")
  const { result } = renderHook(() => {
    useHomeRead()
    return useWithHome(OWN).sessions.map((s) => s.name)
  })
  expect(result.current).toEqual([])
  await act(async () => {
    link.state = { kind: "paired", id: "p1" }
    for (const listener of [...link.listeners]) listener()
    await Promise.resolve()
  })
  await waitFor(() => expect(link.options).toHaveLength(1))
  expect(result.current).toEqual(["other"])
  expect(link.options).toEqual([{ onItsOwn: true }])
})
