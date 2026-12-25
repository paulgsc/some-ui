/**
 * @vitest-environment jsdom
 *
 * What is noted around a session, from the phone's own stores through a run
 * of its part of the drain (#4281, C2927): what goes and when, how it names
 * its session, what counts as home's, and what leaves the phone after (SS3),
 * over every answer home can give; that a refusal waits for a change or
 * another home (RFA1); and that no one-tap answer goes (LA24).
 */
import { sessionRecord } from "@/test-support/session-record"
import { seedStop, stopRecord } from "@/test-support/session-stop"
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { homeIs } from "@/lib/home-link/home-version"
import type { LogReport } from "@/lib/home-link/leetype-log"
import { emptyLogReport } from "@/lib/home-link/leetype-log"
import type { Sent } from "@/lib/home-link/sent"
import { readSent, rememberSent, SENT_KEY } from "@/lib/home-link/sent"
import {
  letGoHeldSessionNotes,
  sendSessionNotes,
  sessionNotesGoing,
  sessionNotesOf,
  sessionNotesRefused,
} from "@/lib/home-link/session-notes"
import { giveAnswers } from "@/lib/session-reflection/__tests__/give-answers"
import type { Stop } from "@/lib/session-stop"
import {
  allPathCounts,
  allStops,
  latestStop,
  NOTES_KEPT,
  pathCounts,
  PICK_UP_MS,
  storeEffect,
  updateStop,
} from "@/lib/session-stop"
import { forgetCopies, RECEIPT_KEY } from "@/lib/tenant/copy-receipt"
import type { SessionRecord } from "@/lib/tenant/types"

// oxlint-disable-next-line typescript/unbound-method -- called with its storage
const set = Storage.prototype.setItem
const PAIRING = "p1"
const MADE = "2026-12-20T09:00:00.000Z"

const session = (
  id: string,
  status: SessionRecord["status"] = "completed"
): SessionRecord => sessionRecord({ id, status, createdAt: MADE })

/** Home, keeping each note's versions; `answer` stands in for its own. */
function homeOf(answer: (path: string) => HomeAnswer | null = () => null): {
  send: HomeCall
  held: Map<string, Array<unknown>>
  asked: Array<string>
} {
  const held = new Map<string, Array<unknown>>()
  const asked: Array<string> = []
  return {
    held,
    asked,
    send: (method, path, sent): Promise<HomeAnswer> => {
      asked.push(`${method} ${path}`)
      const said = answer(path)
      if (said !== null) return Promise.resolve(said)
      const body: unknown = JSON.parse(typeof sent === "string" ? sent : "")
      const was = held.get(path) ?? []
      const isSame = JSON.stringify(was.at(-1)) === JSON.stringify(body)
      const versions = isSame ? was : [...was, body]
      held.set(path, versions)
      return Promise.resolve({
        status: 200,
        body: JSON.stringify({
          change: "added",
          entry: { key: path, revision: versions.length, body },
        }),
      })
    },
  }
}

/** Sends what goes, remembers what home said as `drainHome`'s part does, and says it. */
async function sendOnly(
  send: HomeCall,
  sessions: ReadonlyArray<SessionRecord>,
  report: LogReport = emptyLogReport()
): Promise<Sent["sessionNotes"]> {
  const { going, onPhone } = sessionNotesGoing(PAIRING, localStorage, sessions)
  const said: Record<string, string> = {}
  await sendSessionNotes(going, send, report, (key, word) => {
    said[key] = word
  })
  rememberSent(
    localStorage,
    readSent(localStorage, PAIRING),
    { sessionNotes: said },
    { sessionNotes: onPhone }
  )
  return said
}

/** One run of the part, what home holds let go after it. */
async function run(
  send: HomeCall,
  sessions: ReadonlyArray<SessionRecord>
): Promise<LogReport> {
  const report = emptyLogReport()
  letGoHeldSessionNotes(await sendOnly(send, sessions, report), sessions)
  return report
}

/** The phone's copy receipt: home's ids for each session copied there. */
const receipt = (copies: Record<string, ReadonlyArray<string>>): void => {
  localStorage.setItem(
    RECEIPT_KEY,
    JSON.stringify(
      Object.fromEntries(
        Object.entries(copies).map(([id, homes]) => [
          id,
          homes.map((remoteId) => ({ remoteId, complete: true })),
        ])
      )
    )
  )
}

const settled = (n: number, over: Partial<Stop> = {}): Stop =>
  stopRecord(n * 60_000, {
    sessionId: `s${String(n)}`,
    outcome: "done",
    settledAt: MADE,
    ...over,
  })

