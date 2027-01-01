import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"
import { inMemoryStorage, inSteps } from "@some-ui/core-utils"
import type { ForeignFailure } from "@some-ui/intent-kit"
import { addFailureSink } from "@some-ui/intent-kit"
import type { Digest, JobsRun } from "@some-ui/job-desk"
import { decisionsFileName } from "@some-ui/job-desk"
import { sampleBrief } from "@some-ui/job-desk/sample"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { Outgoing, OutgoingFile } from "@/lib/jobs/files"
import {
  decisionsFile,
  filesCounts,
  isFile,
  scoutsFile,
} from "@/lib/jobs/files"
import type { JobsRecordPort } from "@/lib/jobs/home"
import { eventKeys, exchangeJobs, JOBS_BRINGS } from "@/lib/jobs/home"
import type {
  HeldBrief,
  JobEvent,
  JobsState,
  PickRef,
  ShareKind,
} from "@/lib/jobs/model"
import { DIGESTS_PER_RUN, EMPTY, step } from "@/lib/jobs/model"
import type {
  NoticeAction,
  NoticeKind,
  NoticeOfKind,
  NoticeState,
} from "@/lib/jobs/notice"
import { NO_NOTICE, NOTICE_KINDS } from "@/lib/jobs/notice"
import { deliveredThrough, heldSent, homeOutbox } from "@/lib/jobs/sent"
import { byRecorded, decisionOf } from "@/lib/jobs/standing"
import { openStored, STORAGE_KEY, writeStored } from "@/lib/jobs/stored"

import { digest, OPENED_AT, run } from "./fixture"

const D = digest("2026-10-18")
const [SW, AD] = D.picks
const ref = (p = SW): PickRef => ({
  day: D.day,
  pickId: p.id,
  fingerprint: p.fingerprint,
})

const opened = step(EMPTY, { type: "opened", digest: D, at: OPENED_AT })
/** A phone with a log that has read home's whole copy since it began. */
const withLog = [
  { type: "taken" as const, ...ref() },
  { type: "taken" as const, ...ref(AD) },
  {
    type: "outcome" as const,
    fingerprint: SW.fingerprint,
    event: "reply" as const,
    on: "2026-10-20",
    note: "",
  },
].reduce<JobsState>(
  (state, event, i) =>
    step(state, {
      type: "record",
      event,
      stamp: { id: `e${i + 1}`, at: `2026-10-18T16:0${i}:00.000Z` },
    }),
  { ...opened, home: { ...opened.home, recordRead: true } }
)

/**
 * A keeping over a state it updates as `step` would. `outgoing` builds the
 * file a share would send; by default there is none.
 */
function keeping(
  initial: JobsState,
  outgoing: (state: JobsState, kind: ShareKind) => Outgoing = () => null
): JobsRecordPort & {
  current: JobsState
  fetches: Array<ReadonlyArray<Digest>>
} {
  const fetches: Array<ReadonlyArray<Digest>> = []
  let n = 0
  const stamp = (): { id: string; at: string } => ({
    id: `s${(n += 1)}`,
    at: "2026-10-20T20:00:00.000Z",
  })
  const k = {
    current: initial,
    fetches,
    outgoing: (kind: ShareKind): Outgoing => outgoing(k.current, kind),
    filed: (
      kind: ShareKind,
      file: { name: string; through: number }
    ): boolean => {
      const shared = stamp()
      const next = step(k.current, {
        type: "record-all",
        events: [
          {
            event: {
              type: "shared",
              kind,
              day: "2026-10-20",
              file: file.name,
              through: file.through,
              voice: [],
            },
            stamp: shared,
          },
          { event: { type: "arrived", shareId: shared.id }, stamp: stamp() },
        ],
      })
      const changed = next !== k.current
      k.current = next
      return changed
    },
    fileRefused: ({ kind, says }: OutgoingFile): void => {
      k.current = step(k.current, { type: "file-refused", kind, says })
    },
    takesUntouched: (): Promise<boolean> => Promise.resolve(false),
    takesMessages: (): Promise<boolean> => Promise.resolve(false),
    fileTaken: (name: string): void => {
      k.current = step(k.current, { type: "file-taken", name })
    },
    noticed: (action: NoticeAction): void => {
      k.current = step(k.current, action)
    },
    fetched: (
      digests: ReadonlyArray<Digest>,
      runs?: ReadonlyArray<JobsRun>
    ): void => {
      fetches.push(digests)
      k.current = step(k.current, {
        type: "fetched",
        digests,
        ...(runs === undefined ? {} : { runs }),
        at: OPENED_AT,
      })
    },
    recordWhole: (): void => undefined,
    briefsFetched: (
      files: ReadonlyArray<HeldBrief>,
      after: string | null,
      unread: ReadonlyArray<string>
    ): void => {
      k.current = step(k.current, {
        type: "briefs-fetched",
        files,
        after,
        unread,
        build: "b1",
      })
    },
    state: (): JobsState => k.current,
    answered: (
      held: ReadonlyArray<string>,
      refused: ReadonlyArray<{ id: string; why: string }>
    ): void => {
      k.current = step(k.current, { type: "home-answered", held, refused })
    },
    merged: (
      events: ReadonlyArray<JobEvent>,
      whole: boolean,
      lacks: number
    ): boolean => {
      const next = step(k.current, {
        type: "home-record",
        events,
        whole,
        lacks,
      })
      const changed = next !== k.current
      k.current = next
      return changed
    },
  }
  return k
}

type Call = { method: string; path: string; body?: string }

/** A home that answers each call from `answer`, and records it. */
function home(answer: (call: Call) => { status: number; body: unknown }): {
  send: HomeCall
  calls: Array<Call>
} {
  const calls: Array<Call> = []
  const send: HomeCall = (method, path, body) => {
    const call = {
      method,
      path,
      body: typeof body === "string" ? body : undefined,
    }
    calls.push(call)
    const { status, body: out } = answer(call)
    return Promise.resolve({ status, body: JSON.stringify(out) })
  }
  return { send, calls }
}

/**
 * A home holding `record`, and the `digests` and run records (`runs`, each
 * `{ name, run }`) it has taken from the mailbox.
 */
const holding =
  (
    record: ReadonlyArray<unknown> = [],
    digests: ReadonlyArray<unknown> = [],
    runs: ReadonlyArray<unknown> = []
  ) =>
  (call: Call): { status: number; body: unknown } => {
    if (call.path.startsWith("/jobs/digests")) {
      return { status: 200, body: { digests } }
    }
    if (call.path === "/jobs/runs") return { status: 200, body: { runs } }
    if (call.path.startsWith("/jobs/briefs")) {
      return { status: 200, body: { briefs: [] } }
    }
    if (call.method === "GET") return { status: 200, body: { events: record } }
    const event: unknown = JSON.parse(call.body ?? "{}")
    return { status: 200, body: { change: "added", event } }
  }

/**
 * As the app opens and as it comes back a while after: the lane's exchange,
 * then home's whole record read beside it (`JOBS_BRINGS`, #4572).
 */
const lookAtHome = (
  k: JobsRecordPort,
  send: HomeCall
): Promise<HomeExchanged> =>
  inSteps([
    (): Promise<HomeExchanged> => exchangeJobs(k, send),
    (): Promise<HomeExchanged> => JOBS_BRINGS[2](k, send),
  ])

