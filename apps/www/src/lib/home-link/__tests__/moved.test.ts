/**
 * An open screen catches up with the other phone (HS8, #4277): the watch
 * over one home and two phones (`test-support/moved-world`), when it opens a socket and
 * when it doesn't, and how often it tells a screen to read.
 */
import { movedWorld } from "@/test-support/moved-world"
import { describe, expect, it, vi } from "vitest"

import { HOME_KINDS, NOT_KINDS } from "@/lib/home-link/kinds"
import { kindsWrittenBy } from "@/lib/home-link/kinds-written"
import { EVERY_MS } from "@/lib/home-link/moved"
import { FRESH_MS } from "@/lib/pull-refresh/policy"

const CLOCK = "PUT /clock/records/:id"
const PLAYED = "PUT /rust-round-log/sessions/:id"

/** Long enough to open a socket and make the read its opening asks for. */
const OPENED = EVERY_MS

describe("the watch for what moved on home", () => {
  it("has the other phone's open screen read within seconds, and not the writer's", async () => {
    const home = movedWorld()
    const reads = { a: vi.fn(), b: vi.fn() }
    home.phone("a").moved.watch("clock", reads.a)
    home.phone("b").moved.watch("clock", reads.b)
    await home.advance(OPENED * 2)
    const before = {
      a: reads.a.mock.calls.length,
      b: reads.b.mock.calls.length,
    }
    home.wrote("a", CLOCK)
    await home.advance(EVERY_MS)
    expect(reads.b).toHaveBeenCalledTimes(before.b + 1)
    expect(reads.a).toHaveBeenCalledTimes(before.a)
    expect(home.sockets.map((s) => s.url)).toEqual([
      "wss://home.example/ws/moved",
      "wss://home.example/ws/moved",
    ])
  })

  it("reads once more after its socket opens, for what moved before it did", async () => {
    const home = movedWorld()
    const read = vi.fn()
    home.phone("b").moved.watch("clock", read)
    await home.advance(EVERY_MS - 1)
    expect(read).not.toHaveBeenCalled()
    await home.advance(1)
    expect(read).toHaveBeenCalledTimes(1)
    // Idle, it asks home for nothing more.
    await home.advance(10 * 60_000)
    expect(read).toHaveBeenCalledTimes(1)
    expect(home.sockets).toHaveLength(1)
  })

  it("coming back to the front, reads once then and once after the socket opens, not twice at once", async () => {
    const home = movedWorld()
    const read = vi.fn()
    const phone = home.phone("b")
    const watching = phone.moved.watch("clock", read)
    await home.advance(OPENED * 2)
    phone.hide(true)
    await home.advance(60_000)
    read.mockClear()
    phone.hide(false)
    // The screen's own.
    watching.noted()
    await home.advance(EVERY_MS - 1)
    expect(read).not.toHaveBeenCalled()
    await home.advance(60_000)
    expect(read).toHaveBeenCalledTimes(1)
  })

  it("coming back again and again, reads once more only as the last read stops answering, and what moves meanwhile within seconds (#4572)", async () => {
    const home = movedWorld()
    let freshFor = FRESH_MS
    const read = vi.fn(() => (freshFor = FRESH_MS))
    const phone = home.phone("b")
    const pass = async (ms: number): Promise<void> => {
      freshFor = Math.max(0, freshFor - ms)
      await home.advance(ms)
    }
    phone.moved.watch("clock", read, () => freshFor)
    for (let n = 0; n < 5; n += 1) {
      phone.hide(true)
      phone.hide(false)
      await pass(2_000)
    }
    // Its screen reads as that one stops answering; this waits for that.
    await pass(FRESH_MS - 10_000)
    expect(read).not.toHaveBeenCalled()
    await pass(EVERY_MS * 2)
    expect(read).toHaveBeenCalledTimes(1)
    phone.hide(true)
    phone.hide(false)
    await pass(OPENED)
    expect(read).toHaveBeenCalledTimes(1)
    home.wrote("a", CLOCK)
    await pass(EVERY_MS)
    expect(read).toHaveBeenCalledTimes(2)
  })

  it("reads once more though a read under way as the socket opened ended whole since: it may have been asked before what moved (#4572)", async () => {
    const home = movedWorld()
    let freshFor = 0
    const read = vi.fn()
    const watching = home.phone("b").moved.watch("clock", read, () => freshFor)
    watching.noted()
    await home.advance(EVERY_MS / 2)
    freshFor = FRESH_MS
    await home.advance(EVERY_MS / 2)
    expect(read).toHaveBeenCalledTimes(1)
  })

  it("the screen's own read stands for what a socket opening asks, never for a kind known to have moved (#4572)", async () => {
    for (const isTold of [false, true]) {
      const home = movedWorld()
      const read = vi.fn()
      const watching = home
        .phone("b")
        .moved.watch("clock", read, () => FRESH_MS)
      await home.advance(EVERY_MS)
      read.mockClear()
      if (isTold) home.wrote("a", CLOCK)
      await home.advance(1)
      watching.noted()
      await home.advance(FRESH_MS + EVERY_MS)
      expect(read).toHaveBeenCalledTimes(isTold ? 1 : 0)
    }
  })

  it("makes at most one read each EVERY_MS of a long backlog, and one at its end", async () => {
    const home = movedWorld()
    const read = vi.fn()
    home.phone("b").moved.watch("clock", read)
    await home.advance(OPENED * 2)
    read.mockClear()
    for (let n = 0; n < 60; n += 1) {
      home.wrote("a", CLOCK)
      await home.advance(500)
    }
    // Thirty seconds of writes.
    expect(read.mock.calls.length).toBeLessThanOrEqual(30_000 / EVERY_MS + 1)
    const during = read.mock.calls.length
    home.wrote("a", CLOCK)
    await home.advance(EVERY_MS)
    expect(read.mock.calls.length).toBeGreaterThan(during)
  })

  it("tells only the kind that moved, and shares one socket between screens", async () => {
    const home = movedWorld()
    const { moved, open } = home.phone("b")
    const clock = vi.fn()
    const rounds = vi.fn()
    const clockWatch = moved.watch("clock", clock)
    const roundsWatch = moved.watch("roundLog", rounds)
    await home.advance(OPENED * 2)
    clock.mockClear()
    rounds.mockClear()
    home.wrote("a", PLAYED)
    await home.advance(EVERY_MS)
    expect(clock).not.toHaveBeenCalled()
    expect(rounds).toHaveBeenCalledTimes(1)
    expect(open()).toHaveLength(1)
    clockWatch.stop()
    expect(open()).toHaveLength(1)
    roundsWatch.stop()
    expect(open()).toHaveLength(0)
  })

  it("calls no screen that has gone, a read waiting for its turn included", async () => {
    const home = movedWorld()
    const read = vi.fn()
    const { moved } = home.phone("b")
    moved.watch("roundLog", vi.fn())
    const watching = moved.watch("clock", read)
    await home.advance(1)
    watching.stop()
    await home.advance(OPENED * 4)
    expect(read).not.toHaveBeenCalled()
  })

  it("holds no socket in the background or unpaired, and catches up on coming back", async () => {
    const home = movedWorld()
    const read = vi.fn()
    const phone = home.phone("b")
    phone.moved.watch("clock", read)
    await home.advance(OPENED * 2)
    phone.hide(true)
    expect(phone.open()).toHaveLength(0)
    home.wrote("a", CLOCK)
    await home.advance(60_000)
    read.mockClear()
    phone.hide(false)
    await home.advance(EVERY_MS)
    expect(read).toHaveBeenCalledTimes(1)
    phone.pair(null)
    await home.advance(10 * 60_000)
    expect(phone.open()).toHaveLength(0)
    phone.pair("b-p2")
    await home.advance(EVERY_MS)
    expect(phone.open()).toHaveLength(1)
  })

  it("opens once the pairing is known, when a screen opened before it was", async () => {
    const home = movedWorld()
    const phone = home.phone("b")
    phone.reading()
    phone.moved.watch("clock", vi.fn())
    await home.advance(EVERY_MS)
    expect(home.sockets).toHaveLength(0)
    phone.pair("b-p1")
    await home.advance(EVERY_MS)
    expect(phone.open()).toHaveLength(1)
  })

  it("asks less and less of a home that doesn't serve it, and at once when home is heard again", async () => {
    const home = movedWorld()
    home.reachable(false)
    const read = vi.fn()
    const phone = home.phone("b")
    phone.moved.watch("clock", read)
    await home.advance(60 * 60_000)
    // An hour: the doubling to five minutes, then one each five minutes.
    expect(home.sockets.length).toBeLessThan(25)
    expect(read).not.toHaveBeenCalled()
    const tried = home.sockets.length
    home.reachable(true)
    phone.back()
    await home.advance(1)
    expect(home.sockets).toHaveLength(tried + 1)
    expect(phone.open()).toHaveLength(1)
  })

  it("tries nothing while the link holds the phone away from home, once as a hold ends, and tells it when home answers (AW1)", async () => {
    const home = movedWorld()
    home.reachable(false)
    const phone = home.phone("b")
    phone.hold(true)
    phone.moved.watch("clock", vi.fn())
    await home.advance(60 * 60_000)
    expect(home.sockets).toHaveLength(0)
    for (const tries of [1, 2]) {
      phone.hold(false)
      await home.advance(0)
      expect(home.sockets).toHaveLength(tries)
      phone.hold(true)
      await home.advance(60 * 60_000)
      expect(home.sockets).toHaveLength(tries)
    }
    expect(phone.reached()).toBe(0)
    home.reachable(true)
    phone.hold(false)
    await home.advance(1)
    expect(phone.open()).toHaveLength(1)
    expect(phone.reached()).toBe(1)
  })

  it("stops, and asks for no other, when home speaks a version this build can't read", async () => {
    const home = movedWorld()
    const phone = home.phone("b")
    phone.moved.watch("clock", vi.fn())
    await home.advance(OPENED)
    home.says(JSON.stringify({ type: "moved", v: 2, what: [] }))
    phone.back()
    await home.advance(60 * 60_000)
    expect(home.sockets).toHaveLength(1)
    expect(phone.open()).toHaveLength(0)
  })

  it("reads everything open when it can't say which kind moved", async () => {
    const home = movedWorld()
    const read = vi.fn()
    home
      .phone("b", { kindsOf: () => Promise.reject(new Error("no module")) })
      .moved.watch("roundLog", read)
    await home.advance(OPENED * 2)
    read.mockClear()
    home.wrote("a", CLOCK)
    await home.advance(EVERY_MS)
    expect(read).toHaveBeenCalledTimes(1)
  })
})

describe("kindsWrittenBy", () => {
  it("names each kind by any of its writes, and none for a route no kind writes by", () => {
    for (const [id, kind] of Object.entries(HOME_KINDS))
      for (const route of kind.writes)
        expect([...kindsWrittenBy([route])]).toEqual([id])
    expect(kindsWrittenBy(Object.keys(NOT_KINDS))).toEqual(new Set())
  })
})
