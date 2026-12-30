/**
 * @vitest-environment jsdom
 *
 * RFA1 (`../sent`, #4252): what home refused, of each kind but recordings
 * (VO4's, `voice-home-changed.test.tsx`), goes again by itself once home says
 * it runs another version, once under each, and the app says once that home
 * didn't take it. Each through its own send, over the phone's own storage.
 */
import type { JSX } from "react"
import type { HomeAnswer, HomeCall, HomeExchanged } from "@some-ui/core-utils"
import { isRecord } from "@some-ui/core-utils"
import type { StudioKeeping } from "@some-ui/soundbites"
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { Lane, LaneKind } from "@/lib/home-link/lanes"
import { laneTotals } from "@/lib/home-link/lanes"
import type { RefusedKind } from "@/lib/home-link/refused-records"
import type { Sent } from "@/lib/home-link/sent"
import { NO_STUDIO } from "@/lib/home-link/studio-log"

const PAIRING = "p1"
const AT = "2026-11-19T09:40:00.000Z"

const app = vi.hoisted(
  (): {
    epoch: number
    running: string | null
    /** Who watches each lane's run. */
    watching: Map<string, Set<() => void>>
  } => ({ epoch: 43, running: null, watching: new Map() })
)

vi.mock("@some-ui/intent-kit", async (actual) => ({
  ...(await actual<object>()),
  reportFailure: vi.fn(),
}))
vi.mock("@/lib/home-link/compat-read", () => ({
  askCompat: (): Promise<unknown> =>
    Promise.resolve({
      kind: "answered",
      answer: {
        status: 200,
        body: JSON.stringify({
          running: { epoch: app.epoch, version: "0.0.0" },
          supported: true,
          deploy: "none",
        }),
      },
    }),
}))
vi.mock("@/lib/home-link/index", async (actual) => ({
  ...(await actual<object>()),
  homeLink: (): unknown => ({
    subscribe: () => (): void => undefined,
    getSnapshot: () => ({ link: { kind: "paired" } }),
  }),
  pairing: (): unknown => ({ kind: "paired", id: PAIRING }),
  usePairing: (): unknown => ({ kind: "paired", id: PAIRING }),
  useHomeLink: (): unknown => ({ link: { kind: "paired" } }),
}))
vi.mock("@/lib/tenant", async (actual) => ({
  ...(await actual<object>()),
  useSessions: (): unknown => ({ data: [] }),
}))
vi.mock("@/lib/home-link/lanes", async (actual) => ({
  ...(await actual<object>()),
  laneRun: ({ id }: { id: string }): unknown => ({
    getSnapshot: () => ({ running: app.running === id }),
    subscribe: (heard: () => void): (() => void) => {
      const watching = app.watching.get(id) ?? new Set()
      app.watching.set(id, watching.add(heard))
      return () => void watching.delete(heard)
    },
  }),
}))

type Home = {
  readonly send: HomeCall
  /** Each write asked of it, by path. */
  readonly wrote: Array<string>
  /** Has another device's span open, or none. */
  readonly holdOpen: (isOpen: boolean) => void
}

/** Another device's span, as home holds it open. */
const TABLET = {
  id: "tablet",
  week: "2026-W47",
  ticket: "T2",
  step: "read",
  exercise: null,
  points: [1],
  device: "tablet",
  startedAt: AT,
  keptAt: AT,
  closed: null,
}

/** Home, refusing every write it could take, or taking each. */
function home(takes: boolean): Home {
  const wrote: Array<string> = []
  let isOpen = false
  let started: Readonly<Record<string, unknown>> = {}
  /** A start or close as home answers it: the span as it holds it. */
  const spanOf = (event: unknown, isStart: boolean): unknown => {
    const said = isRecord(event) ? event : {}
    if (isStart) started = said
    return {
      ...started,
      startedAt: started["at"],
      keptAt: started["at"],
      closed: isStart ? null : { ...said, keptAt: said["at"] },
    }
  }
  const json = (status: number, body: unknown): Promise<HomeAnswer> =>
    Promise.resolve({ status, body: JSON.stringify(body) })
  return {
    wrote,
    holdOpen: (now): void => {
      isOpen = now
    },
    send: (method, path, sent): Promise<HomeAnswer> => {
      if (method === "GET") {
        return json(
          200,
          path.startsWith("/rust-work-spans")
            ? {
                week: "2026-W47",
                spans: [],
                open: isOpen ? TABLET : null,
              }
            : { videos: [], events: [], items: [] }
        )
      }
      wrote.push(path)
      if (!takes) {
        const isSpan = path.startsWith("/rust-work-spans")
        if (isSpan && isOpen) return json(409, { error: {}, open: TABLET })
        return json(isSpan ? 409 : 422, { error: { code: "conflict" } })
      }
      const body: unknown = typeof sent === "string" ? JSON.parse(sent) : null
      return json(200, {
        change: path.startsWith("/shelf") ? "kept" : "added",
        idea: body,
        event: body,
        note: body,
        ...(path.startsWith("/rust-work-spans")
          ? { span: spanOf(body, path.endsWith("/start")) }
          : {}),
      })
    },
  }
}

