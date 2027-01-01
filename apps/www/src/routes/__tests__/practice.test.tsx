/**
 * @vitest-environment jsdom
 *
 * Practice's Home: its study card must not read a failed sessions read as
 * "nothing in progress" and offer Start over a session that is only
 * unreadable. Its Rust Rounds card opens the session on the card left last,
 * and once the week has closed, still opens it, with its essay beside it.
 */

import { heard } from "@/test-support/pairing"
import { fakeQueryResult, withQueryClient } from "@/test-support/query-client"
import { routeComponent } from "@/test-support/router-stubs"
import { sessionRecord } from "@/test-support/session-record"
import { seedStop, stopRecord } from "@/test-support/session-stop"
import type { EngagementEvent } from "@some-ui/engagement"
import { setEngagementSink } from "@some-ui/engagement"
import { keptRounds, keptWeeks, QUILLMOSS_WEEK } from "@some-ui/rust-rounds"
import { RUST_ESSAY_LINK, RUST_ROUNDS_TITLE } from "@some-ui/rust-rounds/entry"
import type * as ReactRouterModule from "@tanstack/react-router"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type * as HomeLink from "@/lib/home-link"
import type { Pairing } from "@/lib/home-link/model"
import { phoneQuickfireStore } from "@/lib/quickfire"
import {
  NOW as QUICKFIRE_NOW,
  TYPESCRIPT,
} from "@/lib/quickfire/__tests__/fixture"
import { QUICKFIRE_WORDS } from "@/lib/quickfire/words"
import { latestStop, PICK_UP_MS, stopsFromHome } from "@/lib/session-stop"
import type * as TenantModule from "@/lib/tenant"
import type { SessionRecord } from "@/lib/tenant"

const refetch = vi.fn()
const updateSession = vi.fn()
let mockResult: ReturnType<typeof TenantModule.useSessions>

vi.mock(
  "@/lib/tenant",
  async (importOriginal): Promise<typeof TenantModule> => {
    const actual = await importOriginal<typeof TenantModule>()
    return {
      ...actual,
      useSessions: () => mockResult,
      useUpdateSession: () => ({
        ...actual.useUpdateSession(),
        mutate: updateSession,
      }),
    }
  }
)

vi.mock(
  "@tanstack/react-router",
  async (importOriginal): Promise<typeof ReactRouterModule> => {
    const { withPlainLink } = await import("@/test-support/router-stubs")
    return {
      ...withPlainLink(await importOriginal<typeof ReactRouterModule>()),
      // oxlint-disable-next-line typescript/consistent-type-assertions -- the router's own types are generic over the whole route tree
      useSearch: (() => asked.search) as never,
      // oxlint-disable-next-line typescript/consistent-type-assertions -- as for useSearch
      useNavigate: (() => asked.navigate) as never,
    }
  }
)

const asked = vi.hoisted(
  (): {
    search: { say?: string }
    navigate: ReturnType<typeof vi.fn>
    tap: ReturnType<typeof vi.fn>
  } => ({ search: {}, navigate: vi.fn(), tap: vi.fn() })
)
vi.mock("@/lib/speak", () => ({
  phoneSpeak: (): unknown => ({
    begin: asked.tap,
  }),
}))

vi.mock("@/lib/home-link", async (original): Promise<typeof HomeLink> => {
  const { withPairing } = await import("@/test-support/pairing")
  return withPairing(await original<typeof HomeLink>())
})

vi.stubEnv("VITE_DEVICE_BACKEND", "true")
const { Route } = await import("@/routes/_dashboard/_apk/practice/index")
const PracticeHome = routeComponent(Route)

afterEach(() => {
  cleanup()
  refetch.mockClear()
  updateSession.mockClear()
  localStorage.clear()
  vi.useRealTimers()
})

type Sessions = Array<SessionRecord>

function renderWith(fields: Parameters<typeof fakeQueryResult<Sessions>>[0]): {
  refresh: (next: Parameters<typeof fakeQueryResult<Sessions>>[0]) => void
} {
  mockResult = fakeQueryResult<Sessions>({ refetch, ...fields })
  const { rerender } = render(withQueryClient(<PracticeHome />))
  return {
    refresh: (next): void => {
      mockResult = fakeQueryResult<Sessions>({ refetch, ...next })
      rerender(withQueryClient(<PracticeHome />))
    },
  }
}

/** Started and never finished, so with no `completedAt`. */
function unfinished(id: string): SessionRecord {
  const { completedAt: _never, ...session } = finished(id, 0)
  return { ...session, status: "active" }
}

