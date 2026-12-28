/**
 * @vitest-environment jsdom
 *
 * WOR1 (`./aph-counts.test.tsx`): each lane's count of what waits, held to
 * the phone's report (`../running-counts`) kind by kind. Each kind has a
 * number of its own, so one left at none, or given another's, fails.
 */
import { seedStop, stopRecord } from "@/test-support/session-stop"
import { renderHook } from "@testing-library/react"
import { expect, it, vi } from "vitest"

import type { LaneCounts } from "@/lib/home-link/lanes"

import { biteOf } from "./phone-stores"

const AT = "2026-12-22T01:00:00.000Z"
const PAIRED = { kind: "paired", id: "p" } as const

/** `n` of `of`. */
const some = <T>(n: number, of: (i: number) => T): Array<T> =>
  Array.from({ length: n }, (_, i) => of(i))

/** How many wait of each kind held here: no two alike. */
const WAITS = {
  episodeNotes: 1,
  hunches: 2,
  jobs: 3,
  shelf: 4,
  practiceSessions: 5,
  reflections: 6,
  leetype: 7,
  interviewWeekSends: 8,
  rustRounds: 9,
  rustWeekSends: 10,
  rustPastes: 11,
  roundLog: 12,
  workSpans: 13,
  /** Game bites, and a week's takes of single points. */
  voiceNotes: 14 + 11,
  /** Practice's asks and Rust Rounds'. */
  prompts: 15 + 16,
  ideas: 17,
  studioVideos: 18,
  studioSittings: 19,
  studioFriction: 20,
  /** The soundbites' records; an answer's is `practice.test.ts`'s. */
  studyNotes: 21,
  /** The lens record's entries, and read aloud's. */
  korean: 22 + 23,
  sessionNotes: 24,
} as const

const SESSIONS = some(WAITS.practiceSessions, (i) => ({
  id: `s${String(i)}`,
  status: "completed",
  updatedAt: "u",
  createdAt: "c",
}))
/** One more was removed, for home to hear of. */
const SHELVED = some(WAITS.shelf - 1, (i) => ({
  activity: "topik",
  key: `k${String(i)}`,
  body: "{}",
  savedAt: "t",
}))

vi.mock("@/lib/device-backend/native-http", () => ({
  homeRequest: (): never => {
    throw new Error("a count asks home nothing")
  },
}))
vi.mock("@/lib/game-bites", async () =>
  (await import("./phone-stores")).gameBitesInMemory()
)
vi.mock("@/lib/voice-home", async () =>
  (await import("./phone-stores")).voiceHomeInMemory()
)
vi.mock("@/lib/tenant", async (original): Promise<object> => ({
  ...(await original<object>()),
  useSessions: (): unknown => ({ data: SESSIONS }),
}))
vi.mock("@/lib/home-link/index", async (original): Promise<object> => ({
  ...(await original<object>()),
  pairing: (): unknown => PAIRED,
  usePairing: (): unknown => PAIRED,
}))
vi.mock("@/lib/home-link/going", async (original): Promise<object> => ({
  ...(await original<object>()),
  shelfOnPhone: async (): Promise<unknown> => {
    const { shelfHeld } = await import("@/lib/home-link/sent")
    return shelfHeld(SHELVED)
  },
  readPhone: (): Promise<unknown> =>
    Promise.resolve({ local: SESSIONS, kept: SHELVED, cached: [] }),
}))
vi.mock("@/lib/interview-week/home", async (original): Promise<object> => ({
  ...(await original<object>()),
  interviewGoing: (): unknown =>
    some(WAITS.interviewWeekSends, (i) => ({
      id: String(i),
      path: "",
      wire: { week: String(i), at: AT },
    })),
}))
vi.mock("@some-ui/leetype", async (original): Promise<object> => ({
  ...(await original<object>()),
  finishedSessions: (): unknown =>
    some(WAITS.leetype, (i) => ({
      session: String(i),
      events: [{ id: String(i) }],
    })),
}))
vi.mock("@some-ui/topik", () => ({
  lensRecordForExport: (): unknown => ({
    entries: some(22, (i) => ({ session: "s", line: i, shownAt: AT })),
    sessions: [],
  }),
  onLensRecordWritten: () => (): void => undefined,
  onReadAloudWritten: () => (): void => undefined,
  readAloudForHome: (): unknown =>
    some(23, (i) => ({ kind: "pace", key: String(i), body: { i } })),
}))
vi.mock("@some-ui/rust-rounds", async (original): Promise<object> => ({
  ...(await original<object>()),
  roundsCounts: (): unknown => ({
    onHome: 0,
    refused: 0,
    waiting: WAITS.rustRounds,
  }),
  // An ask, and a week with takes of single points, wait for home to say it
  // serves this build (RR24), which it hasn't here.
  keptGoing: (_storage: unknown, _at: number, served: boolean): unknown =>
    Object.entries({
      rustWeeks: served ? WAITS.rustWeekSends : 0,
      rustPastes: WAITS.rustPastes,
      roundLog: WAITS.roundLog,
      prompts: served ? 16 : 0,
    }).flatMap(([kind, n]) =>
      some(n, (i) => ({ kind, id: String(i), path: "", wire: { i } }))
    ),
}))

