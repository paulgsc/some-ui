/**
 * The weeks from home (RR13, #2688), against a home in memory that answers
 * as paulgsc/server's `handlers/rust_rounds.rs` does for `/rust-weeks`: a
 * week comes once and is kept whole, each ticket's first recorded run fills
 * in, and nothing else of the phone's changes.
 */
import { WEEK_SCHEMA } from "@rust-rounds/lib/formats/week"
import { TYPESCRIPT_RUNS } from "@rust-rounds/lib/monday/sample/typescript"
import { WEEKS_KEY } from "@rust-rounds/lib/play/keys"
import {
  QUILLMOSS_WEEK,
  QUILLMOSS_WEEK_FILE,
} from "@rust-rounds/lib/sample-week"
import {
  exchangeWeeks,
  heldFromHome,
  heldWeek,
  keptWeeks,
  runOf,
  WEEK_READS_PER_EXCHANGE,
} from "@rust-rounds/lib/weeks"
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import type { RustcRun } from "@some-ui/program-proof"
import { describe, expect, it } from "vitest"

const PRINTS: RustcRun = {
  outcome: "prints",
  toolchain: "rustc 1.97.0",
  compileStderr: "",
  stdout: "7 ok\n8 late\n",
}

type Run = { ended: "recorded" | "refused" | "runner-lost"; rustc: unknown }

type Served = {
  readonly id: string
  readonly sha256: string
  readonly week: unknown
  readonly runs: Record<string, Array<Run>>
}

const SHA = "a".repeat(64)

/** The least a `/2` ticket's fork and academy hold. */
const OPTIONS = ["A", "B"].map((id) => ({
  id,
  recommended: id === "A",
  decision: "Do it",
  why: "It works",
  model: { id: "one", name: "One" },
  cites: ["S1"],
}))
const EXERCISE = {
  title: "Try it",
  why: "To see",
  forks: [1],
  tests: [{ fork: 1, option: "A" }],
  keywords: ["Copy"],
  clarity: ["What moved?"],
  starter: "fn main() {}\n",
  tries: ["Run it"],
  expect: { outcome: "prints", stdout: "" },
}

function home(served: Array<Served>): {
  send: HomeCall
  calls: Array<string>
} {
  const calls: Array<string> = []
  const json = (status: number, body: unknown): HomeAnswer => ({
    status,
    body: JSON.stringify(body),
  })
  const send: HomeCall = (method, path) => {
    calls.push(`${method} ${path}`)
    if (path === "/rust-weeks") {
      return Promise.resolve(
        json(200, {
          weeks: served.map(({ id, sha256 }) => ({
            id,
            sha256,
            receivedAt: "2026-11-08T12:00:00Z",
          })),
        })
      )
    }
    const one = served.find((each) => path === `/rust-weeks/${each.id}`)
    if (one === undefined) return Promise.resolve(json(404, {}))
    return Promise.resolve(
      json(200, {
        id: one.id,
        sha256: one.sha256,
        receivedAt: "2026-11-08T12:00:00Z",
        week: one.week,
        tickets: Object.entries(one.runs).map(([ticket, runs]) => ({
          ticket,
          sourceHash: SHA,
          runs: runs.map((run) => ({
            toolchain: "rustc 1.97.0",
            refusal: null,
            ...run,
          })),
        })),
      })
    )
  }
  return { send, calls }
}

const week46 = (runs: Record<string, Array<Run>> = {}): Served => ({
  id: QUILLMOSS_WEEK.id,
  sha256: SHA,
  week: QUILLMOSS_WEEK_FILE,
  runs,
})

