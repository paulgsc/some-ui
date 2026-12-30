/**
 * @vitest-environment jsdom
 *
 * HERD10 (`../lane-wait`): since when the oldest waits, and about how long
 * all of it takes, the minutes against the real link, order and pace on a
 * fake clock.
 */
import type { FakeClock } from "@/test-support/fake-clock"
import { fakeClock } from "@/test-support/fake-clock"
import type { HomeAnswer } from "@some-ui/core-utils"
import { fingerprintOf } from "@some-ui/core-utils"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { HomeRequest } from "@/lib/device-backend/native-http"
import type { HomeLink } from "@/lib/home-link/contract"
import { KINDS, waitBy } from "@/lib/home-link/lane-wait"
import type { LaneId, Urgency } from "@/lib/home-link/lanes"
import type { EventLog } from "@/lib/home-link/leetype-log"
import { logRequests } from "@/lib/home-link/leetype-log"
import type { HomeLinkState, Pairing } from "@/lib/home-link/model"
import { MS_PER_REQUEST, paceBy } from "@/lib/home-link/pace"
import { WAIT, waitLine } from "@/lib/home-link/words"

import { MACHINERY } from "./machinery"

const made = vi.hoisted(
  (): { link: HomeLink | null; clock: FakeClock | null } => ({
    link: null,
    clock: null,
  })
)
function theLink(): HomeLink {
  if (made.link === null) throw new Error("no link made yet")
  return made.link
}
vi.mock("@/lib/home-link/index", async () => {
  const { pairingIn } = await import("@/lib/home-link/model")
  return {
    homeLink: theLink,
    pairing: (state?: HomeLinkState): Pairing =>
      pairingIn(state ?? theLink().getSnapshot()),
    LINK_CLOCK: {
      now: (): number => made.clock?.now() ?? 0,
      after: (ms: number, run: () => void): (() => void) =>
        made.clock?.after(ms, run) ?? ((): void => undefined),
    },
  }
})
const stops: Array<() => void> = []
afterEach(() => {
  for (const stop of stops.splice(0)) stop()
  made.link = null
})

type Counts = Parameters<typeof waitBy>[1]
type Count =
  Counts extends ReadonlyMap<infer Kind, infer Each>
    ? { readonly kind: Kind; readonly each: Each }
    : never
type Kind = Count["kind"]
const counts = (
  some: Partial<Record<Kind, number | Count["each"]>>
): Counts => {
  const all = new Map<Kind, Count["each"]>()
  for (const kinds of Object.values(KINDS))
    for (const kind in kinds) {
      if (!isKind(kind)) continue
      const each = some[kind] ?? 0
      all.set(kind, typeof each === "number" ? { waiting: each } : each)
    }
  return all
}
const isKind = (kind: string): kind is Kind =>
  Object.values(KINDS).some((kinds) => kind in kinds)
const UNREAD = { waiting: 0, partly: true } as const

/** Each lane's one kind here, and how urgent the lane is. */
const LANE = {
  voice: ["voiceNotes:studio", "losable"],
  practice: ["shelf", "awaited"],
  clock: ["clock", "awaited"],
  jobs: ["jobs", "awaited"],
  "app-events": ["appEvents", "later"],
} as const satisfies Partial<Record<LaneId, readonly [string, Urgency]>>
type Some = keyof typeof LANE

/** The minutes until all of `lane`'s have gone, sent for real beside the rest. */
async function played(
  waits: Readonly<Partial<Record<Some, number>>>,
  lane: Some
): Promise<number> {
  vi.resetModules()
  const { watchLane } = await import("@/lib/home-link/lanes")
  const { createHomeLink } = await import("@/lib/home-link/runtime")
  const clock = fakeClock()
  made.clock = clock
  made.link = createHomeLink({
    credential: {
      read: () =>
        Promise.resolve({
          record: JSON.stringify({
            base: "https://home.example",
            token: "t",
            id: "p",
          }),
          lost: false,
        }),
      write: () => Promise.resolve(),
      clear: () => Promise.resolve(),
    },
    request: (_: HomeRequest): Promise<HomeAnswer> =>
      new Promise((resolve) => {
        clock.after(100, () => resolve({ status: 200, body: "{}" }))
      }),
    onHidden: () => (): void => undefined,
    now: clock.now,
    after: clock.after,
  })
  await theLink().load()
  const left: Partial<Record<Some, number>> = { ...waits }
  for (const [id, [, urgency]] of Object.entries(LANE)) {
    if (!isSome(id) || (left[id] ?? 0) === 0) continue
    stops.push(
      watchLane({
        id,
        urgency: () => ((left[id] ?? 0) > 0 ? urgency : "awaited"),
        exchange: async (send) => {
          for (let n = left[id] ?? 0; n > 0; n = left[id] ?? 0) {
            await send("PUT", `/${id}/${String(n)}`)
            left[id] = n - 1
          }
          return { kind: "synced" }
        },
        revision: () => 0,
        subscribe: () => (): void => undefined,
        useCounts: () => {
          throw new Error("not shown here")
        },
      })
    )
  }
  const start = clock.now()
  while ((left[lane] ?? 0) > 0) {
    await new Promise((resolve) => setTimeout(resolve, 0))
    clock.next()
  }
  return (clock.now() - start) / 60_000
}
const isSome = (id: string): id is Some => id in LANE

