/**
 * Two phones on one home (HOME-STATE HS4, #4050): a LeetType session or a
 * sitting of Rust Rounds' cards played on one phone counts on the other at
 * its next read, once, whichever order it was played, sent and read in; and
 * each phone keeps and sends its own alone. Each phone has its own storage
 * and pairing; both send by their real lanes and read by the real asks.
 */
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { inMemoryStorage, isRecord } from "@some-ui/core-utils"
import type { SessionEvent } from "@some-ui/leetype"
// A test's own import: nothing here ships.
// oxlint-disable-next-line lazy-registry/no-eager-registry-import
import { createSessionLogStore, finishedSessions } from "@some-ui/leetype"
import { keptGoing, keptRounds } from "@some-ui/rust-rounds"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { HomeCopy } from "@/lib/home-link/home-copy"
import { leetypeCopy } from "@/lib/home-link/leetype-copy"
import { emptyLogReport, sendLog } from "@/lib/home-link/leetype-log"
import {
  askLeetypeSession,
  askLeetypeSessions,
  askRoundSitting,
  askRoundSittings,
} from "@/lib/home-link/logs-read"
import { roundLogCopy } from "@/lib/home-link/round-log-copy"
import { sendRustKept } from "@/lib/home-link/rust-kept"

const link = vi.hoisted((): { send: unknown; away: boolean } => ({
  send: null,
  away: false,
}))

vi.mock("@/lib/home-link/index", async (original) => ({
  ...(await original<object>()),
  homeLink: (): unknown => ({
    subscribe: () => (): void => undefined,
    keep: async (
      run: (send: unknown) => Promise<unknown>
    ): Promise<unknown> => {
      if (link.away) throw new Error("no answer")
      return { kind: "done", value: await run(link.send) }
    },
  }),
}))

const json = (body: unknown, status = 200): HomeAnswer => ({
  status,
  body: JSON.stringify(body),
})

/** One home for both logs, answering as paulgsc/server's two modules do. */
function oneHome(): { send: HomeCall; asked: Array<string> } {
  const events = new Map<string, Array<{ id: string; at: string }>>()
  const sittings = new Map<string, { text: string; revision: number }>()
  const asked: Array<string> = []
  const put = (path: ReadonlyArray<string>, text: string): HomeAnswer => {
    const body: unknown = JSON.parse(text)
    if (!isRecord(body)) return json({}, 422)
    if (path[0] === "leetype") {
      const event = { ...body, id: String(body.id), at: String(body.at) }
      const held = events.get(path[2] ?? "") ?? []
      if (!held.some(({ id }) => id === event.id)) held.push(event)
      events.set(path[2] ?? "", held)
      return json({ change: "added", event })
    }
    const id = path[2] ?? ""
    const revision = (sittings.get(id)?.revision ?? 0) + 1
    sittings.set(id, { text, revision })
    return json({ change: "added", id, revision }, 201)
  }
  const get = (path: ReadonlyArray<string>): HomeAnswer => {
    const id = path.at(2)
    if (path[0] === "leetype") {
      if (id !== undefined)
        return path[3] === "events"
          ? json({ session: id, events: events.get(id) ?? [] })
          : json({}, 404)
      return json({
        sessions: [...events].map(([session, held]) => ({
          session,
          file: null,
          firstAt: held[0]?.at,
          lastAt: held.at(-1)?.at,
          events: held.length,
        })),
      })
    }
    if (id !== undefined) {
      const held = sittings.get(id)
      return held === undefined
        ? json({}, 404)
        : { status: 200, body: held.text }
    }
    return json({
      sessions: [...sittings].map(([each, { revision }]) => ({
        id: each,
        startedAt: "2026-12-20T09:00:00.000Z",
        revision,
        sha256: `${each}-${String(revision)}`,
        writtenAt: `2026-12-20T09:00:0${String(revision)}.000Z`,
      })),
    })
  }
  return {
    asked,
    send: (method, path, body): Promise<HomeAnswer> => {
      const parts = path.split("/").slice(1).map(decodeURIComponent)
      if (method === "GET") asked.push(path)
      return Promise.resolve(
        method === "PUT" && typeof body === "string"
          ? put(parts, body)
          : get(parts)
      )
    },
  }
}

const ports = (
  storage: Storage,
  name: string
): Pick<
  Parameters<typeof leetypeCopy>[0],
  "key" | "storage" | "inFront" | "pairing" | "watchPairing"
> => ({
  key: "copy",
  storage: () => storage,
  inFront: () => true,
  pairing: () => ({ kind: "paired", id: name }),
  watchPairing: () => (): void => undefined,
})

type Phone = {
  /** Plays session `id`, `more` steps of it. */
  readonly play: (id: string, more?: number) => void
  readonly send: () => Promise<unknown>
  readonly read: () => Promise<void>
  /** What the screens count: each session by id, with how much it holds. */
  readonly counts: () => Readonly<Record<string, number>>
  /** What this phone's own log keeps. */
  readonly own: () => ReadonlyArray<string>
  readonly copy: HomeCopy
}

const FILE = "thread-1"

