/**
 * @vitest-environment jsdom
 *
 * Practice's lane hears the records HF5 added to its drain (LA15): a new
 * soundbite, LeetType answer note or grammar-lens entry moves its revision,
 * so its watch asks for a run, and each counts as waiting until this phone
 * knows home holds it. Once its run has sent them, their stores hear what
 * home holds (OS1). A LeetType session finishing asks for a run too, and
 * it and Studio's sittings and answers count as waiting until home holds
 * them (#2425); and what is noted around a session is sent, counted waiting
 * or refused, and offered again to another version of home (#4281, RFA1).
 */
import { createHash } from "node:crypto"
import { useSyncExternalStore } from "react"
import { queryClient } from "@/providers/tanstack-query"
import { sessionRecord } from "@/test-support/session-record"
import { seedStop, stopRecord } from "@/test-support/session-stop"
import type { HomeCall } from "@some-ui/core-utils"
import type { HomeSession, SessionEvent } from "@some-ui/leetype"
import type {
  Friction,
  Project,
  Soundbite,
  TimeEvent,
} from "@some-ui/soundbites"
import type { HomeHolds } from "@some-ui/voice-capture"
import { act, renderHook } from "@testing-library/react"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import type { KoreanEntry } from "@some-ui/topik"
import { fillStorage } from "@/lib/held-list/__tests__/storage-quota"
import { homeLink, pairing } from "@/lib/home-link/index"
import { INITIAL_KEPT } from "@/lib/home-link/kept-model"
import type { Kept } from "@/lib/home-link/kept-runtime"
import { laneExchange } from "@/lib/home-link/kept-runtime"
import { watchKept } from "@/lib/home-link/kept-watch"
import { koreanDigest, koreanKey } from "@/lib/home-link/korean-record"
import { laneTotals } from "@/lib/home-link/lanes"
import type { LensEntry } from "@/lib/home-link/lens-record"
import { lensDigest, lensKey } from "@/lib/home-link/lens-record"
import type { Pairing } from "@/lib/home-link/model"
import { notesAtHome } from "@/lib/home-link/notes"
import { practiceLane, settledNotes } from "@/lib/home-link/practice"
import { heardHomeVersion } from "@/lib/home-link/refused-again"
import { untoldIn, untoldKey } from "@/lib/home-link/refused-records"
import {
  digestOf,
  readSent,
  rememberSent,
  SENT_KEY,
} from "@/lib/home-link/sent"
import {
  leetypeNotes,
  leetypeNotesAtHome,
  phoneSpokenTakes,
} from "@/lib/leetype-takes"
import { reflections } from "@/lib/session-reflection"
import { giveAnswers } from "@/lib/session-reflection/__tests__/give-answers"
import type { Stop } from "@/lib/session-stop"
import { latestStop, updateStop } from "@/lib/session-stop"
import type { ShelfClient } from "@/lib/shelf-client"
import { createShelfClient } from "@/lib/shelf-client"
import { hunchOutbox } from "@/lib/shop-home/outbox"
import { keepSoundbites } from "@/lib/soundbite-keeping"
import { keepStudio } from "@/lib/studio-keeping"
import { sessionsKey } from "@/lib/tenant/queries"

const fakes = vi.hoisted(
  (): {
    bites: Array<Soundbite>
    bitesHeard: Set<() => void>
    lens: Array<unknown>
    lensHeard: Set<() => void>
    readAloudHeard: Set<() => void>
    /** Each reading of what home holds the soundbites' page was handed. */
    bitesHeld: Array<() => (id: string) => HomeHolds>
    /** The voice notes home holds, as the voice lane last heard. */
    voiceHeld: Array<string>
    /** Read aloud's record, and how often it was read. */
    korean: Array<KoreanEntry>
    koreanReads: number
    /** Each kept item as it is now, by key. */
    shelf: Readonly<Record<string, string>>
    /** LeetType's finished sessions, as its log reads now. */
    finished: Array<HomeSession>
    /** How often LeetType's log was opened. */
    logOpened: number
    logHeard: Set<(event: SessionEvent) => void>
    /** How often the written reflections were let go of, on a run's answers. */
    letGo: number
  } => ({
    bites: [],
    bitesHeard: new Set(),
    lens: [],
    lensHeard: new Set(),
    readAloudHeard: new Set(),
    korean: [],
    koreanReads: 0,
    shelf: {},
    bitesHeld: [],
    voiceHeld: [],
    finished: [],
    logOpened: 0,
    logHeard: new Set(),
    letGo: 0,
  })
)

