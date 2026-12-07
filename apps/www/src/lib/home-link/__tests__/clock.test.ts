/**
 * Clock's records go home (#3705, CLK2), against a home kept in memory that
 * answers as `clock_record` is to (the server half, asked of the coordinator
 * on #3705): a PUT stores a record under its id once (200 added, then 200
 * unchanged for the same record, 409 for another), echoing it as stored; a
 * GET of a range of days answers them in day, time and id order; nothing
 * else is a route.
 */
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { canonicalJson, inMemoryStorage } from "@some-ui/core-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ONE_OF_EACH } from "@/lib/clock/__tests__/one-of-each"
import { isClockRecord } from "@/lib/clock/record"
import type * as ClockSend from "@/lib/home-link/clock-send"
import { readSent } from "@/lib/home-link/sent"

type Home = {
  readonly send: HomeCall
  readonly calls: Array<string>
  /** Home's rows, by id, each as stored. */
  readonly rows: Map<string, string>
  /** Whether home keeps Clock records at all (an older home doesn't). */
  keeps: boolean
}

/** SQLite's order for text: by code unit, as `ORDER BY` on home sorts it. */
const binary = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

const RECORDS = /^\/clock\/records\/([^/?]+)$/
const RANGE = /^\/clock\/records\?from=(-?\d+)&until=(-?\d+)$/

function home(): Home {
  const rows = new Map<string, string>()
  const calls: Array<string> = []
  const answer = (status: number, body: unknown): HomeAnswer => ({
    status,
    body: JSON.stringify(body),
  })
  const made: Home = {
    calls,
    rows,
    keeps: true,
    send: (method, path, body) => {
      calls.push(`${method} ${path}`)
      if (!made.keeps) return Promise.resolve(answer(404, {}))
      const one = RECORDS.exec(path)
      if (method === "PUT" && one !== null && typeof body === "string") {
        const id = decodeURIComponent(one[1])
        const held = rows.get(id)
        if (held !== undefined && held !== body)
          return Promise.resolve(answer(409, {}))
        rows.set(id, body)
        return Promise.resolve(
          answer(200, {
            record: JSON.parse(body),
            change: held === undefined ? "added" : "unchanged",
          })
        )
      }
      const range = RANGE.exec(path)
      if (method === "GET" && range !== null) {
        const [from, until] = [Number(range[1]), Number(range[2])]
        const records = [...rows.values()]
          .map((text): unknown => JSON.parse(text))
          .filter(isClockRecord)
          .filter((r) => r.day >= from && r.day < until)
          .sort(
            (a, b) =>
              a.day - b.day ||
              binary(a.recordedAt, b.recordedAt) ||
              binary(a.id, b.id)
          )
        return Promise.resolve(answer(200, { records }))
      }
      return Promise.resolve(answer(405, {}))
    },
  }
  return made
}

// A fresh module each test: the refusals kept for the page load are its own.
let sendClockRecords: typeof ClockSend.sendClockRecords
let HOME_KEEPS_TUNES: typeof ClockSend.HOME_KEEPS_TUNES
beforeEach(async () => {
  vi.resetModules()
  ;({ sendClockRecords, HOME_KEEPS_TUNES } = await import(
    "@/lib/home-link/clock-send"
  ))
})

/** What goes home today: every record but a tune, which waits (CLK11). */
const GOING = ONE_OF_EACH.filter((r) => r.kind !== "tune")

const dayOn = async (at: Home, day: number): Promise<unknown> => {
  const back = await at.send(
    "GET",
    `/clock/records?from=${String(day)}&until=${String(day + 1)}`
  )
  return JSON.parse(back.body)
}

