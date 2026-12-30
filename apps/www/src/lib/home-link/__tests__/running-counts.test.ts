/**
 * @vitest-environment jsdom
 *
 * #4345: what a phone counts of each kind it keeps, from the stores
 * themselves: what waits, what home didn't take, and what it can't count.
 */
import { WEEK_SENT_KEY } from "@some-ui/rust-rounds"
import { renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { biteOf } from "./phone-stores"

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

const phone = vi.hoisted(
  (): { opens: boolean; hangs: boolean; reads: number } => ({
    opens: true,
    hangs: false,
    reads: 0,
  })
)
vi.mock("@/lib/home-link/going", async (original): Promise<object> => ({
  ...(await original<object>()),
  readPhone: (): Promise<unknown> => {
    phone.reads += 1
    if (phone.hangs) return new Promise(() => undefined)
    return phone.opens
      ? Promise.resolve({
          local: SESSIONS,
          kept: [SHELVED],
        })
      : Promise.reject(new Error("won't open"))
  },
}))

/** A kept shelf item, and two sessions, one finished. */
const SHELVED = { activity: "topik", key: "k", body: "{}", savedAt: "t" }
const SESSIONS = [
  { id: "s1", status: "completed", updatedAt: "u", createdAt: "c" },
  { id: "s2", status: "draft", updatedAt: "u", createdAt: "c" },
]
const SCOUTED = {
  type: "scout",
  voice: [],
  scout: {
    id: "scout-1",
    track: "adjacent",
    family: "data",
    postingText: null,
    url: "https://jobs.example/1",
    title: "Software engineer",
    why: "Close to home",
  },
} as const

const PAIRED = { kind: "paired", id: "p" } as const

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})
beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
  phone.opens = true
  phone.hangs = false
  phone.reads = 0
})