describe("exchangeJobs", () => {
  it("passes over an event of a kind this phone doesn't know, never the whole record (JOBMAIL-ACT)", async () => {
    const k = keeping(withLog)
    const settled = {
      id: "step-mail-1",
      at: "2026-12-13T10:00:00Z",
      type: "step-settled",
      outcomeId: "mail-1",
      due: "2026-12-12",
      settled: "lapsed",
      source: "mail",
    }
    // One it knows, with a key a newer home adds (#4607).
    const goingOn = {
      id: "mail-2",
      at: "2026-12-13T10:00:00Z",
      type: "going-on",
      fingerprint: "a|b|c",
      on: "2026-12-13",
      source: "mail",
      later: true,
    }
    const newer = {
      id: "x-1",
      at: "2026-12-13T10:00:00Z",
      type: "newer",
      source: "mail",
    }
    expect(
      await lookAtHome(k, home(holding([newer, settled, goingOn])).send)
    ).toEqual({
      kind: "synced",
    })
    const ids = k.state().log.map((e) => e.id)
    expect(ids).toContain("step-mail-1")
    expect(ids).toContain("mail-2")
    expect(ids).not.toContain("x-1")
  })

  it("reads what ties an email to others, and what a newer home says in it, so nothing of the record is missing (#4720)", async () => {
    const k = keeping(withLog)
    const ties = {
      id: "ties-18c2f0",
      at: "2026-12-13T10:00:00Z",
      type: "mail-ties",
      on: "2026-12-13",
      role: null,
      cleaned: 2,
      sender: { site: "4f2a9c01d7be3386", isLikeName: true },
      ties: [{ is: "later", code: "0b7d52e19ac4f863" }],
      source: "mail",
    }
    await lookAtHome(k, home(holding([ties])).send)
    expect(k.state().log).toContainEqual(ties)
    expect(k.state().home.recordLacks).toBe(0)
  })

  it("says once that home holds events this build can't read, not every exchange", async () => {
    const failures: Array<ForeignFailure> = []
    const stop = addFailureSink((failure) => failures.push(failure))
    const k = keeping(withLog)
    const odd = { id: "odd-1", at: "2026-12-13T10:00:00Z", type: "odd" }
    await lookAtHome(k, home(holding([odd])).send)
    await lookAtHome(k, home(holding([odd])).send)
    const odder = { ...odd, id: "odd-2" }
    await lookAtHome(k, home(holding([odd, odder])).send)
    stop()
    expect(
      failures
        .map((f) => f.error.summary)
        .filter((m) => m.includes("couldn't be read on this phone"))
    ).toEqual([
      "1 of home's events couldn't be read on this phone.",
      "2 of home's events couldn't be read on this phone.",
    ])
  })

  it("says nothing of a kind it doesn't know that home says is quiet, and has the whole record (#4720)", async () => {
    const at = "2026-12-13T10:00:00Z"
    const odd = { id: "odd-1", at, type: "odd" }
    const read = async (
      events: ReadonlyArray<unknown>,
      quiet: ReadonlyArray<string>
    ): Promise<{ lacks: number; isRead: boolean; said: number }> => {
      const failures: Array<ForeignFailure> = []
      const stop = addFailureSink((failure) => failures.push(failure))
      const k = keeping(EMPTY)
      await lookAtHome(
        k,
        home((call) =>
          call.path === "/jobs"
            ? { status: 200, body: { events, unread: [], quiet } }
            : holding()(call)
        ).send
      )
      stop()
      const { recordLacks, recordRead } = k.state().home
      return {
        lacks: recordLacks,
        isRead: recordRead,
        said: failures.length,
      }
    }
    expect(await read([odd], ["odd"])).toEqual({
      lacks: 0,
      isRead: true,
      said: 0,
    })
    expect(await read([odd], [])).toMatchObject({ lacks: 1, isRead: false })
    // One that isn't quiet is missing, whatever comes beside it.
    const other = { id: "other-1", at, type: "other" }
    expect(await read([odd, other], ["odd"])).toMatchObject({
      lacks: 1,
      isRead: false,
    })
    // Only of a kind it doesn't know: one it does and can't read is missing.
    const broken = { id: "going-on-1", at, type: "going-on" }
    expect(await read([broken], ["going-on"])).toMatchObject({
      lacks: 1,
      isRead: false,
    })
  })

  it("passes over an event of a known kind this build can't read, and goes on (TP1)", async () => {
    // Another phone's newer build may record a value this one doesn't know:
    // its exchange goes on, and a build that reads it takes it in then.
    const k = keeping(withLog)
    const broken = {
      id: "step-mail-2",
      at: "2026-12-13T10:00:00Z",
      type: "step-settled",
      source: "mail",
    }
    const h = home(holding([broken]))
    expect(await lookAtHome(k, h.send)).toEqual({ kind: "synced" })
    expect(k.state().log.map((e) => e.id)).not.toContain("step-mail-2")
    expect(h.calls.map((c) => c.path)).toContain("/jobs")
  })

  it("asks home nothing with nothing to send, once it has read home's record; that record comes beside it (#4572)", async () => {
    const k = keeping({
      ...withLog,
      home: { ...withLog.home, held: ["e1", "e2", "e3"] },
    })
    const h = home(holding())
    expect(await exchangeJobs(k, h.send)).toEqual({ kind: "synced" })
    expect(h.calls).toEqual([])
    await JOBS_BRINGS[2](k, h.send)
    expect(h.calls.map((c) => c.path)).toEqual(["/jobs"])
    // Before that first read, the exchange's own reads it (JR1).
    const reset = home(holding(withLog.log))
    const bare = keeping(EMPTY)
    await JOBS_BRINGS[2](bare, reset.send)
    expect(reset.calls).toEqual([])
    await exchangeJobs(bare, reset.send)
    expect(reset.calls.map((c) => c.path)).toEqual(["/jobs"])
  })

  it("sends each event home doesn't hold, once, and reads back home's whole record for a phone with a log (TP1)", async () => {
    const k = keeping(withLog)
    const h = home(holding())
    expect(await lookAtHome(k, h.send)).toEqual({ kind: "synced" })
    expect(h.calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      "PUT /jobs/events/e1",
      "PUT /jobs/events/e2",
      "PUT /jobs/events/e3",
      "GET /jobs",
    ])
    expect(JSON.parse(h.calls[0]?.body ?? "")).toEqual(withLog.log[0])
    expect(k.current.home.held).toEqual(["e1", "e2", "e3"])
    expect(homeOutbox(k.current)).toEqual([])

    const again = home(holding())
    expect(await lookAtHome(k, again.send)).toEqual({ kind: "synced" })
    expect(again.calls.map((c) => c.method)).toEqual(["GET"])
    expect(k.current.log).toEqual(withLog.log)
  })

  it("keeps a refused event on the phone, says why, and doesn't send it again", async () => {
    const k = keeping(withLog)
    const h = home((call) => {
      if (call.path.endsWith("/e1")) return { status: 409, body: {} }
      if (call.path.endsWith("/e2")) {
        return {
          status: 422,
          body: { error: { details: { fingerprint: ["has three parts"] } } },
        }
      }
      return holding()(call)
    })
    expect(await exchangeJobs(k, h.send)).toEqual({ kind: "synced" })
    expect(k.current.home).toEqual({
      held: ["e3"],
      refused: [
        { id: "e1", why: "home holds a different event under this id" },
        { id: "e2", why: "fingerprint has three parts" },
      ],
      refusedFiles: [],
      refusedBy: null,
      lookedAt: null,
      runs: null,
      notice: NO_NOTICE,
      briefsAfter: null,
      briefsUnread: [],
      briefsUnreadBy: null,
      recordRead: true,
      recordLacks: 0,
      unvouched: [],
      received: [],
      takenFiles: [],
    })
    expect(homeOutbox(k.current)).toEqual([])
  })

  it("keeps a message I read on a board here till home takes one, and holds nothing else back for it (#4715)", async () => {
    const read: JobEvent = {
      id: "m1",
      at: "2026-10-19T09:00:00Z",
      type: "message-read",
      outcomeId: "e1",
      asks: "When could you start?",
    }
    let isTaken = false
    const k = {
      ...keeping({ ...withLog, log: [read, ...withLog.log] }),
      takesMessages: vi.fn(() => Promise.resolve(isTaken)),
    }
    const sent = (calls: ReadonlyArray<Call>): Array<string> =>
      calls.flatMap((c) =>
        c.method === "PUT" && c.path.startsWith("/jobs/events/")
          ? [c.path.slice("/jobs/events/".length)]
          : []
      )
    const old = home(holding())
    expect(await exchangeJobs(k, old.send)).toEqual({ kind: "synced" })
    expect(sent(old.calls)).toEqual(withLog.log.map((e) => e.id))
    expect(homeOutbox(k.state())).toEqual([read])
    isTaken = true
    const newer = home(holding())
    expect(await exchangeJobs(k, newer.send)).toEqual({ kind: "synced" })
    expect(sent(newer.calls)).toEqual(["m1"])
    expect(homeOutbox(k.state())).toEqual([])
    // With none to send, home isn't asked.
    k.takesMessages.mockClear()
    await exchangeJobs(k, home(holding()).send)
    expect(k.takesMessages).not.toHaveBeenCalled()
  })

  it("keeps what home confirmed when the exchange stops part way", async () => {
    const k = keeping(withLog)
    const send: HomeCall = (method, path, body) =>
      path.endsWith("/e2")
        ? Promise.reject(new Error("stopped"))
        : home(holding()).send(method, path, body)
    await expect(exchangeJobs(k, send)).rejects.toThrow("stopped")
    expect(k.current.home.held).toEqual(["e1"])
  })

  it("ITEM1: sends the events behind one home fails at, which alone still waits", async () => {
    const k = keeping(withLog)
    const answers = holding()
    const h = home((call) =>
      call.path === "/jobs/events/e1"
        ? { status: 500, body: {} }
        : answers(call)
    )
    expect(await exchangeJobs(k, h.send)).toEqual({
      kind: "failed",
      why: "an event: home answered 500",
    })
    expect(k.current.home.held).toEqual(["e2", "e3"])
  })

  it.each([
    ["answers 500 for", 500],
    ["never answers for", null],
  ])(
    "ITEM1: an answer never goes before the outcome it answers, which home %s once, so home never refuses it",
    async (_, status) => {
      // e3 is a reply the phone recorded.
      const k = keeping(
        step(withLog, {
          type: "record",
          event: {
            type: "answered",
            outcomeId: "e3",
            answer: "done",
          },
          stamp: { id: "a1", at: "2026-10-19T10:00:00.000Z" },
        })
      )
      expect(homeOutbox(k.current).map(({ id }) => id)).toContain("a1")
      const holds = new Set<string>()
      let trouble = true
      const answers = holding()
      const h = home((call) => {
        const id = /^\/jobs\/events\/(.+)$/.exec(call.path)?.[1]
        if (id === undefined) return answers(call)
        if (id === "e3" && trouble) {
          trouble = false
          if (status === null) throw new Error("no answer")
          return { status, body: {} }
        }
        // As home does: an answer to an outcome it lacks is refused.
        if (id === "a1" && !holds.has("e3")) return { status: 422, body: {} }
        holds.add(id)
        return answers(call)
      })
      const run = async (): Promise<unknown> =>
        exchangeJobs(k, h.send).catch(() => null)
      await run()
      expect(h.calls.map(({ path }) => path)).not.toContain("/jobs/events/a1")
      await run()
      expect(k.current.home.refused).toEqual([])
      expect([...holds].sort()).toEqual(["a1", "e1", "e2", "e3"])
    }
  )

  it("keeps what one moment recorded in order, and an arrival behind its share", () => {
    const at = "2026-10-19T09:00:00.000Z"
    const e1 = { type: "taken" as const, ...ref() }
    const later = { ...e1, id: "x2", at: "2026-10-20T09:00:00.000Z" }
    const arrived: JobEvent = {
      id: "x4",
      at: "2026-10-21T09:00:00.000Z",
      type: "arrived",
      shareId: "x1",
    }
    expect([
      ...eventKeys([
        { ...e1, id: "x0", at },
        { ...e1, id: "x1", at },
        later,
        arrived,
      ]),
    ]).toEqual([
      ["x0", "x0"],
      ["x1", "x0"],
      ["x2", "x2"],
      ["x4", "x0"],
    ])
  })

  it("keeps an answer behind both the outcome it answers and what the same moment recorded before it", () => {
    const at = "2026-10-20T09:00:00.000Z"
    const [, , outcome] = withLog.log
    if (outcome.type !== "outcome") throw new Error("the fixture changed shape")
    const taken = { type: "taken" as const, ...ref() }
    const answered: JobEvent = {
      id: "a1",
      at,
      type: "answered",
      outcomeId: outcome.id,
      answer: "done",
    }
    expect([
      ...eventKeys([
        outcome,
        { ...taken, id: "x1", at },
        { ...taken, id: "x2", at },
        answered,
      ]),
    ]).toEqual(["e3", "x1", "x2", "a1"].map((id) => [id, "e3"]))
  })

  it("ends on a 401, and on an answer it can't read", async () => {
    const forgot = home(() => ({ status: 401, body: {} }))
    expect(await exchangeJobs(keeping(withLog), forgot.send)).toEqual({
      kind: "forgotten",
    })
    const odd = home(() => ({ status: 500, body: {} }))
    expect(await exchangeJobs(keeping(withLog), odd.send)).toEqual({
      kind: "failed",
      why: "an event: home answered 500",
    })
  })

  it("gives an empty phone its record back, and never lays home's over a log", async () => {
    const restoredHere = keeping(EMPTY)
    const h = home(holding(withLog.log))
    expect(await lookAtHome(restoredHere, h.send)).toEqual({
      kind: "synced",
    })
    expect(restoredHere.current.log).toEqual(withLog.log)
    expect(restoredHere.current.home.held).toEqual(["e1", "e2", "e3"])

    const full = { ...keeping(EMPTY), merged: (): boolean => false }
    expect(await lookAtHome(full, home(holding(withLog.log)).send)).toEqual({
      kind: "failed",
      why: "this phone couldn't keep home's record",
    })

    // A phone that has read home's copy before never lays home's over its
    // log: what home holds that it lacks, another phone's, comes after (TP1).
    const own = keeping({
      ...opened,
      home: { ...opened.home, recordRead: true },
    })
    own.current = step(own.current, {
      type: "record",
      event: { type: "taken", ...ref() },
      stamp: { id: "mine", at: "2026-10-19T10:00:00.000Z" },
    })
    await lookAtHome(own, home(holding(withLog.log)).send)
    expect(own.current.log.map((e) => e.id)).toEqual(["mine", "e1", "e2", "e3"])
  })

  it("owes home's restored events and its own again after a reset phone's earlier share, never fewer (JR1)", async () => {
    const mine: JobEvent = {
      id: "mine",
      at: "2026-10-19T10:00:00.000Z",
      type: "taken",
      ...ref(AD),
    }
    const shared: JobEvent = {
      id: "s-local",
      at: "2026-10-19T10:05:00.000Z",
      type: "shared",
      kind: "decisions",
      day: "2026-10-19",
      file: "decisions-2026-10-19.json",
      through: 1,
      voice: [],
    }
    const arrived: JobEvent = {
      id: "a-local",
      at: "2026-10-19T10:06:00.000Z",
      type: "arrived",
      shareId: "s-local",
    }
    const reset = keeping({
      ...opened,
      log: [mine, shared, arrived],
      carried: { "s-local": 0 },
    })
    await exchangeJobs(reset, home(holding(withLog.log)).send)
    const { log } = reset.current
    const owed = log.slice(deliveredThrough(reset.current, "decisions"))
    // Restated, never skipped: home's events and this phone's own.
    for (const id of ["e1", "e2", "e3", "mine"])
      expect(owed.map((e) => e.id)).toContain(id)
  })

  it("falls back to home's own last share, and vouches for a share made after the read (JR1)", async () => {
    const hShare: JobEvent = {
      id: "h-share",
      at: "2026-10-18T17:00:00.000Z",
      type: "shared",
      kind: "decisions",
      day: "2026-10-18",
      file: "decisions-2026-10-18.json",
      through: 2,
      voice: [],
    }
    const hArrived: JobEvent = {
      id: "h-arrived",
      at: "2026-10-18T17:01:00.000Z",
      type: "arrived",
      shareId: "h-share",
    }
    const local = (id: string, through: number): ReadonlyArray<JobEvent> => [
      {
        id,
        at: "2026-10-19T10:05:00.000Z",
        type: "shared",
        kind: "decisions",
        day: "2026-10-19",
        file: `decisions-2026-10-19-${id}.json`,
        through,
        voice: [],
      },
      {
        id: `${id}-arrived`,
        at: "2026-10-19T10:06:00.000Z",
        type: "arrived",
        shareId: id,
      },
    ]
    const mine: JobEvent = {
      id: "mine",
      at: "2026-10-19T10:00:00.000Z",
      type: "taken",
      ...ref(AD),
    }
    const reset = keeping({ ...opened, log: [mine, ...local("s-before", 1)] })
    const homeLog = [
      ...withLog.log.slice(0, 2),
      hShare,
      hArrived,
      ...withLog.log.slice(2),
    ]
    await exchangeJobs(reset, home(holding(homeLog)).send)
    expect(reset.current.home.unvouched).toEqual(["s-before"])
    const owedIds = (): ReadonlyArray<string> =>
      reset.current.log
        .slice(deliveredThrough(reset.current, "decisions"))
        .map((e) => e.id)
    // Home's own share covered e1 and e2: the rest is owed, this phone's own too.
    expect(owedIds().slice(0, 3)).toEqual(["h-share", "h-arrived", "e3"])
    expect(owedIds()).toContain("mine")
    // A share made after the read vouches for what it covers.
    const n = reset.current.log.length
    reset.current = {
      ...reset.current,
      log: [...reset.current.log, ...local("s-after", n)],
    }
    expect(deliveredThrough(reset.current, "decisions")).toBe(n)
    // The note is kept.
    const storage = inMemoryStorage()
    expect(writeStored(storage, reset.current)).toBe(true)
    const kept = openStored(storage)
    expect(kept.kind === "kept" && kept.state.home.unvouched).toEqual([
      "s-before",
    ])
  })

  describe("JR1: a read that leaves something out", () => {
    const file: Outgoing = {
      kind: "decisions",
      name: "decisions-2026-10-20.json",
      says: "x",
      json: "{}",
      since: 0,
      through: 0,
      untouched: [],
    }
    /** Home holding `events`, and `unread`, the ids of those it couldn't read. */
    const leaving =
      (events: ReadonlyArray<unknown>, unread?: ReadonlyArray<string>) =>
      (call: Call): { status: number; body: unknown } =>
        call.method === "GET" && call.path === "/jobs"
          ? {
              status: 200,
              body: { events, ...(unread === undefined ? {} : { unread }) },
            }
          : holding()(call)
    const run = async (
      start: JobsState,
      events: ReadonlyArray<unknown>,
      unread?: ReadonlyArray<string>
    ): Promise<unknown> => {
      let whole = false
      const k = keeping(start, (_state, kind) =>
        kind === "decisions" ? file : null
      )
      k.recordWhole = (): void => {
        whole = true
      }
      const h = home(leaving(events, unread))
      await lookAtHome(k, h.send)
      return {
        files: h.calls.some((c) => c.path.startsWith("/jobs/files")),
        lacks: k.current.home.recordLacks,
        read: k.current.home.recordRead,
        whole,
      }
    }
    const [e1, e2, e3] = withLog.log
    const odd = { id: "odd", at: e1.at, type: "a-newer-kind" }
    const all = { files: true, lacks: 0, read: true, whole: true }
    const none = { files: false, read: false, whole: false }
    /** A reset record that recorded the last two again itself, held by home. */
    const again: JobsState = {
      ...withLog,
      log: [e2, e3],
      home: { ...withLog.home, recordRead: false, held: ["e2", "e3"] },
    }

    it.each([
      ["nothing, from a home that says so", EMPTY, [e1, e2, e3], [], all],
      ["nothing, from a home before it", EMPTY, [e1, e2, e3], undefined, all],
      [
        "what home couldn't read",
        EMPTY,
        [e1],
        ["e2", "e3"],
        { ...none, lacks: 2 },
      ],
      ["what this build can't", EMPTY, [e1, odd], [], { ...none, lacks: 1 }],
      ["both", EMPTY, [e1, odd], ["e2", "e3"], { ...none, lacks: 3 }],
      ["only what the record has", again, [e1], ["e2", "e3"], all],
      [
        "what this build can't, though the record has it",
        withLog,
        [e1, e2, { ...odd, id: "e3" }],
        [],
        { ...all, whole: false },
      ],
      [
        "one it lacks beside those it has",
        again,
        [e1],
        ["e2", "e3", "x"],
        { ...none, lacks: 1 },
      ],
      [
        // As from an older copy home was put back from: e2 and e3 are gone.
        "one it lacks, where home has lost some it has",
        again,
        [e1],
        ["x"],
        { ...none, lacks: 1 },
      ],
      [
        "some, once it had read it all",
        withLog,
        [e1, e2, e3, odd],
        ["x"],
        { files: true, lacks: 2, read: true, whole: false },
      ],
    ] as const)("leaving out %s", async (_, start, events, unread, ends) => {
      expect(await run(start, events, unread)).toEqual(ends)
    })

    it("still files nothing when the next read leaves the same one out", async () => {
      const k = keeping(EMPTY, (_state, kind) =>
        kind === "decisions" ? file : null
      )
      for (let i = 0; i < 2; i += 1) {
        const h = home(leaving([e1, e3], ["e2"]))
        await exchangeJobs(k, h.send)
        expect(h.calls.some((c) => c.path.startsWith("/jobs/files"))).toBe(
          false
        )
        expect(k.current.home).toMatchObject({
          recordRead: false,
          recordLacks: 1,
        })
      }
    })

    it("vouches for no share of home's while an event it counted is missing", async () => {
      const k = keeping(EMPTY)
      const share: ReadonlyArray<JobEvent> = [
        {
          id: "h-share",
          at: e3.at,
          type: "shared",
          kind: "decisions",
          day: "2026-10-18",
          file: "decisions-2026-10-18.json",
          through: 3,
          voice: [],
        },
        { id: "h-arrived", at: e3.at, type: "arrived", shareId: "h-share" },
      ]
      await exchangeJobs(k, home(leaving([e1, ...share], ["e2", "e3"])).send)
      expect(k.current.home.unvouched).toEqual(["h-share"])
      expect(deliveredThrough(k.current, "decisions")).toBe(0)
      // Even once home no longer names what it couldn't read.
      await exchangeJobs(k, home(leaving([e1, ...share], [])).send)
      expect(k.current.home.recordRead).toBe(true)
      expect(deliveredThrough(k.current, "decisions")).toBe(0)
    })

    it("counts an event of mine home holds and can't read as held, never refused", async () => {
      const mine: JobsState = {
        ...withLog,
        home: { ...withLog.home, held: ["e1"] },
      }
      const k = keeping(mine)
      /** Home holding e2 and e3 unread, and saying it has something under each id. */
      const unsure = (call: Call): { status: number; body: unknown } =>
        call.method === "PUT" && call.path.startsWith("/jobs/events/")
          ? { status: 409, body: {} }
          : leaving([e1], ["e2", "e3"])(call)
      await exchangeJobs(k, home(unsure).send)
      expect(k.current.home).toMatchObject({
        held: ["e1", "e2", "e3"],
        refused: [],
      })
      const again = home(unsure)
      await lookAtHome(k, again.send)
      expect(again.calls.filter((c) => c.method === "PUT")).toEqual([])

      // A refusal kept from an exchange whose read failed goes the same way,
      // and one home doesn't list stays.
      const refusal = { why: "home holds a different event under this id" }
      const kept = keeping({
        ...mine,
        home: {
          ...mine.home,
          refused: [
            { id: "e2", ...refusal },
            { id: "e3", ...refusal },
          ],
        },
      })
      await lookAtHome(kept, home(leaving([e1, e3], ["e2"])).send)
      expect(kept.current.home).toMatchObject({
        held: ["e1", "e2"],
        refused: [{ id: "e3" }],
      })
    })

    it("counts no file as waiting to go while none would", () => {
      const having = (recordLacks: number): number =>
        filesCounts(
          {
            ...withLog,
            home: {
              ...withLog.home,
              recordRead: false,
              recordLacks,
              held: ["e1", "e2", "e3"],
            },
          },
          [file].filter(isFile)
        ).waiting
      expect([having(1), having(0)]).toEqual([0, 1])
    })

    it("files once a later read leaves nothing out, with what came first kept", async () => {
      const k = keeping(EMPTY, (_state, kind) =>
        kind === "decisions" ? file : null
      )
      await exchangeJobs(k, home(leaving([e1, e3], ["e2"])).send)
      expect(k.current.log.map((e) => e.id)).toEqual(["e1", "e3"])
      const h = home(leaving([e1, e2, e3], []))
      await exchangeJobs(k, h.send)
      expect(h.calls.some((c) => c.path.startsWith("/jobs/files"))).toBe(true)
      expect(k.current.home).toMatchObject({ recordRead: true, recordLacks: 0 })
      expect(new Set(k.current.log.map((e) => e.id))).toEqual(
        new Set([
          ...["e1", "e2", "e3"],
          ...k.current.log.slice(3).map((e) => e.id),
        ])
      )
    })
  })

  it("keeps whether home's copy was read, and reads it once on a record kept before (JR1)", () => {
    const storage = inMemoryStorage()
    const read = {
      ...withLog,
      home: { ...withLog.home, recordRead: true, recordLacks: 2 },
    }
    expect(writeStored(storage, read)).toBe(true)
    const kept = openStored(storage)
    expect(kept.kind === "kept" && kept.state.home).toMatchObject({
      recordRead: true,
      recordLacks: 2,
    })
    // A record kept before JR1 has no such note: it reads home's copy once.
    const { recordRead: _read, recordLacks: _lacks, ...before } = read.home
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...JSON.parse(storage.getItem(STORAGE_KEY) ?? "{}"),
        home: before,
      })
    )
    const old = openStored(storage)
    expect(old.kind === "kept" && old.state.home).toMatchObject({
      recordRead: false,
      recordLacks: 0,
    })
  })

  it("gives a reset phone its decisions back even after it recorded one, before it files anything (#3830)", async () => {
    // A record set aside and begun again, then one event before the first
    // exchange: the log isn't empty, but it never read home's copy.
    const reset = keeping(opened)
    reset.current = step(reset.current, {
      type: "record",
      event: { type: "taken", ...ref(AD) },
      stamp: { id: "mine", at: "2026-10-19T10:00:00.000Z" },
    })
    const h = home(holding(withLog.log))
    await lookAtHome(reset, h.send)
    // Home's copy came back, before the event recorded since.
    expect(reset.current.log.map((e) => e.id)).toEqual([
      "e1",
      "e2",
      "e3",
      "mine",
    ])
    expect(reset.current.home.recordRead).toBe(true)
    const calls = h.calls.map((c) => `${c.method} ${c.path}`)
    expect(calls.indexOf("GET /jobs")).toBeGreaterThanOrEqual(0)
    // The next exchange reads the whole record again (TP1), and takes in
    // nothing twice.
    const again = home(holding(withLog.log))
    await lookAtHome(reset, again.send)
    expect(again.calls.map((c) => c.path)).toContain("/jobs")
    expect(reset.current.log.map((e) => e.id)).toEqual([
      "e1",
      "e2",
      "e3",
      "mine",
    ])
  })

  it("takes in an application and a reply that waits home read from mail, as held, never sent back (C1940, C1942)", async () => {
    const applied: JobEvent = {
      id: "mail-a1",
      at: "2026-10-20T18:00:00Z",
      type: "applied",
      fingerprint: "acme|data analyst|remote",
      company: "Acme",
      title: "Data Analyst",
      location: "Remote",
      board: "indeed",
      on: "2026-10-20",
      note: "Applied, by email",
      source: "mail",
    }
    const waiting: JobEvent = {
      id: "mail-w1",
      at: "2026-10-20T19:00:00Z",
      type: "mail-waiting",
      company: "Bland",
      event: "interview",
      on: "2026-10-20",
      note: "An interview asked for by email",
      source: "mail",
    }
    const k = keeping(withLog)
    const h = home(holding([...withLog.log, applied, waiting]))
    expect(await lookAtHome(k, h.send)).toEqual({ kind: "synced" })
    expect(k.current.log.slice(-2)).toEqual([applied, waiting])
    expect(homeOutbox(k.current)).toEqual([])
    expect(heldSent(k.current)).toBe(3)
  })

  it("takes in an outcome home read from mail on a phone with a log, as held, and never sends it back (#3789)", async () => {
    const mail: JobEvent = {
      id: "mail-18c2f0a9b3d4e5f6",
      at: "2026-10-20T18:22:10Z",
      type: "outcome",
      fingerprint: "acme|backend engineer|remote",
      event: "interview",
      on: "2026-10-20",
      note: "An interview asked for by email",
      source: "mail",
    }
    const k = keeping(withLog)
    const h = home(holding([...withLog.log, mail]))
    expect(await lookAtHome(k, h.send)).toEqual({ kind: "synced" })
    expect(h.calls.map((c) => `${c.method} ${c.path}`)).toContain("GET /jobs")
    expect(k.current.log.map((e) => e.id)).toEqual(["e1", "e2", "e3", mail.id])
    expect(k.current.log.at(-1)).toEqual(mail)
    expect(k.current.home.held).toContain(mail.id)
    expect(homeOutbox(k.current)).toEqual([])
    // Settings counts what the phone sent: home's own outcome isn't one.
    expect(heldSent(k.current)).toBe(3)

    // Read again with nothing new.
    const again = home(holding([...withLog.log, mail]))
    expect(await lookAtHome(k, again.send)).toEqual({ kind: "synced" })
    expect(again.calls.filter((c) => c.method === "PUT")).toEqual([])
    expect(k.current.log).toHaveLength(4)
  })

  it("puts home's copy before the phone's first event when it lands while home's record is read", async () => {
    const k = keeping(EMPTY)
    let landed = false
    const send: HomeCall = (method, path, body) => {
      if (!landed && method === "GET" && path === "/jobs") {
        landed = true
        k.current = step(opened, {
          type: "record",
          event: { type: "taken", ...ref() },
          stamp: { id: "mine", at: "2026-10-19T10:00:00.000Z" },
        })
      }
      return home(holding(withLog.log)).send(method, path, body)
    }
    expect(await exchangeJobs(k, send)).toEqual({ kind: "synced" })
    expect(k.current.log.map((e) => e.id)).toEqual(["e1", "e2", "e3", "mine"])
  })
})

