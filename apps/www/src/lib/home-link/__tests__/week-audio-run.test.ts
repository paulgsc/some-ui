/**
 * @vitest-environment jsdom
 *
 * LG1, IA1 (#3997): the takes of Rust Rounds' week and of the interview week, on
 * their own desks, from home's word to a play from home. Only the audio of a
 * take home holds leaves this phone, never that of one still waiting for its
 * week's Send; the take stays listed, never as on this phone, whatever the
 * pairing says next; and it plays home's copy, or its row says where it is.
 */
import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"
import { givesWay } from "@some-ui/core-utils"
import type { BlobShelf } from "@some-ui/voice-capture"
import { ON_PHONE, takeItemView } from "@some-ui/voice-capture"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { exchangeJobsLane } from "@/lib/home-link/interview"
import { exchangeRustRoundsLane } from "@/lib/home-link/rust-kept"
import { holdOffline } from "@/lib/home-link/voice-held"
import { letGoHeld } from "@/lib/home-link/voice-let-go"
import { interviewDesk, phoneInterviews } from "@/lib/interview-week"
import { fakePorts, WEEK } from "@/lib/interview-week/__tests__/fixture"
import { createInterviewWeek } from "@/lib/interview-week/runtime"
import { TAKES_KEY } from "@/lib/interview-week/store"
import { rustWeekDesk } from "@/lib/rust-rounds"
import type * as TakesDesk from "@/lib/takes-desk"
import type { Take } from "@/lib/takes-desk"
import { deskList } from "@/lib/takes-desk"
import { INITIAL_VOICE_HOME } from "@/lib/voice-home/model"

type Fakes = {
  readonly shelves: Map<string, BlobShelf>
  held: ReadonlyArray<string>
  /** Home's copy of a take, or null while home can't be reached. */
  home: Blob | null
  /** How the Jobs record's half of the lane ended. */
  jobs: HomeExchanged
  readonly asked: Array<string>
}

const fakes = vi.hoisted((): Fakes => ({
  shelves: new Map(),
  held: [],
  home: null,
  jobs: { kind: "synced" },
  asked: [],
}))

// The desks as the weeks make them, their audio on a shelf in memory.
vi.mock("@/lib/takes-desk", async (actual) => {
  const real = await actual<typeof TakesDesk>()
  const { memorySaving, memoryShelf } =
    await import("@some-ui/voice-capture/testing")
  const patternDesk: typeof real.patternDesk = (options) => {
    const shelf = memoryShelf()
    fakes.shelves.set(options.dbName, shelf)
    return real.patternDesk({ ...options, shelf: memorySaving(shelf) })
  }
  return { ...real, patternDesk }
})
vi.mock("@/lib/voice-home", () => ({
  phoneVoiceHome: (): unknown => ({
    getSnapshot: (): unknown => ({ ...INITIAL_VOICE_HOME, held: fakes.held }),
    subscribe: () => (): void => undefined,
  }),
}))
// The Jobs record's half of the lane is its own test's.
vi.mock("@/lib/jobs/home", () => ({
  exchangeJobs: (): Promise<unknown> => Promise.resolve(fakes.jobs),
}))
vi.mock("@/lib/home-link/voice-audio", () => ({
  askAudio: (id: string): Promise<Blob | null> => {
    fakes.asked.push(id)
    return Promise.resolve(fakes.home)
  },
}))

const take = (id: string, line: string, over: Partial<Take> = {}): Take => ({
  id,
  line,
  takenAt: Date.parse("2026-12-22T18:00:00.000Z"),
  durationMs: 40_000,
  mimeType: "audio/webm",
  ...over,
})

const shelfOf = (dbName: string): BlobShelf => {
  const shelf = fakes.shelves.get(dbName)
  if (shelf === undefined) throw new Error(`no desk keeps ${dbName}`)
  return shelf
}

beforeEach(() => {
  fakes.held = []
  fakes.home = null
  fakes.jobs = { kind: "synced" }
  fakes.asked.length = 0
  // jsdom plays nothing: a play starts, and lasts until it is stopped.
  URL.createObjectURL = (): string => "blob:take"
  URL.revokeObjectURL = (): void => undefined
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue()
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockReturnValue()
})

