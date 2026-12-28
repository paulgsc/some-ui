/**
 * @vitest-environment jsdom
 */

import { seedStop, stopRecord } from "@/test-support/session-stop"
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"

import type { Stop, StopEvent, StopState } from "@/lib/session-stop"
import {
  allPathCounts,
  allStops,
  closedPatch,
  closingStop,
  cutShortStop,
  GLANCE_MS,
  latestStop,
  pathCounts,
  PICK_UP_MS,
  step,
  storeEffect,
  updateStop,
} from "@/lib/session-stop"

// Frozen, so a fixture's "ago" is exact against `now`.
const now = new Date("2026-10-06T12:00:00.000Z")
beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"], now })
})
afterAll(() => {
  vi.useRealTimers()
})
const NONE: StopState = { kind: "none" }
const open = (
  agoMs: number,
  over: Partial<Extract<StopState, { kind: "open" }>> = {}
): StopState => ({
  kind: "open",
  stop: stopRecord(agoMs),
  returning: true,
  playback: "playing",
  ...over,
})
/** Each effect's kind, a count as "count:<path>". */
const kinds = (event: StopEvent, state: StopState = NONE): Array<string> =>
  step(state, event)[1].map((e) =>
    e.kind === "count" ? `count:${e.path}` : e.kind
  )

beforeEach(() => {
  localStorage.clear()
})

describe("a stop's machine", () => {
  it("keeps a stop on a tap or on leaving, never when nothing plays", () => {
    const [tapped, effects] = step(NONE, {
      type: "tap",
      stop: stopRecord(),
      playing: true,
    })
    expect(tapped).toMatchObject({ kind: "open", returning: false })
    expect(effects.map((e) => e.kind)).toEqual(["pause", "save"])
    expect(
      step(NONE, { type: "hidden", stop: stopRecord(), playing: true })[0]
    ).toMatchObject({ kind: "open", returning: true, stop: { via: "left" } })
    expect(step(NONE, { type: "tap", stop: null, playing: false })[0]).toBe(
      NONE
    )
  })

  it("forgets a mis-tap and a glance, and resumes in place", () => {
    const tapped = open(0, { returning: false })
    expect(kinds({ type: "pickUp", now }, tapped)).toEqual([
      "forget",
      "count:takenBack",
      "resume",
    ])
    expect(kinds({ type: "visible", now }, open(GLANCE_MS - 1))).toEqual([
      "forget",
      "count:glances",
      "resume",
    ])
    expect(kinds({ type: "visible", now }, open(GLANCE_MS + 1))).toEqual([])
  })

  it("after a glance, leaves a paused session paused and restarts a remounted one", () => {
    const glance = { type: "visible", now } as const
    expect(kinds(glance, open(0, { playback: "paused" }))).toEqual([
      "forget",
      "count:glances",
    ])
    expect(kinds(glance, open(0, { playback: "remounted" }))).toEqual([
      "forget",
      "count:glances",
      "restart",
    ])
  })

  it("picks up in place, or where it stopped once the activity remounted", () => {
    expect(step(open(5 * 60_000), { type: "pickUp", now })[1]).toEqual([
      expect.objectContaining({ kind: "settle", outcome: "resumed" }),
      { kind: "count", sessionId: "session-1", path: "pickUps" },
      { kind: "resume" },
    ])
    expect(
      step(open(5 * 60_000, { playback: "remounted" }), {
        type: "pickUp",
        now,
      })[1][2]
    ).toEqual({ kind: "restart", elapsedMs: 738_000, plannedMs: 1_200_000 })
  })

  it("calls it done where it stopped", () => {
    expect(step(open(5 * 60_000), { type: "done", now })[0]).toMatchObject({
      kind: "closed",
      stop: { outcome: "done", elapsedMs: 738_000 },
    })
  })

  it("closes past the window on any event, even with the screen still up", () => {
    for (const type of ["tick", "visible", "pickUp"] as const) {
      const [next, effects] = step(open(PICK_UP_MS + 1), { type, now })
      expect(next).toMatchObject({
        kind: "closed",
        stop: { outcome: "lapsed" },
      })
      expect(effects.map((e) => e.kind)).toEqual(["settle", "end"])
    }
  })

  it("on reopening: offers the pick-up, lapses, or retries a failed close", () => {
    const begin = (agoMs: number, outcome = "open" as const): StopState =>
      step(NONE, {
        type: "begin",
        sessionId: "session-1",
        latest: stopRecord(agoMs, { outcome }),
        now,
      })[0]

    expect(begin(5 * 60_000)).toMatchObject({
      kind: "open",
      playback: "remounted",
    })
    expect(begin(PICK_UP_MS + 1)).toMatchObject({ kind: "closed" })
    expect(
      kinds({
        type: "begin",
        sessionId: "session-1",
        latest: stopRecord(0, { outcome: "done" }),
        now,
      })
    ).toEqual(["count:opens", "end"])
    expect(
      kinds({ type: "begin", sessionId: "session-1", latest: null, now })
    ).toEqual(["count:opens", "start"])
  })

  it("on reopening within a minute of leaving, carries on where it was", () => {
    const begin = (stop: ReturnType<typeof stopRecord>): Array<string> =>
      kinds({ type: "begin", sessionId: "session-1", latest: stop, now })

    expect(begin(stopRecord(GLANCE_MS - 1))).toEqual([
      "count:opens",
      "forget",
      "count:glances",
      "restart",
    ])
    // A tap is meant: its screen stays, however soon.
    expect(begin(stopRecord(0, { via: "tap" }))).toEqual(["count:opens"])
    expect(begin(stopRecord(GLANCE_MS + 1))).toEqual(["count:opens"])
  })
})