/** A note around a session is `session-notes.test.ts`'s, and its count `practice.test.ts`'s; a week's send, `week-late.test.tsx`'s. */
type Kind = Exclude<
  RefusedKind,
  "sessionNotes" | "rustWeeks" | "interviewWeeks"
>

type Launch = {
  readonly practice: Lane
  readonly voice: Lane
  readonly rust: Lane
  readonly jobs: Lane
  readonly events: Lane
  /** A note of how a recording ended. */
  readonly keepEvent: (id: string) => void
  /** A job found, and a hunch the shop kept for home. */
  readonly keepJobAndHunch: () => void
  readonly Notice: () => JSX.Element | null
  readonly keepNote: () => void
  readonly keepSpan: (isClosed: boolean) => void
  /** Another span, started and closed after that one. */
  readonly keepLater: () => void
  readonly spanAtHome: () => string
  /** The app asks home its version, which is `epoch`. */
  readonly hear: (epoch: number) => Promise<void>
  readonly memory: () => Sent
  /** A run that read the record as `sent` writes it back whole as it ends. */
  readonly writeBack: (sent: Sent) => void
  /** The span home has open, as the tracker reads it. */
  readonly openAtHome: () => string | null | undefined
  /** How often each signal has moved. */
  readonly moved: () => { shelf: number; rest: number }
  readonly send: Readonly<
    Record<Kind, (send: HomeCall) => Promise<HomeExchanged>>
  >
}

/** What is kept on the shelf, always under one name. */
let lesson = "[]"