vi.mock("@/lib/device-backend/native-http", () => ({
  homeRequest: (): Promise<never> =>
    Promise.reject(new Error("this test sends nothing")),
}))
vi.mock("@/lib/home-link/credential", () => ({
  nativeCredential: {
    read: (): Promise<{ record: string | null; lost: boolean }> =>
      Promise.resolve({
        record: JSON.stringify({ base: PAIRING, token: "t" }),
        lost: false,
      }),
    write: (): Promise<void> => Promise.resolve(),
    clear: (): Promise<void> => Promise.resolve(),
  },
}))
// The phone's ports for a run, carrying only the notes (`./going`'s `notesGoing`).
// None was removed from the shelf by hand.
vi.mock("@/lib/home-link/shelf-removals-kept", () => ({
  phoneRemovals: { recall: (): Promise<void> => Promise.resolve() },
}))
vi.mock("@/lib/home-link/going", () => ({
  shelfOnPhone: (): Promise<unknown> => Promise.resolve(fakes.shelf),
  readPhone: (): Promise<unknown> =>
    Promise.resolve({ local: [], kept: [], cached: [] }),
  logGoing: (): Promise<Array<never>> => Promise.resolve([]),
  studioGoing: (): Promise<unknown> =>
    Promise.resolve({
      sittings: [],
      reports: [],
      letGo: () => Promise.resolve(),
    }),
  reflectionsGoing: (): Array<never> => [],
  letGoHeldReflections: (): void => {
    fakes.letGo += 1
  },
  promptsGoing: (): Array<never> => [],
  letGoHeldPrompts: (): void => undefined,
  notesGoing: async (pairing: string): Promise<unknown> => {
    const { leetypeNotes: answers } = await import("@/lib/leetype-takes")
    const { notesOf, notesToSend } = await import("@/lib/home-link/notes")
    const { readSent: sentOf } = await import("@/lib/home-link/sent")
    const notes = notesOf(fakes.bites, answers())
    return {
      going: notesToSend(notes, sentOf(localStorage, pairing)),
      onPhone: (): boolean => true,
    }
  },
  lensGoing: (): Promise<unknown> =>
    Promise.resolve({ going: [], onPhone: () => true }),
  koreanGoing: (): Promise<unknown> =>
    Promise.resolve({ going: [], onPhone: () => true }),
}))
vi.mock("@/lib/voice-home", () => ({
  phoneVoiceHome: (): unknown => ({
    getSnapshot: (): unknown => ({
      waiting: [],
      pairing: PAIRING,
      held: fakes.voiceHeld,
      heldAt: {},
      refused: [],
      roomless: [],
    }),
  }),
}))
vi.mock("@/lib/tenant", () => ({
  useSessions: (): { data: Array<never> } => ({ data: [] }),
}))
vi.mock("@some-ui/leetype", () => ({
  createSessionLogStore: (): unknown => {
    fakes.logOpened += 1
    return { readOnly: false, getSnapshot: () => ({ log: [], problem: null }) }
  },
  finishedSessions: (): Array<HomeSession> => fakes.finished,
  onSessionLogged: (listener: (event: SessionEvent) => void): (() => void) => {
    fakes.logHeard.add(listener)
    return (): void => {
      fakes.logHeard.delete(listener)
    }
  },
}))
vi.mock("@some-ui/topik", () => ({
  JOINED_KINDS: ["pace"],
  joinFromHome: (): unknown => ({ isKept: true, held: [], lacking: [] }),
  lensRecordForExport: (): unknown => ({ entries: fakes.lens, sessions: [] }),
  onLensRecordWritten: (listener: () => void): (() => void) => {
    fakes.lensHeard.add(listener)
    return (): void => {
      fakes.lensHeard.delete(listener)
    }
  },
  readAloudForHome: (): Array<KoreanEntry> => {
    fakes.koreanReads += 1
    return fakes.korean
  },
  onReadAloudWritten: (listener: () => void): (() => void) => {
    fakes.readAloudHeard.add(listener)
    return (): void => {
      fakes.readAloudHeard.delete(listener)
    }
  },
}))

