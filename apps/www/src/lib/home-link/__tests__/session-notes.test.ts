/**
 * @vitest-environment jsdom
 *
 * What is noted around a session, from the phone's own stores through a run
 * of its part of the drain (#4281, C2927): what goes and when, what counts as
 * home's, and what leaves the phone after (SS3, LA16), over every answer home
 * can give; and that a refusal waits for a change or another home (RFA1).
 */
import { sessionRecord } from "@/test-support/session-record"
import { seedStop, stopRecord } from "@/test-support/session-stop"
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

import {
  letGoHeldSessionNotes,
  sessionNotesGoing,
  sessionNotesHere,
} from "@/lib/home-link/going"
import { homeIs } from "@/lib/home-link/home-version"
import type { LogReport } from "@/lib/home-link/leetype-log"
import { emptyLogReport } from "@/lib/home-link/leetype-log"
import type { Sent } from "@/lib/home-link/sent"
import { readSent, rememberSent } from "@/lib/home-link/sent"
import {
  sendSessionNotes,
  sessionNotesOf,
  sessionNotesRefused,
} from "@/lib/home-link/session-notes"
import { reflections, REFLECTION_LIMIT } from "@/lib/session-reflection"
import type { Stop } from "@/lib/session-stop"
import {
  allPathCounts,
  allStops,
  NOTES_KEPT,
  storeEffect,
  updateStop,
} from "@/lib/session-stop"
import type { SessionRecord } from "@/lib/tenant/types"

vi.mock("@/lib/device-backend/boot", () => ({ deviceBackend: vi.fn() }))
vi.mock("@/lib/tenant/queries", () => ({ sessionsRepository: {} }))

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
      const versions = [...(held.get(path) ?? []), body]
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

/** Sends what goes, and remembers what home said, as `drainHome`'s part does. */
async function sendOnly(
  send: HomeCall,
  sessions: ReadonlyArray<SessionRecord>,
  report: LogReport = emptyLogReport()
): Promise<Sent> {
  const { going, onPhone } = sessionNotesGoing(PAIRING, localStorage, sessions)
  const said: Record<string, string> = {}
  await sendSessionNotes(going, send, report, (key, word) => {
    said[key] = word
  })
  return rememberSent(
    localStorage,
    readSent(localStorage, PAIRING),
    { sessionNotes: said },
    { sessionNotes: onPhone }
  )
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
  sessionNotesRefused(
    sessionNotesOf(sessionNotesHere(sessions)),
    readSent(localStorage, PAIRING)
  ).length

beforeEach(() => {
  localStorage.clear()
  homeIs("49")
})

describe("what goes", () => {
  it("is a stop once settled, the counts of a session not being played, and the answers, each with when its session was made", async () => {
    const stop = seedStop(settled(1, { sessionId: "done" }))
    seedStop(stopRecord(0, { sessionId: "playing" }))
    count("done")
    count("playing")
    count("deleted")
    reflections.setAnswers("playing", { worthwhile: "yes" }, 5)
    const { send, held } = homeOf()
    await run(send, [session("done"), session("playing", "active")])

    const at = String(Date.parse(stop.stoppedAt))
    expect([...held.keys()].sort()).toEqual([
      "/session-notes/answers/playing",
      "/session-notes/paths/deleted",
      "/session-notes/paths/done",
      `/session-notes/stop/done.${at}`,
    ])
    expect(held.get(`/session-notes/stop/done.${at}`)).toEqual([
      { ...stop, sessionCreatedAt: MADE },
    ])
    expect(held.get("/session-notes/paths/deleted")?.[0]).not.toHaveProperty(
      "sessionCreatedAt"
    )
    expect(held.get("/session-notes/answers/playing")?.[0]).toMatchObject({
      sessionId: "playing",
      answers: { worthwhile: "yes" },
      atMs: 5,
    })
  })

  it("is nothing counted while the sessions aren't read", () => {
    count("a")
    expect(sessionNotesOf(sessionNotesHere(null))).toEqual([])
  })

  it("goes once, and again only as it changes, though its session left the phone", async () => {
    const stop = seedStop(settled(1))
    count("s1")
    reflections.setAnswers("s1", { worthwhile: "yes" }, null)
    const { send, asked, held } = homeOf()
    const here = [session("s1")]
    await run(send, here)
    expect(asked).toHaveLength(3)
    await run(send, here)
    await run(send, [])
    expect(asked).toHaveLength(3)

    updateStop(stop, { reason: "call", reasonFrom: "home" })
    count("s1")
    reflections.setAnswers("s1", {}, null)
    // Taken back: gone from every view, and still told to home.
    expect(reflections.getSnapshot().kept).toEqual([])
    await run(send, here)
    expect(asked).toHaveLength(6)
    expect(held.get("/session-notes/answers/s1")?.at(-1)).toMatchObject({
      answers: {},
    })
    expect(held.get("/session-notes/paths/s1")?.at(-1)).toMatchObject({
      opens: 2,
    })
    expect(reflections.answerSets()).toEqual([])
  })
})

describe("what leaves (SS3, LA16)", () => {
  const MANY = NOTES_KEPT + 10
  const seed = (): void => {
    for (let n = MANY; n > 0; n -= 1) {
      seedStop(settled(n))
      count(`s${String(n)}`)
      reflections.setAnswers(
        `s${String(n)}`,
        { worthwhile: "yes" },
        null,
        new Date(Date.now() - n * 60_000)
      )
    }
  }
  const kept = (): [number, number, number] => [
    allStops().length,
    allPathCounts().length,
    reflections.answerSets().length,
  ]
  const ALL: [number, number, number] = [MANY, MANY, MANY]

  it("is what is past the newest once home holds it, and no session on this phone's counts or answers", async () => {
    seed()
    const all = Array.from({ length: MANY }, (_, n) =>
      session(`s${String(n + 1)}`)
    )
    const { send, held } = homeOf()
    await run(send, all)
    expect(held.size).toBe(MANY * 3)
    expect(kept()).toEqual([NOTES_KEPT, MANY, MANY])
    // The newest stay.
    expect(allStops().map((s) => s.sessionId)).toContain("s1")
    expect(allStops().map((s) => s.sessionId)).not.toContain(`s${String(MANY)}`)

    await run(send, [])
    expect(kept()).toEqual([NOTES_KEPT, NOTES_KEPT, REFLECTION_LIMIT])
    // And home isn't sent any of it again.
    expect([...held.values()].every((versions) => versions.length === 1)).toBe(
      true
    )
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
    letGoHeldSessionNotes(readSent(localStorage, "p2"), [])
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