/** What Studio's and the soundbites' screens hand in, with nothing else of theirs. */
async function handIn(): Promise<void> {
  const subscribe = () => (): void => undefined
  const { keepIdeas } = await import("@/lib/idea-keeping")
  keepIdeas({
    forHome: () =>
      some(WAITS.ideas, (i) => ({
        id: `i${String(i)}`,
        createdAt: AT,
        sentAt: AT,
        title: "Why the mic clips",
        topic: "Studio",
        format: "short",
        keywords: [],
        questions: 1,
        answers: [],
      })),
  })
  const { keepSoundbites } = await import("@/lib/soundbite-keeping")
  keepSoundbites({
    store: {
      list: () =>
        Promise.resolve(
          some(WAITS.studyNotes, (i) => ({
            id: `sb${String(i)}`,
            recordedAt: AT,
            durationMs: 5_000,
            mimeType: "audio/webm",
            bytes: 4,
            context: {
              source: "direct",
              lastSessionAt: null,
              openSessions: 0,
              timeZone: "UTC",
            },
          }))
        ),
      audio: () => Promise.resolve(null),
      subscribe,
      letGoDeleted: () => Promise.resolve(),
      letGoOnHome: () => Promise.resolve(),
    },
    atHome: (): void => undefined,
    keptWhere: (): void => undefined,
    audioFrom: () => undefined,
  })
  const { keepStudio } = await import("@/lib/studio-keeping")
  const sittings = some(WAITS.studioFriction, (i) => `k${String(i)}`)
  keepStudio({
    store: {
      list: () =>
        Promise.resolve([
          {
            schema: "some-ui.studio-project/1",
            id: "p1",
            revisions: [],
            notes: [],
            takes: [],
            chosen: {},
            sittings: sittings.map((id) => ({
              id,
              openedAt: AT,
              closedAt: AT,
              done: "",
              next: "",
              shot: null,
            })),
          },
        ]),
      audio: () => Promise.resolve(null),
      friction: () =>
        Promise.resolve(
          sittings.map((sitting) => ({
            project: "p1",
            sitting,
            shot: null,
            at: AT,
            went: "smooth",
            gotInTheWay: null,
          }))
        ),
      letGoFriction: () => Promise.resolve(),
      subscribe,
    },
    timeLog: () =>
      some(WAITS.studioSittings, (i) => ({
        id: `t${String(i)}`,
        at: AT,
        sitting: `k${String(i)}`,
        kind: "record",
        type: "sitting_opened",
        screen: null,
      })),
    notesForHome: () => [],
    letGoHeldTakes: () => Promise.resolve(0),
    letGoDeletedTakes: () => Promise.resolve(true),
    letGo: () => null,
    atHome: (): void => undefined,
    keeps: () => undefined,
    waitingIds: () => [],
    letGoOnDrive: () => Promise.resolve(0),
    sittingKey: (sitting) => sitting.id,
    videosForHome: () =>
      some(WAITS.studioVideos, (i) => ({
        key: `v${String(i)}/1`,
        video: `v${String(i)}`,
        rev: 1,
        queuedAt: AT,
        body: "{}",
        gone: [],
      })),
  })
}