/** Whether the app is in front, as the document says. */
let shownAs: DocumentVisibilityState = "visible"

/** The pairing's id, for a credential stored before ids: its base. */
const PAIRING = "https://home.example/api/v1"

/** The soundbites whose audio their store was asked to let go. */
const bitesLeft: Array<string> = []

const BITE: Soundbite = {
  id: "b1",
  recordedAt: "2026-11-01T08:30:00.000Z",
  durationMs: 5000,
  mimeType: "audio/webm",
  bytes: 4,
  context: {
    source: "direct",
    lastSessionAt: null,
    openSessions: 0,
    timeZone: "UTC",
  },
}

/** A finished LeetType session, in its home form. */
const SESSION: HomeSession = {
  session: "s1",
  events: [
    {
      id: "e1",
      at: "2026-11-01T09:00:00.000Z",
      session: "s1",
      type: "ended",
      how: "declared",
      file: "f",
      screen: "x",
    },
  ],
}

/** What an event the log keeps carries besides its type and session. */
const LOGGED = { id: "x", at: "2026-11-01T09:00:00.000Z" }

const STARTED: SessionEvent = {
  ...LOGGED,
  session: "s",
  type: "started",
  file: "f",
  form: "full",
  declaredMinutes: 10,
}

const ENTRY: LensEntry = {
  session: "2026-11-01T09:00:00.000Z",
  line: "cup",
  shownAt: "2026-11-01T09:01:00.000Z",
  closedAt: "2026-11-01T09:01:05.000Z",
  cue: null,
  shape: "judge-authored",
  answer: "looks right",
  right: true,
  expired: false,
  shown: [],
  chosen: null,
  answerMs: 4000,
  rushed: false,
  racing: false,
  stepDown: null,
  situation: null,
  take: null,
}