describe("the reminder's Not today: say why", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_PHONE_BUILD", "true")
  })
  afterEach(() => {
    vi.stubEnv("VITE_PHONE_BUILD", "")
    asked.search = {}
    asked.tap.mockClear()
    asked.navigate.mockClear()
  })

  it("starts a note about that as Practice opens, once, and forgets it was asked", () => {
    asked.search = { say: "not-today" }
    renderWith({ data: [], isError: false })
    expect(asked.tap.mock.calls).toEqual([["practice:not-today"]])
    expect(asked.navigate).toHaveBeenCalledWith({
      to: "/practice",
      search: {},
      replace: true,
    })
  })

  it("starts none unasked", () => {
    renderWith({ data: [], isError: false })
    expect(asked.tap).not.toHaveBeenCalled()
    expect(asked.navigate).not.toHaveBeenCalled()
  })
})

describe("Practice's study card", () => {
  it("says the sessions could not be read, and retries, rather than offering Start", () => {
    renderWith({ data: undefined, isError: true, error: new Error("offline") })

    expect(screen.getByText(/couldn’t read your sessions/)).toBeTruthy()
    expect(screen.queryByText("nothing in progress")).toBeNull()
    expect(screen.queryByText("Start")).toBeNull()
    expect(screen.queryByText("Next lesson")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Retry" }))
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it("keeps a cached list through a failed refresh, and says it may be stale", () => {
    renderWith({ data: [], isError: true, error: new Error("refresh failed") })

    expect(screen.getByText("nothing in progress")).toBeTruthy()
    expect(screen.getByText(/this may be out of date/)).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Retry" }))
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it("offers Start only once the list is known to hold nothing in progress", () => {
    renderWith({ data: [], isError: false })

    expect(screen.getByText("nothing in progress")).toBeTruthy()
    expect(screen.getByText("Start")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Next lesson" })).toBeTruthy()
    expect(screen.queryByText(/this may be out of date/)).toBeNull()
  })

  it("says a session was finished today, and still offers another round", () => {
    renderWith({ data: [finished("Korean", 15 * 60_000)], isError: false })

    expect(screen.getByText("Studied today")).toBeTruthy()
    expect(screen.getByText("15 min · Korean")).toBeTruthy()
    expect(screen.getByText("Another round")).toBeTruthy()
    expect(screen.queryByText(/Not today/)).toBeNull()
  })

  it("counts a finished session with no recorded time at its planned length", () => {
    const { finalElapsedMs: _unset, ...noTime } = finished(
      "Korean",
      15 * 60_000
    )
    renderWith({ data: [noTime], isError: false })

    expect(screen.getByText("15 min · Korean")).toBeTruthy()
  })

  it("offers Resume over Studied today while a session is still open", () => {
    const open = { ...finished("Open", 0), status: "paused" as const }
    renderWith({ data: [open, finished("Korean", 60_000)], isError: false })

    expect(screen.getByText("Resume")).toBeTruthy()
    expect(screen.queryByText("Studied today")).toBeNull()
    expect(screen.queryByText("Next lesson")).toBeNull()
  })

  it("keeps Next lesson on screen once pressed, while the session it starts shows as open", () => {
    const { refresh } = renderWith({ data: [], isError: false })
    fireEvent.click(screen.getByRole("button", { name: "Next lesson" }))
    const open = { ...finished("Korean", 0), status: "active" as const }
    refresh({ data: [open], isError: false })
    expect(screen.getByText("Resume")).toBeTruthy()
    expect(screen.queryByText(/Next lesson|Starting/)).not.toBeNull()
  })

  it("offers Pick up for a session stopped within the window", () => {
    const open = unfinished("Open")
    seedStop(stopRecord(5 * 60_000, { sessionId: "Open" }))
    renderWith({ data: [open], isError: false })

    expect(screen.getByText("Pick up")).toBeTruthy()
    expect(screen.getByText("Stopped at 12:18 · Open")).toBeTruthy()
    expect(updateSession).not.toHaveBeenCalled()
  })

  it("closes a stop past the window as it stood, dated when it stopped", () => {
    const open = unfinished("Open")
    const stop = seedStop(
      stopRecord(PICK_UP_MS + 60_000, { sessionId: "Open" })
    )
    renderWith({ data: [open], isError: false })

    expect(updateSession).toHaveBeenCalledWith({
      id: "Open",
      patch: {
        status: "completed",
        completedAt: stop.stoppedAt,
        finalElapsedMs: 738_000,
      },
    })
    expect(latestStop("Open")?.outcome).toBe("lapsed")
  })

  it.each(["open", "done", "lapsed"] as const)(
    "leaves a session finished since its stop, then set back to paused, open: the old stop %s",
    (outcome) => {
      seedStop(stopRecord(PICK_UP_MS + 60_000, { sessionId: "Back", outcome }))
      const back = { ...finished("Back", 0), status: "paused" as const }
      renderWith({ data: [back], isError: false })
      expect(updateSession).not.toHaveBeenCalled()
      expect(screen.queryByText(/Stopped at/)).toBeNull()
      expect(screen.queryByText(/Pick up/)).toBeNull()
    }
  )

  it("asks about the session finished last, not the one listed first", () => {
    seedStop(stopRecord(0, { sessionId: "Late", outcome: "done" }))
    const early = {
      ...finished("Early", 60_000),
      completedAt: new Date(Date.now() - 3_600_000).toISOString(),
    }
    renderWith({
      data: [early, finished("Late", 738_000, 1_200_000)],
      isError: false,
    })

    expect(screen.getByText("Cut short at 12:18.")).toBeTruthy()
  })

  it("asks once, optionally, why a finished session was cut short", () => {
    seedStop(stopRecord(0, { sessionId: "Korean", outcome: "done" }))
    renderWith({
      data: [finished("Korean", 738_000, 1_200_000)],
      isError: false,
    })

    expect(screen.getByText("Cut short at 12:18.")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: /call or message/i }))
    expect(latestStop("Korean")).toMatchObject({
      reason: "call",
      reasonFrom: "home",
    })
  })

  it("says one cut short on the other phone was, with its reason once home has that, and never asks here (NRB1, C3014)", () => {
    const stop = stopRecord(0, { sessionId: "Theirs", outcome: "done" })
    let held: ReadonlyArray<unknown> = [stop]
    let heard = (): void => undefined
    stopsFromHome.hand({
      held: () => held,
      subscribe: (listener) => {
        heard = listener
        return (): void => undefined
      },
      watch: () => (): void => undefined,
    })
    renderWith({
      data: [finished("Theirs", 738_000, 1_200_000)],
      isError: false,
    })
    expect(screen.getByText("Cut short at 12:18.")).toBeTruthy()
    expect(
      screen.queryByRole("button", { name: /call or message/i })
    ).toBeNull()

    held = [{ ...stop, reason: "call", reasonFrom: "home" }]
    act(heard)
    expect(screen.getByText("Cut short at 12:18: Call or message")).toBeTruthy()
    held = []
  })
})

/** The card's link: the router stub renders it as a plain `<a>`. */
const rustRoundsCard = (): HTMLElement | null =>
  screen.getByText(RUST_ROUNDS_TITLE).closest("a")

describe("Practice's Rust Rounds card", () => {
  it("opens Rust Rounds, saying what it is before any card is played", () => {
    renderWith({ data: [], isError: false })

    const card = rustRoundsCard()
    expect(card?.getAttribute("to")).toBe("/rust-rounds")
    expect(card?.textContent).toContain(
      "Small Rust programs, and what rustc really did with them"
    )
  })

  it("says where it was left: the concept and the card, never how long", () => {
    keptRounds(localStorage).place({
      place: {
        visit: {
          round: "indexing-01",
          card: "c",
          note: null,
          pinned: false,
          again: "fresh",
        },
        menu: null,
        title: { concept: "indexing", number: 3 },
      },
      taking: null,
      pending: [],
      desk: null,
      deskPending: [],
    })
    renderWith({ data: [], isError: false })

    expect(rustRoundsCard()?.textContent).toContain(
      "Continue: indexing, card 3"
    )
  })

  it("still opens a closed week, for its read-back, and offers its essay beside it (RR17)", () => {
    keptWeeks(localStorage).hold({
      weeks: [{ week: QUILLMOSS_WEEK, sha256: "a", runs: {}, ended: [] }],
      unread: [],
    })
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(Date.parse(QUILLMOSS_WEEK.due) + 60_000)
    try {
      renderWith({ data: [], isError: false })
      expect(rustRoundsCard()?.getAttribute("to")).toBe("/rust-rounds")
      const essay = screen.getByText(RUST_ESSAY_LINK).closest("a")
      expect(essay?.getAttribute("to")).toBe("/journal/episodes/$feed/$key")
    } finally {
      vi.useRealTimers()
    }
  })

  it("offers no essay while the week is open", () => {
    keptWeeks(localStorage).hold({
      weeks: [{ week: QUILLMOSS_WEEK, sha256: "a", runs: {}, ended: [] }],
      unread: [],
    })
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(Date.parse(QUILLMOSS_WEEK.due) - 60_000)
    try {
      renderWith({ data: [], isError: false })
      expect(screen.queryByText(RUST_ESSAY_LINK)).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

function finished(
  name: string,
  elapsedMs: number,
  totalDurationMs = elapsedMs
): SessionRecord {
  return sessionRecord({
    id: name,
    name,
    status: "completed",
    totalDurationMs,
    completedAt: new Date().toISOString(),
    finalElapsedMs: elapsedMs,
  })
}

afterEach(() => {
  heard.pairing = null
})

describe("Quickfire's card (#4471)", () => {
  const card = (): HTMLElement | null =>
    screen.getByText("Quickfire").closest("a")

  it("is on Home always, and says so while no set is open now", () => {
    heard.pairing = { kind: "unpaired" }
    vi.useFakeTimers({ now: QUICKFIRE_NOW, toFake: ["Date"] })
    renderWith({ data: [], isError: false })
    expect(card()?.textContent).toContain(
      QUICKFIRE_WORDS.none({ kind: "unpaired" }, new Date())
    )
    act(() => {
      phoneQuickfireStore().hold(TYPESCRIPT)
    })
    expect(card()?.textContent).toContain(QUICKFIRE_WORDS.line)
    // Its week over, the set still held is no longer open.
    cleanup()
    vi.setSystemTime(QUICKFIRE_NOW + 7 * 86_400_000)
    renderWith({ data: [], isError: false })
    expect(card()?.textContent).toContain(
      QUICKFIRE_WORDS.none({ kind: "unpaired" }, new Date())
    )
  })
})

describe("Quickfire's card with no cards, by the pairing", () => {
  it.each([
    [{ kind: "reading" }, false],
    // Home may be away, or have signed this phone out: no word of either.
    [{ kind: "paired", id: "p" }, false],
    [{ kind: "unpaired" }, true],
  ] satisfies ReadonlyArray<[Pairing, boolean]>)(
    "%o: says they come from home, and not paired is %s",
    (pairing, isSaid) => {
      heard.pairing = pairing
      renderWith({ data: [], isError: false })
      const said = screen.getByText("Quickfire").closest("a")?.textContent
      expect(said).toContain("aren't on this phone")
      expect(said).toContain("come from home")
      expect(said?.includes("isn't paired")).toBe(isSaid)
      expect(said).not.toMatch(/\bonce\b|\bwill\b|\bsoon\b/)
    }
  )
})

describe("what Practice Home offers and what was taken (ENGAGE)", () => {
  afterEach(() => {
    setEngagementSink(null)
  })

  it.each([
    ["no cards", []],
    ["a set open", ["offered", "taken"]],
  ])("counts a tap on Quickfire's card with %s as %j", (what, counted) => {
    vi.useFakeTimers({ now: QUICKFIRE_NOW, toFake: ["Date"] })
    if (what === "a set open") phoneQuickfireStore().hold(TYPESCRIPT)
    setEngagementSink(() => undefined)
    const used: Array<EngagementEvent> = []
    setEngagementSink((event) => used.push(event))
    renderWith({ data: [], isError: false })
    const card = screen.getByText("Quickfire").closest("a")
    if (card === null) throw new Error("no Quickfire card")
    const onQuickfire = (): Array<string> =>
      used
        .filter(({ pipeline }) => pipeline === "quickfire")
        .map(({ kind }) => kind)
    expect(onQuickfire()).toEqual(counted.slice(0, 1))
    fireEvent.click(card)
    expect(onQuickfire()).toEqual(counted)
    expect(used.some(({ kind }) => kind === "taken")).toBe(counted.length > 0)
  })

  it("offers each card once, takes the one pressed, and passes the rest over", () => {
    // What earlier tests' Homes offered with no sink set waits for one.
    setEngagementSink(() => undefined)
    const used: Array<EngagementEvent> = []
    setEngagementSink((event) => used.push(event))
    renderWith({ data: [], isError: false })
    const card = rustRoundsCard()
    if (card === null) throw new Error("no Rust Rounds card")
    fireEvent.click(card)
    cleanup()
    expect(
      used.map((event) =>
        event.kind === "passed-over"
          ? `${event.kind} ${event.affordance} ${event.ending}`
          : `${event.kind} ${event.affordance}`
      )
    ).toEqual([
      "offered start",
      "offered next-lesson",
      "offered hungry",
      "offered home-card",
      "taken home-card",
      "passed-over start took-another",
      "passed-over next-lesson took-another",
      "passed-over hungry took-another",
    ])
  })

  it("offers nothing new while a lesson launches, and takes each button once", () => {
    setEngagementSink(() => undefined)
    const used: Array<EngagementEvent> = []
    setEngagementSink((event) => used.push(event))
    const { refresh } = renderWith({ data: [], isError: false })
    const next = screen.getByRole("button", { name: "Next lesson" })
    const menu = screen.getByRole("button", { name: "Pick a portion" })
    fireEvent.click(next)
    fireEvent.click(next)
    fireEvent.click(menu)
    const open = { ...finished("Korean", 0), status: "active" as const }
    refresh({ data: [open], isError: false })
    cleanup()
    expect(used.map((event) => `${event.kind} ${event.affordance}`)).toEqual([
      "offered start",
      "offered next-lesson",
      "offered hungry",
      "offered home-card",
      "taken next-lesson",
      "taken hungry",
      "passed-over start",
      "passed-over home-card",
    ])
  })
})
