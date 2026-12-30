/**
 * @vitest-environment jsdom
 *
 * LA15 in the header and the app shell: each wing's mark says where its
 * record is kept and what waits, and sends nothing of its own; the shell's
 * drain (`HomeLanes`) sends nothing unpaired, and once paired sends on the
 * moments the watch names and says how it went; Send now asks for a run,
 * and so does a pull, once for each lane the shell watches (PULL3).
 */

import { markForm } from "@/test-support/mark-form"
import { sessionRecord } from "@/test-support/session-record"
import type { AphStore, AphWhere } from "@some-ui/aph"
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
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"

import type { HomeRequest as NativeCall } from "@/lib/device-backend/native-http"
import type { AphKeeping } from "@/lib/home-link/aph"
import type { JobsState } from "@/lib/jobs/model"
import { EMPTY } from "@/lib/jobs/model"
import { NO_NOTICE } from "@/lib/jobs/notice"
import { FRESH_MS } from "@/lib/pull-refresh/policy"
import type { SessionRecord } from "@/lib/tenant/types"

const home = vi.hoisted(
  (): {
    credential: Record<string, unknown> | null
    sent: Array<NativeCall>
    answer: (call: NativeCall) => Promise<{ status: number; body: string }>
    jobs: { snapshot: { state: JobsState } | null }
    /** The pairing record's read, held until the test ends it (PO1). */
    held: Promise<void> | null
  } => ({
    credential: { base: "https://home.example/api/v1", token: "t" },
    sent: [],
    answer: () => unreachable(),
    jobs: { snapshot: null },
    held: null,
  })
)
/**
 * Home giving no answer, as `native-http` says it: the error from this
 * test's module registry, which `vi.resetModules` renews for each test.
 */
async function unreachable(): Promise<never> {
  const { noAnswer } = await import("@/test-support/no-answer")
  throw noAnswer()
}

/**
 * Home silent only where `path` names, failing (503) elsewhere: one silence
 * holds every lane away from home (AW1), so a test of one lane against a
 * silent home keeps the others from being silent first.
 */
function silentOnly(
  part: string
): (call: NativeCall) => Promise<{ status: number; body: string }> {
  return (call) =>
    new URL(call.url).pathname.includes(part)
      ? unreachable()
      : Promise.resolve({ status: 503, body: "" })
}

const SESSION = sessionRecord({
  status: "completed",
  id: "s1",
  updatedAt: "2026-10-18T10:00:00.000Z",
})

vi.mock("@/lib/build-profile", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  hasAudience: (audience: string): boolean => audience === "apk",
}))

vi.mock("@/lib/device-backend/native-http", () => ({
  homeRequest: (
    call: NativeCall
  ): Promise<{ status: number; body: string }> => {
    home.sent.push(call)
    return home.answer(call)
  },
}))
vi.mock("@/lib/home-link/credential", () => ({
  nativeCredential: {
    read: async (): Promise<{ record: string | null; lost: boolean }> => {
      await home.held
      return {
        record:
          home.credential === null ? null : JSON.stringify(home.credential),
        lost: false,
      }
    },
    write: (): Promise<void> => Promise.resolve(),
    clear: (): Promise<void> => Promise.resolve(),
  },
}))
// None was removed from the shelf by hand.
vi.mock("@/lib/home-link/shelf-removals-kept", () => ({
  phoneRemovals: { recall: (): Promise<void> => Promise.resolve() },
}))
vi.mock("@/lib/home-link/going", () => ({
  shelfOnPhone: (): Promise<unknown> => Promise.resolve({}),
  readPhone: (): Promise<unknown> =>
    Promise.resolve({ local: [SESSION], kept: [], cached: [] }),
  logGoing: (): Promise<Array<never>> => Promise.resolve([]),
  studioGoing: (): Promise<unknown> =>
    Promise.resolve({ sittings: [], reports: [] }),
  reflectionsGoing: (): Array<never> => [],
  letGoHeldReflections: (): void => undefined,
  promptsGoing: (): Array<never> => [],
  letGoHeldPrompts: (): void => undefined,
  notesGoing: (): Promise<unknown> =>
    Promise.resolve({ going: [], onPhone: () => true }),
  lensGoing: (): Promise<unknown> =>
    Promise.resolve({ going: [], onPhone: () => true }),
  koreanGoing: (): Promise<unknown> =>
    Promise.resolve({ going: [], onPhone: () => true }),
  koreanWaiting: (): Promise<unknown> =>
    Promise.resolve({ going: [], onPhone: () => true }),
}))
vi.mock("@/lib/jobs", () => ({
  phoneJobs: (): unknown => ({
    getSnapshot: () => home.jobs.snapshot,
    subscribe: () => () => undefined,
    keeping: {
      state: () => home.jobs.snapshot?.state,
      outgoing: () => null,
      answered: (): void => undefined,
      merged: (): boolean => false,
    },
  }),
}))
vi.mock("@/lib/tenant", () => ({
  useSessions: (): { data: Array<SessionRecord> } => ({ data: [SESSION] }),
}))
vi.mock("@/lib/home-link/voice", () => ({
  useVoiceHome: (): unknown => null,
}))
vi.mock(
  "@tanstack/react-router",
  async (importOriginal): Promise<typeof ReactRouterModule> => {
    const { withPlainLink } = await import("@/test-support/router-stubs")
    return withPlainLink(await importOriginal<typeof ReactRouterModule>())
  }
)

