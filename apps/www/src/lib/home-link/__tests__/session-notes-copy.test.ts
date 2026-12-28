/**
 * @vitest-environment jsdom
 *
 * NRB1 (#4281): what one phone noted around a study session, read on the
 * other. Home answers as `file_host` does (paulgsc/server
 * `session_note_repo::after`): a kind's notes in the order written, each at
 * its newest, a few a page. This phone is the app's own stores with the copy
 * handed in; the other's notes go straight to home, as its drain sends them.
 */
import { sessionRecord } from "@/test-support/session-record"
import { seedStop, stopRecord } from "@/test-support/session-stop"
import type { HomeCall } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import { beforeEach, describe, expect, it } from "vitest"

import type { HomeCopy } from "@/lib/home-link/home-copy"
import { emptyLogReport } from "@/lib/home-link/leetype-log"
import type { Pairing } from "@/lib/home-link/model"
import { readSent, rememberSent } from "@/lib/home-link/sent"
import {
  answersHeldAtHome,
  letGoHeldSessionNotes,
  onNotesAcked,
  sendSessionNotes,
  sessionNotesGoing,
  stopKey,
} from "@/lib/home-link/session-notes"
import type { ReadKind } from "@/lib/home-link/session-notes-copy"
import {
  answersIn,
  sessionNotesCopy,
  stopsIn,
} from "@/lib/home-link/session-notes-copy"
import type { Asked } from "@/lib/home-link/while-busy"
import type { Answers } from "@/lib/session-reflection"
import {
  answersOf,
  REFLECTION_LIMIT,
  reflections,
} from "@/lib/session-reflection"
import type { Stop } from "@/lib/session-stop"
import {
  allStops,
  cutShortStop,
  letGoNotes,
  NOTES_KEPT,
  stopsFromHome,
} from "@/lib/session-stop"
import type { SessionRecord } from "@/lib/tenant/types"

type Row = {
  seq: number
  kind: ReadKind
  key: string
  revision: number
  body: object
  writtenAt: string
}

const PAGE = 3

/** Home: its rows, and what it is asked. `backTo` puts it back from an older copy. */
function homeOf(): {
  put: (kind: ReadKind, key: string, body: object) => Row
  ask: (kind: ReadKind, after: number) => Promise<Asked>
  backTo: (seq: number) => void
  asked: Array<string>
  says: { now: "all" | "nothing" | "older" }
  rows: () => ReadonlyArray<Row>
} {
  let rows: Array<Row> = []
  let clock = 0
  const asked: Array<string> = []
  const says: { now: "all" | "nothing" | "older" } = { now: "all" }
  return {
    asked,
    says,
    rows: () => rows,
    backTo: (seq): void => {
      rows = rows.filter((row) => row.seq <= seq)
    },
    put: (kind, key, body): Row => {
      const was = rows.filter((row) => row.kind === kind && row.key === key)
      const last = was.at(-1)
      if (
        last !== undefined &&
        JSON.stringify(last.body) === JSON.stringify(body)
      )
        return last
      clock += 1
      const row = {
        seq: (rows.at(-1)?.seq ?? 0) + 1,
        kind,
        key,
        revision: was.length + 1,
        body,
        writtenAt: new Date(
          Date.UTC(2026, 11, 20) + clock * 1000
        ).toISOString(),
      }
      rows.push(row)
      return row
    },
    ask: (kind, after): Promise<Asked> => {
      asked.push(`${kind} ${String(after)}`)
      if (says.now === "nothing")
        return Promise.resolve({ kind: "unreachable" })
      if (says.now === "older")
        return Promise.resolve({
          kind: "answered",
          answer: { status: 404, body: "" },
        })
      const latest = rows.filter(
        (row) =>
          row.kind === kind &&
          row.seq > after &&
          !rows.some(
            (r) =>
              r.kind === kind && r.key === row.key && r.revision > row.revision
          )
      )
      const page = latest.slice(0, PAGE)
      return Promise.resolve({
        kind: "answered",
        answer: {
          status: 200,
          body: JSON.stringify({
            entries: page.map(({ key, revision, body, writtenAt }) => ({
              key,
              revision,
              body,
              writtenAt,
            })),
            next: page.at(-1)?.seq ?? after,
            more: latest.length > PAGE,
          }),
        },
      })
    },
  }
}