describe("byRecorded", () => {
  it("orders by instant whatever the stamp's form, and the same whatever the log's order, an odd stamp last", () => {
    const at = (id: string, when: string): { id: string; at: string } => ({
      id,
      at: when,
    })
    const events = [
      at("c", "2026-10-19T12:00:00Z"),
      at("x", "not a time"),
      at("a", "2026-10-19T10:00:00.000Z"),
      at("b", "2026-10-19T11:00:00.000+00:00"),
    ]
    const ids = (es: ReadonlyArray<{ id: string }>): string =>
      es.map((e) => e.id).join("")
    expect(ids(byRecorded(events))).toBe("abcx")
    expect(ids(byRecorded([...events].reverse()))).toBe("abcx")
  })
})

describe("TP1: two phones on one home (#4048)", () => {
  /** One home: every phone's events, kept once each, read whole. */
  function oneHome(): HomeCall {
    const held = new Map<string, unknown>()
    return home((call) => {
      if (call.method === "PUT" && call.path.startsWith("/jobs/events/")) {
        const event: unknown = JSON.parse(call.body ?? "{}")
        const id = decodeURIComponent(call.path.slice("/jobs/events/".length))
        if (!held.has(id)) held.set(id, event)
        return {
          status: 200,
          body: { change: "added", event: held.get(id) },
        }
      }
      if (call.path === "/jobs")
        return { status: 200, body: { events: [...held.values()] } }
      return holding()(call)
    }).send
  }
  const record = (
    k: ReturnType<typeof keeping>,
    id: string,
    pick = SW
  ): void => {
    k.current = step(k.current, {
      type: "record",
      event: { type: "taken", ...ref(pick) },
      stamp: { id, at: "2026-10-19T10:00:00.000Z" },
    })
  }

  it("brings an event phone A sent home into phone B's record at B's next exchange, in every order, keeping B's own", async () => {
    type Step = "a-records" | "a-exchanges" | "b-exchanges"
    const steps: ReadonlyArray<Step> = [
      "a-records",
      "a-exchanges",
      "b-exchanges",
    ]
    const orders = steps.flatMap((x) =>
      steps.flatMap((y) =>
        steps.flatMap((z) => (new Set([x, y, z]).size === 3 ? [[x, y, z]] : []))
      )
    )
    for (const order of orders) {
      const send = oneHome()
      const read = { ...opened, home: { ...opened.home, recordRead: true } }
      const a = keeping(read)
      const b = keeping(read)
      record(b, "b-own", AD)
      for (const s of order) {
        if (s === "a-records") record(a, "a-applied")
        if (s === "a-exchanges") await lookAtHome(a, send)
        if (s === "b-exchanges") await lookAtHome(b, send)
      }
      await lookAtHome(a, send)
      await lookAtHome(b, send)
      const ids = b.current.log.map((e) => e.id)
      expect(ids, order.join(" ")).toContain("a-applied")
      expect(ids[0], order.join(" ")).toBe("b-own")
      // Taken in as held, never sent back as B's own.
      expect(homeOutbox(b.current), order.join(" ")).toEqual([])
    }
  })

  it("never counts phone A's share as phone B's: B's own events stay owed to its next file", async () => {
    const send = oneHome()
    const read = { ...opened, home: { ...opened.home, recordRead: true } }
    const a = keeping(read)
    const b = keeping(read)
    record(b, "b1", AD)
    record(b, "b2")
    record(a, "a1")
    // A filed a decisions share covering its first event, and it arrived.
    a.current = step(a.current, {
      type: "record-all",
      events: [
        {
          event: {
            type: "shared",
            kind: "decisions",
            day: "2026-10-19",
            file: "decisions-2026-10-19.json",
            through: 1,
            voice: [],
          },
          stamp: { id: "a-share", at: "2026-10-19T11:00:00.000Z" },
        },
        {
          event: { type: "arrived", shareId: "a-share" },
          stamp: { id: "a-arrived", at: "2026-10-19T11:01:00.000Z" },
        },
      ],
    })
    await lookAtHome(a, send)
    await lookAtHome(b, send)
    expect(b.current.log.map((e) => e.id)).toEqual([
      "b1",
      "b2",
      "a1",
      "a-share",
      "a-arrived",
    ])
    expect(b.current.home.unvouched).toContain("a-share")
    expect(deliveredThrough(b.current, "decisions")).toBe(0)
    // What B sent, home holds: its own two, never A's.
    expect(heldSent(b.current)).toBe(2)
    // A's own share still vouches on A.
    expect(deliveredThrough(a.current, "decisions")).toBe(1)
  })

  it("shows both phones the same decision on a pick each decided, the later one (TP1)", async () => {
    const send = oneHome()
    const read = { ...opened, home: { ...opened.home, recordRead: true } }
    const a = keeping(read)
    const b = keeping(read)
    a.current = step(a.current, {
      type: "record",
      event: { type: "taken", ...ref() },
      stamp: { id: "a-taken", at: "2026-10-19T10:00:00.000Z" },
    })
    b.current = step(b.current, {
      type: "record",
      event: {
        type: "passed",
        ...ref(),
        reasons: ["pay"],
        note: "",
        voice: [],
      },
      stamp: { id: "b-passed", at: "2026-10-19T11:00:00.000Z" },
    })
    await lookAtHome(a, send)
    await lookAtHome(b, send)
    await lookAtHome(a, send)
    expect(decisionOf(a.current, D.day, SW.id)).toBe("passed")
    expect(decisionOf(b.current, D.day, SW.id)).toBe("passed")
    // Each phone's decisions file names the same event as the one that
    // decided it, with its reasons.
    const pickIn = (state: JobsState): unknown => {
      const file = decisionsFile(state, D.day, "2026-10-19T12:00:00.000Z")
      if (file === null || !("json" in file)) return null
      const parsed: unknown = JSON.parse(file.json)
      return typeof parsed === "object" && parsed !== null && "picks" in parsed
        ? parsed.picks
        : null
    }
    expect(pickIn(a.current)).toEqual(pickIn(b.current))
    expect(pickIn(a.current)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "b-passed", decision: "passed" }),
      ])
    )
  })

  it("brings a reset phone both phones' events, home's copy before its own", async () => {
    const send = oneHome()
    const read = { ...opened, home: { ...opened.home, recordRead: true } }
    const a = keeping(read)
    const b = keeping(read)
    record(a, "a1")
    record(b, "b1", AD)
    await lookAtHome(a, send)
    await lookAtHome(b, send)
    const reset = keeping(opened)
    record(reset, "r1")
    await lookAtHome(reset, send)
    expect(reset.current.log.map((e) => e.id)).toEqual(["a1", "b1", "r1"])
  })
})