/** One launch of the app over the same storage. */
async function launch(): Promise<Launch> {
  vi.resetModules()
  const [
    ideas,
    notes,
    videos,
    spans,
    drain,
    sent,
    serves,
    keeping,
    feedback,
    studio,
    rounds,
    practice,
    voice,
    rust,
    core,
    notice,
    again,
    jobs,
    record,
    jobsHome,
    shop,
    events,
    appEvents,
  ] = await Promise.all([
    import("@/lib/home-link/ideas"),
    import("@/lib/home-link/episode-notes"),
    import("@/lib/home-link/videos"),
    import("@/lib/home-link/rust-spans"),
    import("@/lib/home-link/drain"),
    import("@/lib/home-link/sent"),
    import("@/lib/home-link/serves-now"),
    import("@/lib/idea-keeping"),
    import("@/lib/episode-feedback"),
    import("@/lib/studio-keeping"),
    import("@some-ui/rust-rounds"),
    import("@/lib/home-link/practice"),
    import("@/lib/home-link/voice"),
    import("@/lib/home-link/rust-rounds"),
    import("@some-ui/core-utils"),
    import("@/components/refused-notice"),
    import("@/lib/home-link/refused-again"),
    import("@/lib/home-link/jobs"),
    import("@/lib/jobs"),
    import("@/lib/jobs/home"),
    import("@/lib/shop-home/outbox"),
    import("@/lib/home-link/app-events"),
    import("@/lib/app-events"),
  ])
  const storage = core.localStorageOrNull()
  keeping.keepIdeas({
    forHome: () => [
      {
        id: "i1",
        createdAt: AT,
        sentAt: AT,
        title: "Why the mic clips",
        topic: "Studio",
        format: "short",
        keywords: [],
        questions: 1,
        answers: [],
      },
    ],
  })
  const kept: StudioKeeping = {
    store: {
      list: () => Promise.resolve([]),
      audio: () => Promise.resolve(null),
      friction: () => Promise.resolve([]),
      letGoFriction: () => Promise.resolve(),
      subscribe: () => (): void => undefined,
    },
    timeLog: () => [],
    notesForHome: () => [],
    letGoHeldTakes: () => Promise.resolve(0),
    letGoDeletedTakes: () => Promise.resolve(true),
    letGo: () => null,
    keeps: () => undefined,
    atHome: (): void => undefined,
    waitingIds: () => [],
    letGoOnDrive: () => Promise.resolve(0),
    sittingKey: () => "s",
    videosForHome: () => [
      { key: "v/1", video: "v", rev: 1, queuedAt: AT, body: "{}", gone: [] },
    ],
  }
  studio.keepStudio(kept)
  const practiceRun = (
    send: HomeCall,
    going: {
      kept: Array<{
        activity: string
        key: string
        body: string
        savedAt: string
      }>
      hunches: boolean
    }
  ): Promise<HomeExchanged> =>
    drain.drainHome(send, {
      sendRemovals: () => Promise.resolve(),
      read: () =>
        Promise.resolve({
          local: [],
          kept: going.kept,
          cached: [],
        }),
      logGoing: () => Promise.resolve([]),
      studioGoing: () => Promise.resolve(NO_STUDIO),
      reflectionsGoing: () => [],
      stands: () => true,
      letGoHeld: () => undefined,
      promptsGoing: () => [],
      letGoHeldPrompts: () => undefined,
      sessionNotesGoing: () => ({ going: [], onPhone: () => true }),
      letGoHeldSessionNotes: () => undefined,
      hunchesGoing: () => (going.hunches ? shop.hunchOutbox.going() : []),
      hunchesAnswered: shop.hunchOutbox.answered,
      notesGoing: () => Promise.resolve({ going: [], onPhone: () => true }),
      holdNotes: () => undefined,
      lensGoing: () => Promise.resolve({ going: [], onPhone: () => true }),
      koreanGoing: () => Promise.resolve({ going: [], onPhone: () => true }),
      pairing: PAIRING,
      storage,
    })
  return {
    practice: practice.practiceLane,
    voice: voice.voiceLane,
    rust: rust.rustRoundsLane,
    jobs: jobs.jobsLane,
    events: events.appEventsLane,
    keepEvent: (id): void => {
      if (appEvents.appEventsWaiting().some((each) => each.id === id)) return
      appEvents.keepAppEvent({
        family: "outcome",
        id,
        at: AT,
        build: null,
        process: "phone-recording",
        screen: "jobs.notes",
        ending: "kept",
        went: "worked",
        readyMs: 300,
        durationMs: 4_000,
        peak: 0.4,
      })
    },
    keepJobAndHunch: (): void => {
      // Watched for as long as the app is open, as its shell does.
      jobs.jobsLane.subscribe(() => undefined)
      practice.practiceLane.subscribe(() => undefined)
      shop.hunchOutbox.keep("I need a plumber", "r-1")
      const { log } = record.phoneJobs().getSnapshot().state
      if (log.length > 0) return
      record.phoneJobs().record({
        type: "scout",
        voice: [],
        scout: {
          id: "s1",
          track: "adjacent",
          family: "data",
          postingText: null,
          url: "https://jobs.example/1",
          title: "Software engineer",
          why: "Close to home",
        },
      })
    },
    Notice: notice.RefusedRecordsNotice,
    keepNote: (): void => {
      if (feedback.episodeFeedback.getSnapshot().length > 0) return
      feedback.episodeFeedback.keep({
        id: "n1",
        feed: "call",
        episode: "2026-11-13",
        atMs: 1,
        categories: ["shallow"],
        writtenAt: AT,
      })
    },
    keepSpan: (isClosed: boolean): void => {
      rounds.workSpans(storage).keep(() => [
        {
          kind: "start",
          id: "a",
          week: "2026-W47",
          ticket: "T1",
          step: "read",
          exercise: null,
          points: [],
          device: "phone",
          at: AT,
        },
        ...(isClosed
          ? [
              {
                kind: "close" as const,
                id: "a",
                at: "2026-11-19T10:40:00.000Z",
                stoppedBy: "you" as const,
                answer: "all" as const,
                countedSeconds: 1800,
              },
            ]
          : []),
      ])
    },
    keepLater: (): void => {
      rounds.workSpans(storage).keep((kept) =>
        kept.concat(
          kept.map((event) => ({
            ...event,
            id: "c",
            at: event.at.replace("2026-11-19", "2026-11-20"),
          }))
        )
      )
    },
    spanAtHome: (): string => spans.spanEventAtHome("a/start"),
    hear: async (epoch: number): Promise<void> => {
      app.epoch = epoch
      await serves.servesRun().ask("pull")
    },
    memory: (): Sent => sent.readSent(storage, PAIRING),
    writeBack: (read): void => {
      sent.rememberSent(storage, read, {})
    },
    openAtHome: (): string | null | undefined => {
      const open = spans.spansOpenAtHome()
      return open === null || open === undefined ? open : open.id
    },
    moved: (): { shelf: number; rest: number } => ({
      shelf: again.shelfAgain.getSnapshot(),
      rest: again.refusedAgain.getSnapshot(),
    }),
    send: {
      shelf: (send: HomeCall): Promise<HomeExchanged> =>
        practiceRun(send, {
          kept: [{ activity: "topik", key: "k", body: lesson, savedAt: AT }],
          hunches: false,
        }),
      hunches: (send: HomeCall): Promise<HomeExchanged> =>
        practiceRun(send, { kept: [], hunches: true }),
      jobs: (send: HomeCall): Promise<HomeExchanged> =>
        jobsHome.exchangeJobs(record.phoneJobs().keeping, send),
      appEvents: (send: HomeCall): Promise<HomeExchanged> =>
        events.appEventsLane.exchange(send, {
          pairing: PAIRING,
          stands: () => true,
        }),
      ideas: (send: HomeCall): Promise<HomeExchanged> =>
        ideas.sendIdeas(ideas.phoneIdeas(storage, PAIRING), send),
      episodeNotes: (send: HomeCall): Promise<HomeExchanged> =>
        notes.sendEpisodeNotes(notes.phoneEpisodeNotes(storage, PAIRING), send),
      videos: (send: HomeCall): Promise<HomeExchanged> =>
        videos.sendVideos(videos.phoneVideos(storage, PAIRING), send),
      spans: (send: HomeCall): Promise<HomeExchanged> =>
        spans.sendRustSpans(send, storage, PAIRING, "2026-W47"),
    },
  }
}