const paired: { now: Pairing } = { now: { kind: "paired", id: "p1" } }
let home: ReturnType<typeof homeOf>
let storage: ReturnType<typeof inMemoryStorage>
let copy: HomeCopy

/** The app starts, over what its storage kept. */
function start(): void {
  copy = sessionNotesCopy({
    key: "copy",
    storage: () => storage,
    inFront: () => true,
    pairing: () => paired.now,
    watchPairing: () => (): void => undefined,
    ask: home.ask,
  })
  const watch = (): (() => void) => () => undefined
  stopsFromHome.hand({
    held: stopsIn(copy.held),
    subscribe: copy.subscribe,
    watch,
  })
  onNotesAcked(copy.adopt)
  reflections.fromHome({
    held: () => [],
    answers: answersIn(copy.held),
    heldAnswers: () => answersHeldAtHome(paired.now),
    subscribe: copy.subscribe,
    watch,
    sweep: () => true,
    mayHoldAnswers: () => true,
  })
}

let close = (): void => undefined
beforeEach(() => {
  close()
  localStorage.clear()
  paired.now = { kind: "paired", id: "p1" }
  home = homeOf()
  storage = inMemoryStorage()
  start()
  // A screen that shows reflections is open.
  close = reflections.subscribe(() => undefined)
})

const minute = (n: number): string =>
  new Date(Date.UTC(2026, 11, 20, 9, n)).toISOString()

/** The other phone's stop of `sessionId`, `n` minutes past nine. */
const stopped = (
  sessionId: string,
  n: number,
  over: Partial<Stop> = {}
): Stop =>
  stopRecord(0, {
    sessionId,
    stoppedAt: minute(n),
    elapsedMs: 60_000,
    plannedMs: 600_000,
    outcome: "done",
    settledAt: minute(n + 1),
    ...over,
  })
const sendStop = (stop: Stop): Row => home.put("stop", stopKey(stop), stop)
const cut = (id: string): Stop | null =>
  cutShortStop({ id, finalElapsedMs: 60_000 })

const sendAnswers = (
  sessionId: string,
  n: number,
  answers: Answers,
  over: object = {}
): Row =>
  home.put("answers", sessionId, {
    id: `set-${sessionId}`,
    sessionId,
    createdAt: minute(n),
    atMs: null,
    answers,
    ...over,
  })
const shown = (sessionId: string): Answers | undefined =>
  answersOf(reflections.getSnapshot().read, sessionId)?.answers
/** What this phone would send of `sessionId`'s answers. */
const going = (sessionId: string): ReadonlyArray<unknown> => {
  const { given, owed } = reflections.answerSets()
  return [
    ...given.map(({ body, ...set }) => ({
      ...set,
      answers: body.kind === "answers" ? body.answers : null,
    })),
    ...owed,
  ].filter((set) => set.sessionId === sessionId)
}
const answer = (
  key: keyof Answers,
  value: string | null,
  n: number,
  sessionId = "s1"
): void => {
  expect(
    reflections.answer(sessionId, key, value, null, new Date(minute(n)))
  ).toBe("kept")
}

const PUT = /^\/session-notes\/(stop|answers)\/(.+)$/