/** What the Jobs screens bring, its parts in order, as `lib/home-link/beside` reads them. */
const bringJobs = (k: JobsRecordPort, send: HomeCall): Promise<HomeExchanged> =>
  inSteps(JOBS_BRINGS.map((part) => () => part(k, send)))

describe("bringJobs, the digests home holds", () => {
  const entry = (d: Digest): { day: string; digest: Digest } => ({
    day: d.day,
    digest: d,
  })
  const later = (
    ...days: Array<string>
  ): Array<{ day: string; digest: Digest }> =>
    days.map((day) => entry(digest(day)))

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("asks for the newest on a phone with no digests, or none at all", async () => {
    const bare = { ...withLog, digests: [], current: null }
    const h = home(holding())
    await bringJobs(keeping(bare), h.send)
    expect(h.calls.map((c) => `${c.method} ${c.path}`).at(-3)).toBe(
      "GET /jobs/digests"
    )

    const empty = keeping(EMPTY)
    const restored = home(holding(withLog.log))
    await bringJobs(empty, restored.send)
    expect(restored.calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      "GET /jobs/runs",
      "GET /jobs/digests",
      "GET /jobs/briefs",
    ])
  })

  it("reads alone (a pull on Jobs, JP1) with two GETs, sending nothing of the phone's even with its events waiting", async () => {
    expect(homeOutbox(withLog).length).toBeGreaterThan(0)
    const k = keeping(withLog)
    const h = home(holding([], later("2026-10-19")))
    expect(await JOBS_BRINGS[0](k, h.send)).toEqual({ kind: "synced" })
    expect(h.calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      "GET /jobs/runs",
      "GET /jobs/digests?after=2026-10-18",
    ])
    expect(k.fetches.map((f) => f.map((d) => d.day))).toEqual([["2026-10-19"]])
  })

  it("takes digests in through fetched", async () => {
    const k = keeping(withLog)
    const h = home(holding([], later("2026-10-19", "2026-10-20")))
    expect(await bringJobs(k, h.send)).toEqual({ kind: "synced" })
    expect(k.fetches.map((f) => f.map((d) => d.day))).toEqual([
      ["2026-10-19", "2026-10-20"],
    ])
  })

  it("never replaces a day the phone holds, and takes in no more than a run's worth", async () => {
    const k = keeping(withLog)
    const other = { ...digest("2026-10-18"), seen: 99 }
    const days = Array.from(
      { length: DIGESTS_PER_RUN + 2 },
      (_, i) => `2026-10-${String(19 + i)}`
    )
    const h = home(holding([], [entry(other), ...later(...days)]))
    await bringJobs(k, h.send)
    expect(k.fetches[0]).toHaveLength(DIGESTS_PER_RUN)
    expect(k.fetches[0]?.at(-1)?.day).toBe(days.at(-1))
    expect(k.current.digests).toHaveLength(1 + DIGESTS_PER_RUN)
  })

  it("skips a digest that is not a digest, reports only its day, and takes in the rest", async () => {
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    const failures: Array<ForeignFailure> = []
    const stop = addFailureSink((f) => failures.push(f))
    try {
      const k = keeping(withLog)
      const bad = {
        day: "2026-10-19",
        digest: { schema: "some-ui.job-digest/1", day: "2026-10-19", picks: 5 },
      }
      const h = home(holding([], [bad, ...later("2026-10-20")]))
      expect(await bringJobs(k, h.send)).toEqual({ kind: "synced" })
      expect(k.fetches[0]?.map((d) => d.day)).toEqual(["2026-10-20"])
      expect(failures).toHaveLength(1)
      const said = JSON.stringify(failures[0]?.error.summary)
      expect(said).toContain("2026-10-19")
      expect(said).not.toContain("picks")
    } finally {
      stop()
    }
  })

  it("ends forgotten on a 401 on the digests read", async () => {
    const k = keeping(withLog)
    const h = home((call) =>
      call.path.startsWith("/jobs/digests")
        ? { status: 401, body: {} }
        : holding()(call)
    )
    expect(await bringJobs(k, h.send)).toEqual({ kind: "forgotten" })
    expect(k.fetches).toEqual([])
  })

  it.each(["/jobs/runs", "/jobs/digests", "/jobs/briefs"])(
    "STEP1: home failing at %s ends it failed, and holds back no other part",
    async (fails) => {
      const h = home((call) =>
        call.path.startsWith(fails)
          ? { status: 500, body: {} }
          : holding()(call)
      )
      expect((await bringJobs(keeping(withLog), h.send)).kind).toBe("failed")
      const asked = h.calls.map((c) => c.path)
      expect(asked).toContain("/jobs/runs")
      expect(asked).toContain("/jobs/briefs")
    }
  )

  it("fetches nothing when the digests answer is not one it expects", async () => {
    for (const [status, body, shown] of [
      [500, {}, 500],
      [200, { digests: "none" }, 200],
      [200, { digests: [{ day: "yesterday", digest: {} }] }, 200],
    ] as const) {
      const k = keeping(withLog)
      const h = home((call) =>
        call.path.startsWith("/jobs/digests")
          ? { status, body }
          : holding()(call)
      )
      expect(await bringJobs(k, h.send)).toEqual({
        kind: "failed",
        why: `the digests: home answered ${shown}`,
      })
      expect(k.fetches).toEqual([])
      expect(k.current.digests).toEqual(withLog.digests)
    }
  })
})

