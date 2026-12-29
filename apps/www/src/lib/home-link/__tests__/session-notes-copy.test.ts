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
import { inMemoryStorage } from "@some-ui/core-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { fillStorage } from "@/lib/held-list/__tests__/storage-quota"
import type { HomeCopy } from "@/lib/home-link/home-copy"
import type { Pairing } from "@/lib/home-link/model"
import { readSent, rememberSent } from "@/lib/home-link/sent"
import {
  answersHeldAtHome,
  overNotesCopy,
  stopKey,
} from "@/lib/home-link/session-notes"
import {
  answersIn,
  sessionNotesCopy,
  stopsIn,
} from "@/lib/home-link/session-notes-copy"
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

import type { Row } from "./session-notes-home"
import { homeOf, runNotes } from "./session-notes-home"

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
  overNotesCopy(copy)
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

/** One run of this phone's part of the drain; what went, by its key. */
const run = (
  isReached = true,
  sessions: ReadonlyArray<SessionRecord> = []
): Promise<Array<string>> =>
  runNotes({
    home,
    pairing: "p1",
    sessions,
    reached: isReached ? "all" : "none",
  })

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

  it("never hides this phone's own the session ended at, though it was played again there and stopped later", async () => {
    seedStop(stopped("s1", 0, { reason: "move" }))
    for (const outcome of ["resumed", "done"] as const) {
      const over = { outcome, elapsedMs: 300_000, reason: "call" } as const
      sendStop(stopped("s1", 9, over))
      await copy.refresh()
      expect(cut("s1")?.reason, outcome).toBe("move")
    }
    // Nor theirs, stopped again there since.
    sendStop(stopped("s2", 0, { reason: "focus" }))
    sendStop(stopped("s2", 9, { outcome: "resumed", elapsedMs: 300_000 }))
    await copy.refresh()
    expect(cut("s2")?.reason).toBe("focus")
  })

  it("never hides an earlier one of this phone's own the session ended at, read back or not", async () => {
    const first = stopped("s1", 0, { reason: "move" })
    sendStop({ ...first, reason: null })
    seedStop(first)
    // A replay's, by a build before C2823.
    seedStop(stopped("s1", 9, { elapsedMs: 300_000 }))
    expect(cut("s1")?.reason).toBe("move")
    await copy.refresh()
    expect(cut("s1")?.reason).toBe("move")
  })

  it("is the last of all, if it ended the session, where the session doesn't say where it ended", async () => {
    const reason = (id: string): string | null =>
      cutShortStop({ id })?.reason ?? null
    seedStop(stopped("s1", 0, { reason: "move" }))
    sendStop(stopped("s1", 9, { outcome: "resumed", reason: "call" }))
    sendStop(stopped("s2", 0, { reason: "focus" }))
    sendStop(stopped("s2", 9, { reason: "call" }))
    seedStop(stopped("s3", 9, { reason: "move" }))
    sendStop(stopped("s3", 0, { reason: "call" }))
    // The same one, read back.
    seedStop(stopped("s4", 0, { reason: "move" }))
    sendStop(stopped("s4", 0, { reason: null }))
    await copy.refresh()
    expect(["s1", "s2", "s3", "s4"].map(reason)).toEqual([
      null,
      "call",
      "move",
      "move",
    ])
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

  it("changed here go once each, and go named anew only while they stand at home", async () => {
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
    expect(await run()).toEqual([])
    expect(shown("s1")).toEqual({ worthwhile: "somewhat" })
    // Answered over here, it is to go anyway.
    answer("difficulty", "right", 4)
    name("h1")
    expect(named()).toContain("h1")
    expect(await run()).toEqual(["answers/s1"])
    name("h2")
    expect(named()).toContain("h2")
  })

  it("let go here, never go over what the other phone gave since, read or not", async () => {
    for (const isRead of [true, false]) {
      const session = `s${String(isRead)}`
      answer("worthwhile", "yes", 1, session)
      await run()
      const own = reflections
        .getSnapshot()
        .kept.filter((r) => r.sessionId === session)
      expect(reflections.letGo(own.map(({ id }) => id))).toBe(true)
      sendAnswers(session, 2, { worthwhile: "no" }, { id: "theirs" })
      if (isRead) await copy.refresh()
      expect(await run()).toEqual([])
      expect(shown(session)).toEqual({ worthwhile: "no" })
    }
  })

  it("leaving, never go over a change this phone hasn't read, home away before or not", async () => {
    for (const isAway of [true, false]) {
      const session = `s${String(isAway)}`
      answer("worthwhile", "yes", 0, session)
      for (let n = 1; n <= REFLECTION_LIMIT; n += 1)
        answer("worthwhile", "yes", n, `${session}-${String(n)}`)
      await run(true, [sessionRecord({ id: session })])
      if (isAway) await run(false)
      sendAnswers(session, 2, { worthwhile: "no" }, { id: "theirs" })
      expect(await run()).not.toContain(`answers/${session}`)
      expect(shown(session)).toEqual({ worthwhile: "no" })
    }
  })

  it("go again where a home put back lost them, and leave once it has them", async () => {
    answer("worthwhile", "yes", 1)
    await run()
    const [own] = reflections.getSnapshot().kept
    reflections.letGo([own.id])
    home.backTo(0)
    expect(await run()).toEqual(["answers/s1"])
    expect(reflections.answerSets().owed).toEqual([])
  })

  it("go again over what stood before them, where a home put back has that", async () => {
    sendAnswers("s1", 1, { worthwhile: "no" }, { id: "theirs" })
    await copy.refresh()
    const before = home.rows().at(-1)?.seq ?? 0
    answer("difficulty", "right", 2)
    for (let n = 1; n <= REFLECTION_LIMIT; n += 1)
      answer("worthwhile", "yes", n + 2, `other-${String(n)}`)
    await run(true, [sessionRecord({ id: "s1" })])
    home.backTo(before)
    const both = { worthwhile: "no", difficulty: "right" }
    expect(await run()).toContain("answers/s1")
    expect(
      home.rows().find((r) => r.key === "s1" && r.revision === 2)?.body
    ).toMatchObject({ answers: both })
    expect(shown("s1")).toEqual(both)
  })

  it("stay where the other phone has answered since a home was put back", async () => {
    sendAnswers("s1", 1, { worthwhile: "no" }, { id: "theirs" })
    const before = home.rows().at(-1)?.seq ?? 0
    await copy.refresh()
    answer("difficulty", "right", 2)
    await run()
    answer("difficulty", "too-hard", 3)
    await run()
    const own = reflections.getSnapshot().kept.map(({ id }) => id)
    home.backTo(before)
    sendAnswers("s1", 4, { worthwhile: "somewhat" }, { id: "theirs" })
    expect(reflections.letGo(own)).toBe(true)
    expect(await run()).toEqual([])
    await copy.refresh()
    expect(shown("s1")).toEqual({ worthwhile: "somewhat" })
  })

  it("named while they are on their way stay until home hears the name", async () => {
    answer("worthwhile", "yes", 1)
    const [own] = reflections.getSnapshot().kept
    reflections.letGo([own.id])
    const { put } = home
    home.put = (...given): Row => {
      reflections.nameAnswers(() => ({ homeSessionIds: ["h1"] }))
      return put(...given)
    }
    await run()
    expect(reflections.answerSets().owed).toHaveLength(1)
    home.put = put
    expect(await run()).toEqual(["answers/s1"])
    expect(reflections.answerSets().owed).toEqual([])
    expect(home.rows().at(-1)?.body).toHaveProperty("homeSessionIds", ["h1"])
  })

  it("show as one session's where this phone's own copy of it goes by another id", async () => {
    answer("worthwhile", "yes", 1, "ours")
    reflections.nameAnswers(() => ({ homeSessionIds: ["theirs"] }))
    await run()
    const both = { worthwhile: "yes", difficulty: "right" } as const
    sendAnswers("theirs", 2, both)
    await copy.refresh()
    expect(shown("ours")).toEqual(both)
    expect(shown("theirs")).toEqual(both)
  })

  it("this phone's own show by the session's other id too, and a tap there keeps them", async () => {
    answer("worthwhile", "yes", 1, "ours")
    reflections.nameAnswers(() => ({ homeSessionIds: ["theirs"] }))
    await run()
    expect(shown("ours")).toEqual({ worthwhile: "yes" })
    expect(shown("theirs")).toEqual({ worthwhile: "yes" })
    answer("difficulty", "right", 2, "theirs")
    const both = { worthwhile: "yes", difficulty: "right" }
    expect(shown("theirs")).toEqual(both)
    await run()
    await copy.refresh()
    expect(shown("theirs")).toEqual(both)
    expect(shown("ours")).toEqual(both)
  })

  it("changed here and not sent yet, are one set by either id: tapped, taken back or let go through each", async () => {
    for (const [n, through] of ["ours", "theirs"].entries()) {
      const [ours, theirs] = [`ours-${String(n)}`, `theirs-${String(n)}`]
      const by = through === "ours" ? ours : theirs
      const rows = (): number =>
        reflections.answerSets().given.filter((set) => set.sessionId === ours)
          .length
      const both = (answers: Answers | undefined, at: string): void => {
        expect(shown(ours), `${through}, ${at}`).toEqual(answers)
        expect(shown(theirs), `${through}, ${at}`).toEqual(answers)
      }
      // As each run names a set given since (`nameSessionNotes`).
      const name = (): void =>
        reflections.nameAnswers((id) =>
          id === ours ? { homeSessionIds: [theirs] } : {}
        )
      answer("worthwhile", "yes", 1, ours)
      name()
      both({ worthwhile: "yes" }, "never sent")
      await run()
      answer("difficulty", "right", 2, ours)
      answer("enthusiasm", "keen", 3, by)
      const all = {
        worthwhile: "yes",
        difficulty: "right",
        enthusiasm: "keen",
      } as const
      both(all, "tapped")
      expect(rows()).toBe(1)
      answer("difficulty", null, 4, by)
      both({ worthwhile: "yes", enthusiasm: "keen" }, "taken back")

      const [set] = reflections
        .getSnapshot()
        .read.filter((r) => r.sessionId === by)
      expect(reflections.letGo([set.id])).toBe(true)
      both(undefined, "let go")
      expect(await run()).toEqual([`answers/${ours}`])
      both(undefined, "let go and sent")
      await copy.refresh()
      both(undefined, "let go and read")
      answer("worthwhile", "no", 5, ours)
      name()
      both({ worthwhile: "no" }, "answered again")
      answer("worthwhile", null, 6, by)
      both(undefined, "all taken back")
      await run()
      await copy.refresh()
      both(undefined, "all taken back and read")
    }
  })

  it("given again after a taking back, are still one set by either id, home having heard it or not", async () => {
    const vias = ["ours", "theirs"] as const
    let n = 0
    for (const back of vias)
      for (const again of vias)
        for (const last of vias)
          for (const isHeard of [true, false]) {
            n += 1
            const ids = {
              ours: `ours-${String(n)}`,
              theirs: `theirs-${String(n)}`,
            }
            const at = [back, again, last, String(isHeard)].join(", ")
            const both = (answers: Answers | undefined): void => {
              expect(shown(ids.ours), at).toEqual(answers)
              expect(shown(ids.theirs), at).toEqual(answers)
            }
            answer("worthwhile", "yes", 1, ids.ours)
            // Named once: its session leaves after, and none names it again.
            reflections.nameAnswers((id) =>
              id === ids.ours ? { homeSessionIds: [ids.theirs] } : {}
            )
            await run()
            answer("worthwhile", null, 2, ids[back])
            if (isHeard) await run()
            both(undefined)
            answer("worthwhile", "no", 3, ids[again])
            both({ worthwhile: "no" })
            await run()
            await copy.refresh()
            both({ worthwhile: "no" })
            answer("worthwhile", null, 4, ids[last])
            both(undefined)
            await run()
            await copy.refresh()
            both(undefined)
          }
  })

  it("taken back by either id, are gone by both, though the other phone answered under one unread", async () => {
    for (const through of ["ours", "theirs"]) {
      const [ours, theirs] = [`${through}-ours`, `${through}-theirs`]
      answer("worthwhile", "yes", 0, ours)
      reflections.nameAnswers((id) =>
        id === ours ? { homeSessionIds: [theirs] } : {}
      )
      // Past the newest, its session gone, it leaves once home has it.
      for (let n = 1; n <= REFLECTION_LIMIT; n += 1)
        answer("worthwhile", "yes", n, `${through}-${String(n)}`)
      await run()
      expect(going(ours)).toEqual([])
      sendAnswers(theirs, 2, { worthwhile: "no" }, { id: `b-${through}` })
      await copy.refresh()
      expect(shown(ours), through).toEqual({ worthwhile: "no" })
      answer("worthwhile", null, 3, through === "ours" ? ours : theirs)
      await run()
      await copy.refresh()
      expect(shown(ours), through).toBeUndefined()
      expect(shown(theirs), through).toBeUndefined()
    }
  })

  it("taken back on a full phone, are noted for home or stay, however much room there is", async () => {
    for (let spare = 0; spare <= 400; spare += 20) {
      localStorage.clear()
      home = homeOf()
      storage = inMemoryStorage()
      start()
      // This phone's own names nothing; the other's names the session.
      answer("worthwhile", "yes", 1)
      sendAnswers(
        "s1",
        0,
        { worthwhile: "no" },
        {
          id: "theirs",
          sessionCreatedAt: minute(0),
          homeSessionIds: ["a-long-id-home-has-for-this-session"],
        }
      )
      await copy.refresh()
      fillStorage(spare)
      const said = reflections.answer(
        "s1",
        "worthwhile",
        null,
        null,
        new Date(minute(2))
      )
      vi.restoreAllMocks()
      const { given, owed } = reflections.answerSets()
      const at = `${String(spare)}: ${said}`
      expect(given.length + owed.length, at).toBe(1)
      expect(owed.length, at).toBe(said === "kept" ? 1 : 0)
    }
  })

  it("of the other phone alone, are never this phone's own for a taking back that didn't fit", async () => {
    let refused = 0
    for (let spare = 0; spare <= 700; spare += 10) {
      localStorage.clear()
      home = homeOf()
      storage = inMemoryStorage()
      start()
      // It names nothing; another note says home's other id for the session.
      sendAnswers(
        "other",
        0,
        { worthwhile: "yes" },
        {
          id: "o",
          sessionCreatedAt: minute(0),
          homeSessionIds: ["s1", "a-long-id-home-has-for-this-session"],
        }
      )
      sendAnswers("s1", 1, { worthwhile: "no" }, { id: "theirs" })
      await copy.refresh()
      fillStorage(spare)
      const said = reflections.answer(
        "s1",
        "worthwhile",
        null,
        null,
        new Date(minute(2))
      )
      vi.restoreAllMocks()
      if (said === "failed") refused += 1
      expect(reflections.answerSets().given, String(spare)).toEqual([])
    }
    expect(refused).toBeGreaterThan(0)
  })

  it("show a change home dated no later than the one before", async () => {
    sendAnswers("s1", 1, { worthwhile: "yes" })
    await copy.refresh()
    const was = home.rows().at(-1)?.writtenAt ?? ""
    sendAnswers("s1", 2, { worthwhile: "no" }).writtenAt = was
    await copy.refresh()
    expect(shown("s1")).toEqual({ worthwhile: "no" })
  })

  it("held by what an earlier build remembered of them don't go again", async () => {
    answer("worthwhile", "yes", 1)
    await run()
    const sent = readSent(localStorage, "p1")
    const [, whole = ""] = (sent.sessionNotes["answers/s1"] ?? "").split(" ")
    rememberSent(localStorage, sent, { sessionNotes: { "answers/s1": whole } })
    sendAnswers("s1", 2, { worthwhile: "no" }, { id: "theirs" })
    expect(await run()).toEqual([])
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
    // Home says it has the other: nothing is written over.
    expect(await run()).toEqual([])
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