/** One run of this phone's part of the drain, as `drainHome` runs it; what went, by its key. */
async function run(
  isReached = true,
  sessions: ReadonlyArray<SessionRecord> = []
): Promise<Array<string>> {
  const { going: notes, onPhone } = sessionNotesGoing(
    "p1",
    localStorage,
    sessions
  )
  const put: Array<string> = []
  const send: HomeCall = (_, path, sent) => {
    const [, kind, key] = PUT.exec(path) ?? []
    if (!isReached || (kind !== "stop" && kind !== "answers"))
      return Promise.resolve({ status: 503, body: "" })
    put.push(`${kind}/${key}`)
    const note: object = JSON.parse(String(sent))
    const { seq: _seq, kind: _kind, ...entry } = home.put(kind, key, note)
    return Promise.resolve({ status: 200, body: JSON.stringify({ entry }) })
  }
  const said: Record<string, string> = {}
  await sendSessionNotes(notes, send, emptyLogReport(), (key, word) => {
    said[key] = word
  })
  rememberSent(
    localStorage,
    readSent(localStorage, "p1"),
    { sessionNotes: said },
    { sessionNotes: onPhone }
  )
  letGoHeldSessionNotes(said, sessions)
  return put
}

describe("a stop on the other phone", () => {
  it("shows at the next read, with its reason once that is picked, and is never among this phone's own", async () => {
    sendStop(stopped("s1", 0))
    expect(cut("s1")).toBeNull()
    await copy.refresh()
    expect(cut("s1")?.reason).toBeNull()
    sendStop(stopped("s1", 0, { reason: "call", reasonFrom: "home" }))
    await copy.refresh()
    expect(cut("s1")?.reason).toBe("call")
    expect(allStops()).toEqual([])
  })

  it("is found by home's id for the session too, and says nothing of another", async () => {
    sendStop(stopped("theirs", 0, { homeSessionIds: ["ours"] }))
    await copy.refresh()
    expect(cut("ours")).not.toBeNull()
    expect(cut("other")).toBeNull()
  })

  it("shows where that phone was stopped later, and this phone's own where it was", async () => {
    seedStop(stopped("s1", 0, { reason: "move", outcome: "resumed" }))
    sendStop(stopped("s1", 5, { reason: "call" }))
    seedStop(stopped("s2", 5, { reason: "move" }))
    sendStop(stopped("s2", 0, { reason: "call" }))
    await copy.refresh()
    expect(cut("s1")?.reason).toBe("call")
    expect(cut("s2")?.reason).toBe("move")
  })

  it("shows still once this phone's own of it has left for home (SS3)", async () => {
    const mine = stopped("s0", 0, { reason: "move" })
    seedStop(mine)
    sendStop(mine)
    await copy.refresh()
    for (let n = 1; n <= NOTES_KEPT; n += 1)
      seedStop(stopped(`s${String(n)}`, n))
    letGoNotes({ stop: () => true, paths: () => false }, () => false)
    expect(allStops().map((stop) => stop.sessionId)).not.toContain("s0")
    await copy.refresh()
    expect(cut("s0")?.reason).toBe("move")
  })

  it("is kept away from home and by a new start, and not under another pairing", async () => {
    sendStop(stopped("s1", 0))
    await copy.refresh()
    home.says.now = "nothing"
    start()
    await copy.refresh()
    expect(cut("s1")).not.toBeNull()
    paired.now = { kind: "paired", id: "p2" }
    expect(cut("s1")).toBeNull()
  })

  it("is nothing from a home that keeps none yet", async () => {
    home.says.now = "older"
    await copy.refresh()
    expect(cut("s1")).toBeNull()
  })
})