/** Home: its lists of weeks and rounds empty, naming `ids` as recordings there. */
const homeNaming =
  (...ids: ReadonlyArray<string>): HomeCall =>
  (_method, path) =>
    Promise.resolve({
      status: 200,
      body: JSON.stringify(
        path.startsWith("/voice-notes/kept")
          ? {
              notes: ids.map((id) => ({
                id,
                playsBack: true,
                recordingLetGoAt: null,
              })),
            }
          : { weeks: [], rounds: [] }
      ),
    })

let pairings = 0

/** A pairing no test before asked home under. */
const newPairing = (): string => {
  pairings += 1
  return `pairing-${String(pairings)}`
}

describe.each([
  {
    week: "Rust Rounds'",
    desk: rustWeekDesk,
    key: "some-ui:rust-rounds.week-takes",
    db: "some-ui.rust-week-takes",
    line: "2026-w52:T1",
    lane: exchangeRustRoundsLane,
  },
  {
    week: "the interview",
    desk: interviewDesk,
    key: TAKES_KEY,
    db: "some-ui.interview-week-takes",
    line: "2026-w52:read:home-first",
    lane: exchangeJobsLane,
  },
])(
  "LG1 (#3997): the audio of $week week's takes",
  ({ desk, key, db, line, lane }) => {
    it("leaves in its lane's run once home, asked then, names it, and plays from home after", async () => {
      localStorage.clear()
      const shelf = shelfOf(db)
      const list = deskList(key, Number.POSITIVE_INFINITY)
      for (const each of [
        take("home-has", line),
        take("going", `${line}-2`),
        take("waiting", `${line}-3`, { waits: true }),
      ]) {
        await shelf.put(each.id, new Blob([each.id]))
        list.add(each)
      }
      holdOffline()

      await lane(homeNaming("home-has", "going", "waiting"), newPairing())
      expect((await shelf.ids()).sort()).toEqual([
        "going",
        "home-has",
        "waiting",
      ])

      // `waiting` can't be on home before its Send: were it named, it stays.
      fakes.held = ["home-has", "waiting"]
      holdOffline()
      // Home's word from before lets nothing go, nor does a home that lost it.
      letGoHeld()
      await lane(homeNaming(), newPairing())
      expect((await shelf.ids()).sort()).toEqual([
        "going",
        "home-has",
        "waiting",
      ])
      await lane(homeNaming("home-has", "waiting"), newPairing())
      expect((await shelf.ids()).sort()).toEqual(["going", "waiting"])
      const row = (): unknown => {
        const { pattern, takes } = desk.phone()
        return takeItemView(
          pattern.getSnapshot(),
          takes.getSnapshot(),
          line,
          pattern.options
        ).current[0]
      }
      expect(row()).toMatchObject({
        take: { id: "home-has", kept: { place: "home" }, away: true },
        unplayable: false,
      })

      const { pattern } = desk.phone()
      pattern.play("home-has")
      await vi.waitFor(() => {
        expect(row()).toMatchObject({ unplayable: true })
      })
      fakes.home = new Blob(["home's copy"])
      pattern.play("home-has")
      await vi.waitFor(() => {
        expect(pattern.getSnapshot().playback.kind).toBe("playing")
      })
      expect(fakes.asked).toEqual(["home-has", "home-has"])
      expect(row()).toMatchObject({ unplayable: false })
      pattern.stopPlaying()

      // Unpaired or paired anew, no home is known to hold it (HP1): its audio
      // is still not here, which the row says (`keptSaid`).
      fakes.held = []
      holdOffline()
      expect(row()).toMatchObject({ take: { kept: ON_PHONE, away: true } })
    })
  }
)