describe("about how long (HERD10)", () => {
  it.each<{ waits: Partial<Record<Some, number>>; lane: Some }>([
    { waits: { clock: 60 }, lane: "clock" },
    { waits: { clock: 200, jobs: 5 }, lane: "jobs" },
    { waits: { clock: 200, jobs: 5 }, lane: "clock" },
    { waits: { clock: 90, practice: 90, jobs: 45 }, lane: "jobs" },
    { waits: { voice: 60, practice: 45 }, lane: "practice" },
    { waits: { "app-events": 300, practice: 60 }, lane: "practice" },
    { waits: { "app-events": 60, practice: 90 }, lane: "app-events" },
    { waits: { "app-events": 10, practice: 300 }, lane: "app-events" },
  ])("$lane beside $waits goes in about the minutes said", async (each) => {
    const waiting = Object.fromEntries(
      Object.entries(each.waits).map(([id, n]) => [
        isSome(id) ? LANE[id][0] : id,
        n,
      ])
    )
    const said = waitBy(each.lane, counts(waiting))?.minutes ?? null
    // The first 20 go at once, which the time said leaves out.
    const took = (await played(each.waits, each.lane)) + (20 * 2) / 60
    expect(said).not.toBeNull()
    expect(Math.abs((said ?? 0) - took)).toBeLessThanOrEqual(
      Math.max(1, took / 3)
    )
  })

  it("says none where its own can't all be counted, and leaves out what another lane can't", () => {
    const minutes = (...unread: ReadonlyArray<Kind>): unknown =>
      waitBy(
        "practice",
        counts({
          shelf: 10,
          clock: 5,
          ...Object.fromEntries(unread.map((kind) => [kind, UNREAD])),
        })
      )?.minutes
    expect(minutes("korean")).toBeNull()
    // Rust Rounds' asks are no count of Practice's.
    expect(minutes("rustAsks")).toBe(1)
    // Studio's screen and aph's haven't opened, so none of theirs goes either.
    expect(minutes("aph", "voiceNotes:studio")).toBe(1)
  })

  it("counts every request a thing takes, and only a recording ahead of the rest", () => {
    const minutes = (some: Parameters<typeof counts>[0]): unknown =>
      waitBy("jobs", counts(some))?.minutes
    expect(
      waitBy("practice", counts({ leetype: { waiting: 5, requests: 155 } }))
        ?.minutes
    ).toBe(6)
    // Ninety of Studio's ideas let Jobs in after a turn; ninety recordings don't.
    expect(minutes({ jobs: 5, ideas: 90 })).toBe(1)
    expect(minutes({ jobs: 5, "voiceNotes:game": 90 })).toBe(4)
  })

  it("ranks each lane's kinds as the lane itself does", async () => {
    const lanes = await Promise.all([
      import("@/lib/home-link/practice").then((m) => m.practiceLane),
      import("@/lib/home-link/jobs").then((m) => m.jobsLane),
      import("@/lib/home-link/rust-rounds").then((m) => m.rustRoundsLane),
      import("@/lib/home-link/app-events").then((m) => m.appEventsLane),
      import("@/lib/home-link/clock").then((m) => m.clockLane),
      import("@/lib/home-link/quickfire").then((m) => m.quickfireLane),
    ])
    for (const { id, urgency } of lanes)
      expect([id, ...new Set(Object.values(KINDS[id]))]).toEqual([
        id,
        urgency(),
      ])
    // With no recording to go, voice's rest is as pressing as the records.
    const { voiceLane } = await import("@/lib/home-link/voice")
    const { ideas, episodeNotes, studioVideos } = KINDS.voice
    expect(new Set([ideas, episodeNotes, studioVideos])).toEqual(
      new Set([voiceLane.urgency()])
    )
  })

  it("counts of a log only the events home hasn't taken as they are, and its read back", () => {
    const event = (id: string): EventLog["events"][number] => ({
      id,
      ...{ at: id },
    })
    const logs = [{ name: "l", events: [event("a"), event("b"), event("c")] }]
    const pathOf = (name: string): string => `/logs/${name}`
    expect(logRequests(logs, pathOf, {})).toBe(4)
    const took = {
      "/logs/l/a": fingerprintOf(event("a")),
      "/logs/l/b": fingerprintOf({ id: "b", at: "before" }),
    }
    expect(logRequests(logs, pathOf, took)).toBe(3)
  })

  it("is longer by as much as home's pace is slower", () => {
    expect(waitBy("clock", counts({ clock: 60 }), 6_000)?.minutes).toBe(6)
    // What home taught lasts a day, and a pace no home teaches is none.
    const day = 24 * 60 * 60 * 1_000
    const learned = (ms: number): Parameters<typeof paceBy>[0] => ({
      turns: 0,
      at: 0,
      learned: { ms, at: 0 },
    })
    expect(paceBy(learned(6_000), day - 1)).toBe(6_000)
    expect(paceBy(learned(6_000), day)).toBe(MS_PER_REQUEST)
    expect(paceBy(learned(Infinity), 1)).toBe(MS_PER_REQUEST)
    expect(paceBy(null, 1)).toBe(MS_PER_REQUEST)
  })
})