describe("how it is read", () => {
  const many = (from: number, to: number): void => {
    for (let n = from; n < to; n += 1) sendStop(stopped(`s${String(n)}`, n))
  }
  const missing = (to: number): Array<number> =>
    Array.from({ length: to }, (_, n) => n).filter(
      (n) => cut(`s${String(n)}`) === null
    )

  it("goes through every page, then asks only from the last it had", async () => {
    many(0, 8)
    await copy.refresh()
    expect(missing(8)).toEqual([])
    home.asked.length = 0
    many(8, 9)
    await copy.refresh()
    expect(missing(9)).toEqual([])
    expect(home.asked.filter((ask) => ask.startsWith("stop"))).toEqual([
      "stop 7",
    ])
  })

  it("starts over on a home put back from an older copy, whatever it was sent since", async () => {
    // How many it had, lost and was sent again, around a page's size.
    for (const had of [1, 3, 4, 7])
      for (const keeps of [0, 1, had - 1])
        for (const again of [1, had - keeps, had + 4]) {
          home = homeOf()
          storage = inMemoryStorage()
          start()
          many(0, had)
          await copy.refresh()
          home.backTo(keeps)
          many(20, 20 + again)
          await copy.refresh()
          const at = `had ${String(had)}, keeps ${String(keeps)}, again ${String(again)}`
          for (let n = 20; n < 20 + again; n += 1)
            expect(cut(`s${String(n)}`), at).not.toBeNull()
        }
  })

  it("starts over where home was sent the last it had again, after others", async () => {
    many(0, 6)
    await copy.refresh()
    home.backTo(1)
    many(20, 24)
    many(5, 6)
    await copy.refresh()
    for (const n of [20, 21, 22, 23])
      expect(cut(`s${String(n)}`)).not.toBeNull()
  })

  it("doesn't start over because the last it had was changed since", async () => {
    many(0, 4)
    await copy.refresh()
    home.asked.length = 0
    sendStop(stopped("s3", 3, { reason: "call" }))
    await copy.refresh()
    expect(cut("s3")?.reason).toBe("call")
    expect(home.asked.filter((ask) => ask.startsWith("stop"))).toHaveLength(1)
  })
})

