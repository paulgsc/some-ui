import { movedWorld } from "@/test-support/moved-world"
/**
 * TP1 (#4048, HOME-STATE HS1), Clock's half: two phones, each with its own
 * storage, its own link and its own records, against one home. What one
 * phone said reaches the other's fold at the other's next read, whichever
 * order the writes and reads come in, a phone offline then back, two reads
 * asked at once and a reset phone included; neither phone's own records are
 * kept twice or let go; and a stretch one phone sensed stays with it.
 */
import type { HomeCall } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import { fold } from "@/lib/clock/fold"
import {
  CLOCK_BEGAN,
  clockCopy,
  clockRecordsIn,
  DAYS_A_PAGE,
  pagesOf,
} from "@/lib/clock/home-records"
import type { ClockRecord } from "@/lib/clock/record"
import { isClockRecord } from "@/lib/clock/record"
import { utcInstantOf } from "@/lib/clock/time"
import type { Day } from "@/lib/clock/types"
import { sendClockRecords } from "@/lib/home-link/clock-send"
import type { Pairing } from "@/lib/home-link/model"
import { EVERY_MS } from "@/lib/home-link/moved"
import type { Asked } from "@/lib/home-link/while-busy"

import { ONE_OF_EACH } from "./one-of-each"
import { at, orderings, said } from "./world"

const TODAY: Day = 1083

/** One home: every phone's records, kept once each, read by the days they're about. */
function oneHome(): {
  send: HomeCall
  ask: (page: readonly [Day, Day]) => Promise<Asked>
  asked: Array<readonly [Day, Day]>
  hold: (record: unknown) => void
} {
  const held = new Map<string, { readonly id: string; readonly day: number }>()
  const asked: Array<readonly [Day, Day]> = []
  const hold = (record: unknown): void => {
    if (
      typeof record === "object" &&
      record !== null &&
      "id" in record &&
      "day" in record &&
      typeof record.id === "string" &&
      typeof record.day === "number" &&
      !held.has(record.id)
    )
      held.set(record.id, { ...record, id: record.id, day: record.day })
  }
  const send: HomeCall = (method, _path, body) => {
    if (method !== "PUT" || typeof body !== "string")
      return Promise.resolve({ status: 405, body: "" })
    const record: unknown = JSON.parse(body)
    if (!isClockRecord(record))
      return Promise.resolve({ status: 422, body: "" })
    hold(record)
    return Promise.resolve({
      status: 200,
      body: JSON.stringify({ record: held.get(record.id), change: "added" }),
    })
  }
  const ask = ([from, until]: readonly [Day, Day]): Promise<Asked> => {
    asked.push([from, until])
    const records = [...held.values()].filter(
      (r) => r.day >= from && r.day < until
    )
    return Promise.resolve({
      kind: "answered",
      answer: { status: 200, body: JSON.stringify({ records }) },
    })
  }
  return { send, ask, asked, hold }
}

/** A check-in said on a phone: what the owner is doing now, on `day`. */
const saidOn = (id: string, day: Day, hour = 19): ClockRecord => ({
  id,
  kind: "check-in",
  day,
  recordedAt: utcInstantOf(at(day, hour)),
  body: said({ from: at(day, hour), kind: "practice", practice: "topik" }),
})

/** A stretch a phone sensed it was at home. */
const sensedOn = (id: string, day: Day): ClockRecord => ({
  id,
  kind: "mode",
  day,
  recordedAt: utcInstantOf(at(day, 8)),
  body: {
    path: "home",
    from: at(day, 7),
    until: at(day, 8),
    via: "link",
    recordedAt: at(day, 8),
    seq: 1,
  },
})

/** A stretch a phone sensed in the car. */
const drivenOn = (id: string, day: Day): ClockRecord => ({
  id,
  kind: "mode",
  day,
  recordedAt: utcInstantOf(at(day, 9)),
  body: {
    path: "car",
    from: at(day, 8),
    via: "bluetooth",
    recordedAt: at(day, 9),
    seq: 2,
  },
})

