/**
 * @vitest-environment jsdom
 *
 * The phone's sessions list (Practice's Study tab), a collection
 * (`components/sessions/phone-study-list`, `lib/study-list`): rows that open
 * on a tap, filtered by where each stands, reflections read here, "New"
 * always at the top, no selection of many, a copy under way said and not
 * made twice, and letting a session go, one at a time, through the
 * ConfirmSheet: deleted on a phone that is not paired, and on a paired one
 * kept on home first, staying here when home can't keep it
 * (`lib/home-link/study-let-go`, whose own test holds each end). Vitest
 * builds the `lan` profile, so the build profile is mocked to the phone's
 * here, with its device backend, and the link to home is a fake whose
 * pairing each test sets.
 */

import { keepingHome } from "@/test-support/keeping-home"
import { noAnswer } from "@/test-support/no-answer"
import { withQueryClient } from "@/test-support/query-client"
import { routeComponent } from "@/test-support/router-stubs"
import { sessionRecord } from "@/test-support/session-record"
import { signInForTests } from "@/test-support/sign-in"
import type { HomeCall } from "@some-ui/core-utils"
import { addFailureSink } from "@some-ui/intent-kit"
import type * as ReactRouterModule from "@tanstack/react-router"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { toast } from "sonner"
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"

import type * as BuildProfileModule from "@/lib/build-profile"
import type { HomeLink, HomeLinkState, Pairing } from "@/lib/home-link"
import { LET_GO } from "@/lib/home-link/words"
import { reflections } from "@/lib/session-reflection"
import type { StudySessions } from "@/lib/study-sessions"
import { OLDER } from "@/lib/study-sessions/words"
import type * as TenantModule from "@/lib/tenant"
import type { SessionRecord } from "@/lib/tenant"

const UNPAIRED: HomeLinkState = {
  link: { kind: "unpaired", note: null },
  activity: { kind: "idle" },
  drain: { kind: "idle" },
  firstWaits: false,
  pairFailure: null,
  homeBusyUntil: null,
  busyHomes: {},
  away: null,
  awayReleases: 0,
  blocked: null,
  parked: [],
}

const LINK = {
  kind: "paired",
  base: "https://home.example/api/v1",
  id: "pairing-1",
  notForgotten: false,
  since: null,
  name: null,
  standing: { kind: "unchecked" },
} as const

const PAIRED: HomeLinkState = {
  link: LINK,
  activity: { kind: "idle" },
  drain: { kind: "idle" },
  firstWaits: false,
  pairFailure: null,
  homeBusyUntil: null,
  busyHomes: {},
  away: null,
  awayReleases: 0,
  blocked: null,
  parked: [],
}

const rows = vi.hoisted((): { list: Array<SessionRecord> } => ({ list: [] }))

const home = vi.hoisted(
  (): {
    state: HomeLinkState | null
    send: HomeCall | null
    /** What home answers a read of every phone's sessions with. */
    sessions: ReadonlyArray<unknown>
  } => ({
    state: null,
    send: null,
    sessions: [],
  })
)

vi.mock("@/lib/home-link", async () => {
  const { hostOf } = await import("@/lib/home-link/address")
  const { pairingIn } = await import("@/lib/home-link/model")
  const current = (): HomeLinkState => {
    if (home.state === null) throw new Error("no pairing set")
    return home.state
  }
  return {
    hostOf,
    pairing: (): Pairing => pairingIn(current()),
    usePairing: (): Pairing => pairingIn(current()),
    useHomeLink: current,
    homeLink: (): Pick<
      HomeLink,
      "load" | "getSnapshot" | "send" | "subscribe" | "keep"
    > => ({
      load: (): Promise<void> => Promise.resolve(),
      getSnapshot: current,
      subscribe: () => (): void => undefined,
      keep: async (run) => ({
        kind: "done",
        value: await run(() =>
          Promise.resolve({ status: 200, body: JSON.stringify(home.sessions) })
        ),
      }),
      send: async <T,>(
        run: (send: HomeCall) => Promise<T>
      ): Promise<{ kind: "done"; value: T }> => {
        if (home.send === null) throw new Error("no send")
        return { kind: "done", value: await run(home.send) }
      },
    }),
  }
})

vi.mock(
  "@/lib/build-profile",
  async (importOriginal): Promise<typeof BuildProfileModule> => ({
    ...(await importOriginal<typeof BuildProfileModule>()),
    MOBILE_APP: true,
  })
)

vi.mock(
  "@tanstack/react-router",
  async (importOriginal): Promise<typeof ReactRouterModule> => {
    const { withPlainLink } = await import("@/test-support/router-stubs")
    return withPlainLink(await importOriginal<typeof ReactRouterModule>())
  }
)