const count = (sessionId: string): void => {
  storeEffect({ kind: "count", sessionId, path: "opens" })
}

const refusedNow = (sessions: ReadonlyArray<SessionRecord>): number =>
  sessionNotesRefused(sessionNotesOf(sessions), readSent(localStorage, PAIRING))
    .length

beforeEach(() => {
  localStorage.clear()
  homeIs("49")
})

const stopPath = (stop: Stop): string =>
  `/session-notes/stop/${stop.sessionId}.${String(Date.parse(stop.stoppedAt))}`

describe("what goes", () => {
  it("is a stop once settled, and the counts of a session not being played", async () => {
    const stop = seedStop(settled(1, { sessionId: "done" }))
    seedStop(stopRecord(0, { sessionId: "playing" }))
    const cut = seedStop(settled(2, { sessionId: "cut", outcome: "lapsed" }))
    for (const id of ["done", "playing", "cut", "deleted"]) count(id)
    const { send, held } = homeOf()
    const here = [
      session("done"),
      session("playing", "active"),
      session("cut", "active"),
    ]
    await run(send, here)
    expect([...held.keys()].sort()).toEqual([
      "/session-notes/paths/cut",
      "/session-notes/paths/deleted",
      "/session-notes/paths/done",
      stopPath(cut),
      stopPath(stop),
    ])
  })

  it("is a stop nobody came back to, as lapsed, past its 30 minutes and not before", async () => {
    const left = seedStop(
      stopRecord(PICK_UP_MS + 1000, { sessionId: "a", reason: "call" })
    )
    seedStop(stopRecord(PICK_UP_MS - 60_000, { sessionId: "b" }))
    const { send, held } = homeOf()
    await run(send, [session("a", "active"), session("b", "active")])
    expect([...held.keys()]).toEqual([stopPath(left)])
    expect(held.get(stopPath(left))?.[0]).toMatchObject({
      outcome: "lapsed",
      reason: "call",
    })
    expect(latestStop("a")?.outcome).toBe("lapsed")
    expect(latestStop("b")?.outcome).toBe("open")
  })

  it("is nothing counted while the sessions aren't read", () => {
    count("a")
    expect(sessionNotesOf(null)).toEqual([])
  })

  it("is never a one-tap answer, which stays here (LA24)", async () => {
    giveAnswers("s1", { worthwhile: "somewhat" }, 5)
    seedStop(settled(1))
    count("s1")
    const { send, asked, held } = homeOf()
    await run(send, [session("s1")])
    expect(asked).toHaveLength(2)
    expect(asked.some((path) => path.includes("answers"))).toBe(false)
    expect(JSON.stringify([...held.values()])).not.toMatch(
      /worthwhile|somewhat|answers/
    )
  })

  it("goes once, and again only as it changes", async () => {
    const stop = seedStop(settled(1))
    count("s1")
    const { send, asked, held } = homeOf()
    const here = [session("s1")]
    await run(send, here)
    expect(asked).toHaveLength(2)
    await run(send, here)
    await run(send, [])
    expect(asked).toHaveLength(2)

    updateStop(stop, { reason: "call", reasonFrom: "home" })
    count("s1")
    await run(send, here)
    expect(asked).toHaveLength(4)
    expect(held.get("/session-notes/paths/s1")?.at(-1)).toMatchObject({
      opens: 2,
    })
  })
})