beforeEach(() => {
  localStorage.clear()
  lesson = "[]"
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  app.running = null
})

const KINDS: ReadonlyArray<Kind> = [
  "shelf",
  "ideas",
  "episodeNotes",
  "videos",
  "spans",
  "jobs",
  "hunches",
  "appEvents",
]
const LANE = {
  shelf: "practice",
  ideas: "voice",
  episodeNotes: "voice",
  videos: "voice",
  spans: "rust",
  jobs: "jobs",
  hunches: "practice",
  appEvents: "events",
} as const satisfies Record<Kind, keyof Launch>

describe.each(KINDS)("RFA1: %s home refused", (kind) => {
  const opened = async (): Promise<Launch> => {
    const phone = await launch()
    phone.keepNote()
    phone.keepSpan(true)
    phone.keepJobAndHunch()
    // Once home took it, it has left: kept only where one is to be refused.
    if (kind === "appEvents") phone.keepEvent("e1")
    return phone
  }

  it("goes again once under each other version, its lane asking, till home takes it", async () => {
    const phone = await opened()
    await phone.hear(43)
    const old = home(false)
    for (let runs = 0; runs < 3; runs += 1) {
      await phone.send[kind](old.send)
      await phone.hear(43)
    }
    expect(old.wrote).toHaveLength(1)

    const lane = phone[LANE[kind]]
    const asked = vi.fn()
    const stop = lane.subscribe(asked)
    // The stores a watch reads as it starts.
    await new Promise((resolve) => setTimeout(resolve, 0))
    asked.mockClear()
    const before = lane.revision()
    await phone.hear(44)
    expect(asked).toHaveBeenCalled()
    expect(lane.revision()).not.toBe(before)
    stop()
    await phone.send[kind](old.send)
    await phone.hear(44)
    await phone.send[kind](old.send)
    expect(old.wrote).toHaveLength(2)

    await phone.hear(45)
    const fixed = home(true)
    await phone.send[kind](fixed.send)
    // A span's close goes with its start.
    expect(fixed.wrote).toHaveLength(kind === "spans" ? 2 : 1)
    await phone.hear(46)
    await phone.send[kind](fixed.send)
    expect(fixed.wrote).toHaveLength(kind === "spans" ? 2 : 1)
  })

  it("goes again across a restart, one refused before any version was heard too", async () => {
    const old = home(false)
    const first = await opened()
    await first.send[kind](old.send)
    const second = await opened()
    await second.send[kind](old.send)
    expect(old.wrote).toHaveLength(1)
    await second.hear(43)
    await second.send[kind](old.send)
    expect(old.wrote).toHaveLength(2)
    const third = await opened()
    await third.hear(43)
    await third.send[kind](old.send)
    expect(old.wrote).toHaveLength(2)
    await third.hear(44)
    await expect(
      third.send[kind]((method, ...asked) =>
        method === "GET"
          ? old.send(method, ...asked)
          : Promise.reject(new Error("no answer"))
      )
    ).rejects.toThrow()
    const fourth = await opened()
    await fourth.hear(44)
    await fourth.send[kind](old.send)
    expect(old.wrote).toHaveLength(3)
  })

  it("is said once, and not again when refused again", async () => {
    const phone = await opened()
    await phone.hear(43)
    render(<phone.Notice />)
    expect(screen.queryByRole("status")).toBeNull()
    await phone.send[kind](home(false).send)
    cleanup()
    render(<phone.Notice />)
    expect(screen.getByRole("status").textContent).toMatch(
      /^Home didn't take 1 .*\. It stays on this phone\./
    )
    act(() => {
      fireEvent.click(screen.getByRole("button"))
    })
    expect(screen.queryByRole("status")).toBeNull()
    await phone.hear(44)
    await phone.send[kind](home(false).send)
    cleanup()
    render(<phone.Notice />)
    // The app's own notes are told of once under each version (C2976).
    expect(screen.queryAllByRole("status")).toHaveLength(
      kind === "appEvents" ? 1 : 0
    )
  })
})