function leetypePhone(name: string, home: { send: HomeCall }): Phone {
  const storage = inMemoryStorage()
  const log = (): ReadonlyArray<SessionEvent> =>
    createSessionLogStore(storage).getSnapshot().log
  const own = (): ReadonlyArray<string> => [
    ...new Set(log().map(({ session }) => session)),
  ]
  const copy = leetypeCopy({
    ...ports(storage, name),
    askList: askLeetypeSessions,
    askOne: askLeetypeSession,
    own: () => new Set(own()),
  })
  return {
    copy,
    own,
    play: (id, more = 1): void => {
      const store = createSessionLogStore(storage)
      const held = store
        .getSnapshot()
        .log.filter(({ session }) => session === id).length
      const at = (n: number): string =>
        new Date(Date.UTC(2026, 11, 20, 9, 0, n)).toISOString()
      if (held === 0) {
        const start = { id: `${id}-0`, at: at(0), session: id, file: FILE }
        const ended = { ...start, id: `${id}-end`, screen: "s02" }
        store.append({
          ...start,
          type: "started",
          form: "full",
          declaredMinutes: 10,
        })
        store.append({ ...ended, at: at(1), type: "ended", how: "left" })
      }
      for (let n = 0; n < more; n += 1)
        store.append({
          id: `${id}-${String(held + n)}-parked`,
          at: at(2 + held + n),
          session: id,
          file: FILE,
          screen: "s02",
          type: "parked",
        })
    },
    send: () => sendLog(finishedSessions(log()), home.send, emptyLogReport()),
    read: copy.refresh,
    counts: (): Readonly<Record<string, number>> => {
      const { known } = createSessionLogStore(
        storage,
        copy.held()
      ).getSnapshot()
      const counts: Record<string, number> = {}
      for (const { session, type } of known)
        if (type === "parked") counts[session] = (counts[session] ?? 0) + 1
      return counts
    },
  }
}

function roundsPhone(name: string, home: { send: HomeCall }): Phone {
  const storage = inMemoryStorage()
  const log = (): ReturnType<ReturnType<typeof keptRounds>["open"]>["log"] =>
    keptRounds(storage).open().log
  const own = (): ReadonlyArray<string> => log().sessions.map(({ id }) => id)
  const copy = roundLogCopy({
    ...ports(storage, name),
    askList: askRoundSittings,
    askOne: askRoundSitting,
    own: () => new Set(own()),
  })
  return {
    copy,
    own,
    play: (id, more = 1): void => {
      const held =
        log().sessions.find((each) => each.id === id)?.cards.length ?? 0
      for (let n = held; n < held + more; n += 1)
        keptRounds(storage).append(
          { id, startedAt: "2026-12-20T09:00:00.000Z" },
          {
            kind: "card",
            guessedWrong: false,
            event: {
              round: "indexing-01",
              card: `c${String(n)}`,
              at: new Date(Date.UTC(2026, 11, 20, 9, n)).toISOString(),
              picked: null,
              note: null,
              refines: null,
              skipped: false,
              rustc: null,
            },
          }
        )
    },
    send: () =>
      sendRustKept(home.send, keptGoing(storage, 0, true), storage, name),
    read: copy.refresh,
    counts: (): Readonly<Record<string, number>> => {
      const counts: Record<string, number> = {}
      for (const { id, cards } of log().sessions) counts[id] = cards.length
      for (const { id, cards } of copy.held())
        counts[id] = Array.isArray(cards) ? cards.length : -1
      return counts
    },
  }
}

const orders = <T>(xs: ReadonlyArray<T>): Array<Array<T>> =>
  xs.length === 0
    ? [[]]
    : xs.flatMap((x, i) =>
        orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r])
      )

beforeEach(() => {
  link.away = false
})

describe.each([
  ["LeetType's sessions", leetypePhone],
  ["the sittings of Rust Rounds' cards", roundsPhone],
])("%s, on two phones", (_name, phone) => {
  const pair = (): { a: Phone; b: Phone; home: ReturnType<typeof oneHome> } => {
    const home = oneHome()
    link.send = home.send
    return { a: phone("a", home), b: phone("b", home), home }
  }

  it("count on both, once each, in every order of playing, sending and reading", async () => {
    const steps = ["a-plays", "a-sends", "b-plays", "b-sends", "b-reads"]
    for (const order of orders(steps)) {
      const { a, b } = pair()
      for (const step of order) {
        if (step === "a-plays") a.play("a1", 2)
        if (step === "b-plays") b.play("b1", 1)
        if (step === "a-sends") await a.send()
        if (step === "b-sends") await b.send()
        if (step === "b-reads") await b.read()
      }
      for (const each of [a, b]) await each.send()
      for (const each of [a, b]) {
        await each.read()
        await each.read()
        expect(each.counts(), order.join(" ")).toEqual({ a1: 2, b1: 1 })
      }
      expect([a.own(), b.own()], order.join(" ")).toEqual([["a1"], ["b1"]])
      expect(b.copy.held().map(({ id }) => id)).toEqual(["a1"])
    }
  })

  it("count in full once one read part way has gone on", async () => {
    const { a, b } = pair()
    a.play("a1", 1)
    await a.send()
    await b.read()
    expect(b.counts()).toEqual({ a1: 1 })
    a.play("a1", 2)
    await a.send()
    await b.read()
    expect(b.counts()).toEqual({ a1: 3 })
  })

  it("keep what this phone hasn't sent through every read, and say the same with home away", async () => {
    const { a, b } = pair()
    a.play("a1")
    await a.send()
    b.play("b1", 2)
    await b.read()
    link.away = true
    await b.read()
    expect(b.counts()).toEqual({ a1: 1, b1: 2 })
    expect(b.own()).toEqual(["b1"])
  })

  it("come back to a reset phone, its own from before among them", async () => {
    const { a, home } = pair()
    a.play("a1", 2)
    await a.send()
    const again = phone("a-again", home)
    await again.read()
    expect(again.counts()).toEqual({ a1: 2 })
    expect(again.own()).toEqual([])
  })

  it("cost one ask of home once nothing is new", async () => {
    const { a, b, home } = pair()
    a.play("a1")
    await a.send()
    await b.read()
    home.asked.length = 0
    await b.read()
    expect(home.asked).toHaveLength(1)
  })
})