describe("which session it names", () => {
  const seedOne = (): Stop => {
    const stop = seedStop(settled(1))
    count("s1")
    return stop
  }
  const NAMED = { sessionCreatedAt: MADE, homeSessionIds: ["h1"] }

  it("is said by its start and home's own ids for it, on every note", async () => {
    const stop = seedOne()
    receipt({ s1: ["h1"], other: ["h9"] })
    const { send, held } = homeOf()
    await run(send, [session("s1")])
    for (const path of [stopPath(stop), "/session-notes/paths/s1"])
      expect(held.get(path)).toEqual([expect.objectContaining(NAMED)])
  })

  it("goes again once home's id for it is known, and is never sent with less after", async () => {
    const stop = seedOne()
    const { send, held, asked } = homeOf()
    await run(send, [session("s1")])
    expect(held.get(stopPath(stop))?.at(-1)).not.toHaveProperty(
      "homeSessionIds"
    )
    receipt({ s1: ["h1"] })
    await run(send, [session("s1")])
    // The session left, and the phone forgot what home holds.
    receipt({})
    localStorage.removeItem(SENT_KEY)
    await run(send, [])
    receipt({ s1: ["h2"] })
    await run(send, [])
    // Asked four times, and none said less than the one before.
    expect(asked.filter((path) => path.includes("/stop/"))).toHaveLength(4)
    const versions = held.get(stopPath(stop)) ?? []
    expect(versions).toHaveLength(3)
    expect(versions[1]).toMatchObject(NAMED)
    expect(versions[2]).toMatchObject({ homeSessionIds: ["h1", "h2"] })
  })

  it("keeps home's ids as the session leaves, though no run came between, and only its own", () => {
    const stop = seedOne()
    count("s2")
    receipt({ s1: ["h1"], s2: ["h2"] })
    forgetCopies(["s1"], localStorage)
    expect(latestStop(stop.sessionId)).toHaveProperty("homeSessionIds", ["h1"])
    expect(pathCounts("s1")).toHaveProperty("homeSessionIds", ["h1"])
    expect(pathCounts("s2")).not.toHaveProperty("homeSessionIds")
  })

  it("keeps home's ids on a phone too full to take them before the receipt goes", () => {
    const stop = seedOne()
    receipt({ s1: ["h1"] })
    // Nothing is taken until the receipt has gone.
    const refusing = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(function (this: Storage, key, value) {
        if (key !== RECEIPT_KEY && localStorage.getItem(RECEIPT_KEY) !== "{}")
          throw new DOMException("full", "QuotaExceededError")
        set.call(this, key, value)
      })
    try {
      forgetCopies(["s1"], localStorage)
    } finally {
      refusing.mockRestore()
    }
    expect(latestStop(stop.sessionId)).toHaveProperty("homeSessionIds", ["h1"])
  })

  it("names counts an earlier build began, as they are next added to", () => {
    count("s1")
    storeEffect(
      { kind: "count", sessionId: "s1", path: "opens" },
      { sessionCreatedAt: MADE }
    )
    expect(pathCounts("s1")).toMatchObject({ opens: 2, sessionCreatedAt: MADE })
  })

  it("is known by its start though the session was deleted before any run", async () => {
    const stop = settled(1)
    storeEffect({ kind: "save", stop }, { sessionCreatedAt: MADE })
    storeEffect(
      { kind: "count", sessionId: "s1", path: "opens" },
      { sessionCreatedAt: MADE }
    )
    const { send, held } = homeOf()
    await run(send, [])
    for (const path of [stopPath(stop), "/session-notes/paths/s1"])
      expect(held.get(path)?.[0]).toHaveProperty("sessionCreatedAt", MADE)
  })
})

