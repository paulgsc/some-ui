/** One report at a time, and what home kept remembered across launches (#4345). */
import type { KeyedStorage } from "@some-ui/core-utils"
import { inMemoryStorage, isRecord, jsonOf } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import type { Ended, PhoneRunning } from "@/lib/phone-running/model"
import { reportOf } from "@/lib/phone-running/model"
import type { Running, RunningPorts } from "@/lib/phone-running/runtime"
import { createRunning } from "@/lib/phone-running/runtime"

const withGames = (games: number): PhoneRunning =>
  reportOf({
    build: null,
    builtAt: null,
    waiting: { "voiceNotes:game": games },
    refused: {},
    uncounted: [],
    room: { usedPercent: 10, notKept: [] },
    off: [],
    failures: {},
  })

type Phone = {
  games: number
  answer: Ended
  pairing: string | null
  version: string | null
  storage: KeyedStorage | null
  now: number
  sent: Array<number>
  reads: number
}

const phone = (over: Partial<Phone> = {}): Phone => ({
  games: 1,
  answer: { kind: "answered", status: 204 },
  pairing: "p",
  version: null,
  storage: inMemoryStorage(),
  now: Date.UTC(2026, 11, 30, 12),
  sent: [],
  reads: 0,
  ...over,
})

const launch = (on: Phone, over: Partial<RunningPorts> = {}): Running =>
  createRunning({
    read: () => {
      on.reads += 1
      return Promise.resolve(withGames(on.games))
    },
    send: (body) => {
      on.sent.push(
        Number(/"voiceNotes:game":(\d+)/.exec(body)?.[1] ?? Number.NaN)
      )
      return Promise.resolve(on.answer)
    },
    pairing: () => on.pairing,
    version: () => on.version,
    storage: () => on.storage,
    now: () => on.now,
    ...over,
  })

const settled = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve))

describe("telling home how a phone is running", () => {
  it("tells it once until it changes, a new launch included", async () => {
    const on = phone()
    const first = launch(on)
    await first.tell()
    await first.tell()
    await launch(on).tell()
    expect(on.sent).toEqual([1])
    on.games = 2
    await launch(on).tell()
    expect(on.sent).toEqual([1, 2])
  })

  it("says what is left once it has tried to send, then once a day though nothing changed, and keeps what it last said else (#4582)", async () => {
    const on = phone()
    const sent: Array<unknown> = []
    const over: Partial<RunningPorts> = {
      read: (_, { tried, before, today }) =>
        Promise.resolve({
          ...withGames(on.games),
          ...(tried
            ? {
                oldest: {
                  "voiceNotes:game": before["voiceNotes:game"] ?? today,
                },
              }
            : {}),
        }),
      send: (body) => {
        const report = jsonOf(body)
        sent.push(isRecord(report) ? report.oldest : null)
        return Promise.resolve(on.answer)
      },
    }
    const first = launch(on, over)
    await first.tell()
    await first.tell(true)
    const day = { "voiceNotes:game": "2026-12-30" }
    expect(sent).toEqual([undefined, day])
    // Opened again the same day: nothing to say, before a try or after it.
    const again = launch(on, over)
    await again.tell()
    await again.tell(true)
    expect(sent).toHaveLength(2)
    on.now += 24 * 60 * 60_000
    const next = launch(on, over)
    await next.tell()
    expect(sent).toHaveLength(2)
    await next.tell(true)
    expect(sent).toEqual([undefined, day, day])
    // One asked for before a try, while one after it is under way, says no less.
    on.games = 2
    await Promise.all([next.tell(true), next.tell()])
    expect(sent.slice(3)).toEqual([day])
  })

  it("tells it on a phone whose page storage refuses every write", async () => {
    const on = phone({
      storage: {
        ...inMemoryStorage(),
        getItem: () => null,
        setItem: () => {
          throw new Error("full")
        },
      },
    })
    const teller = launch(on)
    await teller.tell()
    await teller.tell()
    expect(on.sent).toEqual([1])
    expect(teller.owes()).toBeNull()
  })

  it("owes what home didn't answer, and sends the phone as it is by then", async () => {
    const on = phone({ answer: { kind: "unreachable" } })
    const teller = launch(on)
    await teller.tell()
    expect(teller.owes()).toBe("send")
    on.answer = { kind: "answered", status: 204 }
    on.games = 5
    await teller.tell()
    expect(on.sent).toEqual([1, 5])
    expect(teller.owes()).toBeNull()
  })

  it("asks a home that refused it no more until home is another version, or the app starts again", async () => {
    const on = phone({
      answer: { kind: "answered", status: 404 },
      version: "v1",
    })
    const teller = launch(on)
    await teller.tell()
    on.games = 2
    await teller.tell()
    expect(on.sent).toEqual([1])
    expect(teller.owes()).toBe("version")
    on.version = "v2"
    await teller.tell()
    expect(on.sent).toEqual([1, 2])
    // An updated app, or a home changed under the same version.
    on.answer = { kind: "answered", status: 204 }
    await launch(on).tell()
    expect(on.sent).toEqual([1, 2, 2])
  })

  it("tells the phone as it is now once a report under way ends", async () => {
    const on = phone()
    const held: Array<string> = []
    let answer: (ended: Ended) => void = () => undefined
    const teller = launch(on, {
      send: (body) => {
        held.push(body)
        return new Promise((resolve) => {
          answer = resolve
        })
      },
    })
    const done = teller.tell()
    await settled()
    on.games = 9
    void teller.tell()
    void teller.tell()
    answer({ kind: "answered", status: 204 })
    await settled()
    expect(held).toHaveLength(2)
    answer({ kind: "answered", status: 204 })
    await done
    expect(held[1]).toContain('"voiceNotes:game":9')
  })

  it("never takes one home's answer for another's", async () => {
    const on = phone()
    const teller = launch(on, {
      send: () => {
        on.sent.push(on.games)
        on.pairing = "q"
        return Promise.resolve({ kind: "answered", status: 204 })
      },
    })
    await teller.tell()
    await teller.tell()
    expect(on.sent).toEqual([1, 1])
  })

  it("sends a home no report counted under the pairing before it", async () => {
    const on = phone()
    const read: Array<string> = []
    const teller = launch(on, {
      read: (pairing) => {
        read.push(pairing)
        // Paired anew while the first is read: this home holds none of it.
        if (pairing === "p") on.pairing = "q"
        return Promise.resolve(withGames(pairing === "p" ? 0 : 7))
      },
    })
    await teller.tell()
    expect(read).toEqual(["p", "q"])
    expect(on.sent).toEqual([7])

    on.pairing = "p"
    const unpaired = launch(on, {
      read: () => {
        on.pairing = null
        return Promise.resolve(withGames(3))
      },
    })
    await unpaired.tell()
    expect(on.sent).toEqual([7])
  })

  it("does nothing while unpaired, and goes on after a read that failed", async () => {
    const on = phone({ pairing: null })
    await launch(on).tell()
    expect(on.reads).toBe(0)
    on.pairing = "p"
    let broken = true
    const teller = launch(on, {
      read: () =>
        broken
          ? Promise.reject(new Error("no"))
          : Promise.resolve(withGames(1)),
    })
    await teller.tell()
    expect(on.sent).toEqual([])
    broken = false
    await teller.tell()
    expect(on.sent).toEqual([1])
  })
})