describe("since when the oldest waits (HERD10)", () => {
  const at = "2026-12-28T10:00:00.000Z"
  const earlier = "2026-12-27T10:00:00.000Z"
  const shelf = { waiting: 2, since: ["2026-12-29T10:00:00.000Z", at] }

  it("is the oldest of all its kinds, and none where one doesn't say", () => {
    const reflections = { waiting: 1, since: [earlier] }
    const wait = (some: Parameters<typeof counts>[0]): unknown =>
      waitBy("practice", counts(some))
    expect(wait({ shelf, reflections })).toMatchObject({ since: earlier })
    expect(wait({ shelf, reflections: 1 })).toMatchObject({ since: null })
    expect(wait({ shelf: { waiting: 2, since: [at, "torn"] } })).toMatchObject({
      since: null,
    })
    expect(wait({ clock: 1 })).toBeNull()
    // None counted, and Studio's not read: some may wait.
    const unread = { since: null, isAll: false, minutes: null }
    expect(wait({ studioSittings: UNREAD })).toEqual(unread)
    expect(waitLine(unread, true, new Date())).toBe(WAIT.unknown)
    expect(wait({ shelf, reflections, studioSittings: UNREAD })).toEqual({
      since: earlier,
      isAll: false,
      minutes: null,
    })
  })

  it("is said with its date, and a time to go only while it can go", () => {
    const now = new Date("2026-12-30T10:00:00.000Z")
    const wait = { since: at, isAll: true, minutes: 7 }
    expect(waitLine(wait, true, now)).toMatch(
      /^The oldest is from Dec 28, .+\. All of it takes about 7 minutes with the app open\.$/
    )
    expect(waitLine(wait, false, now)).not.toContain("minutes")
    expect(
      waitLine({ ...wait, isAll: false, minutes: null }, true, now)
    ).toMatch(/^The oldest counted so far is from Dec 28, [^.]+\.$/)
    expect(waitLine(wait, true, now)).not.toMatch(MACHINERY)
    expect(
      waitLine({ since: null, isAll: true, minutes: null }, true, now)
    ).toBe(WAIT.unknown)
    expect(waitLine(null, true, now)).toBe(WAIT.none)
    expect(
      waitLine(wait, false, new Date("2027-01-02T10:00:00.000Z"))
    ).toContain("Dec 28, 2026")
    for (const said of Object.values(WAIT)) expect(said).not.toMatch(MACHINERY)
    expect(
      waitLine({ since: null, isAll: true, minutes: 1 }, true, now)
    ).toContain("about a minute")
    expect(
      waitLine({ since: null, isAll: true, minutes: 130 }, true, now)
    ).toContain("about 2 hours")
  })

  it("is read again while the sheet is open, since what goes first moves by itself, and not once it closes", async () => {
    vi.resetModules()
    let ahead = 90
    vi.doMock("@/lib/home-link/running-counts", () => ({
      countedApart: (): Promise<Counts> =>
        Promise.resolve(counts({ jobs: 5, "voiceNotes:game": ahead })),
    }))
    vi.useFakeTimers()
    try {
      const { readWait, READ_AGAIN_MS } =
        await import("@/lib/home-link/lane-wait")
      const heard: Array<string> = []
      const stop = readWait("jobs", "p", true, (line) => heard.push(line))
      await vi.advanceTimersByTimeAsync(0)
      ahead = 0
      await vi.advanceTimersByTimeAsync(READ_AGAIN_MS)
      expect(heard).toEqual([
        expect.stringContaining("about 4 minutes"),
        expect.stringContaining("about a minute"),
      ])
      stop()
      await vi.advanceTimersByTimeAsync(READ_AGAIN_MS * 2)
      expect(heard).toHaveLength(2)
    } finally {
      vi.useRealTimers()
      vi.doUnmock("@/lib/home-link/running-counts")
    }
  })
})