/** `WAITS` of each kind kept on this phone, in its own store. */
async function keepSome(): Promise<void> {
  const { hunchOutbox } = await import("@/lib/shop-home/outbox")
  some(WAITS.hunches, (i) => hunchOutbox.keep("one", `shop/${String(i)}`))
  const { episodeFeedback } = await import("@/lib/episode-feedback")
  episodeFeedback.keep({
    id: "n1",
    feed: "call",
    episode: "2026-11-13",
    atMs: 1,
    categories: ["shallow"],
    writtenAt: AT,
  })
  const { phoneJobs } = await import("@/lib/jobs")
  some(WAITS.jobs, (i) =>
    phoneJobs().record({
      type: "scout",
      voice: [],
      scout: {
        id: `scout-${String(i)}`,
        track: "adjacent",
        family: "data",
        postingText: null,
        url: `https://jobs.example/${String(i)}`,
        title: "Software engineer",
        why: "Close to home",
      },
    })
  )
  const { noteRemoved } = await import("@/lib/home-link/shelf-removals")
  expect(
    noteRemoved(
      localStorage,
      PAIRED.id,
      { key: "topik/gone", contentHash: "h", savedAt: "t" },
      false
    )
  ).toBe(true)
  const { reflections } = await import("@/lib/session-reflection")
  const written = some(WAITS.reflections, (i) => ({
    id: `r${String(i)}`,
    createdAt: AT,
    body: { kind: "text" as const, text: "It went well" },
  }))
  vi.spyOn(reflections, "getSnapshot").mockReturnValue(
    Object.assign({}, reflections.getSnapshot(), { kept: written })
  )
  some(WAITS.sessionNotes, (i) =>
    seedStop(
      stopRecord(i * 60_000, { sessionId: `n${String(i)}`, outcome: "done" })
    )
  )
  const { sceneAsks } = await import("@/lib/scene-ask")
  vi.spyOn(sceneAsks, "kept").mockReturnValue(
    some(15, (i) => ({
      stamp: `drama-${String(i)}`,
      at: AT,
      text: "What next?",
      notes: [],
    }))
  )
  const { workSpans } = await import("@some-ui/rust-rounds")
  workSpans(localStorage).keep(() =>
    some(WAITS.workSpans, (i) => {
      const id = `a${String(i)}`
      const hour = String(i).padStart(2, "0")
      return [
        {
          kind: "start" as const,
          id,
          at: `2026-12-22T${hour}:00:00.000Z`,
          week: "2026-w51",
          ticket: "t",
          step: "read" as const,
          exercise: null,
          points: [],
          device: "d",
        },
        {
          kind: "close" as const,
          id,
          at: `2026-12-22T${hour}:10:00.000Z`,
          stoppedBy: "you" as const,
          answer: "all" as const,
          countedSeconds: 600,
        },
      ]
    }).flat()
  )
  const { rustWeekDesk } = await import("@/lib/rust-rounds")
  vi.spyOn(rustWeekDesk, "kept").mockReturnValue(
    some(11, (i) => ({
      id: `w${String(i)}`,
      line: `2026-w51:QM-311:${String(i + 1)}`,
      takenAt: Date.parse(AT),
      durationMs: 5_000,
      mimeType: "audio/webm",
    }))
  )
  const { phoneGameBites } = await import("@/lib/game-bites")
  for (const id of some(14, (i) => `b${String(i)}`)) {
    await phoneGameBites().keep(biteOf(id), new Blob([id]))
  }
}

it("counts of every kind a lane sends what the phone's report does (WOR1)", async () => {
  await handIn()
  await keepSome()
  const { practiceLane } = await import("@/lib/home-link/practice")
  const lanes = [
    practiceLane,
    (await import("@/lib/home-link/voice")).voiceLane,
    (await import("@/lib/home-link/jobs")).jobsLane,
    (await import("@/lib/home-link/rust-rounds")).rustRoundsLane,
  ]
  const { practiceRead } = await import("@/lib/home-link/practice-reads")
  const stop = practiceLane.subscribe(() => undefined)
  await vi.waitFor(() => {
    const { shelf, leetype, lens, bites, studioReports } =
      practiceRead.getSnapshot()
    expect(
      [leetype, lens, bites, studioReports].map((each) => each.length)
    ).toEqual([WAITS.leetype, 22, WAITS.studyNotes, WAITS.studioFriction])
    expect(shelf).not.toBeNull()
  })
  const waits = new Map<string, number>()
  for (const { useCounts } of lanes) {
    const { result, unmount } = renderHook(
      (): Omit<LaneCounts, "waiting"> & {
        waiting: Readonly<Record<string, number>>
      } => useCounts()
    )
    for (const [kind, n] of Object.entries(result.current.waiting)) {
      waits.set(kind, (waits.get(kind) ?? 0) + n)
    }
    unmount()
  }
  stop()
  // Every kind a lane of several counts is held here.
  expect([...waits.keys()].sort()).toEqual(Object.keys(WAITS).sort())
  const { runningCounts } = await import("@/lib/home-link/running-counts")
  const { waiting, uncounted } = await runningCounts(PAIRED)
  // aph is a lane of one kind, counted once its screens open; the takes of
  // two stores are listed only as the voice lane reads them.
  expect([...uncounted].sort()).toEqual([
    "aph",
    "voiceNotes:soundbite",
    "voiceNotes:studio",
  ])
  const report = new Map<string, number>()
  for (const [kind, n] of Object.entries(waiting)) {
    const of = kind.startsWith("voiceNotes:") ? "voiceNotes" : kind
    report.set(of, (report.get(of) ?? 0) + n)
  }
  for (const [kind, n] of Object.entries(WAITS)) {
    expect({ kind, lane: waits.get(kind), report: report.get(kind) }).toEqual({
      kind,
      lane: n,
      report: n,
    })
  }
})