describe("stored stops", () => {
  it("counts each path per session", () => {
    const counted = (sessionId: string, path: "opens" | "glances"): void =>
      storeEffect({ kind: "count", sessionId, path })
    counted("a", "opens")
    counted("a", "opens")
    counted("a", "glances")
    counted("b", "opens")

    expect(pathCounts("a")).toEqual({
      sessionId: "a",
      opens: 2,
      glances: 1,
      takenBack: 0,
      pickUps: 0,
    })
    expect(pathCounts("b")?.opens).toBe(1)
    expect(pathCounts("c")).toBeNull()
  })

  it('is cut short against the plan at the stop, "+5 min" included', () => {
    const MIN = 60_000
    const stopAt = (elapsedMs: number): void => {
      localStorage.clear()
      seedStop(
        stopRecord(0, { elapsedMs, plannedMs: 25 * MIN, outcome: "done" })
      )
    }

    stopAt(21 * MIN)
    expect(cutShortStop({ id: "session-1" })).not.toBeNull()
    stopAt(24 * MIN)
    expect(cutShortStop({ id: "session-1" })).toBeNull()
  })

  it("is not cut short by a stop it didn't end at: a replay's, or one it was played past", () => {
    const { sessionId: id, elapsedMs } = seedStop(
      stopRecord(0, { outcome: "done" })
    )
    expect(cutShortStop({ id, finalElapsedMs: elapsedMs })).not.toBeNull()
    expect(cutShortStop({ id, finalElapsedMs: 1_200_000 })).toBeNull()
  })

  it("merges an update into the stored record, not a stale copy", () => {
    const stale = seedStop(stopRecord())
    updateStop(stale, { reason: "call", reasonFrom: "return" })

    expect(updateStop(stale, { outcome: "done" }).reason).toBe("call")
  })

  it("leaves an open stop alone once its session finished since, on another device say", () => {
    const { sessionId: id, stoppedAt } = seedStop(stopRecord(3_600_000))
    const since = new Date(Date.parse(stoppedAt) + 60_000).toISOString()
    expect(closingStop({ id, completedAt: since }, now)).toBeNull()
    expect(latestStop(id)?.outcome).toBe("open")
  })

  it.each(["done", "lapsed"] as const)(
    "a stop %s closes its session once, and again only while that wasn't written",
    (outcome) => {
      const stop = seedStop(stopRecord(3_600_000, { outcome }))
      const id = stop.sessionId
      const at = (ms: number): string =>
        new Date(Date.parse(stop.stoppedAt) + ms).toISOString()
      expect(closingStop({ id }, now)).toEqual(stop)
      // Finished before this stop: this close is still owed.
      expect(closingStop({ id, completedAt: at(-60_000) }, now)).toEqual(stop)
      // Written, to the second; or finished again since.
      expect(closingStop({ id, completedAt: at(-900) }, now)).toBeNull()
      expect(closingStop({ id, completedAt: at(60_000) }, now)).toBeNull()
    }
  )

  it("closes a session at its stop, dated by how it ended", () => {
    const stop = seedStop(stopRecord(PICK_UP_MS + 1))

    const closing = closingStop({ id: stop.sessionId }, now)

    expect(latestStop(stop.sessionId)?.outcome).toBe("lapsed")
    expect(closing && closedPatch(closing)).toEqual({
      status: "completed",
      completedAt: stop.stoppedAt,
      finalElapsedMs: 738_000,
    })
    expect(closingStop({ id: "other" }, now)).toBeNull()
  })
})

