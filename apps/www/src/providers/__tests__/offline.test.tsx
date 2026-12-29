/**
 * @vitest-environment jsdom
 *
 * OFW1 (`../tanstack-query`): the phone's network lost while the app is open,
 * over the app's own query client, the tenant hooks and the phone's own
 * database. What the phone keeps itself is stored and read all the same.
 */
import type { JSX, ReactNode } from "react"
import { openNodeSqlite } from "@/test-support/node-sqlite-driver"
import { resetViewport, setViewport } from "@/test-support/viewport"
import type { SceneConfig } from "@some-ui/types"
import { onlineManager } from "@tanstack/react-query"
import {
  act,
  cleanup,
  render,
  renderHook,
  waitFor,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { openDeviceBackend } from "@/lib/device-backend/backend"
import { createDeviceFetch } from "@/lib/device-backend/interceptor"
import type { SqlDriver } from "@/lib/device-backend/sql"
import type * as TenantModule from "@/lib/tenant"
import type { SessionRecord } from "@/lib/tenant"
import { createHttpSessionsRepository } from "@/lib/tenant/http-sessions-repository"
import { DEFAULT_PROFILE } from "@/lib/tenant/profile-repository"
import type { SessionsStore } from "@/lib/tenant/sessions-repository"
import { DEFAULT_SETTINGS } from "@/lib/tenant/settings-repository"

const BASE = "https://phone.example/api/v1"
type Phone = {
  store: SessionsStore | null
  /** Each write the store was asked for, in order. */
  asked: Array<string>
}
const phone = vi.hoisted((): Phone => ({ store: null, asked: [] }))

vi.mock("@/lib/tenant/sessions-backend", () => ({
  // The phone's own, read as each call is made: the app opens it anew.
  createSessionsBackend: (): SessionsStore => {
    const store = (): SessionsStore => {
      if (phone.store === null) throw new Error("the app isn't open")
      return phone.store
    }
    return {
      list: () => store().list(),
      get: (id) => store().get(id),
      create: (input): Promise<SessionRecord> => {
        phone.asked.push("create")
        return store().create(input)
      },
      update: (id, patch): Promise<SessionRecord> => {
        phone.asked.push("update")
        return store().update(id, patch)
      },
      remove: (id): Promise<void> => {
        phone.asked.push("remove")
        return store().remove(id)
      },
      removeMany: (ids) => store().removeMany(ids),
      updateStatusMany: (ids, status) => store().updateStatusMany(ids, status),
      duplicate: (id): Promise<SessionRecord> => {
        phone.asked.push("duplicate")
        return store().duplicate(id)
      },
    }
  },
}))
/** Home, which gives no answer; how often it was asked for a session. */
const home = vi.hoisted(() => ({ asked: 0 }))
vi.mock("@/lib/home-link/sessions-read", () => ({
  askStudySessions: (): Promise<unknown> =>
    Promise.resolve({ kind: "unreachable" }),
  askStudySession: (): Promise<unknown> => {
    home.asked += 1
    return Promise.resolve({ kind: "unreachable" })
  },
}))
// None has left the phone (`lib/study-sessions/leave`).
vi.mock("@/lib/study-sessions/left", () => ({
  sessionsLeft: {
    every: (): Promise<[]> => Promise.resolve([]),
    has: (): Promise<boolean> => Promise.resolve(false),
    heard: (): Promise<void> => Promise.resolve(),
  },
}))
// The player's own screens, which this isn't about.
const none = (): null => null
vi.mock("@/components/player/completion-summary", () => ({
  CompletionSummary: none,
}))
vi.mock("@/components/player/session-viewport", () => ({
  SessionViewport: none,
}))
vi.mock("@/components/player/session-chrome", () => ({ SessionChrome: none }))
vi.mock("@/components/player/now-next-strip", () => ({ NowNextStrip: none }))
vi.mock("@/components/player/transport-controls", () => ({
  TransportControls: none,
}))
vi.mock("@/components/audio/session-audio-notice", () => ({
  SessionAudioNotice: none,
}))

/** The app opened over `db`: its store reads what is written there. */
async function open(db: SqlDriver): Promise<SessionsStore> {
  const backend = await openDeviceBackend(db, () =>
    Date.parse("2026-12-26T18:00:00Z")
  )
  const deviceFetch = createDeviceFetch(
    new URL(BASE),
    () => Promise.resolve(backend),
    () => Promise.reject(new TypeError("Failed to fetch"))
  )
  const store = createHttpSessionsRepository((route, init) =>
    deviceFetch(`${BASE}${route}`, init)
  )
  phone.store = store
  return store
}

const SCENES: Array<SceneConfig> = [
  { scene_name: "rounds", duration: 60_000, start_time: 0, ui: [] },
]
const PLAN = {
  name: "Evening reading",
  activities: [],
  scenes: SCENES,
  layoutMode: "basic" as const,
}

let db: SqlDriver
let session: SessionRecord
beforeEach(async () => {
  // The client is made as its module loads: each test starts the app.
  vi.resetModules()
  vi.stubEnv("VITE_DEVICE_BACKEND", "true")
  localStorage.clear()
  setViewport(false)
  // Told directly: it hears the page's events only while a client is mounted.
  onlineManager.setOnline(true)
  db = openNodeSqlite()
  session = await (await open(db)).create(PLAN)
  phone.asked = []
  home.asked = 0
})
afterEach(() => {
  cleanup()
  resetViewport()
  vi.unstubAllEnvs()
})

/** The app's client, and what wraps a screen in it. */
async function app(): Promise<{
  readonly tenant: typeof TenantModule
  readonly wrapper: (props: { children: ReactNode }) => JSX.Element
  /** The app closed: what it held in memory is gone. */
  readonly close: () => void
}> {
  const { QueryProvider, queryClient } =
    await import("@/providers/tanstack-query")
  // As the app has it once it asked its own database who is learning.
  const { authority } = await import("@/lib/authority")
  authority.dispatch({ type: "session-learned", session: "signed-in" })
  return {
    tenant: await import("@/lib/tenant"),
    wrapper: ({ children }) => <QueryProvider>{children}</QueryProvider>,
    close: (): void => {
      cleanup()
      queryClient.getMutationCache().clear()
      queryClient.clear()
    },
  }
}

/** As the WebView tells the page, with the app open, that the network is gone. */
const goOffline = (): void => {
  window.dispatchEvent(new Event("offline"))
  expect(onlineManager.isOnline()).toBe(false)
}

const settle = (): Promise<void> =>
  act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 20)
    })
  })