/** A plan for `day` a phone kept, as ONE_OF_EACH's, at `hour`. */
function plannedOn(id: string, day: Day, hour: number): ClockRecord {
  const plan = ONE_OF_EACH.find((r) => r.kind === "plan")
  if (plan === undefined) throw new Error("ONE_OF_EACH keeps a plan")
  return {
    ...plan,
    id,
    day,
    recordedAt: utcInstantOf(at(day, hour)),
    body: { ...plan.body, madeAt: at(day, hour) },
  }
}

/** A phone: its own records, sent home under its own pairing, and its copy of home's. */
function phone(
  name: string,
  home: ReturnType<typeof oneHome>,
  today: { day: Day } = { day: TODAY },
  paired: { now: Pairing } = { now: { kind: "paired", id: `${name}-p1` } }
): {
  own: Array<ClockRecord>
  say: (record: ClockRecord) => void
  send: () => Promise<unknown>
  read: () => Promise<void>
  copied: () => ReadonlyArray<string>
  sees: () => ReadonlyArray<string>
  plan: (day: Day) => unknown
  storage: ReturnType<typeof inMemoryStorage>
} {
  const storage = inMemoryStorage()
  const own: Array<ClockRecord> = []
  const copy = clockCopy({
    key: `${name}:home-copy`,
    storage: () => storage,
    ask: home.ask,
    own: () => new Set(own.map((r) => r.id)),
    today: () => today.day,
    inFront: () => true,
    pairing: () => paired.now,
    watchPairing: () => (): void => undefined,
  })
  return {
    own,
    storage,
    say: (record) => own.push(record),
    send: () => sendClockRecords(home.send, own, storage, name),
    read: copy.refresh,
    copied: () => copy.held().map((r) => r.id),
    sees: () =>
      fold(own, [], [], clockRecordsIn(copy.held()))
        .happened.checkIns.map((c) => String(c.from))
        .sort(),
    plan: (day) => fold(own, [], [], clockRecordsIn(copy.held())).planOn(day),
  }
}