describe.each([
  {
    week: "Rust Rounds'",
    key: "some-ui:rust-rounds.week-takes",
    db: "some-ui.rust-week-takes",
    line: "2026-w52:T1",
    lane: exchangeRustRoundsLane,
  },
  {
    week: "the interview",
    key: TAKES_KEY,
    db: "some-ui.interview-week-takes",
    line: "2026-w52:read:home-first",
    lane: exchangeJobsLane,
  },
])("IA1: a run of $week lane that doesn't sync", ({ key, db, line, lane }) => {
  const LISTED = "/voice-notes/kept"
  const names = homeNaming("home-has")
  const every =
    (status: number): HomeCall =>
    (method, path) =>
      path.startsWith(LISTED)
        ? names(method, path)
        : Promise.resolve({ status, body: "{}" })

  /** Home refuses every PUT with a 422, and answers the rest. */
  const refusingPuts: HomeCall = (method, path) =>
    method === "PUT"
      ? Promise.resolve({ status: 422, body: "{}" })
      : names(method, path)
  /** Home answers nothing but its list of recordings. */
  const silent: HomeCall = (method, path) =>
    path.startsWith(LISTED)
      ? names(method, path)
      : Promise.reject(new Error("no answer"))

  it.each<{
    what: string
    jobs?: HomeExchanged
    send: HomeCall
    ends: HomeExchanged["kind"] | "throws"
    left: ReadonlyArray<string>
  }>([
    {
      what: "home refuses its lists",
      send: every(422),
      ends: "failed",
      left: [],
    },
    {
      what: "home refuses one record",
      jobs: { kind: "failed", why: "home holds a different event" },
      send: refusingPuts,
      ends: "failed",
      left: [],
    },
    {
      what: "home no longer knows this phone",
      send: every(401),
      ends: "forgotten",
      left: ["home-has"],
    },
    {
      what: "home doesn't answer",
      send: silent,
      ends: "throws",
      left: ["home-has"],
    },
  ])("leaves $left here when $what", async ({ jobs, send, ends, left }) => {
    localStorage.clear()
    // One paste of Rust Rounds' waits to go.
    localStorage.setItem(
      "some-ui:rust-rounds.week-pastes",
      JSON.stringify([
        {
          week: "2026-w52",
          at: "2026-12-22T18:00:00.000Z",
          text: "error[E0382]",
          note: "",
        },
      ])
    )
    const shelf = shelfOf(db)
    await shelf.remove(await shelf.ids())
    await shelf.put("home-has", new Blob(["home-has"]))
    deskList(key, Number.POSITIVE_INFINITY).add(take("home-has", line))
    fakes.held = ["home-has"]
    fakes.jobs = jobs ?? { kind: "synced" }
    holdOffline()
    const asked: Array<string> = []
    const ended = await lane((method, path, ...rest) => {
      asked.push(path)
      return send(method, path, ...rest)
    }, newPairing()).then(
      ({ kind }) => kind,
      () => "throws"
    )
    expect(ended).toBe(ends)
    expect(await shelf.ids()).toEqual(left)
    expect(asked.some((path) => path.startsWith(LISTED))).toBe(
      left.length === 0
    )
  })
})

it("lets a question's take go in the interview lane's run, once its week closed and home names it (IA1)", async () => {
  localStorage.clear()
  const shelf = shelfOf("some-ui.interview-week-takes")
  await shelf.remove(await shelf.ids())
  const list = deskList(TAKES_KEY, Number.POSITIVE_INFINITY)
  for (const id of ["first", "middle"]) {
    await shelf.put(id, new Blob([id]))
    list.add(take(id, `${WEEK.id}:conflict`))
  }
  phoneInterviews().hold({ weeks: [{ week: WEEK, sha256: "s" }], unread: [] })
  fakes.held = ["first", "middle"]
  const said = (path: string): unknown => {
    if (path.endsWith("/record")) return { closed: true }
    if (path.startsWith("/voice-notes/kept")) {
      return {
        notes: [
          { id: "first", playsBack: true, recordingLetGoAt: null },
          { id: "middle", playsBack: false, recordingLetGoAt: WEEK.due },
        ],
      }
    }
    return { weeks: [] }
  }
  vi.setSystemTime(Date.parse(WEEK.due) + 60_000)
  try {
    await exchangeJobsLane(
      (_method, path) =>
        Promise.resolve({ status: 200, body: JSON.stringify(said(path)) }),
      newPairing()
    )
  } finally {
    vi.useRealTimers()
  }
  expect(await shelf.ids()).toEqual(["middle"])
})