describe("OFW1: offline, the phone keeps and reads its own", () => {
  it("stores a session finished in the player, with the app closed before the network is back", async () => {
    const { wrapper: Wrapper, close } = await app()
    const { OrchestratorWrapper } = await import("@/providers/orchestrator")
    const { useOrchestratorStore } = await import("@/lib/orchestrator")
    const { LivePlayer } = await import("@/components/player/live-player")
    const started = await phone.store?.update(session.id, { status: "active" })
    if (started === undefined) throw new Error("no store")
    const screen = (player: ReactNode): JSX.Element => (
      <Wrapper>
        <OrchestratorWrapper>{player}</OrchestratorWrapper>
      </Wrapper>
    )
    const { rerender } = render(screen(null))
    rerender(screen(<LivePlayer session={started} />))
    await settle()
    goOffline()
    await act(async () => {
      const o = useOrchestratorStore.getState()
      await o.start()
      await o.seek(7_000)
      await o.stop()
    })
    await settle()
    close()
    // Opened again over the same database, still offline.
    expect(await (await open(db)).get(session.id)).toMatchObject({
      status: "completed",
      finalElapsedMs: 7_000,
    })
  })

  type Write = {
    /** The hook, drawn, and its write. */
    readonly use: (tenant: typeof TenantModule) => {
      readonly isPaused: boolean
      readonly start: () => void
    }
    /** Whether the phone's store has it. */
    readonly stored: () => Promise<boolean>
  }
  const count = async (): Promise<number | undefined> =>
    (await phone.store?.list())?.length
  const now = async (): Promise<SessionRecord | null | undefined> =>
    phone.store?.get(session.id)
  /** Each write, by its hook. */
  const WRITES: Record<string, Write> = {
    useCreateSession: {
      use: (tenant) => {
        const { isPaused, mutate } = tenant.useCreateSession()
        return { isPaused, start: () => mutate(PLAN) }
      },
      stored: async () => (await count()) === 2,
    },
    useDuplicateSession: {
      use: (tenant) => {
        const { isPaused, mutate } = tenant.useDuplicateSession()
        return { isPaused, start: () => mutate(session.id) }
      },
      stored: async () => (await count()) === 2,
    },
    useUpdateSession: {
      use: (tenant) => {
        const { isPaused, mutate } = tenant.useUpdateSession()
        return {
          isPaused,
          start: () => mutate({ id: session.id, patch: { name: "Renamed" } }),
        }
      },
      stored: async () => (await now())?.name === "Renamed",
    },
    useUpdateStatusManySessions: {
      use: (tenant) => {
        const { isPaused, mutate } = tenant.useUpdateStatusManySessions()
        return {
          isPaused,
          start: () => mutate({ ids: [session.id], status: "scheduled" }),
        }
      },
      stored: async () => (await now())?.status === "scheduled",
    },
    useDeleteSession: {
      use: (tenant) => {
        const { isPaused, mutate } = tenant.useDeleteSession()
        return { isPaused, start: () => mutate(session.id) }
      },
      stored: async () => (await count()) === 0,
    },
    useDeleteManySessions: {
      use: (tenant) => {
        const { isPaused, mutate } = tenant.useDeleteManySessions()
        return { isPaused, start: () => mutate([session.id]) }
      },
      stored: async () => (await count()) === 0,
    },
    useUpdateProfile: {
      use: (tenant) => {
        const { isPaused, mutate } = tenant.useUpdateProfile()
        return {
          isPaused,
          start: () => mutate({ ...DEFAULT_PROFILE, displayName: "Offline" }),
        }
      },
      stored: async () => {
        const { profileRepository } = await import("@/lib/tenant/queries")
        return (await profileRepository.get()).displayName === "Offline"
      },
    },
    useUpdateSettings: {
      use: (tenant) => {
        const { isPaused, mutate } = tenant.useUpdateSettings()
        return {
          isPaused,
          start: () =>
            mutate({ ...DEFAULT_SETTINGS, deviceVoiceId: "ko-local" }),
        }
      },
      stored: async () => {
        const { settingsRepository } = await import("@/lib/tenant/queries")
        return (await settingsRepository.get()).deviceVoiceId === "ko-local"
      },
    },
  }

  it("has every write the tenant hooks make in its list", async () => {
    const { tenant } = await app()
    expect(
      Object.keys(tenant)
        .filter((name) => /^use(Create|Update|Delete|Duplicate)/.test(name))
        .sort()
    ).toEqual(Object.keys(WRITES).sort())
  })

  describe.each([
    ["lost while the app is open", false],
    ["there all along", true],
  ])("no network, %s", (_, isFromTheStart) => {
    it.each(Object.keys(WRITES))("makes %s at once", async (name) => {
      const { tenant, wrapper } = await app()
      const { use, stored } = WRITES[name]
      if (isFromTheStart) onlineManager.setOnline(false)
      const { result } = renderHook(() => use(tenant), { wrapper })
      if (!isFromTheStart) goOffline()
      act(() => result.current.start())
      await settle()
      expect(result.current.isPaused).toBe(false)
      expect(await stored()).toBe(true)
    })
  })

  it("makes several asked at once each once, in the order asked, and none again as the network comes back", async () => {
    const { tenant, wrapper } = await app()
    const { result } = renderHook(
      () => ({
        create: tenant.useCreateSession(),
        update: tenant.useUpdateSession(),
        remove: tenant.useDeleteSession(),
      }),
      { wrapper }
    )
    goOffline()
    act(() => {
      result.current.create.mutate({ ...PLAN, name: "Made offline" })
      result.current.update.mutate({
        id: session.id,
        patch: { name: "Renamed" },
      })
      result.current.remove.mutate(session.id)
    })
    await settle()
    // The change found its session, which went only after.
    const { create, update, remove } = result.current
    expect([create.status, update.status, remove.status]).toEqual([
      "success",
      "success",
      "success",
    ])
    expect(update.data?.name).toBe("Renamed")
    const names = async (): Promise<unknown> =>
      (await phone.store?.list())?.map(({ name }) => name)
    expect(await names()).toEqual(["Made offline"])
    const once = ["create", "update", "remove"]
    expect(phone.asked).toEqual(once)
    act(() => {
      window.dispatchEvent(new Event("online"))
    })
    expect(onlineManager.isOnline()).toBe(true)
    await settle()
    expect(phone.asked).toEqual(once)
  })

  it("copies a session to study again at once", async () => {
    const { wrapper } = await app()
    const { useStudyAgain } = await import("@/lib/study-sessions")
    const { result } = renderHook(useStudyAgain, { wrapper })
    goOffline()
    act(() => result.current.mutate(session))
    await settle()
    expect(phone.asked).toEqual(["duplicate"])
    expect(await phone.store?.list()).toHaveLength(2)
  })

  it("copies one home has, which the phone keeps whole, at once", async () => {
    const { wrapper } = await app()
    const { useStudyAgain } = await import("@/lib/study-sessions")
    const { fromHomeAs } = await import("@/lib/study-sessions/at-home")
    const { result } = renderHook(useStudyAgain, { wrapper })
    goOffline()
    act(() =>
      result.current.mutate(
        fromHomeAs({ ...session }, { homeId: "home-1", isLine: false })
      )
    )
    await settle()
    expect(phone.asked).toEqual(["create"])
    expect(home.asked).toBe(0)
    expect(await phone.store?.list()).toHaveLength(2)
  })

  it("fails at once to copy an older session, which home alone has whole, and makes none later either", async () => {
    const { wrapper } = await app()
    const { useStudyAgain } = await import("@/lib/study-sessions")
    const { fromHomeAs } = await import("@/lib/study-sessions/at-home")
    const { OLDER } = await import("@/lib/study-sessions/words")
    const { mapFileHostError } = await import("@/lib/intent/errors")
    const older = fromHomeAs(
      { ...session, scenes: [] },
      { homeId: "home-1", isLine: true }
    )
    const { result } = renderHook(useStudyAgain, { wrapper })
    goOffline()
    act(() => result.current.mutate(older))
    await settle()
    expect(result.current.status).toBe("error")
    expect(mapFileHostError(result.current.error)).toMatchObject({
      summary: OLDER.notCopied(session.name),
      retryable: true,
    })
    expect(home.asked).toBe(1)
    act(() => {
      window.dispatchEvent(new Event("online"))
    })
    expect(onlineManager.isOnline()).toBe(true)
    await settle()
    expect(home.asked).toBe(1)
    expect(phone.asked).toEqual([])
  })

  it("reads its sessions, one of them, its profile and its settings", async () => {
    const { tenant, wrapper } = await app()
    onlineManager.setOnline(false)
    const { result } = renderHook(
      () => [
        tenant.useSessions(),
        tenant.useSession(session.id),
        tenant.useProfile(),
        tenant.useSettings(),
      ],
      { wrapper }
    )
    await waitFor(() =>
      expect(result.current.map(({ status }) => status)).toEqual([
        "success",
        "success",
        "success",
        "success",
      ])
    )
  })

  it("leaves a read of home waiting for the network, neither failed nor asked again and again", async () => {
    const { wrapper } = await app()
    const { useQuery } = await import("@tanstack/react-query")
    const { rendersQuery } = await import("@/lib/renders")
    let asked = 0
    onlineManager.setOnline(false)
    const { result } = renderHook(
      () =>
        useQuery({
          ...rendersQuery,
          queryFn: () => {
            asked += 1
            return Promise.reject(new Error("away"))
          },
        }),
      { wrapper }
    )
    await settle()
    expect(asked).toBe(0)
    expect(result.current).toMatchObject({
      status: "pending",
      fetchStatus: "paused",
    })
  })

  it("is the Android app's alone: the web's writes are requests, which wait", async () => {
    vi.stubEnv("VITE_DEVICE_BACKEND", "")
    const { queryClient } = await import("@/providers/tanstack-query")
    const { queries, mutations } = queryClient.getDefaultOptions()
    expect([queries?.networkMode, mutations?.networkMode]).toEqual([
      "online",
      "online",
    ])
  })
})