describe("the weeks from home (RR13)", () => {
  it("reads a week this phone kept in its /1 shape, before /2 (RR25)", () => {
    const storage = inMemoryStorage()
    const kept = { week: QUILLMOSS_WEEK_FILE, sha256: "a", runs: {}, ended: [] }
    storage.setItem(WEEKS_KEY, JSON.stringify({ weeks: [kept], unread: [] }))
    expect(keptWeeks(storage).held().weeks).toEqual([
      { ...kept, week: QUILLMOSS_WEEK },
    ])
  })

  it("keeps a week it lacks, whole, with each ticket's first recorded run", async () => {
    const store = keptWeeks(inMemoryStorage())
    const { send } = home([
      week46({
        "QM-311": [{ ended: "recorded", rustc: PRINTS }],
        "QM-312": [{ ended: "refused", rustc: PRINTS }],
      }),
    ])
    expect(await exchangeWeeks(store, send)).toEqual({ kind: "synced" })
    const held = heldWeek(store.held(), QUILLMOSS_WEEK.id)
    expect(held?.week).toEqual(QUILLMOSS_WEEK)
    expect(held?.runs).toEqual({ "QM-311": PRINTS })
    // A refused program waits no more; one with no run yet still does.
    expect(held?.ended).toEqual(["QM-312"])
  })

  it("reads a week again only while a ticket waits on its run", async () => {
    const store = keptWeeks(inMemoryStorage())
    const served = [
      week46({ "QM-311": [{ ended: "recorded", rustc: PRINTS }] }),
    ]
    await exchangeWeeks(store, home(served).send)
    const again = home([
      week46({
        "QM-311": [{ ended: "recorded", rustc: PRINTS }],
        "QM-312": [{ ended: "recorded", rustc: PRINTS }],
        "QM-313": [{ ended: "runner-lost", rustc: PRINTS }],
      }),
    ])
    await exchangeWeeks(store, again.send)
    expect(again.calls).toEqual(["GET /rust-weeks", "GET /rust-weeks/2026-w46"])
    const held = heldWeek(store.held(), QUILLMOSS_WEEK.id)
    expect(Object.keys(held?.runs ?? {})).toEqual(["QM-311", "QM-312"])
    expect(held?.ended).toEqual(["QM-313"])
    const done = home(served)
    await exchangeWeeks(store, done.send)
    expect(done.calls).toEqual(["GET /rust-weeks"])
  })

  it("keeps the first copy of a week, and leaves one that changes it on home, read once", async () => {
    const store = keptWeeks(inMemoryStorage())
    await exchangeWeeks(store, home([week46()]).send)
    const other = {
      ...week46({ "QM-311": [{ ended: "recorded", rustc: PRINTS }] }),
      sha256: "b".repeat(64),
      week: { ...QUILLMOSS_WEEK_FILE, story: "Another story." },
    }
    const again = home([other])
    await exchangeWeeks(store, again.send)
    expect(again.calls).toEqual(["GET /rust-weeks", "GET /rust-weeks/2026-w46"])
    expect(heldWeek(store.held(), QUILLMOSS_WEEK.id)?.week).toEqual(
      QUILLMOSS_WEEK
    )
    const once = home([other])
    await exchangeWeeks(store, once.send)
    expect(once.calls).toEqual(["GET /rust-weeks"])
  })

  it("takes a revision of a week it holds in its place, each ticket's run kept (C2565)", async () => {
    const store = keptWeeks(inMemoryStorage())
    await exchangeWeeks(
      store,
      home([week46({ "QM-311": [{ ended: "recorded", rustc: PRINTS }] })]).send
    )
    const [, , last] = QUILLMOSS_WEEK_FILE.tickets
    if (last === undefined) throw new Error("the sample week changed shape")
    const revised = {
      ...week46({
        "QM-311": [{ ended: "recorded", rustc: PRINTS }],
        "QM-314": [{ ended: "recorded", rustc: PRINTS }],
      }),
      sha256: "b".repeat(64),
      week: {
        ...QUILLMOSS_WEEK_FILE,
        tickets: [...QUILLMOSS_WEEK_FILE.tickets, { ...last, id: "QM-314" }],
      },
    }
    await exchangeWeeks(store, home([revised]).send)
    const held = heldWeek(store.held(), QUILLMOSS_WEEK.id)
    expect(held?.sha256).toBe("b".repeat(64))
    expect(held?.week.tickets.map((t) => t.id)).toEqual([
      "QM-311",
      "QM-312",
      "QM-313",
      "QM-314",
    ])
    expect(held?.runs).toEqual({ "QM-311": PRINTS, "QM-314": PRINTS })
  })

  it("notes a week it can't read and doesn't read it again", async () => {
    const store = keptWeeks(inMemoryStorage())
    const broken = {
      ...week46(),
      week: { ...QUILLMOSS_WEEK_FILE, tickets: [] },
    }
    await exchangeWeeks(store, home([broken]).send)
    expect(store.held()).toEqual({ weeks: [], unread: [`2026-w46@${SHA}/2`] })
    const again = home([broken])
    await exchangeWeeks(store, again.send)
    expect(again.calls).toEqual(["GET /rust-weeks"])
  })

  it(`reads at most ${WEEK_READS_PER_EXCHANGE} weeks an exchange, newest first`, async () => {
    const store = keptWeeks(inMemoryStorage())
    // As home lists them: newest first.
    const weeks = [51, 50, 49, 48, 47].map((n) => ({
      ...week46(),
      id: `2026-w${n}`,
    }))
    const { send, calls } = home(weeks)
    await exchangeWeeks(store, send)
    expect(calls.slice(1)).toEqual(
      weeks
        .slice(0, WEEK_READS_PER_EXCHANGE)
        .map(({ id }) => `GET /rust-weeks/${id}`)
    )
  })

  it.each([404, 500])(
    "TRN1: reads the week behind a full page of weeks home answers %i for, and each of those once it can",
    async (status) => {
      const store = keptWeeks(inMemoryStorage())
      const stuck = [52, 51, 50, 49].map((n) => ({
        ...week46(),
        id: `2026-w${n}`,
      }))
      expect(stuck).toHaveLength(WEEK_READS_PER_EXCHANGE)
      const { send, calls } = home([...stuck, week46()])
      let fails = true
      const failing: HomeCall = async (method, path, ...rest) => {
        const answer = await send(method, path, ...rest)
        const one = stuck.some(({ id }) => path === `/rust-weeks/${id}`)
        return fails && one ? { status, body: "" } : answer
      }
      await exchangeWeeks(store, failing)
      expect(store.held().weeks).toEqual([])
      await exchangeWeeks(store, failing)
      expect(store.held().weeks.map(({ week }) => week.id)).toEqual([
        QUILLMOSS_WEEK.id,
      ])
      fails = false
      calls.length = 0
      // The week it holds waits on its runs, so it takes a place too.
      await exchangeWeeks(store, failing)
      await exchangeWeeks(store, failing)
      for (const { id } of stuck)
        expect(calls).toContain(`GET /rust-weeks/${id}`)
    }
  )

  it.each([429, 503, null])(
    "TRN1: a week home answers %s for ends the exchange, and is the last the next one asks for",
    async (status) => {
      const store = keptWeeks(inMemoryStorage())
      const stuck = { ...week46(), id: "2026-w52" }
      const { send, calls } = home([stuck, week46()])
      const failing: HomeCall = async (method, path, ...rest) => {
        const answer = await send(method, path, ...rest)
        if (path !== "/rust-weeks/2026-w52") return answer
        // Home answered nothing.
        if (status === null) throw new Error("no answer")
        return { status, body: "" }
      }
      const run = async (): Promise<string> =>
        exchangeWeeks(store, failing).then(
          ({ kind }) => kind,
          () => "threw"
        )
      const ends = status === null ? "threw" : "failed"
      expect(await run()).toBe(ends)
      expect(calls).toEqual(["GET /rust-weeks", "GET /rust-weeks/2026-w52"])
      expect(await run()).toBe(ends)
      expect(store.held().weeks.map(({ week }) => week.id)).toEqual([
        QUILLMOSS_WEEK.id,
      ])
      expect(calls.at(-1)).toBe("GET /rust-weeks/2026-w52")
    }
  )

  it("says home forgot the phone, and keeps nothing, on a 401", async () => {
    const store = keptWeeks(inMemoryStorage())
    const send: HomeCall = () => Promise.resolve({ status: 401, body: "" })
    expect(await exchangeWeeks(store, send)).toEqual({ kind: "forgotten" })
    expect(store.held()).toEqual({ weeks: [], unread: [] })
  })
})