describe("RFA1: the notes of how the app was used", () => {
  it("are said together once under each version, however many more home refuses", async () => {
    const phone = await launch()
    phone.keepEvent("e1")
    await phone.hear(43)
    await phone.send.appEvents(home(false).send)
    render(<phone.Notice />)
    fireEvent.click(screen.getByRole("button"))
    cleanup()
    phone.keepEvent("e2")
    await phone.send.appEvents(home(false).send)
    render(<phone.Notice />)
    expect(screen.queryByRole("status")).toBeNull()
    cleanup()
    // Opened again, home's version not heard yet: still told.
    const next = await launch()
    render(<next.Notice />)
    expect(screen.queryByRole("status")).toBeNull()
    cleanup()
    await phone.hear(44)
    await phone.send.appEvents(home(false).send)
    render(<phone.Notice />)
    expect(screen.getByRole("status").textContent).toMatch(
      /^Home didn't take 2 notes of how the app was used\./
    )
  })

  it("are said as their run ends, and stay said while they are sent again, with every other notice", async () => {
    const phone = await launch()
    phone.keepNote()
    phone.keepEvent("e1")
    await phone.hear(43)
    await phone.send.episodeNotes(home(false).send)
    render(<phone.Notice />)
    const said = (): string => screen.getByRole("status").textContent
    expect(said()).not.toContain("how the app was used")
    const runs = (running: string | null): void =>
      act(() => {
        app.running = running
        for (const heard of app.watching.get("app-events") ?? []) heard()
      })
    runs("app-events")
    expect(said()).toContain("note")
    await phone.send.appEvents(home(false).send)
    runs(null)
    expect(said()).toContain("how the app was used")
    runs("app-events")
    expect(said()).toContain("how the app was used")
  })

  it("are said and put away as a whole run left them, never part-way through one", async () => {
    const phone = await launch()
    phone.keepNote()
    phone.keepEvent("e1")
    phone.keepEvent("e2")
    await phone.hear(43)
    await phone.send.episodeNotes(home(false).send)
    render(<phone.Notice />)
    app.running = "app-events"
    const old = home(false)
    await phone.send.appEvents((method, path, body) => {
      if (path.endsWith("/e2")) {
        // Read again part-way, with one refused, then put away.
        act(() => {
          for (const heard of app.watching.get("app-events") ?? []) heard()
        })
        expect(screen.getByRole("status").textContent).not.toContain(
          "how the app was used"
        )
        fireEvent.click(screen.getByRole("button"))
      }
      return old.send(method, path, body)
    })
    app.running = null
    cleanup()
    render(<phone.Notice />)
    expect(screen.getByRole("status").textContent).toMatch(
      /^Home didn't take 2 notes of how the app was used\./
    )
  })

  it("are said whole under another version, though the one before refused the same ones", async () => {
    const phone = await launch()
    phone.keepNote()
    phone.keepEvent("e1")
    phone.keepEvent("e2")
    await phone.hear(43)
    await phone.send.appEvents(home(false).send)
    render(<phone.Notice />)
    fireEvent.click(screen.getByRole("button"))
    const runs = (running: string): void =>
      act(() => {
        app.running = running
        for (const heard of app.watching.get(running) ?? []) heard()
      })
    // Another lane runs from before the version is heard till theirs does.
    runs("voice")
    await phone.hear(44)
    await phone.send.episodeNotes(home(false).send)
    runs("app-events")
    const old = home(false)
    await phone.send.appEvents((method, path, body) => {
      if (path.endsWith("/e2")) fireEvent.click(screen.getByRole("button"))
      return old.send(method, path, body)
    })
    app.running = null
    cleanup()
    render(<phone.Notice />)
    expect(screen.getByRole("status").textContent).toMatch(
      /^Home didn't take 2 notes of how the app was used\./
    )
  })

  it("keep the newest marks of being told, up to the cap, of whatever kind", async () => {
    const phone = await launch()
    const { TOLD_CAP } = await import("@/lib/home-link/refused-records")
    const { rememberSent } = await import("@/lib/home-link/sent")
    phone.keepNote()
    await phone.hear(43)
    await phone.send.episodeNotes(home(false).send)
    rememberSent(localStorage, phone.memory(), {
      refusedTold: Object.fromEntries(
        Array.from({ length: TOLD_CAP }, (_, i) => [`ideas/i${String(i)}`, ""])
      ),
    })
    render(<phone.Notice />)
    fireEvent.click(screen.getByRole("button"))
    const told = Object.keys(phone.memory().refusedTold)
    expect(told).toHaveLength(TOLD_CAP)
    expect(told).not.toContain("ideas/i0")
    expect(told[0]).toBe("ideas/i1")
    expect(told.at(-1)).toMatch(/^episodeNotes\//)
  })

  it("go again where home was heard as another version while they were sent", async () => {
    const phone = await launch()
    phone.keepEvent("e1")
    phone.keepEvent("e2")
    await phone.hear(43)
    const old = home(false)
    await phone.send.appEvents(async (method, path, body) => {
      if (path.endsWith("/e2")) await phone.hear(44)
      return old.send(method, path, body)
    })
    expect(phone.moved().rest).toBe(1)
    await phone.send.appEvents(old.send)
    expect(old.wrote).toEqual([
      "/app-events/e1",
      "/app-events/e2",
      "/app-events/e1",
    ])
  })

  it("go once a launch to one version on a phone too full to write that down", async () => {
    const phone = await launch()
    phone.keepEvent("e1")
    await phone.hear(43)
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError")
    })
    const old = home(false)
    for (let runs = 0; runs < 3; runs += 1) await phone.send.appEvents(old.send)
    expect(old.wrote).toHaveLength(1)
    await phone.hear(44)
    await phone.send.appEvents(old.send)
    expect(old.wrote).toHaveLength(2)
  })

  it("count as waiting or as refused, never both, and as waiting again under another version", async () => {
    const phone = await launch()
    phone.keepEvent("e1")
    await phone.hear(43)
    await phone.send.appEvents(home(false).send)
    phone.keepEvent("e2")
    const { runningCounts } = await import("@/lib/home-link/running-counts")
    /** By Settings, then by the phone's own report to home. */
    const counts = async (): Promise<unknown> => {
      const { result, unmount } = renderHook(() => phone.events.useCounts())
      const { waiting, refused } = result.current
      unmount()
      const report = await runningCounts({ kind: "paired", id: PAIRING })
      return [
        [waiting, refused.endings],
        [report.waiting.appEvents ?? 0, report.refused.appEvents ?? 0],
      ]
    }
    expect(await counts()).toEqual([
      [1, 1],
      [1, 1],
    ])
    await phone.hear(44)
    expect(await counts()).toEqual([
      [2, 0],
      [2, 0],
    ])
  })
})

