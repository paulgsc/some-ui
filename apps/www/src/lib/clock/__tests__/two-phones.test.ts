/**
 * TP1 (#4048), Clock's half: two phones, each with its own storage, its own
 * link and its own records, against one home. What one phone said reaches
 * the other's fold at the other's next read, whichever order the writes and
 * reads come in, a phone offline then back, two reads in flight and a reset
 * phone included; and neither phone's own records are let go for it.
 */
import type { HomeCall } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import { fold } from "@/lib/clock/fold"
import type { HomeRecords } from "@/lib/clock/home-records"
import {
  CLOCK_BEGAN,
  homeRecordsKept,
  NO_HOME_RECORDS,
  pagesOf,
  DAYS_A_PAGE,
  withPage,
} from "@/lib/clock/home-records"
import type { ClockRecord } from "@/lib/clock/record"
import { isClockRecord } from "@/lib/clock/record"
import { utcInstantOf } from "@/lib/clock/time"
import type { Day } from "@/lib/clock/types"
import { sendClockRecords } from "@/lib/home-link/clock-send"
import type { Asked } from "@/lib/home-link/while-busy"

import { at, orderings, said } from "./world"

const TODAY: Day = 1083

/** One home: every phone's records, kept once each, read by the days they're about. */
function oneHome(): {
  send: HomeCall
  ask: (from: Day, until: Day) => Promise<Asked>
  asked: Array<readonly [Day, Day]>
} {
  const held = new Map<string, ClockRecord>()
  const asked: Array<readonly [Day, Day]> = []
  const send: HomeCall = (method, _path, body) => {
    if (method !== "PUT" || typeof body !== "string")
      return Promise.resolve({ status: 405, body: "" })
    const record: unknown = JSON.parse(body)
    if (!isClockRecord(record))
      return Promise.resolve({ status: 422, body: "" })
    if (!held.has(record.id)) held.set(record.id, record)
    return Promise.resolve({
      status: 200,
      body: JSON.stringify({ record: held.get(record.id), change: "added" }),
    })
  }
  const ask = (from: Day, until: Day): Promise<Asked> => {
    asked.push([from, until])
    const records = [...held.values()].filter(
      (r) => r.day >= from && r.day < until
    )
    return Promise.resolve({
      kind: "answered",
      answer: { status: 200, body: JSON.stringify({ records }) },
    })
  }
  return { send, ask, asked }
}

/** A check-in said on a phone: what the owner is doing now, on `day`. */
const saidOn = (id: string, day: Day, hour = 19): ClockRecord => ({
  id,
  kind: "check-in",
  day,
  recordedAt: utcInstantOf(at(day, hour)),
  body: said({ from: at(day, hour), kind: "practice", practice: "topik" }),
})

/** A phone: its own records, sent home under its own pairing, and what it last read of home. */
function phone(
  name: string,
  home: ReturnType<typeof oneHome>,
  today: { day: Day } = { day: TODAY }
): {
  own: Array<ClockRecord>
  say: (record: ClockRecord) => void
  send: () => Promise<unknown>
  read: () => Promise<void>
  sees: () => ReadonlyArray<string>
} {
  const storage = inMemoryStorage()
  const fromHome = homeRecordsKept(`${name}:home`, {
    storage: () => storage,
    ask: home.ask,
    today: () => today.day,
  })
  const own: Array<ClockRecord> = []
  return {
    own,
    say: (record) => own.push(record),
    send: () => sendClockRecords(home.send, own, storage, name),
    read: fromHome.refresh,
    sees: () =>
      fold(own, [], [], fromHome.value().records)
        .happened.checkIns.map((c) => `${String(c.from)}`)
        .sort(),
  }
}

describe("TP1: a record one phone sends home reaches the other's screens", () => {
  it("shows phone A's check-in on phone B at B's next read, and B's own beside it", async () => {
    const home = oneHome()
    const a = phone("a", home)
    const b = phone("b", home)
    a.say(saidOn("a1", TODAY, 9))
    b.say(saidOn("b1", TODAY, 11))
    await a.send()
    expect(b.sees()).toEqual([String(at(TODAY, 11))])
    await b.read()
    expect(b.sees()).toEqual([String(at(TODAY, 9)), String(at(TODAY, 11))])
  })

  it("holds in every order of A's write and send, B's read, and B's second read", async () => {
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

  it("never lets go of what was kept for a later answer that lacks it, nor of the phone's own unsent", async () => {
    const page = [saidOn("a1", TODAY)]
    const once = withPage(NO_HOME_RECORDS, page, TODAY + 2)
    const again = withPage(once, [], TODAY + 2)
    expect(again).toBe(once)
    const b = phone("b", oneHome())
    b.say(saidOn("b1", TODAY))
    await b.read()
    expect(b.sees()).toEqual([String(at(TODAY, 19))])
  })

  it("keeps both answers of two reads in flight, whichever lands first", () => {
    const x = [saidOn("x", TODAY)]
    const y = [saidOn("y", TODAY - 1)]
    const ids = (k: HomeRecords): ReadonlyArray<string> =>
      k.records.map((r) => r.id).sort()
    const xy = withPage(withPage(NO_HOME_RECORDS, x, TODAY + 2), y, TODAY + 1)
    const yx = withPage(withPage(NO_HOME_RECORDS, y, TODAY + 1), x, TODAY + 2)
    expect(ids(xy)).toEqual(["x", "y"])
    expect(ids(yx)).toEqual(["x", "y"])
    expect(xy.until).toBe(yx.until)
  })

  it("reads from Clock's beginning a page at a time, then from a week before the last day read", () => {
    const first = pagesOf(NO_HOME_RECORDS, CLOCK_BEGAN + 100)
    expect(first[0]?.[0]).toBe(CLOCK_BEGAN)
    expect(first.at(-1)?.[1]).toBe(CLOCK_BEGAN + 102)
    for (const [from, until] of first)
      expect(until - from).toBeLessThanOrEqual(DAYS_A_PAGE)
    const later = pagesOf({ records: [], until: TODAY + 2 }, TODAY)
    expect(later).toEqual([[TODAY - 7, TODAY + 2]])
  })
})