// Evaluates the mark's module graph cold once, under its own limit; the
// import each test makes after `vi.resetModules()` is then warm.
beforeAll(async () => {
  await import("@/components/device-home-glyph")
}, 30_000)

beforeEach(() => {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => "visible",
  })
})

/** The pairing's id, for a credential stored before ids: its base. */
const PAIRING = "https://home.example/api/v1"

beforeEach(() => {
  // The shell drains every lane, so the Jobs record is always there to read.
  jobsRecord(0)
})

afterEach(() => {
  cleanup()
  vi.resetModules()
  localStorage.clear()
  home.sent = []
  home.answer = (): Promise<never> => unreachable()
  home.jobs.snapshot = null
  home.credential = { base: PAIRING, token: "t" }
  home.held = null
})

/** The Practice wing's mark, with or without the shell's drain. */
async function mount(
  wing: "practice" | "jobs" = "practice",
  drain = true
): Promise<void> {
  const { DeviceHomeGlyph, HomeLanes } =
    await import("@/components/device-home-glyph")
  render(
    <>
      {drain ? <HomeLanes /> : null}
      <DeviceHomeGlyph wing={wing} />
    </>
  )
  await act(() => Promise.resolve())
}

/** How the mark says the last send went (its `how` mark), or null. */
const howOf = (element: HTMLElement): string | null =>
  element.querySelector("[data-how]")?.getAttribute("data-how") ?? null

/** The mark, behind its sheet or not. */
const mark = (name = /Where Practice is kept/): HTMLElement =>
  screen.getByRole("button", { name, hidden: true })

/** A Jobs record of `events` events. */
function jobsRecord(events: number): void {
  home.jobs.snapshot = {
    state: {
      ...EMPTY,
      log: Array.from({ length: events }, (_, i) => ({
        id: `e${i}`,
        at: "2026-10-18T10:00:00.000Z",
        type: "taken" as const,
        day: "2026-10-18",
        pickId: `p${i}`,
        fingerprint: `f${i}`,
      })),
      home: {
        ...EMPTY.home,
        held: [],
        refused: [],
        refusedFiles: [],
        lookedAt: null,
        runs: null,
        notice: NO_NOTICE,
        briefsAfter: null,
        briefsUnread: [],
        briefsUnreadBy: null,
      },
    },
  }
}