// The list as a real query over `rows`, so a let-go's refresh shows the row
// leaving.
vi.mock(
  "@/lib/tenant",
  async (importOriginal): Promise<typeof TenantModule> => {
    const { useQuery } = await import("@tanstack/react-query")
    return {
      ...(await importOriginal<typeof TenantModule>()),
      useSessions: () =>
        useQuery({
          queryKey: ["tenant", "sessions"],
          queryFn: () => Promise.resolve([...rows.list]),
          initialData: () => [...rows.list],
        }),
    }
  }
)
// The phone's own database is the list: home holding it lets it go there.
vi.mock("@/lib/home-link/let-go", async () => ({
  deleteHere: await import("@/lib/tenant/queries").then(
    ({ sessionsRepository }) =>
      (id: string): Promise<void> =>
        sessionsRepository.remove(id)
  ),
  letGoUnchanged: (held: ReadonlyArray<{ id: string }>): Promise<number> => {
    rows.list = rows.list.filter((s) => !held.some((h) => h.id === s.id))
    return Promise.resolve(held.length)
  },
}))
// None has left this phone on its own.
vi.mock("@/lib/study-sessions/left", () => ({
  sessionsLeft: {
    every: (): Promise<Array<never>> => Promise.resolve([]),
    has: (): Promise<boolean> => Promise.resolve(false),
    heard: (): Promise<void> => Promise.resolve(),
  },
}))
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

// The Android app's build has its device backend; the route picks the row's
// "Let it go" by it when it loads.
vi.stubEnv("VITE_DEVICE_BACKEND", "true")
const { Route } = await import("@/routes/_dashboard/sessions/index")
const { PhoneStudyList } =
  await import("@/components/sessions/phone-study-list")
const SessionsRoute = routeComponent(Route)

let deletes: Array<string>
let deleteStatus = 200
/** What the address asks the list to show (`?show=`). */
let search: { show?: "written" } = {}

/** One of this phone's own that isn't listed just now. */
const GONE: StudySessions["missing"] = new Map([
  [
    "session-old",
    {
      id: "session-old",
      homeId: "session-old",
      createdAt: "2026-12-20T09:00:00.000Z",
      completedAt: "2026-12-20T09:10:00.000Z",
      updatedAt: "2026-12-20T09:10:00.000Z",
      pairing: "p1",
      scope: null,
      listed: true,
      letGo: false,
    },
  ],
])

const EVENING = sessionRecord({ id: "session-1", name: "Evening reading" })

beforeEach(() => {
  signInForTests()
  rows.list = [EVENING]
  deletes = []
  deleteStatus = 200
  search = {}
  vi.spyOn(Route, "useSearch").mockImplementation(() => search)
  home.state = UNPAIRED
  home.send = null
  home.sessions = []
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === "DELETE") deletes.push(String(input))
    // The client reads every answer as JSON (`requestJSON`); a read of the
    // session finds it on the phone.
    const body =
      init?.method === undefined || init.method === "GET"
        ? JSON.stringify(
            sessionRecord({ id: "session-1", name: "Evening reading" })
          )
        : "{}"
    const status = init?.method === "DELETE" ? deleteStatus : 200
    return Promise.resolve(new Response(body, { status }))
  })
})