/** Tells everyone listening to `heard` that their store changed, and lets reads land. */
async function changed(heard: Set<() => void>): Promise<void> {
  await act(async () => {
    for (const listener of heard) listener()
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** The lane's watch over a run that only counts how often it was asked for. */
function watched(): { want: ReturnType<typeof vi.fn>; stop: () => void } {
  const want = vi.fn()
  const kept: Kept = {
    getSnapshot: () => INITIAL_KEPT,
    subscribe: () => (): void => undefined,
    want,
    // The watch's own first ask: the lane is idle here, so it asks for a run.
    nudge: want,
    pull: () => Promise.reject(new Error("the watch never pulls")),
  }
  const stop = watchKept(
    { revision: practiceLane.revision, subscribe: practiceLane.subscribe },
    kept
  )
  return { want, stop }
}

/** Remembers, as home's answers would, that home holds `more`. */
function homeHolds(more: {
  notes?: Record<string, string>
  lens?: Record<string, string>
  korean?: Record<string, string>
  shelf?: Record<string, string>
  refused?: Record<string, string>
  leetype?: Record<string, string>
  studio?: Record<string, string>
}): void {
  rememberSent(localStorage, readSent(localStorage, PAIRING), more)
}

const shelfClient = (): ShelfClient => {
  const client = createShelfClient("topik", () =>
    Promise.resolve(Response.json({}))
  )
  if (client === undefined) throw new Error("no shelf")
  return client
}
/** An item is kept: what `fakes.shelf` says is on the phone from now on. */
const shelfKept = (): Promise<void> =>
  act(async () => {
    await shelfClient().keep("a", "{}")
  })

beforeAll(async () => {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => shownAs,
  })
  // `keepSoundbites` has no undo: the store stays handed in for the file.
  keepSoundbites({
    store: {
      list: () => Promise.resolve([...fakes.bites]),
      audio: () => Promise.resolve(null),
      subscribe: (listener) => {
        fakes.bitesHeard.add(listener)
        return (): void => {
          fakes.bitesHeard.delete(listener)
        }
      },
      letGoDeleted: () => Promise.resolve(),
      letGoOnHome: (ids): Promise<void> => {
        bitesLeft.push(...ids)
        return Promise.resolve()
      },
    },
    atHome: (next): void => {
      fakes.bitesHeld.push(next)
    },
    keptWhere: (): void => undefined,
    audioFrom: () => undefined,
  })
  homeLink()
  await vi.waitFor(() => {
    expect(pairing().kind).toBe("paired")
  })
})

afterAll(() => {
  localStorage.clear()
})

describe("Practice's lane, for HF5's records", () => {
  it("asks for a run on a new soundbite, answer note or lens entry, and counts each waiting until home holds it", async () => {
    const { want, stop } = watched()
    // Paired, so the lens record is watched once topik loads.
    await vi.waitFor(() => {
      expect(fakes.lensHeard.size).toBe(1)
    })
    expect(fakes.bitesHeard.size).toBe(1)
    want.mockClear()
    const counts = renderHook(() => laneTotals(practiceLane.useCounts()))
    expect(counts.result.current.waiting).toBe(0)

    fakes.bites = [BITE]
    await changed(fakes.bitesHeard)
    expect(want).toHaveBeenCalledTimes(1)
    expect(counts.result.current.waiting).toBe(1)

    let noted = false
    act(() => {
      noted = phoneSpokenTakes().note({
        take: null,
        file: "two-sum.md",
        screen: "approach",
        prompt: "Which structure?",
        rubric: ["a map"],
        ticks: [],
        typed: "a hash map",
      })
    })
    expect(noted).toBe(true)
    expect(want).toHaveBeenCalledTimes(2)
    expect(counts.result.current.waiting).toBe(2)

    fakes.lens = [ENTRY]
    await changed(fakes.lensHeard)
    expect(want).toHaveBeenCalledTimes(3)
    expect(counts.result.current.waiting).toBe(3)

    // The same entry seen further is a change home lacks: it asks again.
    fakes.lens = [{ ...ENTRY, right: false }]
    await changed(fakes.lensHeard)
    expect(want).toHaveBeenCalledTimes(4)
    expect(counts.result.current.waiting).toBe(3)

    // A store saying it changed with nothing new asks for nothing.
    await changed(fakes.lensHeard)
    await changed(fakes.bitesHeard)
    expect(want).toHaveBeenCalledTimes(4)

    // Each write read aloud keeps (a rep, a pace) asks for a run (KH3).
    expect(fakes.readAloudHeard.size).toBe(1)
    await changed(fakes.readAloudHeard)
    expect(want).toHaveBeenCalledTimes(5)
    // What it keeps waits, counted as the phone's report does (WOR1).
    const pace: KoreanEntry = { kind: "pace", key: "w1", body: { ms: 900 } }
    fakes.korean = [pace, { kind: "tally", key: "s1", body: { said: 1 } }]
    await changed(fakes.readAloudHeard)
    expect(counts.result.current.waiting).toBe(5)
    // Read once for each write, however often the mark is drawn.
    const reads = fakes.koreanReads
    counts.rerender()
    expect(fakes.koreanReads).toBe(reads)
    homeHolds({ korean: { [koreanKey(pace)]: koreanDigest(pace) } })
    counts.rerender()
    expect(counts.result.current.waiting).toBe(4)
    fakes.korean = []
    await changed(fakes.readAloudHeard)

    // A kept item, home holding it as it was, then one it refused (#4389).
    fakes.shelf = { "topik/a": "a2 t", "topik/b": "b1 t" }
    homeHolds({ shelf: { "topik/a": "a1 t" }, refused: { "topik/b": "b1 t" } })
    await shelfKept()
    await vi.waitFor(() => {
      expect(counts.result.current.waiting).toBe(4)
    })
    expect(counts.result.current.refused.shelf).toBe(1)
    homeHolds({ shelf: { "topik/a": "a2 t" } })
    counts.rerender()
    expect(counts.result.current.waiting).toBe(3)
    fakes.shelf = {}
    await act(() => shelfClient().remove("a"))
    expect(counts.result.current.refused.shelf).toBe(0)

    const noteId = leetypeNotes()[0]?.id ?? ""
    expect(noteId).not.toBe("")
    homeHolds({
      notes: { "soundbite:b1": "sha", [`leetype:${noteId}`]: "sha" },
      lens: { [lensKey(ENTRY)]: lensDigest({ ...ENTRY, right: false }) },
    })
    counts.rerender()
    expect(counts.result.current.waiting).toBe(0)

    counts.unmount()
    stop()
    expect(fakes.bitesHeard.size).toBe(0)
    expect(fakes.lensHeard.size).toBe(0)
    expect(fakes.readAloudHeard.size).toBe(0)
  })

  it("counts a hunch home didn't answer as waiting until home has it (KP4), and one it refused as refused alone (WOR1)", () => {
    const counts = renderHook(() => laneTotals(practiceLane.useCounts()))
    const before = counts.result.current.waiting
    act(() => {
      expect(hunchOutbox.keep("I need a plumber", "fit-1")).toBe(true)
    })
    expect(counts.result.current.waiting).toBe(before + 1)
    act(() => {
      hunchOutbox.answered(new Set(["fit-1"]), new Set())
    })
    expect(counts.result.current.waiting).toBe(before)
    expect(counts.result.current.refused.hunches).toBe(0)
    // One home refused is set aside, never sent again: it waits for nothing.
    act(() => {
      expect(hunchOutbox.keep("a refused hunch", "fit-2")).toBe(true)
    })
    expect(counts.result.current.waiting).toBe(before + 1)
    act(() => {
      hunchOutbox.answered(new Set(), new Set(["fit-2"]))
    })
    expect(counts.result.current.waiting).toBe(before)
    expect(counts.result.current.refused.hunches).toBe(1)
    counts.unmount()
  })

  it("lets go on a run's answers only under the pairing it went by (LOA1)", async () => {
    const send: HomeCall = () =>
      Promise.resolve({ status: 200, body: '{"entries":[]}' })
    let now: Pairing = { kind: "paired", id: PAIRING }
    fakes.letGo = 0
    await laneExchange(practiceLane, () => now)(send)
    expect(fakes.letGo).toBe(1)
    const run = laneExchange(practiceLane, () => now)(send)
    now = { kind: "unpaired" }
    await run
    expect(fakes.letGo).toBe(1)
  })

  it("reads home's Korean paces on its first run in front, once, and again after the app was away (KPT1)", async () => {
    const stop = practiceLane.subscribe(() => undefined)
    const goes = (to: DocumentVisibilityState): void => {
      shownAs = to
      document.dispatchEvent(new Event("visibilitychange"))
    }
    let reads = 0
    const send: HomeCall = (method) => {
      if (method === "GET") reads += 1
      return Promise.resolve({ status: 200, body: '{"entries":[]}' })
    }
    const run = (): Promise<unknown> =>
      practiceLane.exchange(send, { pairing: PAIRING, stands: () => true })
    goes("hidden")
    goes("visible")
    await run()
    await run()
    expect(reads).toBe(1)
    goes("hidden")
    goes("visible")
    await run()
    expect(reads).toBe(2)
    stop()
  })

  it("OS1: a store full while home held none says so no longer once a run has sent what waited, with no other redraw", async () => {
    // Home holds nothing yet, and the voice lane has told the stores how to
    // read what home holds, as its watch does on starting.
    localStorage.removeItem(SENT_KEY)
    leetypeNotesAtHome(() => notesAtHome("leetype"))
    fakes.bites = [BITE]
    fakes.voiceHeld = ["b1"]
    const note = (): boolean =>
      phoneSpokenTakes().note({
        take: null,
        file: "two-sum.md",
        screen: "approach",
        prompt: "Which structure?",
        rubric: ["a map"],
        ticks: [],
        typed: "a hash map",
      })
    act(() => {
      while (note()) {
        // Noted, until there is no room.
      }
    })
    const port = phoneSpokenTakes()
    const shown = renderHook(() =>
      useSyncExternalStore(port.subscribe, port.getSnapshot)
    )
    expect(shown.result.current.noNoteRoom).toBe("untilHome")
    const toldBefore = fakes.bitesHeld.length

    const puts: Array<string> = []
    const send: HomeCall = (method, path, body) => {
      if (path === "/korean/pace")
        return Promise.resolve({ status: 200, body: '{"entries":[]}' })
      expect(method).toBe("PUT")
      puts.push(path)
      const sha = createHash("sha256")
        .update(typeof body === "string" ? body : "")
        .digest("hex")
      return Promise.resolve({
        status: 200,
        body: JSON.stringify({ change: "added", note: { sha256: sha } }),
      })
    }
    await act(async () => {
      await expect(
        practiceLane.exchange(send, { pairing: PAIRING, stands: () => true })
      ).resolves.toEqual({ kind: "synced" })
    })
    expect(puts).toContain("/study-notes/soundbite/b1")
    // Its record landed after its audio: it leaves now, not at a later start.
    expect(bitesLeft).toContain("b1")
    expect(puts.filter((p) => p.startsWith("/study-notes/leetype/"))).toEqual(
      leetypeNotes().map((n) => `/study-notes/leetype/${n.id}`)
    )

    // The answers' screen heard it, so one more is taken again.
    expect(shown.result.current.noNoteRoom).toBeNull()
    let noted = false
    act(() => {
      noted = note()
    })
    expect(noted).toBe(true)

    // The soundbites' page was told again: home holds b1's audio and record.
    expect(fakes.bitesHeld.length).toBe(toldBefore + 1)
    const held = fakes.bitesHeld.at(-1)
    expect(held?.()("b1")).toBe("held")
    fakes.voiceHeld = []
    expect(held?.()("b1")).toBe("notHeld")
    shown.unmount()
  })

  it("#2425: a LeetType session finishing asks for a run, and it and Studio's sittings and answers count until home holds them", async () => {
    const { want, stop } = watched()
    // Paired, so LeetType's log is watched once it loads.
    await vi.waitFor(() => {
      expect(fakes.logHeard.size).toBe(1)
    })
    want.mockClear()
    const counts = renderHook(() => laneTotals(practiceLane.useCounts()))
    const before = counts.result.current.waiting

    /** Tells the log's listeners it kept `event`. */
    const logged = (event: SessionEvent): void => {
      act(() => {
        for (const listener of fakes.logHeard) listener(event)
      })
    }

    // A step of a session under way reads nothing and asks for nothing.
    const opened = fakes.logOpened
    logged({ ...LOGGED, session: "s2", type: "parked", file: "f", screen: "x" })
    expect(fakes.logOpened).toBe(opened)
    expect(want).not.toHaveBeenCalled()

    // The session ending is read, asks for a run and counts as waiting.
    fakes.finished = [SESSION]
    logged({
      ...LOGGED,
      session: "s1",
      type: "ended",
      how: "declared",
      file: "f",
      screen: "x",
    })
    expect(want).toHaveBeenCalledTimes(1)
    expect(counts.result.current.waiting).toBe(before + 1)

    homeHolds({ leetype: { s1: digestOf(SESSION) } })
    counts.rerender()
    expect(counts.result.current.waiting).toBe(before)

    // A new session starting finishes the one before it: read, asked for.
    const LEFT: HomeSession = {
      session: "s0",
      events: [{ ...STARTED, id: "e0", session: "s0" }],
    }
    fakes.finished = [SESSION, LEFT]
    logged({ ...STARTED, session: "s2" })
    expect(want).toHaveBeenCalledTimes(2)
    expect(counts.result.current.waiting).toBe(before + 1)

    // An event kept in a session already finished is read again too.
    const MORE: HomeSession = {
      session: "s1",
      events: [
        ...SESSION.events,
        {
          ...LOGGED,
          id: "e2",
          session: "s1",
          type: "parked",
          file: "f",
          screen: "x",
        },
      ],
    }
    fakes.finished = [MORE, LEFT]
    logged({
      ...LOGGED,
      id: "e2",
      session: "s1",
      type: "parked",
      file: "f",
      screen: "x",
    })
    expect(want).toHaveBeenCalledTimes(3)
    expect(counts.result.current.waiting).toBe(before + 2)
    homeHolds({ leetype: { s0: digestOf(LEFT), s1: digestOf(MORE) } })
    counts.rerender()
    expect(counts.result.current.waiting).toBe(before)

    // Studio, once its route hands its record in: one sitting and its answer.
    const projects: Array<Project> = [
      {
        schema: "some-ui.studio-project/1",
        id: "p1",
        revisions: [],
        notes: [],
        takes: [],
        chosen: {},
        sittings: [
          {
            id: "k1",
            openedAt: "2026-11-01T10:00:00.000Z",
            closedAt: "2026-11-01T10:20:00.000Z",
            done: "",
            next: "",
            shot: null,
          },
        ],
      },
    ]
    const answer: Friction = {
      project: "p1",
      sitting: "k1",
      shot: null,
      at: "2026-11-01T10:20:00.000Z",
      went: "smooth",
      gotInTheWay: null,
    }
    const friction: Array<Friction> = [answer]
    const timeLog: Array<TimeEvent> = [
      {
        id: "t1",
        at: "2026-11-01T10:00:00.000Z",
        sitting: "k1",
        kind: "record",
        type: "sitting_opened",
        screen: null,
      },
    ]
    const studioHeard = new Set<() => void>()
    await act(async () => {
      keepStudio({
        store: {
          list: () => Promise.resolve(projects),
          audio: () => Promise.resolve(null),
          friction: () => Promise.resolve([...friction]),
          letGoFriction: () => Promise.resolve(),
          subscribe: (listener) => {
            studioHeard.add(listener)
            return (): void => {
              studioHeard.delete(listener)
            }
          },
        },
        timeLog: () => timeLog,
        notesForHome: () => [],
        letGoHeldTakes: () => Promise.resolve(0),
        letGoDeletedTakes: () => Promise.resolve(true),
        letGo: () => "home",
        keeps: () => undefined,
        atHome: (): void => undefined,
        waitingIds: () => [],
        letGoOnDrive: () => Promise.resolve(0),
        sittingKey: (sitting) => sitting.id,
        videosForHome: () => [],
      })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(counts.result.current.waiting).toBe(before + 2)

    // Its sitting noted held, home still lacks the answer until it leaves.
    homeHolds({ studio: { k1: digestOf({ events: timeLog }) } })
    counts.rerender()
    expect(counts.result.current.waiting).toBe(before + 1)

    // A write to Studio's store, the answer let go, is read and counted.
    want.mockClear()
    friction.length = 0
    await changed(studioHeard)
    expect(want).toHaveBeenCalledTimes(1)
    expect(counts.result.current.waiting).toBe(before)

    // A step of the sitting, which tells no one, is seen as the app comes back.
    const whole = practiceLane.whole?.()
    timeLog.push({
      id: "t2",
      at: "2026-11-01T10:05:00.000Z",
      sitting: "k1",
      kind: "record",
      type: "page_hidden",
      screen: null,
    })
    expect(practiceLane.whole?.()).not.toBe(whole)

    counts.unmount()
    stop()
    expect(fakes.logHeard.size).toBe(0)
  })
})

describe("Practice's lane, for what is noted around a session (#4281)", () => {
  const over = (path: string): string => path.split("/")[2] ?? ""

  it("asks for a run as a stop settles, sends it by the drain, and counts it until home holds it", async () => {
    const { want, stop } = watched()
    want.mockClear()
    const counts = renderHook(() => laneTotals(practiceLane.useCounts()))
    const before = counts.result.current.waiting

    let made: Stop | null = null
    act(() => {
      made = seedStop(stopRecord(60_000, { sessionId: "noted" }))
    })
    // Still open: nothing to send yet.
    expect(want).not.toHaveBeenCalled()
    expect(counts.result.current.waiting).toBe(before)
    act(() => {
      if (made !== null) updateStop(made, { outcome: "done" })
    })
    expect(want).toHaveBeenCalledTimes(1)
    expect(counts.result.current.waiting).toBe(before + 1)
    expect(counts.result.current.held).toHaveProperty("sessionNotes", 0)

    const sent: Array<string> = []
    const refusing: HomeCall = (method, path) => {
      sent.push(`${method} ${over(path)}`)
      return Promise.resolve(
        path.startsWith("/session-notes/")
          ? { status: 422, body: "" }
          : { status: 200, body: "{}" }
      )
    }
    await act(() =>
      practiceLane.exchange(refusing, { pairing: PAIRING, stands: () => true })
    )
    expect(sent).toContain("PUT stop")
    counts.rerender()
    expect(counts.result.current.waiting).toBe(before)
    expect(counts.result.current.refused).toHaveProperty("sessionNotes", 1)
    expect(untoldIn(untoldKey())).toContainEqual(["sessionNotes", 1])

    // Another version of home: it waits again, and a run is asked for (RFA1).
    want.mockClear()
    act(() => {
      heardHomeVersion("a newer one")
    })
    expect(want).toHaveBeenCalled()
    expect(counts.result.current.waiting).toBe(before + 1)

    const taking: HomeCall = (_, path, body) =>
      Promise.resolve({
        status: 200,
        body: path.startsWith("/session-notes/")
          ? `{"entry":{"body":${String(body)}}}`
          : "{}",
      })
    await act(() =>
      practiceLane.exchange(taking, { pairing: PAIRING, stands: () => true })
    )
    counts.rerender()
    expect(counts.result.current.waiting).toBe(before)
    expect(counts.result.current.refused).toHaveProperty("sessionNotes", 0)
    // Kept on home, and how many isn't said.
    expect(counts.result.current.held).not.toHaveProperty("sessionNotes")
    stop()
  })

  it("names the session of answers given since, before it can be deleted, and asks for a run", () => {
    const { want, stop } = watched()
    act(() => {
      queryClient.setQueryData(sessionsKey, [
        sessionRecord({ id: "read", createdAt: LOGGED.at }),
      ])
    })
    want.mockClear()
    act(() => {
      giveAnswers("read", { worthwhile: "yes" }, null)
    })
    expect(reflections.answerSets().given).toMatchObject([
      { sessionId: "read", sessionCreatedAt: LOGGED.at },
    ])
    expect(want).toHaveBeenCalled()
    act(() => {
      reflections.letGo(reflections.getSnapshot().kept.map(({ id }) => id))
      queryClient.removeQueries({ queryKey: sessionsKey })
    })
    stop()
  })

  it("ends, and still gives the answers, on a phone too full to name their session", () => {
    act(() => {
      giveAnswers("unnamed", { worthwhile: "yes" }, null)
      queryClient.setQueryData(sessionsKey, [
        sessionRecord({ id: "unnamed", createdAt: LOGGED.at }),
      ])
    })
    fillStorage()
    // As the app starts, and as another is given.
    const { stop } = watched()
    act(() => {
      expect(giveAnswers("unnamed", { worthwhile: "no" }, null)).toBe("kept")
    })
    expect(reflections.answerSets().given).toMatchObject([
      { body: { answers: { worthwhile: "no" } } },
    ])
    expect(reflections.answerSets().given[0]).not.toHaveProperty(
      "sessionCreatedAt"
    )
    vi.restoreAllMocks()
    act(() => {
      reflections.letGo(reflections.getSnapshot().kept.map(({ id }) => id))
      queryClient.removeQueries({ queryKey: sessionsKey })
    })
    stop()
  })

  it("counts answers that wait as they are given, and let go", () => {
    const { stop } = watched()
    const counts = renderHook(() => laneTotals(practiceLane.useCounts()))
    const before = counts.result.current.waiting
    act(() => {
      giveAnswers("waits", { worthwhile: "yes" }, null)
    })
    counts.rerender()
    expect(counts.result.current.waiting).toBe(before + 1)
    act(() => {
      reflections.letGo(reflections.getSnapshot().kept.map(({ id }) => id))
    })
    counts.rerender()
    // Let go here, how they were left still goes home.
    expect(counts.result.current.waiting).toBe(before + 1)
    stop()
  })

  it("reads what is noted again once answers move, though no stop or session did", () => {
    const sessions: Array<never> = []
    const said = (): ReadonlyArray<unknown> =>
      settledNotes(sessions).filter(({ key }) => key === "asked")
    expect(said()).toEqual([])
    giveAnswers("asked", { worthwhile: "yes" }, null)
    expect(said()).toHaveLength(1)
    giveAnswers("asked", {}, null)
    expect(said()).toMatchObject([{ note: { answers: {} } }])
  })

  it("names a note's session as the app reads the sessions, before one can be deleted", () => {
    const { stop } = watched()
    seedStop(stopRecord(60_000, { sessionId: "read" }))
    act(() => {
      queryClient.setQueryData(sessionsKey, [
        sessionRecord({ id: "read", createdAt: LOGGED.at }),
      ])
    })
    expect(latestStop("read")).toHaveProperty("sessionCreatedAt", LOGGED.at)
    act(() => {
      queryClient.removeQueries({ queryKey: sessionsKey })
    })
    stop()
  })
})