describe("SS3: no stop and no session's counts are dropped for a later one", () => {
  const MANY = 300
  const stopOf = (n: number): Stop =>
    stopRecord(PICK_UP_MS + 1 + n * 60_000, { sessionId: `session-${n}` })
  const names = (): Array<string> =>
    allStops()
      .map((s) => s.sessionId)
      .sort()
  const all = Array.from({ length: MANY }, (_, n) => `session-${n}`).sort()

  beforeEach(() => {
    for (let n = 0; n < MANY; n += 1) {
      seedStop(stopOf(n))
      storeEffect({ kind: "count", sessionId: `session-${n}`, path: "opens" })
    }
  })

  it("keeps every one written", () => {
    expect(names()).toEqual(all)
    expect(allPathCounts()).toHaveLength(MANY)
  })

  it.each<[string, () => void]>([
    ["a reason", (): void => void updateStop(stopOf(0), { reason: "call" })],
    ["an end", (): void => void closingStop({ id: "session-0" }, now)],
    [
      "a count",
      (): void =>
        storeEffect({ kind: "count", sessionId: "session-0", path: "pickUps" }),
    ],
  ])("keeps the others through %s for the oldest", (_, write) => {
    const was = JSON.stringify([allStops(), allPathCounts()])
    write()
    expect(JSON.stringify([allStops(), allPathCounts()])).not.toBe(was)
    expect(names()).toEqual(all)
    expect(allPathCounts()).toHaveLength(MANY)
  })

  it("forgets a glance alone", () => {
    storeEffect({ kind: "forget", stop: stopOf(0) })
    expect(names()).toEqual(all.filter((id) => id !== "session-0"))
  })
})

describe("a stop or a count this build couldn't read (UR1)", () => {
  const STOPS = "some-ui:session-stops"
  const PATHS = "some-ui:session-paths"
  const later = (key: string, rows: ReadonlyArray<object>): void =>
    localStorage.setItem(key, JSON.stringify(rows))
  const upgrade = (field: string): void => {
    for (const key of Object.keys(localStorage))
      localStorage.setItem(
        key,
        (localStorage.getItem(key) ?? "").replaceAll(
          `"${field}":"1"`,
          `"${field}":1`
        )
      )
  }

  it("has the stop back in its place, and it isn't its session's latest though an older one's was written since", () => {
    const other: Stop = { ...stopRecord(3), sessionId: "other" }
    later(STOPS, [{ ...stopRecord(2), elapsedMs: "1" }, other])
    expect(allStops()).toHaveLength(1)
    seedStop(stopRecord(1))
    // Written first in the list, though it's the oldest of them.
    updateStop(other, { reason: "call" })
    upgrade("elapsedMs")
    expect(allStops()).toHaveLength(3)
    const { sessionId, stoppedAt } = stopRecord(1)
    expect(latestStop(sessionId)?.stoppedAt).toBe(stoppedAt)
  })

  it("has both of a session's back where a later build says their time another way", () => {
    const stops = [stopRecord(2), stopRecord(3)]
    later(
      STOPS,
      stops.map(({ stoppedAt, ...rest }) => ({ ...rest, endedAt: stoppedAt }))
    )
    seedStop(stopRecord(1))
    // Looked through once more by this build, which can't read them.
    seedStop({ ...stopRecord(4), sessionId: "other" })
    for (const key of Object.keys(localStorage))
      localStorage.setItem(
        key,
        (localStorage.getItem(key) ?? "").replaceAll('"endedAt"', '"stoppedAt"')
      )
    expect(allStops()).toHaveLength(4)
  })

  it("has a session's counts back after those counted since, and its own since instead of them", () => {
    const counts = { opens: 1, glances: 0, takenBack: 0, pickUps: 0 }
    later(PATHS, [
      { ...counts, sessionId: "a", opens: "1" },
      { ...counts, sessionId: "b", opens: "1" },
    ])
    storeEffect({ kind: "count", path: "glances", sessionId: "a" })
    storeEffect({ kind: "count", path: "glances", sessionId: "c" })
    upgrade("opens")
    expect(allPathCounts().map((each) => each.sessionId)).toEqual([
      "c",
      "a",
      "b",
    ])
    expect(pathCounts("a")).toMatchObject({ opens: 0, glances: 1 })
    expect(pathCounts("b")).toMatchObject({ opens: 1 })
  })
})
