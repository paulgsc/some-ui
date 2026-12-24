/**
 * What Rust Rounds keeps goes home (RR14, #2689), against a home kept in
 * memory that answers as paulgsc/server#763 does, with RR22's drafts
 * (#2832, the owner's call C56; `./week-home`); a paste is kept once (201, then
 * 200 for the same body, 409 for another); a sitting answers with its
 * revision and reads back as sent.
 */
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import {
  canonicalJson,
  fingerprintOf,
  inMemoryStorage,
} from "@some-ui/core-utils"
import type { KeptItem, WeekSent } from "@some-ui/rust-rounds"
import { describe, expect, it } from "vitest"

import {
  holdsWeekSend,
  keptCounts,
  sendRustKept,
} from "@/lib/home-link/rust-kept"
import { heldCounts, readSent, rememberSent } from "@/lib/home-link/sent"

import { weekHome } from "./week-home"

const WEEK_SENT: WeekSent = {
  week: "2026-w46",
  at: "2026-11-12T20:00:00.000Z",
  answers: [
    { ticket: "QM-312", take: "t", recordedAt: "2026-11-12T19:58:00.000Z" },
  ],
  passed: ["QM-311", "QM-313"],
}

const WEEK: KeptItem = {
  kind: "rustWeeks",
  id: "2026-w46/2026-11-12T20:00:00.000Z",
  path: "/rust-weeks/2026-w46/sent",
  wire: WEEK_SENT,
}

/** The read of what home holds of the week, before its send goes (#4049). */
const RECORD = "GET /rust-weeks/2026-w46/record"

const PASTE: KeptItem = {
  kind: "rustPastes",
  id: "2026-11-11T08:00:00.000Z",
  path: "/rust-weeks/2026-w46/pastes/2026-11-11T08%3A00%3A00.000Z",
  wire: { at: "2026-11-11T08:00:00.000Z", text: "error[E0499]", note: null },
}

const ASK: KeptItem = {
  kind: "prompts",
  id: "rust-20261111T080000000Z",
  path: "/routine/prompts/rust-20261111T080000000Z",
  wire: {
    stamp: "rust-20261111T080000000Z",
    ask: "focus",
    due: "2026-11-11T14:00:00.000Z",
    ref: "2026-w46:FOCUS:2026-11-11T07:59:00.000Z",
  },
}

const sitting = (pins: number): KeptItem => ({
  kind: "roundLog",
  id: "sitting-1",
  path: "/rust-round-log/sessions/sitting-1",
  wire: {
    schema: "some-ui.rust-round-log/1",
    id: "sitting-1",
    startedAt: "2026-11-01T10:00:00.000Z",
    cards: [],
    pinned: Array.from({ length: pins }, (_, i) => ({
      round: "indexing-01",
      card: `c${String(i)}`,
    })),
    fromMyDesk: [],
    tutorGuessedWrong: [],
  },
})

type Home = {
  readonly send: HomeCall
  readonly calls: Array<string>
  readonly kept: Map<string, string>
  /** An answer in place of home's own, while it returns one. */
  answer: ((method: string, path: string) => HomeAnswer | null) | null
}

function home(): Home {
  const kept = new Map<string, string>()
  const calls: Array<string> = []
  const own = (method: string, path: string, body: string): HomeAnswer => {
    const held = kept.get(path)
    if (method === "GET") {
      return held === undefined
        ? { status: 404, body: "{}" }
        : { status: 200, body: held }
    }
    if (path.startsWith("/rust-round-log/")) {
      kept.set(path, body)
      return { status: held === undefined ? 201 : 200, body: "{}" }
    }
    if (held !== undefined && held !== body) return { status: 409, body: "{}" }
    kept.set(path, body)
    // An ask of the routine is echoed under `prompt`, a paste under `paste`.
    const echo = path.startsWith("/routine/prompts/") ? "prompt" : "paste"
    return {
      status: held === undefined ? 201 : 200,
      body: JSON.stringify({ change: "added", [echo]: JSON.parse(body) }),
    }
  }
  const weeks = weekHome()
  const made: Home = {
    calls,
    kept,
    answer: null,
    send: (method, path, body) => {
      calls.push(`${method} ${path}`)
      const over = made.answer?.(method, path) ?? null
      if (
        over === null &&
        /^\/rust-weeks\/[^/]+\/(?:sent|record)$/.test(path)
      ) {
        return weeks.send(method, path, body).then((answer) => {
          const draft = weeks.drafts.get(path.replace(/\/[^/]+$/, ""))
          if (draft !== undefined) kept.set(WEEK.path, draft)
          return answer
        })
      }
      return Promise.resolve(
        over ?? own(method, path, typeof body === "string" ? body : "")
      )
    },
  }
  return made
}