describe("bringJobs, the briefs home holds (JOBMAIL-STEP)", () => {
  const sample = sampleBrief()
  const brief = (name: string): { name: string; body: unknown } => ({
    name,
    body: sample,
  })
  /** A home holding `names` in the order they arrived, a page of `per`. */
  const serving =
    (names: ReadonlyArray<string>, per = 20) =>
    (call: Call): { status: number; body: unknown } => {
      if (!call.path.startsWith("/jobs/briefs")) return holding()(call)
      const after = new URL(call.path, "http://home").searchParams.get("after")
      const from = after === null ? 0 : names.indexOf(after) + 1
      if (after !== null && from === 0) {
        return { status: 422, body: { error: "after" } }
      }
      return {
        status: 200,
        body: { briefs: names.slice(from, from + per).map(brief) },
      }
    }
  const briefCalls = (calls: ReadonlyArray<Call>): ReadonlyArray<string> =>
    calls.flatMap((c) => (c.path.startsWith("/jobs/briefs") ? [c.path] : []))

  it("reads page after page from the last name it holds, as they arrived", async () => {
    const names = Array.from({ length: 25 }, (_, n) => `job-brief-m${n}.json`)
    const k = keeping(withLog)
    const h = home(serving(names))
    expect(await bringJobs(k, h.send)).toEqual({ kind: "synced" })
    expect(briefCalls(h.calls)).toEqual([
      "/jobs/briefs",
      "/jobs/briefs?after=job-brief-m19.json",
    ])
    expect(k.current.briefs.map((b) => b.name)).toEqual(names)
    expect(k.current.home.briefsAfter).toBe("job-brief-m24.json")

    const next = home(serving([...names, "job-brief-m3-r2.json"]))
    await bringJobs(k, next.send)
    expect(briefCalls(next.calls)).toEqual([
      "/jobs/briefs?after=job-brief-m24.json",
    ])
    expect(k.current.briefs.at(-1)?.name).toBe("job-brief-m3-r2.json")
  })

  it("reads from the first when home holds no file by the last name, each name once", async () => {
    const k = keeping(withLog)
    await bringJobs(k, home(serving(["job-brief-a.json"])).send)
    // A home that lost the cursor's file serves everything from the first.
    const lost = home((call) =>
      call.path === "/jobs/briefs?after=job-brief-a.json"
        ? { status: 422, body: { error: "after" } }
        : serving(["job-brief-a.json", "job-brief-b.json"])(call)
    )
    expect(await bringJobs(k, lost.send)).toEqual({ kind: "synced" })
    expect(briefCalls(lost.calls)).toEqual([
      "/jobs/briefs?after=job-brief-a.json",
      "/jobs/briefs",
    ])
    expect(k.current.briefs.map((b) => b.name)).toEqual([
      "job-brief-a.json",
      "job-brief-b.json",
    ])
  })

  it("tells none from a home that doesn't serve them yet, and skips one it can't read by name", async () => {
    const k = keeping(withLog)
    const old = home((call) =>
      call.path.startsWith("/jobs/briefs")
        ? { status: 404, body: {} }
        : holding()(call)
    )
    expect(await bringJobs(k, old.send)).toEqual({ kind: "synced" })
    expect(k.current.briefs).toEqual([])
    expect(k.current.home.briefsAfter).toBeNull()

    const odd = home((call) =>
      call.path.startsWith("/jobs/briefs")
        ? {
            status: 200,
            body: {
              briefs: [
                { name: "job-brief-x.json", body: { schema: "other" } },
                brief("job-brief-y.json"),
              ],
            },
          }
        : holding()(call)
    )
    expect(await bringJobs(k, odd.send)).toEqual({ kind: "synced" })
    expect(k.current.briefs.map((b) => b.name)).toEqual(["job-brief-y.json"])
    // Read on past it, and named, so the phone reads all again when it opens.
    expect(k.current.home.briefsAfter).toBe("job-brief-y.json")
    expect(k.current.home.briefsUnread).toEqual(["job-brief-x.json"])
    // A build that reads it takes it in, and it is unread no more.
    const now = home((call) =>
      call.path.startsWith("/jobs/briefs")
        ? {
            status: 200,
            body: {
              briefs: [brief("job-brief-x.json"), brief("job-brief-y.json")],
            },
          }
        : holding()(call)
    )
    const after = keeping({
      ...k.current,
      home: { ...k.current.home, briefsAfter: null },
    })
    await bringJobs(after, now.send)
    expect(after.current.briefs.map((b) => b.name)).toEqual([
      "job-brief-y.json",
      "job-brief-x.json",
    ])
    expect(after.current.home.briefsUnread).toEqual([])
  })

  it("keeps the pages it read when a later call throws", async () => {
    const names = Array.from({ length: 20 }, (_, n) => `job-brief-m${n}.json`)
    const k = keeping(withLog)
    const page = serving(names)
    const h = home(page)
    const send: HomeCall = (method, path, body) =>
      path.startsWith("/jobs/briefs?after=")
        ? Promise.reject(new Error("no answer"))
        : h.send(method, path, body)
    await expect(bringJobs(k, send)).rejects.toThrow("no answer")
    expect(k.current.briefs).toHaveLength(20)
    expect(k.current.home.briefsAfter).toBe("job-brief-m19.json")
  })
})