afterAll(() => {
  vi.unstubAllEnvs()
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function openMenuAndLetGo(): HTMLElement {
  fireEvent.click(
    screen.getByRole("button", { name: "More for Evening reading" })
  )
  fireEvent.click(screen.getByRole("button", { name: "Let it go" }))
  return screen.getByRole("dialog", { name: "Let this session go?" })
}

describe("sessions list on the phone", () => {
  it("opens a row on a tap and keeps New at the top, with no multi-select", () => {
    render(withQueryClient(<SessionsRoute />))

    expect(screen.queryByRole("checkbox")).toBeNull()
    expect(screen.queryByRole("button", { name: "Select" })).toBeNull()
    // The router stub renders `to`, not `href` (test-support/router-stubs).
    expect(screen.getByText("New").closest("a")?.getAttribute("to")).toBe(
      "/sessions/new"
    )
    expect(
      screen.getByText("Evening reading").closest("a")?.getAttribute("to")
    ).toBe("/sessions/new")
  })

  it("filters by where a session stands, and opens one that isn't a draft in the player", () => {
    rows.list = [
      EVENING,
      sessionRecord({ id: "session-2", name: "Bites", status: "completed" }),
    ]
    render(withQueryClient(<SessionsRoute />))

    fireEvent.click(screen.getByRole("button", { name: /^Completed/ }))

    expect(screen.queryByText("Evening reading")).toBeNull()
    expect(screen.getByText("Bites").closest("a")?.getAttribute("to")).toBe(
      "/sessions/$sessionId"
    )
  })

  it("reads a session's reflections here, in a sheet, without leaving the list", () => {
    reflections.keep({
      id: "r-1",
      sessionId: "session-1",
      createdAt: new Date().toISOString(),
      atMs: null,
      body: { kind: "text", text: "Particles again." },
    })
    render(withQueryClient(<SessionsRoute />))
    expect(screen.queryByText('"Particles again."')).toBeNull()

    fireEvent.click(
      screen.getByRole("button", {
        name: "Read the reflections on Evening reading",
      })
    )
    const sheet = screen.getByRole("dialog", { name: "Reflections" })
    expect(within(sheet).getByText('"Particles again."')).toBeTruthy()

    fireEvent.keyDown(sheet, { key: "Escape" })
    expect(screen.queryByText('"Particles again."')).toBeNull()
  })

  it("offers Let it go on one of this phone's own that left it, never on another phone's, and says the oldest are on home (C2940)", () => {
    const [mine, theirs] = ["Mine", "Theirs"].map((name) =>
      sessionRecord({ id: name, name, status: "completed" })
    )
    render(
      withQueryClient(
        <PhoneStudyList
          sessions={[mine, theirs]}
          fromHome={new Set([mine, theirs].map(({ id }) => id))}
          left={new Set([mine.id])}
          missing={GONE}
          past={false}
        />
      )
    )
    expect(screen.getByText(OLDER.missing)).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "More for Mine" }))
    fireEvent.click(screen.getByRole("button", { name: "Let it go" }))
    // Home isn't asked, so nothing more is said of it.
    expect(screen.getByText(LET_GO.offList("Mine", "home"))).toBeTruthy()
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })
    fireEvent.click(screen.getByRole("button", { name: "More for Theirs" }))
    expect(screen.getByRole("button", { name: "Duplicate" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Let it go" })).toBeNull()
  })

  it("says the oldest are on home alone where the phone has no room to list them (C2940)", () => {
    const shown = {
      sessions: [],
      fromHome: new Set<string>(),
      left: new Set<string>(),
      missing: GONE,
      past: true,
    }
    render(withQueryClient(<PhoneStudyList {...shown} />))
    expect(screen.getByText(OLDER.past)).toBeTruthy()
    expect(screen.queryByText(OLDER.missing)).toBeNull()
  })

  it("reads the filter a link names from the address, and drops any other", () => {
    const validate = Route.options.validateSearch
    if (typeof validate !== "function") throw new Error("no validateSearch")
    expect(validate({ show: "written" })).toEqual({ show: "written" })
    expect(validate({ show: "drafts" })).toEqual({})
  })

  it("reads what was typed on another phone with its session, and apart where the session isn't here (HS5)", () => {
    const typed = (id: string, sessionId: string, day: string): unknown => ({
      id,
      sessionId,
      createdAt: `${day}T12:00:00.000Z`,
      atMs: null,
      body: { kind: "text", text: `Typed as ${id}` },
    })
    const nothing = (): void => undefined
    const watch = vi.fn(() => nothing)
    reflections.fromHome({
      answers: () => [],
      heldAnswers: () => (): boolean => false,
      held: () => [
        typed("theirs", "session-1", "2026-12-20"),
        typed("older", "session-elsewhere", "2026-12-18"),
        typed("newer", "session-elsewhere", "2026-12-19"),
      ],
      subscribe: () => nothing,
      watch,
      sweep: () => true,
      mayHoldAnswers: () => false,
    })
    render(withQueryClient(<SessionsRoute />))
    // Asked once for the screen, however many rows it has.
    expect(watch).toHaveBeenCalledTimes(1)
    fireEvent.click(
      screen.getByRole("button", {
        name: "Read the reflections on Evening reading",
      })
    )
    const here = screen.getByRole("dialog", { name: "Reflections" })
    expect(within(here).getByText('"Typed as theirs"')).toBeTruthy()
    fireEvent.click(within(here).getByRole("button", { name: "Close" }))

    fireEvent.click(
      screen.getByRole("button", { name: /^Reflections on other sessions/ })
    )
    const apart = screen.getByRole("dialog", {
      name: "Reflections on other sessions",
    })
    expect(
      within(apart)
        .getAllByRole("listitem")
        .map((row) => row.textContent)
    ).toEqual([
      expect.stringContaining('"Typed as newer"'),
      expect.stringContaining('"Typed as older"'),
    ])
    // Let go here, it stays gone here.
    fireEvent.click(
      within(apart).getByRole("button", {
        name: /^Let go of the one from Dec 19 at /,
      })
    )
    fireEvent.click(screen.getByRole("button", { name: "Let it go" }))
    expect(screen.queryByText('"Typed as newer"')).toBeNull()
    expect(screen.getByText('"Typed as older"')).toBeTruthy()
    reflections.fromHome({
      answers: () => [],
      heldAnswers: () => (): boolean => false,
      held: () => [],
      subscribe: () => nothing,
      watch: () => nothing,
      sweep: () => true,
      mayHoldAnswers: () => false,
    })
  })

  it("opens on the sessions with a written reflection when a link asks for them, with All a tap away (C2776)", () => {
    rows.list = [
      EVENING,
      sessionRecord({ id: "session-2", name: "Morning drill" }),
    ]
    reflections.keep({
      id: "r-2",
      sessionId: "session-1",
      createdAt: new Date().toISOString(),
      atMs: null,
      body: { kind: "text", text: "Particles again." },
    })
    // One-tap answers are no written reflection.
    reflections.keep({
      id: "r-3",
      sessionId: "session-2",
      createdAt: new Date().toISOString(),
      atMs: null,
      body: { kind: "answers", answers: { difficulty: "right" } },
    })
    search = { show: "written" }
    render(withQueryClient(<SessionsRoute />))
    expect(screen.getByText("Evening reading")).toBeTruthy()
    expect(screen.queryByText("Morning drill")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: /^All/ }))
    expect(screen.getByText("Morning drill")).toBeTruthy()
  })

  it("shows a session another phone finished, to open and copy, with nothing here to let go (HS3)", async () => {
    // A pairing of its own: the page keeps its copy of home's under one.
    home.state = {
      ...PAIRED,
      link: { ...LINK, id: "pairing-hs3" },
    }
    home.sessions = [
      sessionRecord({
        id: "session-from-another-phone",
        name: "Lunch drill",
        status: "completed",
        createdAt: "2026-12-23T12:00:00+00:00",
        scenes: [{ scene_name: "one", start_time: 0, duration: 5, ui: [] }],
      }),
    ]
    const posted: Array<string> = []
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST")
        posted.push(`${new URL(String(input)).pathname} ${String(init.body)}`)
      return Promise.resolve(
        new Response(init?.method === "POST" ? "{}" : "[]", { status: 200 })
      )
    })
    render(withQueryClient(<SessionsRoute />))
    // The phone's own first, home's beside it once it answers.
    expect(screen.getByText("Evening reading")).toBeTruthy()
    const row = await screen.findByText("Lunch drill")
    expect(row.closest("a")?.getAttribute("to")).toBe("/sessions/$sessionId")

    fireEvent.click(
      screen.getByRole("button", { name: "More for Lunch drill" })
    )
    expect(screen.queryByRole("button", { name: "Let it go" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Duplicate" }))
    await waitFor(() => {
      expect(posted).toEqual([
        expect.stringMatching(/\/sessions .*"name":"Lunch drill \(copy\)"/),
      ])
    })
  })

  it("on a phone that is not paired, lets a session go only once the sheet is answered yes", async () => {
    render(withQueryClient(<SessionsRoute />))

    const sheet = openMenuAndLetGo()
    expect(
      within(sheet).getByText(
        '"Evening reading" leaves this phone, and can\'t be brought back.'
      )
    ).toBeTruthy()
    expect(deletes).toEqual([])
    await act(async () => {
      fireEvent.click(within(sheet).getByRole("button", { name: "Let it go" }))
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    expect(deletes).toHaveLength(1)
    expect(deletes[0]).toContain("session-1")
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("says so when letting it go fails, reports it, and lets it go on a retry", async () => {
    deleteStatus = 500
    const reports: Array<string> = []
    const stop = addFailureSink((failure) => {
      reports.push(failure.port)
    })
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    render(withQueryClient(<SessionsRoute />))

    const sheet = openMenuAndLetGo()
    await act(async () => {
      fireEvent.click(within(sheet).getByRole("button", { name: "Let it go" }))
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    const alert = await screen.findByRole("alert")
    expect(deletes).toHaveLength(1)
    expect(reports).toEqual(["intent"])

    deleteStatus = 200
    await act(async () => {
      fireEvent.click(within(alert).getByRole("button", { name: "Try again" }))
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    stop()

    expect(deletes).toHaveLength(2)
    expect(screen.queryByRole("alert")).toBeNull()
    expect(reports).toEqual(["intent"])
  })

  it("on a paired phone, lets it go once home holds it, says so, and the row leaves", async () => {
    home.state = PAIRED
    home.send = keepingHome()
    render(withQueryClient(<SessionsRoute />))

    const sheet = openMenuAndLetGo()
    await act(async () => {
      fireEvent.click(within(sheet).getByRole("button", { name: "Let it go" }))
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    expect(vi.mocked(toast.success)).toHaveBeenCalledWith(
      "Gone from this phone. home.example keeps it."
    )
    expect(await screen.findByText("No sessions yet.")).toBeTruthy()
    expect(screen.queryByText("Evening reading")).toBeNull()
    // Nothing deleted it but home's word. What the phone kept about it goes
    // in `letGoUnchanged`, mocked here (SL1, `home-link/__tests__/sessions`).
    expect(deletes).toEqual([])
  })

  it("on a paired phone, says home keeps it, and keeps it here when home can't be reached", async () => {
    home.state = PAIRED
    const sent: Array<string> = []
    home.send = (method, path): Promise<never> => {
      sent.push(`${method} ${path}`)
      return Promise.reject(noAnswer())
    }
    render(withQueryClient(<SessionsRoute />))

    const sheet = openMenuAndLetGo()
    expect(
      within(sheet).getByText(
        '"Evening reading" leaves this phone, and home.example keeps it. If home.example can\'t, it stays here.'
      )
    ).toBeTruthy()
    await act(async () => {
      fireEvent.click(within(sheet).getByRole("button", { name: "Let it go" }))
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    // It asked home to keep it, and the phone deleted nothing.
    expect(sent).toContain("POST /sessions")
    expect(deletes).toEqual([])
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Couldn't reach home.example. Are you on the home network? It stays on this phone."
    )
  })

  it("lets a second session go while the first still waits, each its own", async () => {
    rows.list = [
      EVENING,
      sessionRecord({ id: "session-2", name: "Bites", status: "completed" }),
    ]
    let release = (): void => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    vi.stubGlobal(
      "fetch",
      async (input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "DELETE") {
          deletes.push(String(input))
          await held
        }
        return new Response("{}", { status: 200 })
      }
    )
    render(withQueryClient(<SessionsRoute />))

    for (const name of ["Evening reading", "Bites"]) {
      fireEvent.click(screen.getByRole("button", { name: `More for ${name}` }))
      fireEvent.click(screen.getByRole("button", { name: "Let it go" }))
      const sheet = screen.getByRole("dialog", { name: "Let this session go?" })
      await act(async () => {
        fireEvent.click(
          within(sheet).getByRole("button", { name: "Let it go" })
        )
        await new Promise((resolve) => setTimeout(resolve, 20))
      })
    }

    expect(deletes).toHaveLength(2)
    expect(deletes[0]).toContain("session-1")
    expect(deletes[1]).toContain("session-2")
    await act(async () => {
      release()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
  })

  it("says a copy under way, makes no second while it waits, and on Stop waiting offers Duplicate again and says nothing of a late failure", async () => {
    const copies: Array<string> = []
    let release = (): void => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      if (String(input).includes("duplicate")) {
        copies.push(String(input))
        await held
        return new Response("{}", { status: 500 })
      }
      return new Response(JSON.stringify(EVENING), { status: 200 })
    })
    render(withQueryClient(<SessionsRoute />))
    const more = (): void => {
      fireEvent.click(
        screen.getByRole("button", { name: "More for Evening reading" })
      )
    }

    more()
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Duplicate" }))
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(copies).toHaveLength(1)
    expect(screen.getByText(/^Making a copy of Evening reading\./)).toBeTruthy()

    more()
    const again = screen.getByRole("button", { name: "Duplicate" })
    expect(again.hasAttribute("disabled")).toBe(true)
    fireEvent.click(again)
    expect(copies).toHaveLength(1)
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })

    fireEvent.click(screen.getByRole("button", { name: "Stop waiting" }))
    expect(screen.queryByText(/^Making a copy of Evening reading\./)).toBeNull()
    more()
    expect(
      screen.getByRole("button", { name: "Duplicate" }).hasAttribute("disabled")
    ).toBe(false)
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    await act(async () => {
      release()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("keeps the session when the sheet is answered no", () => {
    render(withQueryClient(<SessionsRoute />))

    const sheet = openMenuAndLetGo()
    fireEvent.click(within(sheet).getByRole("button", { name: "Keep it" }))

    expect(screen.queryByRole("dialog")).toBeNull()
    expect(deletes).toEqual([])
  })
})