/** WEEK sent again, a ticket more said (RR22). */
const AGAIN_SENT: WeekSent = {
  week: "2026-w46",
  at: "2026-11-13T20:00:00.000Z",
  answers: [
    { ticket: "QM-311", take: "u", recordedAt: "2026-11-13T19:00:00.000Z" },
    { ticket: "QM-312", take: "t", recordedAt: "2026-11-12T19:58:00.000Z" },
  ],
  passed: ["QM-313"],
}

const AGAIN: KeptItem = {
  ...WEEK,
  id: "2026-w46/2026-11-13T20:00:00.000Z",
  wire: AGAIN_SENT,
}

describe("sendRustKept", () => {
  it("sends a week's newer send in place of the one home has, and knows home holds each (RR22)", async () => {
    const storage = inMemoryStorage()
    const at = home()
    await sendRustKept(at.send, [WEEK], storage, "p1")
    at.calls.length = 0
    // keptGoing offers a week's latest send alone.
    await sendRustKept(at.send, [AGAIN], storage, "p1")
    expect(at.calls).toEqual([RECORD, `PUT ${AGAIN.path}`])
    expect(at.kept.get(AGAIN.path)).toBe(canonicalJson(AGAIN.wire))
    const memory = readSent(storage, "p1")
    expect(keptCounts([AGAIN], memory)).toMatchObject({
      held: { rustWeeks: 1 },
      waiting: { rustWeeks: 0 },
    })
    expect(holdsWeekSend(memory, AGAIN_SENT)).toBe(true)
    expect(holdsWeekSend(null, AGAIN_SENT)).toBe(false)
  })

  it("reads back a send remembered under the week alone, and knows it by its own key", async () => {
    const storage = inMemoryStorage()
    const at = home()
    await sendRustKept(at.send, [WEEK], inMemoryStorage(), "p1")
    // The phone before RR22 remembered a week's one send under the week.
    rememberSent(storage, readSent(storage, "p1"), {
      rustWeeks: { "2026-w46": fingerprintOf(WEEK_SENT) },
    })
    expect(holdsWeekSend(readSent(storage, "p1"), WEEK_SENT)).toBe(true)
    at.calls.length = 0
    expect(await sendRustKept(at.send, [WEEK], storage, "p1")).toEqual({
      kind: "synced",
    })
    // Home says it holds this very send: nothing is written.
    expect(at.calls).toEqual([RECORD, `PUT ${WEEK.path}`])
    expect(keptCounts([WEEK], readSent(storage, "p1")).held.rustWeeks).toBe(1)
  })

  it("sends each item once, counting it home's only once home carries it", async () => {
    const storage = inMemoryStorage()
    const at = home()
    const going = [WEEK, PASTE, sitting(1), ASK]
    const [one, none] = [1, 0].map((n) => ({
      rustWeeks: n,
      rustPastes: n,
      roundLog: n,
      prompts: n,
    }))
    expect(keptCounts(going, readSent(storage, "p1"))).toEqual({
      held: none,
      waiting: one,
    })

    expect(await sendRustKept(at.send, going, storage, "p1")).toEqual({
      kind: "synced",
    })
    expect(at.calls).toEqual([
      RECORD,
      `PUT ${WEEK.path}`,
      `PUT ${PASTE.path}`,
      `PUT ${sitting(1).path}`,
      `GET ${sitting(1).path}`,
      `PUT ${ASK.path}`,
    ])
    expect(at.kept.get(WEEK.path)).toBe(canonicalJson(WEEK.wire))
    expect(keptCounts(going, readSent(storage, "p1"))).toEqual({
      held: one,
      waiting: none,
    })

    at.calls.length = 0
    await sendRustKept(at.send, going, storage, "p1")
    // An open week is looked at again: another phone may have sent it since.
    expect(at.calls).toEqual([RECORD])
  })

  it("sends a sitting again once it grew, and everything again to another home", async () => {
    const storage = inMemoryStorage()
    const at = home()
    await sendRustKept(at.send, [WEEK, sitting(1)], storage, "p1")
    at.calls.length = 0
    await sendRustKept(at.send, [WEEK, sitting(2)], storage, "p1")
    expect(at.calls).toEqual([
      RECORD,
      `PUT ${sitting(2).path}`,
      `GET ${sitting(2).path}`,
    ])

    const other = home()
    await sendRustKept(other.send, [WEEK, sitting(2)], storage, "p2")
    expect(other.calls.filter((call) => call.startsWith("PUT"))).toHaveLength(2)
  })

  it("counts a sitting home has more of as held, read once and not sent again", async () => {
    const storage = inMemoryStorage()
    const at = home()
    at.kept.set(sitting(1).path, canonicalJson(sitting(2).wire))
    const calls: Array<string> = []
    // Home's log only grows: an earlier version is refused.
    const send: HomeCall = (method, path, body) => {
      calls.push(`${method} ${path}`)
      return method === "PUT"
        ? Promise.resolve({ status: 409, body: "{}" })
        : at.send(method, path, body)
    }
    expect(await sendRustKept(send, [sitting(1)], storage, "p1")).toEqual({
      kind: "synced",
    })
    await sendRustKept(send, [sitting(1)], storage, "p1")
    expect(calls).toEqual([`PUT ${sitting(1).path}`, `GET ${sitting(1).path}`])
  })

  it("counts a Rust ask home holds on Rust Rounds' readout, never as an ask for the next scene (C2563)", async () => {
    const storage = inMemoryStorage()
    const at = home()
    rememberSent(storage, readSent(storage, "p1"), {
      prompts: { "drama-20261111T070000000Z": "a1b2" },
    })
    await sendRustKept(at.send, [ASK], storage, "p1")
    const sent = readSent(storage, "p1")
    expect(keptCounts([ASK], sent).held.prompts).toBe(1)
    expect(heldCounts(sent).prompts).toBe(1)
    expect(Object.keys(sent.prompts).sort()).toEqual([
      "drama-20261111T070000000Z",
      "rust-20261111T080000000Z",
    ])
  })

  it("offers a refused item again with the next run, and counts nothing home's it didn't read back", async () => {
    const storage = inMemoryStorage()
    const at = home()
    at.answer = (method, path): HomeAnswer | null =>
      method === "PUT" && path === WEEK.path
        ? { status: 422, body: "{}" }
        : method === "GET" && path !== RECORD.slice(4)
          ? { status: 200, body: "{}" }
          : null
    expect(
      await sendRustKept(at.send, [WEEK, sitting(1)], storage, "p1")
    ).toEqual({ kind: "failed", why: "refused" })
    expect(keptCounts([WEEK, sitting(1)], readSent(storage, "p1"))).toEqual({
      held: { prompts: 0, rustWeeks: 0, rustPastes: 0, roundLog: 0 },
      waiting: { prompts: 0, rustWeeks: 1, rustPastes: 0, roundLog: 1 },
    })

    at.answer = null
    at.calls.length = 0
    await sendRustKept(at.send, [WEEK, sitting(1)], storage, "p1")
    expect(at.calls.slice(0, 2)).toEqual([RECORD, `PUT ${WEEK.path}`])
    expect(keptCounts([WEEK], readSent(storage, "p1")).held.rustWeeks).toBe(1)
  })

  it("stops at a sitting's read-back home no longer answers for this phone", async () => {
    const at = home()
    const other: KeptItem = {
      ...sitting(1),
      id: "sitting-2",
      path: "/rust-round-log/sessions/sitting-2",
    }
    at.answer = (method): HomeAnswer | null =>
      method === "GET" ? { status: 401, body: "{}" } : null
    expect(
      await sendRustKept(at.send, [sitting(1), other], inMemoryStorage(), "p1")
    ).toEqual({ kind: "forgotten" })
    expect(at.calls).toEqual([
      `PUT ${sitting(1).path}`,
      `GET ${sitting(1).path}`,
    ])
  })

  it("says when home no longer knows the phone", async () => {
    const at = home()
    at.answer = (): HomeAnswer => ({ status: 401, body: "{}" })
    expect(
      await sendRustKept(at.send, [WEEK], inMemoryStorage(), "p1")
    ).toEqual({ kind: "forgotten" })
  })
})