describe("what leaves (SS3)", () => {
  const MANY = NOTES_KEPT + 10
  const seed = (): void => {
    for (let n = MANY; n > 0; n -= 1) {
      seedStop(settled(n))
      count(`s${String(n)}`)
    }
  }
  const kept = (): [number, number] => [
    allStops().length,
    allPathCounts().length,
  ]
  const ALL: [number, number] = [MANY, MANY]

  it("is what is past the newest, of sessions no longer here, once home holds it", async () => {
    seed()
    const all = Array.from({ length: MANY }, (_, n) =>
      session(`s${String(n + 1)}`)
    )
    receipt(Object.fromEntries(all.map(({ id }) => [id, [`home-${id}`]])))
    const { send, held } = homeOf()
    await run(send, all)
    expect(held.size).toBe(MANY * 2)
    expect(kept()).toEqual(ALL)

    await run(send, [])
    expect(kept()).toEqual([NOTES_KEPT, NOTES_KEPT])
    // The newest stay.
    const ids = allStops().map((s) => s.sessionId)
    expect(ids).toContain("s1")
    expect(ids).not.toContain(`s${String(MANY)}`)
    // And home isn't sent any of it again.
    expect([...held.values()].every((versions) => versions.length === 1)).toBe(
      true
    )
    expect(
      Object.keys(readSent(localStorage, PAIRING).sessionNotes)
    ).toHaveLength(MANY * 2)
    await run(send, [])
    // What left is forgotten here too.
    expect(
      Object.keys(readSent(localStorage, PAIRING).sessionNotes)
    ).toHaveLength(NOTES_KEPT * 2)
  })

  it("counts the newest of sessions that left, whatever the ones here have", async () => {
    seed()
    count("left")
    receipt({ left: ["h"] })
    const left = seedStop(settled(MANY + 1, { sessionId: "left" }))
    const here = Array.from({ length: MANY }, (_, n) =>
      session(`s${String(n + 1)}`)
    )
    // The counts of the ones here come first, as the most recently counted.
    for (const { id } of here) count(id)
    await run(homeOf().send, here)
    expect(latestStop(left.sessionId)).not.toBeNull()
    expect(pathCounts("left")).not.toBeNull()
  })

  it("is nothing home lost since, put back from an older copy, until it has it again", async () => {
    seed()
    const all = Array.from({ length: MANY }, (_, n) => `s${String(n + 1)}`)
    receipt(Object.fromEntries(all.map((id) => [id, [`home-${id}`]])))
    await run(
      homeOf().send,
      all.map((id) => session(id))
    )
    // Every note is one home said it holds. Its sessions leave; then home,
    // empty now, can't be reached, fails, and takes them.
    await run(homeOf(() => ({ status: 503, body: "" })).send, [])
    expect(kept()).toEqual(ALL)
    const restored = homeOf()
    await run(restored.send, [])
    expect(kept()).toEqual([NOTES_KEPT, NOTES_KEPT])
    const left = [
      ...allStops().map(stopPath),
      ...allPathCounts().map((c) => `/session-notes/paths/${c.sessionId}`),
    ]
    // What left is on home, and nothing else was asked for.
    expect(restored.held.size).toBe(2 * (MANY - NOTES_KEPT))
    expect(left.some((path) => restored.held.has(path))).toBe(false)
  })

  it("isn't by an answer of an earlier run", async () => {
    seed()
    await run(homeOf().send, [])
    seedStop(settled(0, { sessionId: "newer" }))
    const before = allStops().length
    letGoHeldSessionNotes({}, [])
    expect(allStops()).toHaveLength(before)
  })

  it("is never the counts of a session home gave no id for, which may be another phone's, played again here before C2823", async () => {
    seed()
    await run(homeOf().send, [])
    expect(kept()).toEqual([NOTES_KEPT, MANY])
  })

  it.each<[string, (path: string) => HomeAnswer | null]>([
    ["keeps none yet", (): HomeAnswer => ({ status: 404, body: "" })],
    ["refuses", (): HomeAnswer => ({ status: 422, body: "" })],
    ["is full of it", (): HomeAnswer => ({ status: 409, body: "" })],
    ["fails", (): HomeAnswer => ({ status: 500, body: "" })],
    ["forgot the phone", (): HomeAnswer => ({ status: 401, body: "" })],
    [
      "answers with another note",
      (): HomeAnswer => ({
        status: 200,
        body: JSON.stringify({ entry: { body: { sessionId: "s1" } } }),
      }),
    ],
  ])("is nothing while home %s", async (_, answer) => {
    seed()
    await run(homeOf(answer).send, [])
    expect(kept()).toEqual(ALL)
  })

  it("is not one changed since home held it", async () => {
    seed()
    const oldest = settled(MANY)
    const { send } = homeOf()
    const sent = await sendOnly(send, [])
    const stored = allStops().find((s) => s.sessionId === oldest.sessionId)
    if (stored === undefined) throw new Error("no stop")
    updateStop(stored, { reason: "call" })
    letGoHeldSessionNotes(sent, [])
    expect(allStops().map((s) => s.sessionId)).toContain(oldest.sessionId)
    expect(allStops()).toHaveLength(NOTES_KEPT + 1)
  })

  it("is nothing under another pairing's word", async () => {
    seed()
    await sendOnly(homeOf().send, [])
    letGoHeldSessionNotes(readSent(localStorage, "p2").sessionNotes, [])
    expect(kept()).toEqual(ALL)
  })
})

describe("a home that doesn't take one", () => {
  it("is asked once when it keeps none yet, and the run isn't short for it", async () => {
    seedStop(settled(1))
    seedStop(settled(2))
    const old = homeOf(() => ({ status: 404, body: "" }))
    const report = await run(old.send, [])
    expect(old.asked).toHaveLength(1)
    expect(report).toEqual(emptyLogReport())
    const { send, held } = homeOf()
    await run(send, [])
    expect(held.size).toBe(2)
  })

  it.each([409, 422])(
    "refusing with %i, isn't offered it again until it changes or home does (RFA1)",
    async (status) => {
      const stop = seedStop(settled(1))
      seedStop(settled(2))
      const no = homeOf((path) =>
        path.includes("/s1.") ? { status, body: "" } : null
      )
      expect(await run(no.send, [])).toMatchObject({ refused: 1, held: 1 })
      await run(no.send, [])
      expect(no.asked).toHaveLength(2)
      expect(refusedNow([])).toBe(1)

      updateStop(stop, { reason: "call" })
      expect(refusedNow([])).toBe(0)
      await run(no.send, [])
      expect(no.asked).toHaveLength(3)

      homeIs("50")
      expect(refusedNow([])).toBe(0)
      const { send, held } = homeOf()
      await run(send, [])
      expect(held.size).toBe(1)
    }
  )
})