describe("a session's answers", () => {
  it("show as home last had them, in each order, and nothing read is sent", async () => {
    sendAnswers("s1", 1, { difficulty: "right" })
    await copy.refresh()
    expect(shown("s1")).toEqual({ difficulty: "right" })
    expect(going("s1")).toEqual([])
    expect(reflections.getSnapshot().kept).toEqual([])

    sendAnswers("s1", 2, { difficulty: "too-hard" })
    await copy.refresh()
    expect(shown("s1")).toEqual({ difficulty: "too-hard" })

    // All taken back there.
    sendAnswers("s1", 3, {})
    await copy.refresh()
    expect(shown("s1")).toBeUndefined()
  })

  it("answered over here, go home with those that showed", async () => {
    sendAnswers("s1", 1, { difficulty: "right" }, { homeSessionIds: ["h1"] })
    await copy.refresh()
    answer("worthwhile", "yes", 2)
    const both = { difficulty: "right", worthwhile: "yes" }
    expect(shown("s1")).toEqual(both)
    expect(going("s1")).toEqual([
      expect.objectContaining({ answers: both, homeSessionIds: ["h1"] }),
    ])
    // An older one read again moves nothing.
    await copy.refresh()
    expect(shown("s1")).toEqual(both)
  })

  it("given here and changed there after, show theirs, and the next answer here is over theirs", async () => {
    answer("worthwhile", "yes", 1)
    await run()
    sendAnswers("s1", 2, { worthwhile: "no", enthusiasm: "keen" })
    await copy.refresh()
    expect(shown("s1")).toEqual({ worthwhile: "no", enthusiasm: "keen" })
    expect(
      reflections.getSnapshot().read.filter((r) => r.sessionId === "s1")
    ).toHaveLength(1)
    answer("difficulty", "right", 3)
    expect(shown("s1")).toEqual({
      worthwhile: "no",
      enthusiasm: "keen",
      difficulty: "right",
    })
  })

  it("all taken back here, are gone here and home hears it", async () => {
    sendAnswers("s1", 1, { difficulty: "right" })
    await copy.refresh()
    answer("difficulty", null, 2)
    expect(shown("s1")).toBeUndefined()
    expect(going("s1")).toEqual([
      expect.objectContaining({ createdAt: minute(2) }),
    ])
    // Given there again after.
    await run()
    sendAnswers("s1", 3, { difficulty: "too-easy" })
    await copy.refresh()
    expect(shown("s1")).toEqual({ difficulty: "too-easy" })
  })

  it("let go here, stay gone here though home gives them back, until given again", async () => {
    answer("difficulty", "right", 1)
    const [set] = reflections.getSnapshot().kept
    expect(reflections.letGo([set.id])).toBe(true)
    sendAnswers("s1", 1, { difficulty: "right" }, { id: set.id })
    // Home has heard, and this phone keeps no note of them.
    reflections.letGoAnswers(
      { given: () => true, owed: () => true },
      () => true
    )
    await copy.refresh()
    start()
    expect(shown("s1")).toBeUndefined()
    answer("difficulty", "too-hard", 5)
    expect(shown("s1")).toEqual({ difficulty: "too-hard" })
  })

  it("show under home's id for the session too", async () => {
    sendAnswers(
      "theirs",
      1,
      { difficulty: "right" },
      { homeSessionIds: ["ours"] }
    )
    await copy.refresh()
    expect(shown("ours")).toEqual({ difficulty: "right" })
    expect(shown("theirs")).toEqual({ difficulty: "right" })
  })

  it("given here and sent, then given there, are never sent over theirs, though the copy lets theirs go", async () => {
    answer("worthwhile", "yes", 1)
    expect(await run()).toEqual(["answers/s1"])
    sendAnswers("s1", 2, { worthwhile: "no" })
    await copy.refresh()
    expect(shown("s1")).toEqual({ worthwhile: "no" })
    expect(await run()).toEqual([])
    // Its room is wanted for something else.
    storage = inMemoryStorage()
    start()
    expect(await run()).toEqual([])
    await copy.refresh()
    expect(shown("s1")).toEqual({ worthwhile: "no" })
  })

  it("given on both, unsent here, show here until they go, and then stand on both, whichever clock was ahead", async () => {
    for (const [session, n] of [
      ["behind", 1],
      ["ahead", 9],
    ] as const) {
      answer("worthwhile", "yes", n, session)
      sendAnswers(session, 5, { worthwhile: "no" }, { id: "theirs" })
      await copy.refresh()
      expect(shown(session)).toEqual({ worthwhile: "yes" })
      expect(await run()).toEqual([`answers/${session}`])
      expect(shown(session)).toEqual({ worthwhile: "yes" })
      expect(await run()).toEqual([])
      await copy.refresh()
      expect(shown(session)).toEqual({ worthwhile: "yes" })
      // And theirs again, after.
      sendAnswers(session, 6, { worthwhile: "somewhat" }, { id: "theirs" })
      await copy.refresh()
      expect(shown(session)).toEqual({ worthwhile: "somewhat" })
      expect(await run()).toEqual([])
    }
  })

  it("taken back here stay gone once home hears it, before its next read, and a tap after starts afresh", async () => {
    sendAnswers("s1", 1, { difficulty: "right" })
    await copy.refresh()
    answer("difficulty", null, 2)
    expect(await run(false)).toEqual([])
    expect(shown("s1")).toBeUndefined()
    expect(await run()).toEqual(["answers/s1"])
    expect(reflections.answerSets().owed).toEqual([])
    expect(shown("s1")).toBeUndefined()
    answer("worthwhile", "yes", 3)
    expect(shown("s1")).toEqual({ worthwhile: "yes" })
    expect(going("s1")).toEqual([
      expect.objectContaining({ answers: { worthwhile: "yes" } }),
    ])
  })

  it("let go here, over an earlier set of the other phone's, stay gone once home hears it", async () => {
    sendAnswers("s1", 1, { difficulty: "right" }, { id: "theirs" })
    await copy.refresh()
    answer("worthwhile", "yes", 2)
    const own = reflections.getSnapshot().kept.map(({ id }) => id)
    expect(reflections.letGo(own)).toBe(true)
    expect(shown("s1")).toBeUndefined()
    expect(await run()).toEqual(["answers/s1"])
    expect(shown("s1")).toBeUndefined()
    await copy.refresh()
    expect(shown("s1")).toBeUndefined()
  })

  it("changed here go once each, and are named anew only while they stand at home", async () => {
    answer("worthwhile", "yes", 1)
    await run()
    answer("worthwhile", "no", 2)
    expect(await run()).toEqual(["answers/s1"])
    expect(await run()).toEqual([])
    const named = (): unknown =>
      reflections.answerSets().given.at(0)?.homeSessionIds
    const name = (id: string): void =>
      reflections.nameAnswers(() => ({ homeSessionIds: [id] }))
    sendAnswers("s1", 3, { worthwhile: "somewhat" }, { id: "theirs" })
    await copy.refresh()
    name("h1")
    expect(named()).toBeUndefined()
    // Answered over here, it is to go anyway.
    answer("difficulty", "right", 4)
    name("h1")
    expect(named()).toEqual(["h1"])
    expect(await run()).toEqual(["answers/s1"])
    name("h2")
    expect(named()).toContain("h2")
  })

  it("past the newest, leave where they stand at home, and stay where the other phone's do", async () => {
    for (let n = 0; n < REFLECTION_LIMIT + 2; n += 1)
      answer("worthwhile", "yes", n, `s${String(n)}`)
    sendAnswers("s0", 1, { worthwhile: "no" }, { id: "theirs" })
    const ids = (): Array<string> =>
      reflections.answerSets().given.map((set) => set.sessionId)
    // All go, their sessions here; once those left, the oldest two may.
    await run(
      true,
      ids().map((id) => sessionRecord({ id }))
    )
    sendAnswers("s0", 2, { worthwhile: "somewhat" }, { id: "theirs" })
    await copy.refresh()
    expect(await run()).toEqual(["answers/s1"])
    expect(ids()).toContain("s0")
    expect(ids()).not.toContain("s1")
    expect(shown("s1")).toEqual({ worthwhile: "yes" })
    expect(shown("s0")).toEqual({ worthwhile: "somewhat" })
  })

  it("let go as they show from home, leave with this phone's own beneath, and nothing older is told", async () => {
    for (const id of ["theirs", "same"]) {
      const session = `s-${id}`
      answer("worthwhile", "yes", 1, session)
      const own = reflections
        .getSnapshot()
        .kept.find((r) => r.sessionId === session)
      const theirs = id === "same" ? (own?.id ?? "") : "theirs"
      await run()
      sendAnswers(session, 2, { worthwhile: "no" }, { id: theirs })
      await copy.refresh()
      expect(reflections.letGo([theirs])).toBe(true)
      expect(shown(session), id).toBeUndefined()
      expect(going(session), id).toEqual([])
      expect(
        reflections.getSnapshot().kept.filter((r) => r.sessionId === session)
      ).toEqual([])
    }
  })

  it("let go here, show again once changed on the other phone after", async () => {
    answer("difficulty", "right", 1)
    const [set] = reflections.getSnapshot().kept
    reflections.letGo([set.id])
    answer("difficulty", "too-easy", 5)
    await run()
    sendAnswers("s1", 6, { difficulty: "too-hard" }, { id: set.id })
    await copy.refresh()
    expect(shown("s1")).toEqual({ difficulty: "too-hard" })
  })

  it("tapped over theirs, show the tap though that phone's clock is ahead", async () => {
    sendAnswers("s1", 5, { difficulty: "right" })
    await copy.refresh()
    answer("difficulty", "too-hard", 4)
    expect(shown("s1")).toEqual({ difficulty: "too-hard" })
    answer("difficulty", null, 4)
    expect(shown("s1")).toBeUndefined()
    // Taken back there, and given here by a clock behind.
    sendAnswers("s2", 5, {})
    await copy.refresh()
    answer("difficulty", "right", 4, "s2")
    expect(shown("s2")).toEqual({ difficulty: "right" })
  })
})
