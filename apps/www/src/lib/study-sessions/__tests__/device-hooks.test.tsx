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

import type { LeftSession } from "@/lib/device-backend/sessions-left"
import type { Pairing } from "@/lib/home-link"
import { FRESH_MS } from "@/lib/pull-refresh/policy"
import type { SessionAtHome } from "@/lib/study-sessions/device-hooks"
import type { SessionRecord } from "@/lib/tenant"

type Link = {
  state: Pairing
  readonly listeners: Set<() => void>
  sessions: ReadonlyArray<SessionRecord>
  options: Array<unknown>
  own: ReadonlyArray<SessionRecord> | undefined
  left: ReadonlyArray<LeftSession>
  isReadingOwn: boolean
  /** Home's answer to a read of one session, by its path. */
  one: (path: string) => Promise<unknown>
}
const link = vi.hoisted((): Link => ({
  state: { kind: "reading" },
  listeners: new Set(),
  sessions: [],
  options: [],
  own: undefined,
  left: [],
  isReadingOwn: false,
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
      load: () => Promise.resolve(),
      getSnapshot: () => ({ link: link.state }),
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
// None has left this phone on its own.
vi.mock("@/lib/study-sessions/left", () => ({
  sessionsLeft: {
    every: (): Promise<ReadonlyArray<LeftSession>> =>
      Promise.resolve(link.left),
    heard: (): Promise<void> => Promise.resolve(),
    letGo: (id: string): Promise<boolean> => {
      link.left = link.left.map((one) =>
        one.id === id ? { ...one, letGo: true } : one
      )
      return Promise.resolve(true)
    },
  },
}))
vi.mock("@/lib/tenant/queries", () => ({
  sessionsKey: ["tenant", "sessions"],
  sessionsRepository: {
    list: (): Promise<Array<never>> => Promise.resolve([]),
    get: (): Promise<null> => Promise.resolve(null),
  },
}))

vi.mock("@/lib/tenant", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSessions: (): unknown => ({
    data: link.own,
    isPending: link.isReadingOwn,
  }),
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
  link.left = []
  link.isReadingOwn = false
})
/** The app comes back to the front a while after it last read home. */
const comeBack = (): void => {
  const now = Date.now() + FRESH_MS
  vi.spyOn(Date, "now").mockReturnValue(now)
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"))
  })
}
afterEach(() => {
  vi.restoreAllMocks()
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
  comeBack()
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
  const { result } = renderHook(
    () => {
      useHomeRead()
      return useWithHome(OWN).sessions.map((s) => s.name)
    },
    { wrapper }
  )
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

it("lets one that left go from the list as the app does it: found, noted, and gone at once (C2940)", async () => {
  vi.stubEnv("VITE_DEVICE_BACKEND", "true")
  link.state = { kind: "paired", id: "p1" }
  const mine = finished("mine", "2026-12-23T09:00:00.000Z")
  const other = finished("other", "2026-12-23T10:00:00.000Z")
  link.sessions = [mine, other]
  const { fillLetGo, sessionsLetGo } =
    await import("@/lib/study-sessions/let-go")
  // Nothing was let go before; one of this phone's own left it for home.
  fillLetGo(localStorage, [], null)
  link.left = [
    {
      id: mine.id,
      homeId: mine.id,
      createdAt: mine.createdAt,
      completedAt: mine.completedAt ?? null,
      updatedAt: mine.updatedAt,
      pairing: "p1",
      scope: null,
      listed: true,
      letGo: false,
    },
  ]
  const { useHomeRead, useWithHome } =
    await import("@/lib/study-sessions/device-hooks")
  const { result } = renderHook(
    () => {
      useHomeRead()
      return useWithHome(OWN)
    },
    { wrapper }
  )
  const names = (): ReadonlyArray<string> =>
    result.current.sessions.map((s) => s.name)
  await waitFor(() => expect(names()).toEqual(["other", "mine"]))
  expect([...result.current.left]).toEqual([mine.id])
  const { letSessionGo } = await import("@/lib/home-link/study-let-go")
  // Another phone's is none of this one's to let go.
  await expect(letSessionGo(other.id, "home")).resolves.toEqual({
    kind: "missing",
  })
  await act(async () => {
    await expect(letSessionGo(mine.id, "home")).resolves.toEqual({
      kind: "off-list",
    })
  })
  expect(sessionsLetGo(localStorage).made).toHaveLength(1)
  expect(names()).toEqual(["other"])
})

describe("one the list has no room for (C2940)", () => {
  const mine = {
    ...finished("mine", "2026-12-23T09:00:00.000Z"),
    completedAt: "2026-12-23T09:10:00.000Z",
  }
  let asked = 0
  const says = (status: number, session?: SessionRecord): void => {
    asked = 0
    link.one = (): Promise<unknown> => {
      asked += 1
      return Promise.resolve({ status, body: JSON.stringify(session) })
    }
  }
  /** Its page, over a copy that ran out of room, with `held` in it. */
  const opened = async (
    held: ReadonlyArray<SessionRecord> = []
  ): Promise<{ readonly current: SessionAtHome | null }> => {
    vi.stubEnv("VITE_DEVICE_BACKEND", "true")
    link.state = { kind: "paired", id: "p1" }
    link.own = []
    const { COPIES } = await import("@/lib/home-link/copy-keys")
    // Ones made later, that fill the copy by themselves.
    link.sessions = [
      ...held,
      ...Array.from({ length: 3 }, (_, i) =>
        sessionRecord({
          ...finished(`big${String(i)}`, `2026-12-24T0${String(i)}:00:00.000Z`),
          name: "x".repeat(COPIES.studySessions.bytes / 2.5),
        })
      ),
    ]
    const { useHomeStudySession } = await import("@/lib/study-sessions")
    return renderHook(() => useHomeStudySession(mine.id), { wrapper }).result
  }

  it("opens from home at its own address", async () => {
    says(200, mine)
    const page = await opened([mine])
    await waitFor(() => expect(nameOf(page.current)).toBe("mine"))
    // Played to its end, it is copied from its plan: the list hasn't it.
    const { atHomeAs } = await import("@/lib/study-sessions/at-home")
    expect(
      page.current?.kind === "whole" && atHomeAs(page.current.session)
    ).toEqual({ homeId: mine.id, isLine: false })
  })

  it("isn't said to be none while this phone's own are read, and is asked for where they can't be", async () => {
    link.isReadingOwn = true
    says(200, mine)
    const page = await opened([mine])
    link.own = undefined
    await waitFor(() => expect(page.current?.kind).toBe("asking"))
    expect(asked).toBe(0)
    link.isReadingOwn = false
    act(() => {
      // Drawn again, as the list's own read ending does.
      link.state = { kind: "paired", id: "p1" }
      for (const listener of [...link.listeners]) listener()
    })
    await waitFor(() => expect(nameOf(page.current)).toBe("mine"))
  })

  it("leaves its page where it was deleted on home, though the list has no room for others", async () => {
    // Made after those the list keeps: it isn't missing for want of room.
    const late = { ...mine, createdAt: "2026-12-25T09:00:00.000Z" }
    says(200, late)
    const page = await opened()
    await waitFor(() => expect(asked).toBe(1))
    await waitFor(() => expect(page.current).toBeNull())
  })

  it("says only that it may be on home where home can't be asked, and opens on a try", async () => {
    says(500)
    const page = await opened([mine])
    const under = (state: Pairing): void =>
      act(() => {
        link.state = state
        for (const listener of [...link.listeners]) listener()
      })
    await waitFor(() => expect(page.current?.kind).toBe("not-given"))
    // As the app starts, whose home to ask isn't known yet.
    under({ kind: "reading" })
    expect(page.current).toEqual({ kind: "asking" })
    under({ kind: "paired", id: "p1" })
    await waitFor(() =>
      expect(page.current).toMatchObject({ kind: "not-given", name: null })
    )
    says(200, mine)
    act(() => {
      if (page.current?.kind === "not-given") page.current.again?.()
    })
    await waitFor(() => expect(nameOf(page.current)).toBe("mine"))
  })

  it("is none where home has none, or has it unfinished, and where it was let go here", async () => {
    for (const answer of [
      (): void => says(404),
      (): void => says(200, { ...mine, status: "paused" }),
    ]) {
      cleanup()
      queryClient = createTestQueryClient()
      vi.resetModules()
      localStorage.clear()
      answer()
      const page = await opened()
      await waitFor(() => expect(asked).toBe(1))
      await waitFor(() => expect(page.current).toBeNull())
    }
    cleanup()
    queryClient = createTestQueryClient()
    vi.resetModules()
    localStorage.clear()
    const { noteLetGo } = await import("@/lib/study-sessions/let-go")
    noteLetGo(localStorage, [mine])
    says(200, mine)
    const page = await opened()
    await waitFor(() => expect(asked).toBe(1))
    await waitFor(() => expect(page.current).toBeNull())
    cleanup()
    queryClient = createTestQueryClient()
    vi.resetModules()
    // Marked so in the phone's database alone, the page's note of it lost.
    localStorage.clear()
    link.left = [
      {
        id: mine.id,
        homeId: mine.id,
        createdAt: mine.createdAt,
        completedAt: mine.completedAt,
        updatedAt: mine.updatedAt,
        pairing: "p1",
        scope: null,
        listed: true,
        letGo: true,
      },
    ]
    says(200, mine)
    const marked = await opened()
    await waitFor(() => expect(asked).toBe(1))
    await waitFor(() => expect(marked.current).toBeNull())
  })

  it("stays open as others arrive and its line falls out", async () => {
    vi.stubEnv("VITE_DEVICE_BACKEND", "true")
    link.state = { kind: "paired", id: "p1" }
    link.own = []
    link.sessions = [mine]
    const { useHomeStudySession } = await import("@/lib/study-sessions")
    const page = renderHook(() => useHomeStudySession(mine.id), {
      wrapper,
    }).result
    await waitFor(() => expect(nameOf(page.current)).toBe("mine"))
    says(500)
    const { COPIES } = await import("@/lib/home-link/copy-keys")
    link.sessions = [
      mine,
      ...["2026-12-24", "2026-12-25", "2026-12-26"].map((day) => ({
        ...finished(day, `${day}T09:00:00.000Z`),
        name: "x".repeat(COPIES.studySessions.bytes / 2.5),
      })),
    ]
    comeBack()
    const { homeSessionsCopy } = await import("@/lib/study-sessions/home")
    await waitFor(() => expect(homeSessionsCopy().past).toBe(true))
    expect(homeSessionsCopy().held.some((r) => r.id === mine.id)).toBe(false)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(nameOf(page.current)).toBe("mine")
  })
})

describe("one that left, which the phone's copy hasn't", () => {
  const mine = {
    ...finished("mine", "2026-12-23T09:00:00.000Z"),
    completedAt: "2026-12-23T09:10:00.000Z",
  }
  const opened = async (): Promise<{
    readonly current: SessionAtHome | null
  }> => {
    vi.stubEnv("VITE_DEVICE_BACKEND", "true")
    link.state = { kind: "paired", id: "p2" }
    link.sessions = []
    link.left = [
      {
        id: "session-mine",
        homeId: mine.id,
        createdAt: mine.createdAt,
        completedAt: mine.completedAt,
        updatedAt: "2026-12-23T09:11:00.000Z",
        pairing: "p2",
        scope: null,
        listed: true,
        letGo: false,
      },
    ]
    const { useHomeStudySession } = await import("@/lib/study-sessions")
    return renderHook(() => useHomeStudySession("session-mine"), { wrapper })
      .result
  }
  const gives = (status: number, session?: SessionRecord): void => {
    link.one = (): Promise<unknown> =>
      Promise.resolve({ status, body: JSON.stringify(session) })
  }

  it("never says it isn't found: it is asked for by itself, said to be on home, and opens once given", async () => {
    gives(500)
    const page = await opened()
    expect(page.current?.kind).toBe("asking")
    await waitFor(() =>
      expect(page.current).toMatchObject({ kind: "not-given", name: null })
    )
    gives(200, mine)
    act(() => {
      if (page.current?.kind === "not-given") page.current.again?.()
    })
    await waitFor(() => expect(nameOf(page.current)).toBe("mine"))
    expect(page.current).toMatchObject({
      session: { id: "session-mine", updatedAt: "2026-12-23T09:11:00.000Z" },
    })
  })

  it("isn't said not to be found while the phone's pairing is read, and has nothing to try once unpaired", async () => {
    const page = await opened()
    await waitFor(() => expect(page.current?.kind).not.toBe("asking"))
    const under = async (state: Pairing): Promise<void> => {
      await act(async () => {
        link.state = state
        for (const listener of [...link.listeners]) listener()
        await Promise.resolve()
      })
    }
    await under({ kind: "reading" })
    expect(page.current).toEqual({ kind: "asking" })
    await under({ kind: "unpaired" })
    expect(page.current).toEqual({
      kind: "not-given",
      name: null,
      isOnHome: true,
      again: null,
    })
  })

  it("opens no other finish home has under that id", async () => {
    gives(200, { ...mine, completedAt: "2026-12-23T10:00:00.000Z" })
    const page = await opened()
    await waitFor(() => expect(page.current?.kind).toBe("not-given"))
  })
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
    // Whole now, so Play again copies it as it is.
    const { atHomeAs } = await import("@/lib/study-sessions/at-home")
    expect(
      page.current?.kind === "whole" && atHomeAs(page.current.session)
    ).toEqual({ homeId: "home-s0", isLine: false })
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
      if (page.current?.kind === "not-given") page.current.again?.()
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
    comeBack()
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
