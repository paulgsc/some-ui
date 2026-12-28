/**
 * @vitest-environment jsdom
 *
 * The study screens' hooks (HS3, TWP1) over a link whose pairing is read
 * after the sessions are: a session this phone let go stays gone, however
 * the two land, and home is asked as a read of the screen's own (AW1).
 */
import type { JSX, ReactNode } from "react"
import {
  createTestQueryClient,
  withQueryClient,
} from "@/test-support/query-client"
import { sessionRecord } from "@/test-support/session-record"
import { onlineManager } from "@tanstack/react-query"
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { Pairing } from "@/lib/home-link"
import type { SessionAtHome } from "@/lib/study-sessions/device-hooks"
import type { SessionRecord } from "@/lib/tenant"

type Link = {
  state: Pairing
  readonly listeners: Set<() => void>
  sessions: ReadonlyArray<SessionRecord>
  options: Array<unknown>
  own: ReadonlyArray<SessionRecord> | undefined
  /** Home's answer to a read of one session, by its path. */
  one: (path: string) => Promise<unknown>
}
const link = vi.hoisted((): Link => ({
  state: { kind: "reading" },
  listeners: new Set(),
  sessions: [],
  options: [],
  own: undefined,
  one: () => Promise.reject(new Error("not asked for one")),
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
        run: (
          send: (method: string, path: string) => Promise<unknown>
        ) => Promise<unknown>,
        options: unknown
      ): Promise<unknown> => {
        link.options.push(options)
        return {
          kind: "done",
          value: await run((_method, path) =>
            path === "/sessions"
              ? Promise.resolve({
                  status: 200,
                  body: JSON.stringify(link.sessions),
                })
              : link.one(path)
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

let queryClient = createTestQueryClient()
const wrapper = ({ children }: { children: ReactNode }): JSX.Element =>
  withQueryClient(children, queryClient)
const nameOf = (at: SessionAtHome | null | undefined): string | undefined =>
  at?.kind === "whole" ? at.session.name : at?.kind

beforeEach(() => {
  // The page keeps one copy as it loads: each test starts a page.
  vi.resetModules()
  localStorage.clear()
  queryClient = createTestQueryClient()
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
  const { result } = renderHook(() => useHomeStudySession("home-other"), {
    wrapper,
  })
  await waitFor(() => expect(nameOf(result.current)).toBe("other"))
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
  const { result } = renderHook(
    () => [useHomeStudySession("home-gone"), useHomeStudySession("home-other")],
    { wrapper }
  )
  await waitFor(() => expect(nameOf(result.current[1])).toBe("other"))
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
  const { result } = renderHook(() => useHomeStudySession("home-copy"), {
    wrapper,
  })
  await waitFor(() => expect(nameOf(result.current)).toBe("mine"))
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

describe("an older session, kept as a line (C2940)", () => {
  const SCENES = [{ scene_name: "one", start_time: 0, duration: 5, ui: [] }]
  /** Twenty-one of home's, made a minute apart: the first is the older one. */
  const all = Array.from({ length: 21 }, (_, i): SessionRecord => ({
    ...finished(
      `s${String(i)}`,
      new Date(Date.UTC(2026, 11, 23, 9, i)).toISOString()
    ),
    scenes: SCENES,
  }))
  const answer = (value: unknown): Promise<unknown> =>
    Promise.resolve({ status: 200, body: JSON.stringify(value) })

  const opened = async (
    id: string
  ): Promise<{ readonly current: SessionAtHome | null }> => {
    vi.stubEnv("VITE_DEVICE_BACKEND", "true")
    link.state = { kind: "paired", id: "p2" }
    link.sessions = all
    const { useHomeStudySession } = await import("@/lib/study-sessions")
    return renderHook(() => useHomeStudySession(id), { wrapper }).result
  }

  it("opens from home, whole", async () => {
    const paths: Array<string> = []
    link.one = (path): Promise<unknown> => {
      paths.push(path)
      return answer(all[0])
    }
    const page = await opened("home-s0")
    await waitFor(() => expect(nameOf(page.current)).toBe("s0"))
    expect(page.current).toMatchObject({ session: { scenes: SCENES } })
    expect(paths).toEqual(["/sessions/home-s0"])
    // The newest twenty are here whole: nothing is asked for one.
    const newest = await opened("home-s1")
    await waitFor(() => expect(nameOf(newest.current)).toBe("s1"))
    expect(newest.current).toMatchObject({ session: { scenes: SCENES } })
    expect(paths).toHaveLength(1)
  })

  it("says so where home doesn't give it, and opens once asked again", async () => {
    link.one = (): Promise<unknown> =>
      Promise.resolve({ status: 500, body: "" })
    const page = await opened("home-s0")
    await waitFor(() => expect(page.current?.kind).toBe("not-given"))
    link.one = (): Promise<unknown> => answer(all[0])
    act(() => {
      if (page.current?.kind === "not-given") page.current.again()
    })
    await waitFor(() => expect(nameOf(page.current)).toBe("s0"))
  })

  it("is gone where home no longer has it, and not before it says so", async () => {
    let say: (answer: unknown) => void = () => undefined
    link.one = (): Promise<unknown> =>
      new Promise((resolve) => {
        say = resolve
      })
    const page = await opened("home-s0")
    await waitFor(() => expect(page.current?.kind).toBe("asking"))
    act(() => say({ status: 404, body: "" }))
    await waitFor(() => expect(page.current).toBeNull())
  })

  it("stays open once read, whatever home answers as the network comes back", async () => {
    link.one = (): Promise<unknown> => answer(all[0])
    const page = await opened("home-s0")
    await waitFor(() => expect(nameOf(page.current)).toBe("s0"))
    let asked = 0
    link.one = (): Promise<unknown> => {
      asked += 1
      return Promise.resolve({ status: 500, body: "" })
    }
    await act(async () => {
      onlineManager.setOnline(false)
      onlineManager.setOnline(true)
      // As a pull does, and lessons brought from home.
      await queryClient.invalidateQueries()
    })
    expect(asked).toBe(0)
    expect(nameOf(page.current)).toBe("s0")
  })

  it("says so with the phone offline, and asks again as it is back online", async () => {
    onlineManager.setOnline(false)
    try {
      link.one = (): Promise<unknown> => Promise.reject(new Error("offline"))
      const page = await opened("home-s0")
      await waitFor(() => expect(page.current?.kind).toBe("not-given"))
      link.one = (): Promise<unknown> => answer(all[0])
      act(() => onlineManager.setOnline(true))
      await waitFor(() => expect(nameOf(page.current)).toBe("s0"))
    } finally {
      onlineManager.setOnline(true)
    }
  })

  it("stays open, whole, when it becomes an older one meanwhile", async () => {
    let asked = 0
    link.one = (): Promise<unknown> => {
      asked += 1
      return Promise.resolve({ status: 500, body: "" })
    }
    const page = await opened("home-s1")
    await waitFor(() => expect(nameOf(page.current)).toBe("s1"))
    link.sessions = [...all, finished("new", "2026-12-23T11:00:00.000Z")]
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"))
    })
    const { homeSessionsCopy } = await import("@/lib/study-sessions/home")
    await waitFor(() =>
      expect(
        homeSessionsCopy().held.find((r) => r.id === "home-s1")
      ).not.toHaveProperty("scenes")
    )
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(asked).toBe(0)
    expect(nameOf(page.current)).toBe("s1")
    expect(page.current).toMatchObject({ session: { scenes: SCENES } })
  })
})