describe("bringJobs, the runs' records home holds", () => {
  const held = (r: JobsRun): { name: string; run: JobsRun } => ({
    name: `run-jobs-${r.startedAt.replace(/[-:]/g, "")}.json`,
    run: r,
  })
  const STOPPED = run("2026-10-20T14:52:07Z", "stopped")
  const DONE = run("2026-10-19T14:52:07Z")

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("takes the records in with the digests, newest first", async () => {
    const k = keeping(withLog)
    const h = home(holding([], [], [held(DONE), held(STOPPED)]))
    expect(await bringJobs(k, h.send)).toEqual({ kind: "synced" })
    expect(k.current.home.runs).toEqual([STOPPED, DONE])
    expect(k.current.home.lookedAt).toBe(OPENED_AT)
  })

  it("skips a record that is not one, reports only its name, and takes the rest", async () => {
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    const failures: Array<ForeignFailure> = []
    const stop = addFailureSink((f) => failures.push(f))
    try {
      const k = keeping(withLog)
      const odd = {
        name: "run-jobs-20261018T145207Z.json",
        run: { ...DONE, outcome: "fine", problems: ["secret"] },
      }
      const h = home(holding([], [], [held(STOPPED), odd]))
      expect(await bringJobs(k, h.send)).toEqual({ kind: "synced" })
      expect(k.current.home.runs).toEqual([STOPPED])
      expect(failures).toHaveLength(1)
      const said = JSON.stringify(failures[0]?.error.summary)
      expect(said).toContain("run-jobs-20261018T145207Z.json")
      expect(said).not.toContain("secret")
    } finally {
      stop()
    }
  })

  it("still takes the digests from a home that keeps no records", async () => {
    const k = keeping(withLog)
    const h = home((call) =>
      call.path === "/jobs/runs"
        ? { status: 404, body: {} }
        : holding(
            [],
            [{ day: "2026-10-19", digest: digest("2026-10-19") }]
          )(call)
    )
    expect(await bringJobs(k, h.send)).toEqual({ kind: "synced" })
    expect(k.fetches.map((f) => f.map((d) => d.day))).toEqual([["2026-10-19"]])
    expect(k.current.home.runs).toBeNull()
  })

  it("fetches nothing on a 401, or an answer it can't read", async () => {
    for (const [status, body, end] of [
      [401, {}, { kind: "forgotten" }],
      [500, {}, { kind: "failed", why: "the runs: home answered 500" }],
      [
        200,
        { runs: "none" },
        { kind: "failed", why: "the runs: home answered 200" },
      ],
    ] as const) {
      const k = keeping(withLog)
      const h = home((call) =>
        call.path === "/jobs/runs" ? { status, body } : holding()(call)
      )
      expect(await bringJobs(k, h.send)).toEqual(end)
      expect(k.fetches).toEqual([])
      expect(k.current.home.runs).toBeNull()
    }
  })
})