describe("CLR4: a day recorded on the phone reads back the same on home", () => {
  it("sends every kind of record once, and home's day holds them as kept", async () => {
    const at = home()
    const storage = inMemoryStorage()
    expect(await sendClockRecords(at.send, ONE_OF_EACH, storage, "p1")).toEqual(
      {
        kind: "synced",
      }
    )
    const day0 = ONE_OF_EACH.filter((r) => r.day === 0)
    // Home's order: by time, then id; c1 was said last.
    expect(await dayOn(at, 0)).toEqual({
      records: ["d1", "e1", "p1", "s1", "w1", "c1"].map((id) =>
        day0.find((r) => r.id === id)
      ),
    })
    expect(Object.keys(readSent(storage, "p1").clock)).toHaveLength(
      GOING.length
    )
  })

  it("never sends a record home holds as it is, and sends all again to another home", async () => {
    const at = home()
    const storage = inMemoryStorage()
    await sendClockRecords(at.send, ONE_OF_EACH, storage, "p1")
    at.calls.length = 0
    await sendClockRecords(at.send, ONE_OF_EACH, storage, "p1")
    expect(at.calls).toEqual([])
    const other = home()
    await sendClockRecords(other.send, ONE_OF_EACH, storage, "p2")
    expect(other.rows.size).toBe(GOING.length)
  })
})

describe("CLR5: what home doesn't take stays on the phone, waiting", () => {
  it("a home with no Clock records yet ends the run quietly: asked once, nothing refused or held, every record waiting", async () => {
    const at = home()
    at.keeps = false
    const storage = inMemoryStorage()
    expect(await sendClockRecords(at.send, ONE_OF_EACH, storage, "p1")).toEqual(
      {
        kind: "synced",
      }
    )
    expect(at.calls).toHaveLength(1)
    expect(readSent(storage, "p1").clock).toEqual({})
    at.keeps = true
    await sendClockRecords(at.send, ONE_OF_EACH, storage, "p1")
    expect(at.rows.size).toBe(GOING.length)
  })

  it("a record home holds otherwise is refused and not counted as held; the rest go", async () => {
    const at = home()
    const first = ONE_OF_EACH[0]
    at.rows.set(first.id, canonicalJson({ ...first, day: 9 }))
    const storage = inMemoryStorage()
    expect(await sendClockRecords(at.send, ONE_OF_EACH, storage, "p1")).toEqual(
      {
        kind: "failed",
        why: "refused",
      }
    )
    const held = readSent(storage, "p1").clock
    expect(held[first.id]).toBeUndefined()
    expect(Object.keys(held)).toHaveLength(GOING.length - 1)
    // Never rewritten, so never taken: not offered again this page load.
    at.calls.length = 0
    expect(await sendClockRecords(at.send, ONE_OF_EACH, storage, "p1")).toEqual(
      {
        kind: "synced",
      }
    )
    expect(at.calls).toEqual([])
    // Another home is offered it: the refusal was this home's.
    const other = home()
    await sendClockRecords(other.send, ONE_OF_EACH, storage, "p2")
    expect(other.rows.has(first.id)).toBe(true)
  })
})

describe("CLB3: a tune waits on the phone until home keeps the kind", () => {
  const TUNE = ONE_OF_EACH.filter((r) => r.kind === "tune")

  it("home doesn't keep tunes yet", () => {
    expect(HOME_KEEPS_TUNES).toBe(false)
  })

  it("held back, the rest go, and the next run asks home nothing: it neither stops on it nor tries it again", async () => {
    expect(TUNE).toHaveLength(1)
    const at = home()
    const storage = inMemoryStorage()
    // The tune first, so a run that stopped on it would send nothing.
    const kept = [...TUNE, ...GOING]
    expect(await sendClockRecords(at.send, kept, storage, "p1")).toEqual({
      kind: "synced",
    })
    expect(at.calls.some((c) => c.includes("/t1"))).toBe(false)
    expect(at.rows.size).toBe(GOING.length)
    at.calls.length = 0
    expect(await sendClockRecords(at.send, kept, storage, "p1")).toEqual({
      kind: "synced",
    })
    expect(at.calls).toEqual([])
  })

  it("once home keeps them, the tunes kept meanwhile go on the next run", async () => {
    const at = home()
    const storage = inMemoryStorage()
    await sendClockRecords(at.send, ONE_OF_EACH, storage, "p1")
    at.calls.length = 0
    await sendClockRecords(at.send, ONE_OF_EACH, storage, "p1", true)
    expect(at.calls).toEqual(["PUT /clock/records/t1"])
    expect(Object.keys(readSent(storage, "p1").clock)).toHaveLength(
      ONE_OF_EACH.length
    )
  })
})