describe("Practice's sharing mark", () => {
  it("says phone only, and sends nothing, while the phone isn't paired", async () => {
    home.credential = null
    await mount()
    expect(mark().getAttribute("aria-label")).toContain("only on this phone")
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"))
      window.dispatchEvent(new Event("online"))
    })
    await act(() => Promise.resolve())
    expect(home.sent).toEqual([])
    fireEvent.click(mark())
    expect(screen.getAllByText("Only on this phone")).toHaveLength(6)
    expect(
      screen.getAllByText(/Pair this phone with home in Settings/).length
    ).toBeGreaterThan(0)
    expect(screen.queryByRole("button", { name: "Send now" })).toBeNull()
  })

  it("opens what a row counts, closing the sheet over it (C2791)", async () => {
    home.credential = null
    await mount()
    fireEvent.click(mark())
    const row = screen.getByText("Finished sessions").closest("a")
    expect(row?.getAttribute("to")).toBe("/sessions")
    // No page lists the kept items, and it says so.
    expect(screen.getByText("Kept shelf items").closest("a")).toBeNull()
    if (row !== null) fireEvent.click(row)
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("says neither pair first nor Send now while the pairing record is read, then what it finds (PO1)", async () => {
    for (const found of ["none", "a pairing"] as const) {
      let end: () => void = () => undefined
      home.held = new Promise((resolve) => {
        end = resolve
      })
      home.credential = found === "none" ? null : { base: PAIRING, token: "t" }
      await mount()
      expect(mark().getAttribute("aria-label")).not.toContain(
        "only on this phone"
      )
      fireEvent.click(mark())
      expect(
        screen.queryAllByText(/Pair this phone with home in Settings/)
      ).toHaveLength(0)
      expect(screen.queryByRole("button", { name: "Send now" })).toBeNull()
      // Nor does any row say where its records are kept (#4182).
      expect(screen.queryAllByText("Only on this phone")).toEqual([])
      await act(async () => {
        end()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      if (found === "none") {
        expect(
          screen.getAllByText(/Pair this phone with home in Settings/).length
        ).toBeGreaterThan(0)
        expect(screen.queryByRole("button", { name: "Send now" })).toBeNull()
      } else {
        expect(
          screen.getByRole("button", { name: "Send now", hidden: true })
        ).toBeTruthy()
      }
      cleanup()
      vi.resetModules()
    }
  })

  it("draws each mark in its legend in a form no other shares", async () => {
    const { MARK_WORDS } = await import("@/lib/sharing-marks")
    await mount()
    fireEvent.click(mark())
    const legend = screen.getByRole("region", { name: MARK_WORDS.title })
    const forms = [...legend.querySelectorAll("li svg")].map(markForm)
    expect(forms).toHaveLength(
      Object.keys(MARK_WORDS.where).length + Object.keys(MARK_WORDS.how).length
    )
    expect(new Set(forms).size).toBe(forms.length)
  })

  it("says since when the oldest waits as its sheet opens, and a time to go only while it can go (HERD10)", async () => {
    jobsRecord(2)
    await mount("jobs", false)
    fireEvent.click(mark(/Where the Jobs record is kept/))
    const line = await screen.findByText(/^The oldest is from Oct 18/)
    expect(line.textContent).toMatch(/All of it takes about a minute/)
    cleanup()
    // Home can't be reached: how long it takes isn't known.
    await mount("jobs")
    await waitFor(() =>
      expect(howOf(mark(/Where the Jobs record is kept/))).toBe("no-answer")
    )
    fireEvent.click(mark(/Where the Jobs record is kept/))
    const away = await screen.findByText(/^The oldest is from Oct 18/)
    expect(away.textContent).not.toMatch(/takes about/)
    cleanup()
    // Unpaired, none waits to go.
    home.credential = null
    vi.resetModules()
    await mount("jobs")
    fireEvent.click(mark(/Where the Jobs record is kept/))
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(screen.queryByText(/The oldest is from/)).toBeNull()
  })

  it("says no time while a send is under way, which knows what it took only as it ends (HERD10)", async () => {
    home.answer = (call): Promise<{ status: number; body: string }> =>
      new URL(call.url).pathname.includes("/sessions")
        ? new Promise(() => undefined)
        : Promise.resolve({ status: 503, body: "" })
    await mount()
    await waitFor(() => expect(howOf(mark())).toBe("sending"))
    fireEvent.click(mark())
    const { WAIT } = await import("@/lib/home-link/words")
    expect(screen.getByText(WAIT.sending)).toBeTruthy()
    expect(screen.queryByText(/takes about/)).toBeNull()
  })

  it("sends nothing of its own: the shell's drain sends, and the mark says how it went", async () => {
    await mount("practice", false)
    await act(() => Promise.resolve())
    expect(home.sent).toEqual([])
    // One finished session, which home does not hold yet.
    expect(howOf(mark())).toBe("waiting")
    cleanup()
    vi.resetModules()

    await mount()
    await waitFor(() => expect(home.sent.length).toBeGreaterThan(0))
    await waitFor(() => expect(howOf(mark())).toBe("no-answer"))
    // Quickfire's cards are asked for first (CBU1), and find no answer, which
    // holds the rest.
    expect(sentSince(0)[0]).toBe("/api/v1/quickfire-sets")
    // The shell asks once whether home works with this build, at home's own
    // address and without the credential (#2843).
    const asks = home.sent.filter(
      (call) => new URL(call.url).pathname === "/compat"
    )
    expect(asks).toHaveLength(1)
    expect(asks[0]?.url).toMatch(/^https:\/\/home\.example\/compat\?needs=\d+$/)
    expect(asks[0]).not.toHaveProperty("token")
  })

  it("asks for a run again from Send now", async () => {
    await mount()
    await waitFor(() => expect(howOf(mark())).toBe("no-answer"))
    // A send that didn't go is said over the screen, the mark a fixed icon:
    // home's silence is a stretch away from home, said with its start (AW1).
    expect(screen.getByRole("status").textContent).toContain(
      "Away from home since"
    )
    const before = home.sent.length
    fireEvent.click(mark())
    fireEvent.click(screen.getByRole("button", { name: "Send now" }))
    await waitFor(() => expect(home.sent.length).toBeGreaterThan(before))
  })
})

describe("the Jobs record's mark", () => {
  it("drains once paired, from the shell, and says what waits", async () => {
    jobsRecord(2)
    home.answer = silentOnly("/jobs")
    await mount("jobs")
    await waitFor(() =>
      expect(
        home.sent.some((call) => new URL(call.url).pathname.includes("/jobs/"))
      ).toBe(true)
    )
    await waitFor(() =>
      expect(howOf(mark(/Where the Jobs record is kept/))).toBe("no-answer")
    )
    fireEvent.click(mark(/Where the Jobs record is kept/))
    expect(
      within(screen.getByRole("dialog")).getByText(/2 items wait on this phone/)
    ).toBeTruthy()
  })

  it("sends a round pasted in Rust Rounds home from the shell, and brings home's rounds back once Rust Rounds opens (RR4b, C3106)", async () => {
    const { INDEXING_01, keptRounds } = await import("@some-ui/rust-rounds")
    const pasted = { ...INDEXING_01, id: "indexing-02" }
    const store = keptRounds(localStorage)
    store.hold({ ...store.held(), rounds: [pasted] })
    const fromHome = { ...INDEXING_01, id: "borrowing-01" }
    home.answer = (call): Promise<{ status: number; body: string }> => {
      const path = new URL(call.url).pathname
      if (!path.includes("/rust-rounds"))
        return Promise.resolve({ status: 503, body: "" })
      if (call.method === "PUT")
        return Promise.resolve({ status: 201, body: "{}" })
      if (path.endsWith("/rust-rounds")) {
        return Promise.resolve({
          status: 200,
          body: JSON.stringify({ rounds: [{ id: fromHome.id }] }),
        })
      }
      return Promise.resolve({
        status: 200,
        body: JSON.stringify({
          id: fromHome.id,
          round: fromHome,
          programs: [],
        }),
      })
    }
    await mount("jobs")
    await waitFor(() => expect(store.held().home.sent).toEqual([pasted.id]))
    expect(store.held().home.fetched).toEqual([])
    const { watchRustScreen } = await import("@/lib/home-link/rust-reads")
    const stop = watchRustScreen()
    await waitFor(() =>
      expect(store.held().home.fetched).toEqual([fromHome.id])
    )
    stop()
  })
})

/** aph's store, kept on home with two changes waiting, or on this phone with `entries` entries. */
function aphStore(
  onPhone = false,
  entries = 0,
  refused: Extract<AphWhere, { kind: "home" }>["refused"] = []
): AphStore & { moved: number } {
  let where: AphWhere = onPhone
    ? { kind: "device" }
    : {
        kind: "home",
        pulled: false,
        unsent: refused.length > 0 ? refused.length : 2,
        refused,
        hidden: 0,
        edits: 0,
      }
  const listeners = new Set<() => void>()
  const state = {
    settings: {
      checkpoints: [],
      labels: [],
      step: 100,
      usualLow: 0,
      usualHigh: 0,
      tolerance: 0,
      since: "2026-10-01",
    },
    entries: Array.from({ length: entries }, (_, i) => ({
      id: String(i),
      day: "2026-10-16",
      checkpoint: null,
      time: null,
      mine: { value: 4300, approx: true },
      theirs: null,
      goal: null,
      labels: [],
      note: null,
      review: null,
    })),
  }
  const store: AphStore & { moved: number } = {
    moved: 0,
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    where: () => where,
    keepOnHome: (): boolean => {
      store.moved += 1
      where = {
        kind: "home",
        pulled: false,
        unsent: entries,
        refused: [],
        hidden: 0,
        edits: 0,
      }
      for (const listener of listeners) listener()
      return true
    },
    outbox: () => null,
    sent: () => undefined,
    pulled: () => false,
    homeIs: () => undefined,
    exchanges: () => 0,
    save: () => null,
    review: () => false,
    editEntry: () => false,
    rewriteMine: () => false,
    remove: () => false,
    submit: () => false,
    deleteDraft: () => false,
    editSettings: () => false,
  }
  return store
}

async function mountAph(
  store: AphStore,
  read: AphKeeping["read"] = () => Promise.resolve({ kind: "synced" })
): Promise<void> {
  // aph's own exchange is its package's to test: here, one request.
  const aph: AphKeeping = {
    store,
    exchange: async (_, send) => {
      await send("PUT", "/aph/entries/1", "{}")
      return { kind: "synced" }
    },
    // How the read goes beside the drain is `aph-read.test.ts`'s.
    read,
  }
  const { DeviceAphLane } = await import("@/components/aph/device-aph-lane")
  const { DeviceHomeGlyph, HomeLanes } =
    await import("@/components/device-home-glyph")
  render(
    <>
      <HomeLanes />
      <DeviceHomeGlyph wing="self" />
      <DeviceAphLane aph={aph} />
    </>
  )
  await act(() => Promise.resolve())
}

describe("the order the shell asks its lanes in (CBU1)", () => {
  it("is Quickfire's cards first, and how the app was used last, whatever waits", async () => {
    home.answer = (): Promise<{ status: number; body: string }> =>
      Promise.resolve({ status: 422, body: "{}" })
    jobsRecord(3)
    const { recordEngagement } = await import("@/lib/app-events")
    for (const id of ["u1", "u2"])
      recordEngagement(
        {
          kind: "offered",
          pipeline: "topik",
          affordance: "routine-lens",
          surface: "apk",
          at: "2026-12-29T22:00:00.000Z",
        },
        null,
        id
      )
    await mount()
    const asked = (): Array<string> =>
      home.sent
        .map((call) => new URL(call.url).pathname.replace("/api/v1/", ""))
        // Home's word on itself goes beside the lanes.
        .filter((path) => !path.startsWith("/") && !path.startsWith("phones"))
    await waitFor(() => expect(asked()).toContain("app-events/u2"))
    expect(asked().at(0)).toBe("quickfire-sets")
    expect(asked().slice(-2)).toEqual(["app-events/u1", "app-events/u2"])
  })
})

describe("aph's mark", () => {
  it("moves aph to home on a paired phone's first run, and sends", async () => {
    home.answer = silentOnly("/aph")
    const store = aphStore(true, 2)
    await mountAph(store)
    await waitFor(() =>
      expect(home.sent.map((call) => new URL(call.url).pathname)).toContain(
        "/api/v1/aph/entries/1"
      )
    )
    expect(store.moved).toBe(1)
  })

  it("says what this phone holds when home can't be reached", async () => {
    const store = aphStore()
    await mountAph(store)
    await waitFor(() =>
      expect(howOf(mark(/Where aph is kept/))).toBe("no-answer")
    )
    expect(mark(/Where aph is kept/).getAttribute("aria-label")).toContain(
      "2 changes wait on this phone and go next time"
    )
    fireEvent.click(mark(/Where aph is kept/))
    expect(
      screen.getByText(
        "Until home answers, this shows only what this phone hasn't sent yet."
      )
    ).toBeTruthy()
  })

  it("reads home's record once as aph's screens open, kept on home (AR1)", async () => {
    const read = vi.fn<AphKeeping["read"]>(() =>
      Promise.resolve({ kind: "synced" })
    )
    await mountAph(aphStore(), read)
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1))
  })

  it("reads home's record once the first run keeps aph there, not before (AR1)", async () => {
    home.answer = silentOnly("/aph")
    const store = aphStore(true, 2)
    const movedAtRead: Array<number> = []
    const read = vi.fn<AphKeeping["read"]>(() => {
      movedAtRead.push(store.moved)
      return Promise.resolve({ kind: "synced" })
    })
    await mountAph(store, read)
    await waitFor(() => expect(read).toHaveBeenCalled())
    expect(movedAtRead).toEqual([1])
  })

  it("marks what home didn't take, with no all clear and no warning (WOR1)", async () => {
    home.answer = (): Promise<{ status: number; body: string }> =>
      Promise.resolve({ status: 200, body: "{}" })
    await mountAph(aphStore(false, 0, [{ id: "b", why: "no" }]))
    await waitFor(() =>
      expect(howOf(mark(/Where aph is kept/))).toBe("refused")
    )
    const line = "Kept on home, but home didn't take 1."
    expect(mark(/Where aph is kept/).getAttribute("aria-label")).toContain(line)
    expect(screen.queryByText(line)).toBeNull()
  })

  it("says home was busy, not a failure, when home is busy", async () => {
    home.answer = (): Promise<{ status: number; body: string }> =>
      Promise.resolve({ status: 429, body: "" })
    await mountAph(aphStore())
    await waitFor(() =>
      expect(mark(/Where aph is kept/).getAttribute("aria-label")).toContain(
        "Home is busy right now."
      )
    )
  })
})