describe("exchangeJobs, the notice home is owed", () => {
  const ON = (filed: string | null): NoticeOfKind => ({
    wanted: true,
    filed,
    unoffered: false,
  })
  const noticing = (
    token: string | null,
    kinds: Partial<Record<NoticeKind, NoticeOfKind>>
  ): JobsState => ({
    ...withLog,
    home: {
      ...withLog.home,
      notice: { token, kinds: { ...NO_NOTICE.kinds, ...kinds } },
    },
  })
  const wanting = (token: string | null, filed: string | null): JobsState =>
    noticing(token, { run: ON(filed) })
  const notices = (calls: ReadonlyArray<Call>): Array<string> =>
    calls
      .filter((c) => c.path === "/jobs/notice")
      .map((c) => `${c.method} ${String(c.body)}`)
  const answering =
    (status: number, change = "added", reply = status) =>
    (call: Call): { status: number; body: unknown } => {
      if (call.path !== "/jobs/notice") return holding()(call)
      const said = String(call.body).includes('"kind"') ? reply : status
      return { status: said, body: said === 200 ? { change } : {} }
    }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("files a token home doesn't hold, after the events", async () => {
    const k = keeping(wanting("t1", null))
    const h = home(answering(200))
    expect(await exchangeJobs(k, h.send)).toEqual({ kind: "synced" })
    const paths = h.calls.map((c) => `${c.method} ${c.path}`)
    expect(paths.slice(3)).toEqual(["PUT /jobs/notice"])
    expect(notices(h.calls)).toEqual(['PUT {"token":"t1"}'])
    expect(k.current.home.notice.kinds.run.filed).toBe("t1")

    const again = home(answering(200))
    await exchangeJobs(k, again.send)
    expect(notices(again.calls)).toEqual([])
  })

  it("files the reply's notice by its kind, and takes it back by its kind while the run's stays", async () => {
    const k = keeping(noticing("t1", { run: ON("t1"), reply: ON(null) }))
    const h = home(answering(200))
    await exchangeJobs(k, h.send)
    expect(notices(h.calls)).toEqual(['PUT {"token":"t1","kind":"reply"}'])
    expect(k.current.home.notice.kinds.reply.filed).toBe("t1")

    k.current = step(k.current, {
      type: "notice-wanted",
      kind: "reply",
      wanted: false,
    })
    const off = home(answering(200, "removed"))
    await exchangeJobs(k, off.send)
    expect(notices(off.calls)).toEqual(['DELETE {"token":"t1","kind":"reply"}'])
    expect(k.current.home.notice.kinds.reply.filed).toBeNull()
    expect(k.current.home.notice.kinds.run.filed).toBe("t1")
  })

  it("takes the old token back for every kind, without naming one, and files the new one when the phone's changes", async () => {
    const k = keeping(noticing("t2", { run: ON("t1"), reply: ON("t1") }))
    const h = home(answering(200, "removed"))
    await exchangeJobs(k, h.send)
    expect(notices(h.calls)).toEqual([
      'DELETE {"token":"t1"}',
      'PUT {"token":"t2"}',
      'PUT {"token":"t2","kind":"reply"}',
    ])
    expect(k.current.home.notice.kinds.run.filed).toBe("t2")
    expect(k.current.home.notice.kinds.reply.filed).toBe("t2")
  })

  it("takes the token back once it is turned off", async () => {
    const k = keeping(
      noticing("t1", { run: { wanted: false, filed: "t1", unoffered: false } })
    )
    const h = home(answering(200, "removed"))
    await exchangeJobs(k, h.send)
    expect(notices(h.calls)).toEqual(['DELETE {"token":"t1"}'])
    expect(k.current.home.notice.kinds.run.filed).toBeNull()
  })

  it("asks a home from before the notice again next time", async () => {
    const k = keeping(wanting("t1", null))
    const h = home(answering(404))
    expect(await exchangeJobs(k, h.send)).toEqual({ kind: "synced" })
    expect(k.current.home.notice.kinds.run.filed).toBeNull()
    expect(notices(h.calls)).toHaveLength(1)
  })

  it("keeps a home from before the reply's notice telling of the run, says it isn't offered yet, and reports nothing", async () => {
    const failures: Array<ForeignFailure> = []
    const stop = addFailureSink((f) => failures.push(f))
    try {
      const k = keeping(noticing("t1", { run: ON(null), reply: ON(null) }))
      const h = home(answering(200, "added", 422))
      expect(await exchangeJobs(k, h.send)).toEqual({ kind: "synced" })
      expect(notices(h.calls)).toEqual([
        'PUT {"token":"t1"}',
        'PUT {"token":"t1","kind":"reply"}',
      ])
      expect(k.current.home.notice).toEqual({
        token: "t1",
        kinds: {
          run: ON("t1"),
          reply: { wanted: true, filed: null, unoffered: true },
        },
      })
      expect(failures).toEqual([])

      // Asked once an exchange, until home offers it.
      const later = home(answering(200))
      await exchangeJobs(k, later.send)
      expect(notices(later.calls)).toEqual([
        'PUT {"token":"t1","kind":"reply"}',
      ])
      expect(k.current.home.notice.kinds.reply).toEqual(ON("t1"))
    } finally {
      stop()
    }
  })

  it("takes the run's notice back as every kind from a home rolled back to before the kinds", async () => {
    const k = keeping(
      noticing("t1", {
        run: { wanted: false, filed: "t1", unoffered: false },
        reply: ON("t1"),
      })
    )
    const h = home(answering(200, "removed", 422))
    await exchangeJobs(k, h.send)
    expect(notices(h.calls)).toEqual([
      'DELETE {"token":"t1","kind":"run"}',
      'DELETE {"token":"t1"}',
      'PUT {"token":"t1","kind":"reply"}',
    ])
    expect(k.current.home.notice.kinds).toEqual({
      run: { wanted: false, filed: null, unoffered: false },
      reply: { wanted: true, filed: null, unoffered: true },
    })
  })

  describe("against every home, from every record", () => {
    type Era = "kinds" | "before-kinds" | "before-notice" | "refusing"
    const tokens = [null, "a", "b"] as const
    const kindStates: Array<NoticeOfKind> = [false, true].flatMap((wanted) =>
      tokens.flatMap((filed) =>
        // Home said it doesn't offer a kind only of one it holds none of.
        (filed === null ? [false, true] : [false]).map((unoffered) => ({
          wanted,
          filed,
          unoffered,
        }))
      )
    )
    const every: Array<NoticeState> = tokens.flatMap((token) =>
      kindStates.flatMap((run) =>
        kindStates.map((reply) => ({ token, kinds: { run, reply } }))
      )
    )
    /** What each token home holds is for: a home before the kinds keeps the run's alone. */
    type Rows = Map<string, Set<NoticeKind>>
    const rowsOf = (n: NoticeState, era: Era): Rows => {
      const rows: Rows = new Map()
      if (era === "before-notice" || era === "refusing") return rows
      for (const kind of NOTICE_KINDS) {
        const { filed } = n.kinds[kind]
        if (filed === null) continue
        const held = rows.get(filed) ?? new Set<NoticeKind>()
        held.add(era === "kinds" ? kind : "run")
        rows.set(filed, held)
      }
      return rows
    }
    const answeringAs =
      (era: Era, rows: Rows) =>
      (call: Call): { status: number; body: unknown } => {
        if (call.path !== "/jobs/notice") return holding()(call)
        if (era === "before-notice") return { status: 404, body: {} }
        const said: unknown = JSON.parse(call.body ?? "{}")
        const token =
          typeof said === "object" && said !== null && "token" in said
            ? String(said.token)
            : ""
        const kind =
          typeof said === "object" && said !== null && "kind" in said
            ? said.kind
            : null
        const named = NOTICE_KINDS.find((k) => k === kind) ?? null
        if (era === "refusing" || (era === "before-kinds" && named !== null)) {
          return { status: 422, body: { error: { details: { token: [] } } } }
        }
        const held = rows.get(token) ?? new Set<NoticeKind>()
        if (call.method === "PUT") held.add(named ?? "run")
        else if (named === null) held.clear()
        else held.delete(named)
        if (held.size === 0) rows.delete(token)
        else rows.set(token, held)
        return { status: 200, body: { change: "added" } }
      }
    const eras: ReadonlyArray<Era> = [
      "kinds",
      "before-kinds",
      "before-notice",
      "refusing",
    ]

    it.each(eras)("a home %s ends agreeing with the record", async (era) => {
      vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
      for (const start of every) {
        // A home rolled back to before the kinds, holding a reply's notice the
        // phone filed while it had them, keeps telling that token of runs:
        // the phone can't learn that, so it is no state to hold here.
        const lost =
          era === "before-kinds" &&
          start.kinds.reply.filed !== null &&
          start.kinds.reply.filed === start.token &&
          start.kinds.reply.wanted
        if (lost) continue
        const rows = rowsOf(start, era)
        const k = keeping({
          ...withLog,
          home: { ...withLog.home, notice: start },
        })
        expect(
          await exchangeJobs(k, home(answeringAs(era, rows)).send)
        ).toEqual({ kind: "synced" })
        const end = k.current.home.notice
        if (era === "before-notice") {
          expect(end).toEqual(start)
          continue
        }
        if (era === "refusing") {
          // Nothing is ever said to be held that home was not seen to hold.
          for (const kind of NOTICE_KINDS) {
            const { filed } = end.kinds[kind]
            if (filed !== null) expect(filed).toBe(start.kinds[kind].filed)
          }
          continue
        }
        // Home holds exactly what the record says it holds.
        const said: Rows = new Map()
        for (const kind of NOTICE_KINDS) {
          const { filed } = end.kinds[kind]
          if (filed === null) continue
          const held = said.get(filed) ?? new Set<NoticeKind>()
          held.add(era === "kinds" ? kind : "run")
          said.set(filed, held)
        }
        const seen = JSON.stringify(start)
        expect(rows, seen).toEqual(said)
        // And that is what is wanted, as far as home offers it.
        for (const kind of NOTICE_KINDS) {
          const { wanted } = start.kinds[kind]
          const offered = era === "kinds" || kind === "run"
          const want = wanted && start.token !== null && offered
          expect(end.kinds[kind].filed, seen).toBe(want ? start.token : null)
          if (wanted && start.token !== null) {
            expect(end.kinds[kind].unoffered, seen).toBe(!offered)
          }
        }
      }
    })
  })

  it("drops a token home won't take, and reports it without the token", async () => {
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    const failures: Array<ForeignFailure> = []
    const stop = addFailureSink((f) => failures.push(f))
    try {
      const k = keeping(wanting("secret-token", null))
      const h = home(answering(422))
      expect(await exchangeJobs(k, h.send)).toEqual({ kind: "synced" })
      expect(k.current.home.notice).toEqual({
        token: null,
        kinds: { ...NO_NOTICE.kinds, run: ON(null) },
      })
      expect(failures).toHaveLength(1)
      expect(JSON.stringify(failures)).not.toContain("secret-token")
    } finally {
      stop()
    }
  })

  it("ends forgotten on a 401, and on an answer it can't read", async () => {
    const forgot = home(answering(401))
    expect(
      await exchangeJobs(keeping(wanting("t1", null)), forgot.send)
    ).toEqual({
      kind: "forgotten",
    })
    const odd = home(answering(500))
    expect(await exchangeJobs(keeping(wanting("t1", null)), odd.send)).toEqual({
      kind: "failed",
      why: "the notice: home answered 500",
    })
  })
})

/** Today's decisions file, as the runtime builds one. */
const decisionsToday = (state: JobsState, kind: ShareKind): Outgoing =>
  kind === "decisions"
    ? decisionsFile(state, "2026-10-20", "2026-10-20T20:00:00.000Z")
    : null

/** A home that holds every file it is sent, or answers `filing` for one. */
const filing =
  (status = 200) =>
  (call: Call): { status: number; body: unknown } => {
    if (call.path.startsWith("/jobs/files/")) {
      return status === 200
        ? { status, body: { change: "added" } }
        : { status, body: { error: { code: "conflict" } } }
    }
    return holding()(call)
  }