describe("a week with a TypeScript ticket (RR41)", () => {
  const [first, ...rest] = QUILLMOSS_WEEK.tickets
  if (first === undefined) throw new Error("the sample has a ticket")
  const ran = TYPESCRIPT_RUNS["TB-104"]
  const written = {
    ...week46(),
    week: {
      ...QUILLMOSS_WEEK,
      schema: WEEK_SCHEMA,
      tickets: [
        {
          ...first,
          language: "typescript",
          expect: { outcome: "throws" },
          ran,
        },
        ...rest,
      ].map((ticket) => ({
        ...ticket,
        forks: ticket.forks.map((fork) => ({ ...fork, options: OPTIONS })),
        academy: [EXERCISE],
      })),
    },
  }
  const recorded = { ended: "recorded", rustc: PRINTS } as const

  it("plays from the run it carries, and waits on home only for Rust", async () => {
    const store = keptWeeks(inMemoryStorage())
    const others = Object.fromEntries(rest.map(({ id }) => [id, [recorded]]))
    // An older home gave it to rustc too: that says nothing of it.
    const served = { ...written, runs: { ...others, [first.id]: [recorded] } }
    await exchangeWeeks(store, home([served]).send)
    const held = heldWeek(store.held(), written.id)
    const ticket = held?.week.tickets[0]
    if (!held || ticket === undefined) throw new Error("no week was kept")
    expect(runOf(held, ticket)).toEqual(ran)
    expect(held.runs[first.id]).toBeUndefined()
    const again = home([served])
    await exchangeWeeks(store, again.send)
    expect(again.calls).toEqual(["GET /rust-weeks"])
  })
})

describe("a week an older build couldn't read", () => {
  it("is asked for once more by a build that reads more, and kept", async () => {
    const storage = inMemoryStorage()
    storage.setItem(
      WEEKS_KEY,
      JSON.stringify({ weeks: [], unread: [`2026-w46@${SHA}`] })
    )
    const store = keptWeeks(storage)
    await exchangeWeeks(store, home([week46()]).send)
    expect(heldWeek(store.held(), "2026-w46")).not.toBeNull()
  })
})

describe("a week as home serves it, read whole (RR31)", () => {
  it("is held as an exchange would hold it fresh", async () => {
    const one = week46({ "QM-311": [{ ended: "recorded", rustc: PRINTS }] })
    const answer = await home([one]).send("GET", `/rust-weeks/${one.id}`)
    expect(heldFromHome(JSON.parse(answer.body))).toEqual({
      week: QUILLMOSS_WEEK,
      sha256: SHA,
      runs: { "QM-311": PRINTS },
      ended: [],
    })
  })
})