describe("what waits on this phone, by kind", () => {
  it("counts recordings by what each was said for, copied or not, and the refused still here", async () => {
    const { phoneVoiceHome } = await import("@/lib/voice-home")
    const home = phoneVoiceHome()
    home.follow({
      current: () => PAIRED,
      subscribe: () => (): void => undefined,
    })
    const kept = async (id: string, of: "game" | "jobs"): Promise<void> => {
      await home.copy(
        {
          id,
          of,
          ref: "r",
          at: "2026-12-22T01:00:00.000Z",
          contentType: "audio/webm",
        },
        new Blob([id])
      )
    }
    await kept("a", "game")
    await kept("b", "game")
    await kept("c", "game")
    await kept("d", "jobs")
    const refuse = (id: string, because: "fields" | "gone"): void =>
      home.keeping.answered({
        kind: "refused",
        id,
        why: "no",
        because,
        pairing: PAIRED.id,
      })
    refuse("c", "fields")
    // Its recording left this phone: nothing of it is still here.
    refuse("d", "gone")
    // Kept, and not copied for home yet.
    const { phoneGameBites } = await import("@/lib/game-bites")
    await phoneGameBites().keep(biteOf("e"), new Blob(["e"]))
    const { runningCounts } = await import("@/lib/home-link/running-counts")
    const { waiting, refused } = await runningCounts(PAIRED)
    expect(waiting["voiceNotes:game"]).toBe(3)
    expect(refused["voiceNotes:game"]).toBe(1)
    expect(waiting["voiceNotes:jobs"] ?? 0).toBe(0)
    expect(refused["voiceNotes:jobs"] ?? 0).toBe(0)
  })

  it("reads the phone's database once, and says what it can't count when it won't open", async () => {
    const { runningCounts } = await import("@/lib/home-link/running-counts")
    const open = await runningCounts(PAIRED)
    expect(open.waiting).toMatchObject({ practiceSessions: 1, shelf: 1 })
    expect(open.uncounted).not.toContain("practiceSessions")
    expect(phone.reads).toBe(1)
    phone.opens = false
    const shut = await runningCounts(PAIRED)
    expect(shut.uncounted).toEqual(
      expect.arrayContaining(["practiceSessions", "shelf"])
    )
    // One store that won't open costs no other kind its count.
    expect(shut.uncounted).not.toContain("jobs")
  })

  it("says each store its screens hand in is uncounted until they have, and nothing else is", async () => {
    const { runningCounts } = await import("@/lib/home-link/running-counts")
    expect([...(await runningCounts(PAIRED)).uncounted].sort()).toEqual([
      "aph",
      "ideas",
      "studioFriction",
      "studioSittings",
      "studioVideos",
      "studyNotes",
      "voiceNotes:soundbite",
      "voiceNotes:studio",
    ])
  })

  it("says a store that tells it can't be read is uncounted, never that none waits", async () => {
    localStorage.setItem("some-ui:rust-rounds.work-spans", "{torn")
    localStorage.setItem(WEEK_SENT_KEY, "{torn")
    localStorage.setItem("leetype:session-log", "{torn")
    localStorage.setItem("some-ui:rust-rounds.asks", "{torn")
    localStorage.setItem("some-ui:rust-rounds.week-pastes", "{torn")
    // Too full to copy one aside: what is stored stays, unread.
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError")
    })
    const { keepIdeas } = await import("@/lib/idea-keeping")
    keepIdeas({ forHome: () => null })
    const { runningCounts } = await import("@/lib/home-link/running-counts")
    expect((await runningCounts(PAIRED)).uncounted).toEqual(
      expect.arrayContaining([
        "ideas",
        "leetype",
        "prompts",
        "rustPastes",
        "rustWeekSends",
        "workSpans",
      ])
    )
  })

  it("counts a sentence a run holds back until home's are read, and never as none where it can't be read", async () => {
    localStorage.setItem(
      "topik:read-aloud-tally",
      JSON.stringify({
        version: 1,
        rows: {
          "s:1": {
            first: "2026-12-20T09:00:00.000Z",
            last: "2026-12-21T09:00:00.000Z",
            shown: 4,
            read: 2,
          },
        },
      })
    )
    const { runningCounts } = await import("@/lib/home-link/running-counts")
    const { koreanGoing } = await import("@/lib/home-link/going")
    // Home hasn't been read, as after it failed to answer: nothing is sent.
    expect((await koreanGoing("p", localStorage)).going).toEqual([])
    const held = await runningCounts(PAIRED)
    expect(held.waiting.korean).toBe(1)
    expect(held.uncounted).not.toContain("korean")
    vi.doMock("@some-ui/topik", () => {
      throw new Error("won't load")
    })
    try {
      expect((await koreanGoing("p", localStorage)).unread).toBe(true)
      expect((await runningCounts(PAIRED)).uncounted).toContain("korean")
    } finally {
      vi.doUnmock("@some-ui/topik")
    }
  })

  it("counts what waits for home to serve this build", async () => {
    const { roundAsks } = await import("@some-ui/rust-rounds")
    const { runningCounts } = await import("@/lib/home-link/running-counts")
    expect((await runningCounts(PAIRED)).waiting.prompts).toBe(0)
    roundAsks(localStorage).add({
      stamp: "rust-20261220T180501234Z",
      ask: "reading",
      due: "2026-12-20T18:05:01.234Z",
      ref: "2026-w51:reflection",
    })
    expect((await runningCounts(PAIRED)).waiting.prompts).toBe(1)
  })

  it("counts a shelf item changed since home refused it once, as waiting", async () => {
    const { readSent, rememberSent, shelfToSend } =
      await import("@/lib/home-link/sent")
    const { runningCounts } = await import("@/lib/home-link/running-counts")
    const refuse = (digest: string): void => {
      rememberSent(localStorage, readSent(localStorage, "p"), {
        refused: { "topik/k": digest },
      })
    }
    refuse("another")
    const changed = await runningCounts(PAIRED)
    expect([changed.waiting.shelf, changed.refused.shelf]).toEqual([1, 0])
    const { readPhone } = await import("@/lib/home-link/going")
    const { kept } = await readPhone()
    const { digests } = await shelfToSend(kept, readSent(localStorage, "p"))
    const digest = digests["topik/k"] ?? ""
    // As this build remembers a refusal, and as an older one did.
    for (const word of [digest, digest.split(" ")[0] ?? ""]) {
      refuse(word)
      const same = await runningCounts(PAIRED)
      expect([same.waiting.shelf, same.refused.shelf]).toEqual([0, 1])
    }
  })

  it("counts a shelf item removed here until home has heard of it, under this pairing alone", async () => {
    const removal = (pairing: string, key: string): object => ({
      pairing,
      key,
      hashes: ["a"],
      seen: [],
    })
    localStorage.setItem(
      "some-ui.home.shelf-removed.v1",
      JSON.stringify([removal("p", "topik/gone"), removal("q", "topik/other")])
    )
    const { runningCounts } = await import("@/lib/home-link/running-counts")
    // The one kept, and the one removed.
    expect((await runningCounts(PAIRED)).waiting.shelf).toBe(2)
  })

  it("counts what another version of home refused, and goes again by itself, as waiting", async () => {
    const { homeIs } = await import("@/lib/home-link/home-version")
    const { readSent, rememberSent } = await import("@/lib/home-link/sent")
    const { workSpans } = await import("@some-ui/rust-rounds")
    const { runningCounts } = await import("@/lib/home-link/running-counts")
    homeIs("1")
    workSpans(localStorage).keep(() => [
      {
        kind: "start",
        id: "a",
        at: "2026-12-22T01:00:00.000Z",
        week: "2026-w51",
        ticket: "t",
        step: "read",
        exercise: null,
        points: [],
        device: "d",
      },
      {
        kind: "close",
        id: "a",
        at: "2026-12-22T01:10:00.000Z",
        stoppedBy: "you",
        answer: "all",
        countedSeconds: 600,
      },
    ])
    rememberSent(localStorage, readSent(localStorage, "p"), {
      rustSpans: { "a/start": "refused" },
      refused: { "topik/k": "0" },
    })
    const now = await runningCounts(PAIRED)
    expect([now.waiting.workSpans, now.refused.workSpans]).toEqual([0, 1])
    homeIs("2")
    const then = await runningCounts(PAIRED)
    expect([then.waiting.workSpans, then.refused.workSpans]).toEqual([1, 0])
    expect([then.waiting.shelf, then.refused.shelf]).toEqual([1, 0])
  })

  it("says when each that waits was made, only where all of its kind say so (HERD10)", async () => {
    const { hunchOutbox } = await import("@/lib/shop-home/outbox")
    const { phoneGameBites } = await import("@/lib/game-bites")
    const { countedApart, runningCounts } =
      await import("@/lib/home-link/running-counts")
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime("2026-12-29T01:00:00.000Z")
    hunchOutbox.keep("later", "shop/2")
    vi.setSystemTime("2026-12-28T01:00:00.000Z")
    hunchOutbox.keep("first", "shop/1")
    await phoneGameBites().keep(biteOf("e"), new Blob(["e"]))
    const all = await countedApart(PAIRED)
    expect(all.get("hunches")?.since).toEqual([
      "2026-12-29T01:00:00.000Z",
      "2026-12-28T01:00:00.000Z",
    ])
    const bites = all.get("voiceNotes:game")
    expect(bites?.since).toHaveLength(bites?.waiting ?? 0)
    expect(new Set(bites?.since)).toEqual(new Set([biteOf("e").at]))
    // Made on home, then given what it holds.
    expect(all.get("practiceSessions")).toMatchObject({
      waiting: 1,
      requests: 2,
    })
    // Home is told of the oldest's day alone (#4582).
    const { made } = await runningCounts(PAIRED)
    expect(made.hunches).toBe("2026-12-28")
    expect(made["voiceNotes:game"]).toBe(biteOf("e").at.slice(0, 10))
    expect(made).not.toHaveProperty("clock")
    // One removed here says no day, so the shelf's oldest isn't known.
    expect(all.get("shelf")).toHaveProperty("since")
    localStorage.setItem(
      "some-ui.home.shelf-removed.v1",
      JSON.stringify([
        { pairing: "p", key: "topik/gone", hashes: ["a"], seen: [] },
      ])
    )
    const removed = (await countedApart(PAIRED)).get("shelf")
    expect(removed?.waiting).toBe(2)
    expect(removed).not.toHaveProperty("since")
  })

  it("counts a hunch typed in the shop until home answers it, and one home refused", async () => {
    const { hunchOutbox } = await import("@/lib/shop-home/outbox")
    const { runningCounts } = await import("@/lib/home-link/running-counts")
    hunchOutbox.keep("one", "shop/1")
    hunchOutbox.keep("two", "shop/2")
    hunchOutbox.answered(new Set(), new Set(["shop/2"]))
    const { waiting, refused } = await runningCounts(PAIRED)
    expect([waiting.hunches, refused.hunches]).toEqual([1, 1])
  })

  it("counts a file of the Jobs record as waiting once home has its steps, or as refused, as the lane does (WOR1)", async () => {
    const { phoneJobs } = await import("@/lib/jobs")
    const { isFile } = await import("@/lib/jobs/files")
    const { jobsLane } = await import("@/lib/home-link/jobs")
    const { runningCounts } = await import("@/lib/home-link/running-counts")
    const jobs = phoneJobs()
    /** Waiting and refused, by the lane, then by the report. */
    const counts = async (): Promise<unknown> => {
      const { result, unmount } = renderHook(() => jobsLane.useCounts())
      const { waiting, refused } = result.current
      unmount()
      const report = await runningCounts(PAIRED)
      return [
        [waiting.jobs, refused.jobFiles],
        [report.waiting.jobs ?? 0, report.refused.jobs ?? 0],
      ]
    }
    jobs.record(SCOUTED)
    const step = jobs.getSnapshot().state.log[0]?.id ?? ""
    // The step waits, and its file with it, counted once.
    expect(await counts()).toEqual([
      [1, 0],
      [1, 0],
    ])
    jobs.keeping.answered([step], [])
    expect(await counts()).toEqual([
      [1, 0],
      [1, 0],
    ])
    // Owed or no more, with no step added, it moves the lane, once for each.
    const owed = jobsLane.revision()
    const file = jobs.keeping.outgoing("scouts")
    if (!isFile(file)) throw new Error("no file")
    jobs.keeping.fileRefused(file)
    const aside = jobsLane.revision()
    expect(aside).not.toBe(owed)
    jobs.homeIs("44")
    expect(jobsLane.revision()).toBe(owed)
    jobs.keeping.fileRefused(file)
    expect(jobsLane.revision()).toBe(aside)
    expect(await counts()).toEqual([
      [0, 1],
      [0, 1],
    ])
    jobs.keeping.filed("scouts", file)
    // Filing adds two steps of the record, which wait themselves.
    expect(await counts()).toEqual([
      [2, 0],
      [2, 0],
    ])
  })

  it("waits for no store that hangs past its time", async () => {
    vi.useFakeTimers()
    phone.hangs = true
    const { runningCounts } = await import("@/lib/home-link/running-counts")
    const { PART_MS } = await import("@/lib/phone-running/bounded")
    const counting = runningCounts(PAIRED)
    await vi.advanceTimersByTimeAsync(PART_MS)
    const { uncounted } = await counting
    expect(uncounted).toEqual(
      expect.arrayContaining(["practiceSessions", "shelf"])
    )
    expect(uncounted).not.toContain("jobs")
  })
})