/** The row of its lane's sheet each kind home can refuse is counted on. */
const ROW = {
  shelf: "shelf",
  ideas: "ideas",
  episodeNotes: "episodeNotes",
  videos: "videos",
  spans: "workSpans",
  jobs: "jobs",
  hunches: "hunches",
  appEvents: "endings",
} as const satisfies Record<Kind, LaneKind>

describe.each(KINDS)("WOR1: %s home refused", (kind) => {
  it("is counted as refused by its lane, which is then not all clear", async () => {
    const phone = await launch()
    phone.keepNote()
    phone.keepSpan(true)
    phone.keepJobAndHunch()
    phone.keepEvent("e1")
    await phone.hear(43)
    const refused = (): number => {
      const lane = phone[LANE[kind]]
      const { result, unmount } = renderHook(() => lane.useCounts())
      const n = result.current.refused[ROW[kind]] ?? 0
      unmount()
      return n
    }
    expect(refused()).toBe(0)
    await phone.send[kind](home(false).send)
    expect(refused()).toBe(1)
  })
})

describe.each(["videos", "spans"] as const)("WOR1: %s", (kind) => {
  it("are counted by their lane as waiting or as refused, and as waiting again under another version", async () => {
    const phone = await launch()
    if (kind === "spans") phone.keepSpan(true)
    const counts = (): ReadonlyArray<number | undefined> => {
      const { result, unmount } = renderHook(() =>
        laneTotals(phone[LANE[kind]].useCounts())
      )
      const { waiting, refused, held } = result.current
      unmount()
      return [waiting, refused[ROW[kind]], held[ROW[kind]]]
    }
    await phone.hear(43)
    // The videos kept are known once a run has read them.
    await phone.send[kind](() =>
      Promise.resolve({ status: 503, body: "" })
    ).catch(() => undefined)
    const [waiting] = counts()
    if (waiting === undefined) throw new Error("not counted")
    expect(waiting).toBeGreaterThan(0)
    expect(counts()).toEqual([waiting, 0, 0])
    await phone.send[kind](home(false).send)
    expect(counts()).toEqual([waiting - 1, 1, 0])
    await phone.hear(44)
    expect(counts()).toEqual([waiting, 0, 0])
    await phone.send[kind](home(true).send)
    expect(counts()).toEqual([waiting - 1, 0, 1])
  })
})