describe("TP1: a record one phone sends home reaches the other's screens", () => {
  it("shows phone A's check-in on phone B at B's next read, beside B's own, and keeps none of B's twice", async () => {
    const home = oneHome()
    const a = phone("a", home)
    const b = phone("b", home)
    a.say(saidOn("a1", TODAY, 9))
    b.say(saidOn("b1", TODAY, 11))
    await a.send()
    await b.send()
    expect(b.sees()).toEqual([String(at(TODAY, 11))])
    await b.read()
    expect(b.sees()).toEqual([String(at(TODAY, 9)), String(at(TODAY, 11))])
    expect(b.copied()).toEqual(["a1"])
  })

  it("holds in every order of A's write and send and B's read", async () => {
    type Step = "a-says" | "a-sends" | "b-reads"
    for (const order of orderings<Step>(["a-says", "a-sends", "b-reads"])) {
      const home = oneHome()
      const a = phone("a", home)
      const b = phone("b", home)
      for (const s of order) {
        if (s === "a-says") a.say(saidOn("a1", TODAY))
        if (s === "a-sends") await a.send()
        if (s === "b-reads") await b.read()
      }
      // The record reaches B at the read after it went home, never later.
      const wentBefore =
        order.indexOf("a-says") < order.indexOf("a-sends") &&
        order.indexOf("a-sends") < order.indexOf("b-reads")
      expect(b.sees().length, order.join(" ")).toBe(wentBefore ? 1 : 0)
      await a.send()
      await b.read()
      expect(b.sees(), order.join(" ")).toEqual([String(at(TODAY, 19))])
    }
  })

  it("shows B a shift A kept about a day weeks ahead", async () => {
    const home = oneHome()
    const a = phone("a", home)
    const b = phone("b", home)
    a.say(saidOn("a-ahead", TODAY + 20))
    await a.send()
    await b.read()
    expect(b.copied()).toEqual(["a-ahead"])
  })

  it("reaches B from a phone that was offline, about days B already read, within the week", async () => {
    const home = oneHome()
    const today = { day: TODAY }
    const a = phone("a", home)
    const b = phone("b", home, today)
    await b.read()
    // A said it three days back, away from home, and sends it two days on.
    a.say(saidOn("a1", TODAY - 3))
    today.day = TODAY + 2
    await a.send()
    await b.read()
    expect(b.sees()).toEqual([String(at(TODAY - 3, 19))])
  })

  it("gives a reset phone every record home holds, its own sent before included", async () => {
    const home = oneHome()
    const a = phone("a", home)
    a.say(saidOn("a1", CLOCK_BEGAN + 1))
    a.say(saidOn("a2", TODAY))
    await a.send()
    const fresh = phone("a-again", home)
    await fresh.read()
    expect(fresh.sees()).toHaveLength(2)
  })

  it("leaves a stretch another phone sensed with that phone", async () => {
    const home = oneHome()
    const a = phone("a", home)
    const b = phone("b", home)
    a.say(sensedOn("a-home", TODAY))
    a.say(saidOn("a1", TODAY))
    await a.send()
    await b.read()
    expect(b.copied()).toEqual(["a1"])
  })

  it("keeps the other phone's saying when one phone corrects its own of the same minute and order", async () => {
    const home = oneHome()
    const a = phone("a", home)
    const b = phone("b", home)
    const minute = at(TODAY, 9)
    const first = (id: string, hour: number): ClockRecord => ({
      id,
      kind: "check-in",
      day: TODAY,
      recordedAt: utcInstantOf(minute),
      body: said({
        from: at(TODAY, hour),
        kind: "practice",
        practice: "topik",
        recordedAt: minute,
        seq: 0,
      }),
    })
    // Each phone's first saying, in one minute, neither having read the other.
    a.say(first("a1", 7))
    b.say(first("b1", 8))
    await a.send()
    await b.send()
    await a.read()
    await b.read()
    // B corrects its own: it was an hour later.
    b.say({
      id: "b1-fix",
      kind: "check-in",
      day: TODAY,
      recordedAt: utcInstantOf(at(TODAY, 10)),
      body: said({
        from: at(TODAY, 9),
        kind: "practice",
        practice: "topik",
        recordedAt: at(TODAY, 10),
        seq: 1,
        replaces: { recordedAt: minute, seq: 0 },
      }),
    })
    await b.send()
    await a.read()
    const shown = [String(at(TODAY, 7)), String(at(TODAY, 9))]
    expect(b.sees()).toEqual(shown)
    expect(a.sees()).toEqual(shown)
  })

  it("resolves two sayings of one minute and order on a reset phone the same whatever order home holds them in, keeping both", async () => {
    const minute = at(TODAY, 9)
    const saying = (
      id: string,
      hour: number,
      seq: number,
      replaces?: number
    ): ClockRecord => ({
      id,
      kind: "check-in",
      day: TODAY,
      recordedAt: utcInstantOf(minute + seq),
      body: said({
        from: at(TODAY, hour),
        kind: "practice",
        practice: "topik",
        recordedAt: replaces === undefined ? minute : minute + 1,
        seq,
        ...(replaces === undefined
          ? {}
          : { replaces: { recordedAt: minute, seq: replaces } }),
      }),
    })
    const shownOn = async (
      order: ReadonlyArray<ClockRecord>
    ): Promise<ReadonlyArray<string>> => {
      const home = oneHome()
      for (const r of order) home.hold(r)
      const fresh = phone("reset", home)
      await fresh.read()
      return fresh.sees()
    }
    const a = saying("a1", 7, 0)
    const b = saying("b1", 8, 0)
    const fix = saying("x-fix", 10, 1, 0)
    expect(await shownOn([a, b, fix])).toEqual(await shownOn([b, a, fix]))
    expect(await shownOn([a, b, fix])).toHaveLength(2)
  })

  it("takes the car's stretch another phone sensed, as the owner's (C2533)", async () => {
    const home = oneHome()
    const a = phone("a", home)
    const b = phone("b", home)
    a.say(drivenOn("a-car", TODAY))
    await a.send()
    await b.read()
    expect(b.copied()).toEqual(["a-car"])
  })

  it("shows both phones the same plan for a day each planned before reading the other", async () => {
    const home = oneHome()
    const a = phone("a", home)
    const b = phone("b", home)
    a.say(plannedOn("a-plan", TODAY, 7))
    b.say(plannedOn("b-plan", TODAY, 8))
    await a.send()
    await b.send()
    await a.read()
    await b.read()
    // The later of two plans of one version, on both: the same day shown.
    expect(a.plan(TODAY)).toMatchObject({ madeAt: at(TODAY, 8) })
    expect(a.plan(TODAY)).toEqual(b.plan(TODAY))
  })

  it("shows nothing of a home once paired with another or unpaired, and reads the new one from the start", async () => {
    const first = oneHome()
    const a = phone("a", first)
    a.say(saidOn("a1", CLOCK_BEGAN + 1))
    await a.send()
    const paired: { now: Pairing } = { now: { kind: "paired", id: "b-1" } }
    const second = oneHome()
    const asked = { home: first }
    const b = phone(
      "b",
      {
        ...first,
        ask: (page) => asked.home.ask(page),
      },
      { day: TODAY },
      paired
    )
    await b.read()
    expect(b.copied()).toEqual(["a1"])
    // The account deleted: unpaired, nothing of the old home shows.
    paired.now = { kind: "unpaired" }
    expect(b.copied()).toEqual([])
    // Paired again, with a home that holds another record from Clock's start.
    second.hold(saidOn("c1", CLOCK_BEGAN + 2))
    asked.home = second
    paired.now = { kind: "paired", id: "b-2" }
    expect(b.copied()).toEqual([])
    await b.read()
    expect(b.copied()).toEqual(["c1"])
  })

  it("asks home once for two reads asked at once, and then once more", async () => {
    const home = oneHome()
    const b = phone("b", home)
    await Promise.all([b.read(), b.read(), b.read()])
    // The first read, a page from Clock's beginning, and one read again after it.
    const first = pagesOf(null, TODAY)
    expect(home.asked.slice(0, first.length)).toEqual(first)
    expect(home.asked).toHaveLength(first.length + 1)
  })

  it("keeps a record of a kind this build doesn't know, for a build that does", async () => {
    const home = oneHome()
    home.hold({ id: "n1", kind: "newer", day: TODAY, body: {} })
    const b = phone("b", home)
    await b.read()
    expect(b.copied()).toEqual(["n1"])
    expect(b.sees()).toEqual([])
  })

  it("reads from Clock's beginning a page at a time, then from a week before the last day read", () => {
    const first = pagesOf(null, CLOCK_BEGAN + 100)
    expect(first[0]?.[0]).toBe(CLOCK_BEGAN)
    expect(first.at(-1)?.[1]).toBe(CLOCK_BEGAN + 152)
    for (const [from, until] of first)
      expect(until - from).toBeLessThanOrEqual(DAYS_A_PAGE)
    // One page: a week back, and the weeks ahead a fact can fall on.
    expect(pagesOf(TODAY, TODAY)).toEqual([[TODAY - 9, TODAY + 52]])
    // A read reaches no further than the day it ran, however far it asked.
    expect(pagesOf(TODAY + 40, TODAY)).toEqual([[TODAY - 9, TODAY + 52]])
    // A day after the last read is still one page.
    expect(pagesOf(TODAY - 1, TODAY)).toEqual([[TODAY - 10, TODAY + 52]])
  })
})

describe("HS8 (#4277): what one phone marks shows on the other's open screen", () => {
  it("shows A's check-in on B's open Clock within seconds, with B touching nothing", async () => {
    const home = oneHome()
    const live = movedWorld()
    const a = phone("a", home)
    const b = phone("b", home)
    live.phone("b").moved.watch("clock", () => void b.read())
    await b.read()
    await live.advance(EVERY_MS * 2)
    const idle = home.asked.length
    a.say(saidOn("a1", TODAY, 9))
    await a.send()
    live.wrote("a", "PUT /clock/records/:id")
    await live.advance(EVERY_MS)
    expect(b.sees()).toEqual([String(at(TODAY, 9))])
    expect(home.asked).toHaveLength(idle + 1)
    // And nothing more is asked while neither marks anything.
    await live.advance(10 * 60_000)
    expect(home.asked).toHaveLength(idle + 1)
  })
})