/** Pulls as the page does, through the screens' refreshers: what it couldn't check. */
async function pull(): Promise<ReadonlyArray<string>> {
  const { screenRefreshers } = await import("@/lib/pull-refresh/refreshers")
  let unread: ReadonlyArray<string> = []
  await act(async () => {
    unread = await screenRefreshers.checkAll()
  })
  return unread
}

const RUNNING = "/api/v1/phone"

/** What the drain sent since `from`: the shell's ask of `/compat` and its report of how the phone runs are not a lane's. */
const sentSince = (from: number): Array<string> =>
  home.sent
    .slice(from)
    .map((call) => new URL(call.url).pathname.split("/").slice(0, 4).join("/"))
    .filter((path) => path !== "/compat" && path !== RUNNING)

describe("a pull (PULL3)", () => {
  it("is up to date when home answers every lane, which take the one link in turn", async () => {
    home.answer = (): Promise<{ status: number; body: string }> =>
      Promise.resolve({ status: 200, body: "{}" })
    const { useHomePull, useLaneHome } = await import("@/lib/home-link/lanes")
    type Lane = Parameters<typeof useLaneHome>[0]
    const SYNCED: Awaited<ReturnType<Lane["exchange"]>> = { kind: "synced" }
    const lanes = (["practice", "jobs", "rust-rounds"] as const).map(
      (id): Lane => ({
        id,
        urgency: () => "awaited",
        exchange: (send) => send("PUT", `/${id}/1`).then(() => SYNCED),
        revision: () => 0,
        subscribe: () => () => undefined,
        useCounts: (): never => {
          throw new Error("unused")
        },
      })
    )
    const Watch = ({ lane }: { lane: Lane }): null => {
      useLaneHome(lane)
      return null
    }
    const Pull = (): null => {
      useHomePull()
      return null
    }
    render(
      <>
        <Pull />
        {lanes.map((lane) => (
          <Watch key={lane.id} lane={lane} />
        ))}
      </>
    )
    // The watches' first runs, turned away from the link in turn and asked
    // again as it frees, have each reached home.
    await waitFor(() => expect(new Set(sentSince(0)).size).toBe(3))
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    const before = home.sent.length
    // The lanes have just run, so those runs answer the first pull (HERD5).
    expect(await pull()).toEqual([])
    expect(sentSince(before)).toEqual([])
    const later = Date.now() + FRESH_MS
    const now = vi.spyOn(Date, "now").mockImplementation(() => later)
    expect(await pull()).toEqual([])
    now.mockRestore()
    expect(sentSince(before).sort()).toEqual(
      ["/api/v1/jobs", "/api/v1/practice", "/api/v1/rust-rounds"].sort()
    )
  })

  it("asks every lane the shell drains for one run, and the mark says how it went", async () => {
    home.answer = (): Promise<{ status: number; body: string }> =>
      Promise.resolve({ status: 503, body: "" })
    await mount()
    await waitFor(() => expect(howOf(mark())).toBe("failed"))
    // The watch's first runs, each step one request home fails, are over.
    await waitFor(() => expect(new Set(sentSince(0)).size).toBe(6))
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    const before = home.sent.length
    const { PULL_HOME } = await import("@/lib/home-link/words")
    expect(await pull()).toEqual([PULL_HOME.what])
    // One run each, and each step of it asked once, however the one before it
    // failed (STEP1): Quickfire's cards (CBU1); Practice's sessions, then home's paces and
    // tally of read aloud (KPT1); the Jobs record (what
    // its screens bring is read beside it, HERD9, as all that Rust Rounds'
    // does, whose lane has nothing to send).
    const asked = home.sent
      .slice(before)
      .map(({ url }) => new URL(url).pathname.replace("/api/v1", ""))
      .filter((path) => path !== "/compat" && !path.startsWith("/phone/"))
    expect(asked[0]).toBe("/quickfire-sets")
    expect(asked[1]).toMatch(/^\/sessions\//)
    expect(asked.slice(2)).toEqual(["/korean/pace", "/korean/tally", "/jobs"])
    expect(howOf(mark())).toBe("failed")
  })

  it("away from home, tries once and says no answer for every lane (AW1)", async () => {
    await mount()
    await waitFor(() => expect(howOf(mark())).toBe("no-answer"))
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    const before = home.sent.length
    const { PULL_HOME } = await import("@/lib/home-link/words")
    expect(await pull()).toEqual([PULL_HOME.what])
    // The pull lets the hold go: one try finds no answer, and holds the rest.
    expect(sentSince(before)).toHaveLength(1)
    // How the phone runs is never what looks for home (#4345).
    expect(
      home.sent.slice(before).filter(({ url }) => url.includes(RUNNING))
    ).toEqual([])
    expect(howOf(mark())).toBe("no-answer")
  })

  it("asks nothing, and says nothing of home, while the phone isn't paired", async () => {
    home.credential = null
    await mount()
    expect(await pull()).toEqual([])
    expect(home.sent).toEqual([])
  })

  it("is no longer asked once the shell's drain is gone", async () => {
    await mount()
    cleanup()
    await act(() => Promise.resolve())
    const before = home.sent.length
    expect(await pull()).toEqual([])
    expect(home.sent.length).toBe(before)
  })
})