describe("RFA1", () => {
  it.each([false, true])(
    "says of another lesson under a refused one's name that home didn't take it (#4343), the app closed between: %s",
    async (isClosed) => {
      const first = await launch()
      await first.hear(43)
      const isSaid = async (phone: Launch, body: string): Promise<boolean> => {
        lesson = body
        await phone.send.shelf(home(false).send)
        cleanup()
        render(<phone.Notice />)
        const notice = screen.queryByRole("status")
        if (notice !== null) fireEvent.click(screen.getByRole("button"))
        return notice !== null
      }
      expect(await isSaid(first, "[1]")).toBe(true)
      const next = isClosed ? await launch() : first
      await next.hear(43)
      expect(await isSaid(next, "[2]")).toBe(true)
      expect(await isSaid(next, "[2]")).toBe(false)
      await next.hear(44)
      expect(await isSaid(next, "[2]")).toBe(false)
    }
  )

  it("asks no lane when nothing was refused, or the version is the same", async () => {
    const phone = await launch()
    const lanes = [
      phone.practice,
      phone.voice,
      phone.rust,
      phone.jobs,
      phone.events,
    ]
    const stops = lanes.map((lane) => lane.subscribe(() => undefined))
    // The stores a watch reads as it starts.
    await new Promise((resolve) => setTimeout(resolve, 0))
    const before = lanes.map((lane) => lane.revision())
    await phone.hear(43)
    await phone.hear(44)
    expect(lanes.map((lane) => lane.revision())).toEqual(before)
    for (const stop of stops) stop()
  })

  it("keeps a span never closed here refused, and to the tracker one going again too", async () => {
    const phone = await launch()
    phone.keepSpan(false)
    await phone.hear(43)
    const old = home(false)
    await phone.send.spans(old.send)
    await phone.hear(44)
    await phone.send.spans(old.send)
    expect(old.wrote).toHaveLength(1)
    expect(phone.spanAtHome()).toBe("refused")
    phone.keepSpan(true)
    expect(phone.spanAtHome()).toBe("refused")
    await phone.send.spans(home(true).send)
    expect(phone.spanAtHome()).toBe("held")
  })

  it("leaves another device's open span as it is, and goes once that is closed", async () => {
    const phone = await launch()
    phone.keepSpan(true)
    await phone.hear(43)
    await phone.send.spans(home(false).send)
    await phone.hear(44)
    const busy = home(false)
    busy.holdOpen(true)
    for (let runs = 0; runs < 3; runs += 1) {
      await phone.send.spans(busy.send)
      expect(phone.openAtHome()).toBe("tablet")
    }
    expect(busy.wrote).toEqual([])
    busy.holdOpen(false)
    for (let runs = 0; runs < 3; runs += 1) await phone.send.spans(busy.send)
    expect(busy.wrote).toHaveLength(1)
    expect(phone.openAtHome()).toBeNull()
  })

  it("goes before a newer one kept since, as home takes no start before its latest close", async () => {
    const phone = await launch()
    phone.keepSpan(true)
    await phone.hear(43)
    await phone.send.spans(home(false).send)
    phone.keepLater()
    await phone.hear(44)
    const ids: Array<string> = []
    const takes = home(true)
    await phone.send.spans((method, path, body) => {
      if (method === "POST" && path.endsWith("/start")) {
        const event: unknown = JSON.parse(String(body))
        if (isRecord(event)) ids.push(String(event["id"]))
      }
      return takes.send(method, path, body)
    })
    expect(ids).toEqual(["a", "c"])
    expect(new Set(Object.values(phone.memory().rustSpans))).toEqual(
      new Set(["held"])
    )
  })

  it("holds back nothing new while home can't be read for what is open", async () => {
    const phone = await launch()
    phone.keepSpan(true)
    await phone.hear(43)
    await phone.send.spans(home(false).send)
    phone.keepLater()
    await phone.hear(44)
    const takes = home(true)
    await phone.send.spans((method, path, body) =>
      method === "GET"
        ? Promise.resolve({ status: 500, body: "" })
        : takes.send(method, path, body)
    )
    expect(phone.memory().rustSpans).toMatchObject({
      "a/start": "again",
      "c/start": "held",
      "c/close": "held",
    })
  })

  it("offers a close home refused alone, its start held there", async () => {
    const phone = await launch()
    phone.keepSpan(true)
    await phone.hear(43)
    const [takes, not] = [home(true), home(false)]
    await phone.send.spans((method, path, body) =>
      (path.endsWith("/close") ? not : takes).send(method, path, body)
    )
    expect(phone.memory().rustSpans).toEqual({
      "a/start": "held",
      "a/close": "refused",
    })
    await phone.hear(44)
    const calls: Array<string> = []
    await phone.send.spans((method, path, body) => {
      if (method === "POST") calls.push(path)
      return takes.send(method, path, body)
    })
    expect(calls).toEqual(["/rust-work-spans/close"])
    expect(phone.memory().rustSpans["a/close"]).toBe("held")
  })

  it("tells a lane watched only after home was heard", async () => {
    const first = await launch()
    first.keepJobAndHunch()
    await first.hear(43)
    await first.send.jobs(home(false).send)
    await first.send.hunches(home(false).send)

    const phone = await launch()
    await phone.hear(44)
    phone.keepJobAndHunch()
    const takes = home(true)
    await phone.send.jobs(takes.send)
    await phone.send.hunches(takes.send)
    expect(takes.wrote).toEqual([
      expect.stringMatching(/^\/jobs\/events\//),
      "/phrases/lookup",
    ])
  })

  it("moves only the lanes that hold what was refused", async () => {
    const phone = await launch()
    phone.keepNote()
    await phone.hear(43)
    await phone.send.shelf(home(false).send)
    await phone.hear(44)
    expect(phone.moved()).toEqual({ shelf: 1, rest: 0 })
    await phone.send.episodeNotes(home(false).send)
    await phone.send.shelf(home(true).send)
    await phone.hear(45)
    expect(phone.moved()).toEqual({ shelf: 1, rest: 1 })
  })

  it("says nothing while a lane sends, and stays put away over a run's write or a full phone", async () => {
    const phone = await launch()
    phone.keepNote()
    await phone.hear(43)
    await phone.send.episodeNotes(home(false).send)
    for (const lane of ["practice", "voice", "rust-rounds", "jobs"]) {
      app.running = lane
      render(<phone.Notice />)
      expect(screen.queryByRole("status"), lane).toBeNull()
      cleanup()
    }
    app.running = null

    const read = phone.memory()
    render(<phone.Notice />)
    fireEvent.click(screen.getByRole("button"))
    phone.writeBack(read)
    const next = await launch()
    render(<next.Notice />)
    expect(screen.queryByRole("status")).toBeNull()
    cleanup()

    await next.send.ideas(home(false).send)
    render(<next.Notice />)
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError")
    })
    fireEvent.click(screen.getByRole("button"))
    expect(screen.queryByRole("status")).toBeNull()
  })

  it("is not undone by a run that began before the version was heard", async () => {
    const phone = await launch()
    phone.keepNote()
    await phone.hear(43)
    await phone.send.episodeNotes(home(false).send)
    const taking = home(true)
    // Practice's run read the record, then the version is heard, then it ends.
    await phone.send.shelf(async (...call) => {
      await phone.hear(44)
      return taking.send(...call)
    })
    const notes = home(true)
    await phone.send.episodeNotes(notes.send)
    expect(notes.wrote).toHaveLength(1)
    expect(phone.memory().shelf).not.toEqual({})
  })
})