describe("IA3: the interview week's lane on a full phone, or with more takes than home lists", () => {
  /** Fills this device's storage to its last character. */
  const fill = (): void => {
    for (let size = 4_000_000; size >= 1;) {
      try {
        const had = localStorage.getItem("filling") ?? ""
        localStorage.setItem("filling", had + "x".repeat(size))
      } catch {
        size = Math.floor(size / 2)
      }
    }
  }
  const CACHE = "week-audio-run-cache"

  /** Home lists its newest 50, and the one asked for. */
  const homeListing =
    (ids: ReadonlyArray<string>): HomeCall =>
    (_method, path) => {
      const asked = new URLSearchParams(path.split("?")[1]).get("note")
      const listed = [...new Set([...ids.slice(0, 50), asked])]
      return Promise.resolve({
        status: 200,
        body: JSON.stringify(
          path.endsWith("/record")
            ? { closed: true }
            : path.startsWith("/voice-notes/kept")
              ? {
                  notes: listed.map((id) => ({
                    id,
                    playsBack: true,
                    recordingLetGoAt: null,
                  })),
                }
              : { weeks: [] }
        ),
      })
    }

  it.each<{ what: string; takes: number; held?: false; full?: () => void }>([
    { what: "room", takes: 3 },
    { what: "room, and 120 takes", takes: 120 },
    { what: "a week this phone doesn't hold", takes: 3, held: false },
    {
      what: "storage full with a copy of home's to drop",
      takes: 3,
      full: (): void => {
        givesWay([CACHE])
        localStorage.setItem(CACHE, "x".repeat(1_000))
        fill()
      },
    },
    { what: "storage full with none to drop", takes: 3, full: fill },
  ])("lets every take home keeps go in one run: $what", async (on) => {
    localStorage.clear()
    const shelf = shelfOf("some-ui.interview-week-takes")
    await shelf.remove(await shelf.ids())
    const ids = Array.from({ length: on.takes }, (_, i) => `t${String(i)}`)
    const list = deskList(TAKES_KEY, Number.POSITIVE_INFINITY)
    for (const id of ids) {
      await shelf.put(id, new Blob([id]))
      list.add(take(id, `${WEEK.id}:conflict`))
    }
    phoneInterviews().hold({
      weeks: on.held === false ? [] : [{ week: WEEK, sha256: "s" }],
      unread: [],
    })
    fakes.held = ids
    holdOffline()
    on.full?.()
    vi.setSystemTime(Date.parse(WEEK.due) + 60_000)
    try {
      await exchangeJobsLane(homeListing(ids), newPairing())
    } finally {
      vi.useRealTimers()
    }
    expect(await interviewDesk.stored()).toEqual([])
    const kept = interviewDesk.kept()
    expect(kept).toHaveLength(on.takes)
    expect(kept.every(({ onHome }) => onHome === true)).toBe(true)
    localStorage.clear()
  })
})

it("ends Play all at a take home can't give back, so what its row says of it stands", async () => {
  localStorage.clear()
  const list = deskList(TAKES_KEY, Number.POSITIVE_INFINITY)
  for (const { id } of WEEK.cards) {
    list.add(take(id, `${WEEK.id}:read:${id}`, { onHome: true }))
  }
  holdOffline()
  const desk = interviewDesk.phone()
  desk.recount()
  const run = createInterviewWeek(
    fakePorts({
      takes: desk,
      now: () => Date.parse(WEEK.opens) + 3_600_000,
    }).ports
  )
  const detach = run.attach()
  run.dispatch({ type: "review" })
  run.dispatch({ type: "playAll" })
  const [first] = WEEK.cards
  await vi.waitFor(() => {
    expect(desk.pattern.getSnapshot().unplayable).toBe(first.id)
  })
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(fakes.asked).toEqual([first.id])
  expect(run.bundle.getSnapshot().playAll).toBeNull()
  detach()
})