describe("exchangeJobs, filing decisions and scouts with home", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("files a decisions file after the events, and records it shared and arrived", async () => {
    const k = keeping(withLog, decisionsToday)
    const h = home(filing())
    expect(await exchangeJobs(k, h.send)).toEqual({ kind: "synced" })
    expect(h.calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      "PUT /jobs/events/e1",
      "PUT /jobs/events/e2",
      "PUT /jobs/events/e3",
      "GET /jobs",
      "PUT /jobs/files/decisions-2026-10-20.json",
    ])
    const file = decisionsToday(withLog, "decisions")
    expect(h.calls[4]?.body).toBe(
      file !== null && "json" in file ? file.json : ""
    )
    const [shared, arrived] = k.current.log.slice(-2)
    expect(shared.type).toBe("shared")
    expect(arrived).toMatchObject({ type: "arrived", shareId: shared.id })
    expect(decisionsToday(k.current, "decisions")).toBeNull()
  })

  it("hears what the other phone filed before it names and makes its own file (#4572)", async () => {
    const [e1] = withLog.log
    const theirs: ReadonlyArray<JobEvent> = [
      {
        id: "their-share",
        at: e1.at,
        type: "shared",
        kind: "decisions",
        day: "2026-10-20",
        file: "decisions-2026-10-20.json",
        through: 1,
        voice: [],
      },
    ]
    const heard: Array<boolean> = []
    const k = keeping(withLog, (state, kind) => {
      if (kind === "decisions")
        heard.push(state.log.some(({ id }) => id === "their-share"))
      return decisionsToday(state, kind)
    })
    const answers = filing()
    const h = home((call) =>
      call.path === "/jobs"
        ? { status: 200, body: { events: [...withLog.log, ...theirs] } }
        : answers(call)
    )
    await exchangeJobs(k, h.send)
    const file = h.calls.findIndex((c) => c.path.startsWith("/jobs/files/"))
    expect(file).toBeGreaterThan(h.calls.findIndex((c) => c.path === "/jobs"))
    // Made after it, whatever was asked before.
    expect(heard.at(-1)).toBe(true)
  })

  it.each([
    ["PUT /jobs/events/e1", true],
    ["GET /jobs", false],
    ["PUT /jobs/files/decisions-2026-10-20.json", true],
  ])(
    "STEP1: home failing at %s holds back no other step, but no file goes before home's whole record is read (JR1)",
    async (fails, files) => {
      const k = keeping(
        // Not read since it began, so its exchange reads it.
        { ...withLog, home: { ...withLog.home, recordRead: false } },
        decisionsToday
      )
      const answers = filing()
      const h = home((call) =>
        `${call.method} ${call.path}` === fails
          ? { status: 500, body: {} }
          : answers(call)
      )
      expect((await exchangeJobs(k, h.send)).kind).toBe("failed")
      const asked = h.calls.map((c) => `${c.method} ${c.path}`)
      expect(asked).toContain("GET /jobs")
      expect(asked.includes("PUT /jobs/files/decisions-2026-10-20.json")).toBe(
        files
      )
    }
  )

  it("files a decisions file that names a voice note, by its id alone", async () => {
    const said = step(opened, {
      type: "voice-kept",
      note: { id: "n1", mimeType: "audio/webm", durationMs: 4000, owner: "x" },
    })
    const passed = step(said, {
      type: "record",
      event: {
        type: "passed",
        ...ref(),
        reasons: ["seniority"],
        note: "",
        voice: ["n1"],
      },
      stamp: { id: "e1", at: "2026-10-18T16:00:00.000Z" },
    })
    const k = keeping(passed, decisionsToday)
    const h = home(filing())
    expect(await exchangeJobs(k, h.send)).toEqual({ kind: "synced" })
    const put = h.calls.find((c) => c.path.startsWith("/jobs/files/"))
    expect(put?.path).toBe("/jobs/files/decisions-2026-10-20.json")
    const file: unknown = JSON.parse(put?.body ?? "{}")
    expect(file).toMatchObject({
      notes: { "2026-10-18_nor-0b77_voice-1.webm": "n1" },
    })
    expect(k.current.log.some((e) => e.type === "shared")).toBe(true)
  })

  it("keeps a refused file by what it says, reports only its name, and files it no more while it says the same (RFA1)", async () => {
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    const failures: Array<ForeignFailure> = []
    const stop = addFailureSink((failure) => failures.push(failure))
    const k = keeping(withLog, decisionsToday)
    const h = home(filing(422))
    expect(await exchangeJobs(k, h.send)).toEqual({ kind: "synced" })
    expect(k.current.home.refusedFiles).toEqual([
      expect.stringMatching(/^decisions@/),
    ])
    const again = home(filing(422))
    await exchangeJobs(k, again.send)
    expect(again.calls.some((c) => c.path.startsWith("/jobs/files/"))).toBe(
      false
    )
    stop()
    expect(k.current.log.some((e) => e.type === "shared")).toBe(false)
    expect(failures.map((f) => f.error.summary)).toEqual([
      "Home didn’t take decisions-2026-10-20.json; it stays on this phone.",
    ])
  })

  it("files a scout whose event a home from before `suggestionId` refuses, and sends the event again once home is another version", async () => {
    const at = new Date(2026, 9, 20, 20, 0, 0)
    const k = keeping(withLog, (state, kind) =>
      kind === "scouts" ? scoutsFile(state, at) : null
    )
    k.current = step(k.current, {
      type: "record",
      event: {
        type: "scout",
        voice: [],
        scout: {
          id: "scout-1",
          track: "adjacent",
          family: "data",
          postingText: "Engineer wanted",
          url: "https://jobs.example/1",
          title: "Engineer",
          why: "Close to home",
          suggestionId: "mail-a",
        },
      },
      stamp: { id: "s1", at: at.toISOString() },
    })
    const answers = filing()
    const older = home((call) =>
      call.path === "/jobs/events/s1"
        ? { status: 422, body: { error: { details: { body: [] } } } }
        : answers(call)
    )
    expect(await exchangeJobs(k, older.send)).toEqual({ kind: "synced" })
    const file = older.calls.find((c) => c.path.startsWith("/jobs/files/"))
    expect(file?.path).toMatch(/^\/jobs\/files\/scouts-/)
    // The file is as it was before the field.
    expect(file?.body).toContain("scout-1")
    expect(file?.body).not.toContain("suggestionId")
    expect(k.current.home.refused.map(({ id }) => id)).toEqual(["s1"])
    expect(k.current.log.at(-1)?.type).toBe("arrived")

    k.current = step(k.current, { type: "home-is", version: "the next" })
    const newer = home(filing())
    await exchangeJobs(k, newer.send)
    const sent = newer.calls.find((c) => c.path === "/jobs/events/s1")
    expect(sent?.body).toContain('"suggestionId":"mail-a"')
    expect(k.current.home.refused).toEqual([])
  })

  it.each(["decisions", "scouts"] as const)(
    "offers a %s file home refused once, whatever the day and second call it, and again as it says more or home changes (RFA1)",
    async (kind) => {
      vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
      let at = new Date(2026, 9, 20, 20, 0, 0)
      const k = keeping(withLog, (state, each) => {
        if (each !== kind) return null
        return kind === "scouts"
          ? scoutsFile(state, at)
          : decisionsFile(
              state,
              at.toISOString().slice(0, 10),
              at.toISOString()
            )
      })
      const add = (n: number): void => {
        k.current = step(k.current, {
          type: "record",
          event:
            kind === "scouts"
              ? {
                  type: "scout",
                  voice: [],
                  scout: {
                    id: `scout-${String(n)}`,
                    track: "adjacent",
                    family: "data",
                    postingText: null,
                    url: `https://jobs.example/${String(n)}`,
                    title: "Software engineer",
                    why: "Close to home",
                  },
                }
              : {
                  type: "disagree",
                  day: D.day,
                  fingerprint: `acme|engineer|${String(n)}`,
                  note: "No",
                },
          stamp: { id: `n${String(n)}`, at: at.toISOString() },
        })
      }
      const names = new Set<string>()
      /** How many files three runs offer, a second and then a day apart. */
      const offered = async (status: number): Promise<number> => {
        let n = 0
        for (const ms of [1_000, 1_000, 24 * 3_600_000]) {
          const h = home(filing(status))
          await exchangeJobs(k, h.send)
          for (const { path } of h.calls) {
            if (!path.startsWith("/jobs/files/")) continue
            n += 1
            names.add(path)
          }
          at = new Date(at.getTime() + ms)
        }
        return n
      }
      const counted = (): ReturnType<typeof filesCounts> =>
        filesCounts(k.current, [k.outgoing(kind)].filter(isFile))
      add(1)
      expect(await offered(422)).toBe(1)
      expect(counted()).toEqual({
        held: 0,
        waiting: 0,
        refused: 1,
      })
      add(2)
      expect(await offered(422)).toBe(1)
      expect(k.current.home.refusedFiles).toHaveLength(1)
      k.current = step(k.current, { type: "home-is", version: "44" })
      expect(counted()).toMatchObject({
        waiting: 1,
        refused: 0,
      })
      expect(await offered(200)).toBe(1)
      expect(names.size).toBe(3)
      expect(counted()).toEqual({
        held: 1,
        waiting: 0,
        refused: 0,
      })
    }
  )

  it("names the next file past a name another phone filed first, and reports nothing (TP1)", async () => {
    const failures: Array<ForeignFailure> = []
    const stop = addFailureSink((failure) => failures.push(failure))
    const k = keeping(withLog, decisionsToday)
    expect(await exchangeJobs(k, home(filing(409)).send)).toEqual({
      kind: "synced",
    })
    stop()
    expect(k.current.home.takenFiles).toEqual(["decisions-2026-10-20.json"])
    expect(k.current.home.refusedFiles).toEqual([])
    expect(failures).toEqual([])
    // The file's own name moves past it (`./files`).
    const day = "2026-10-20"
    const named = decisionsFile(
      {
        ...k.current,
        home: { ...k.current.home, takenFiles: [decisionsFileName(day, 1)] },
      },
      day,
      `${day}T20:00:00.000Z`
    )
    expect(named !== null && "name" in named ? named.name : null).toBe(
      decisionsFileName(day, 2)
    )
  })

  it("ends forgotten on a 401 while filing, keeping what the events step learned", async () => {
    const k = keeping(withLog, decisionsToday)
    const h = home((call) =>
      call.path.startsWith("/jobs/files/")
        ? { status: 401, body: {} }
        : holding()(call)
    )
    expect(await exchangeJobs(k, h.send)).toEqual({ kind: "forgotten" })
    expect(k.current.home.held).toEqual(["e1", "e2", "e3"])
    expect(k.current.log.some((e) => e.type === "shared")).toBe(false)
  })
})

describe("step on home's answers", () => {
  it("takes only answers about events in its log, each once", () => {
    const answered = step(withLog, {
      type: "home-answered",
      held: ["e1", "e1", "elsewhere"],
      refused: [{ id: "e2", why: "no" }],
    })
    expect(answered.home.held).toEqual(["e1"])
    expect(answered.home.refused).toEqual([{ id: "e2", why: "no" }])
    expect(
      step(answered, {
        type: "home-answered",
        held: ["e1"],
        refused: [{ id: "e2", why: "no" }],
      })
    ).toBe(answered)
  })
})
