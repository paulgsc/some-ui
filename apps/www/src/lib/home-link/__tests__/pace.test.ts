/**
 * The one pace every request to home takes a turn on (AD3, HERD1, `../pace`).
 */
import { fakeClock } from "@/test-support/fake-clock"
import { inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import type { PaceMemory } from "@/lib/home-link/pace"
import {
  BURST,
  createPace,
  MS_PER_REQUEST,
  storedPace,
} from "@/lib/home-link/pace"

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0))

/** A page's store, kept between the pages a test opens on it. */
function memory(): PaceMemory {
  const kept = storedPace(inMemoryStorage())
  if (kept === null) throw new Error("a store was handed in")
  return kept
}

describe("the pace", () => {
  it("paces every request so that the phone never empties a bucket of 20 that refills one each 2 s: BURST at once, then one each 2 s, whoever asks (AD3, HERD1)", async () => {
    const clock = fakeClock()
    const pace = createPace(clock)
    // The smallest bucket home may keep (two digits, a refill of one each
    // 2 s at most this slow, past which home's own 429 paces it).
    const size = 20
    let bucket = size
    let filled = 0
    let lowest = bucket
    let went = 0
    const take = (urgent: boolean): Promise<void> =>
      pace.turn(urgent).then(() => {
        bucket =
          Math.min(size, bucket + (clock.now() - filled) / MS_PER_REQUEST) - 1
        filled = clock.now()
        lowest = Math.min(lowest, bucket)
        went += 1
      })
    const pass = async (ms: number): Promise<void> => {
      clock.pass(ms)
      await settle()
    }
    const turns = Array.from({ length: BURST + 3 }, (_, i) => take(i % 3 === 0))
    await settle()
    expect(went).toBe(BURST)
    await pass(MS_PER_REQUEST - 1)
    expect(went).toBe(BURST)
    await pass(1)
    expect(went).toBe(BURST + 1)
    await pass(2 * MS_PER_REQUEST)
    expect(went).toBe(BURST + 3)
    await Promise.all(turns)
    // Left alone, it refills to the burst and no further.
    await pass(600_000)
    const again = Array.from({ length: BURST + 1 }, (_, i) => take(i % 2 === 0))
    await settle()
    expect(went).toBe(BURST + 3 + BURST)
    await pass(MS_PER_REQUEST)
    await Promise.all(again)
    expect(lowest).toBeGreaterThanOrEqual(0)
  })

  it("gives the person's turn ahead of every drain turn waiting", async () => {
    const clock = fakeClock()
    const pace = createPace(clock)
    const order: Array<string> = []
    await Promise.all(Array.from({ length: BURST }, () => pace.turn(false)))
    const drain = Array.from({ length: 3 }, (_, i) =>
      pace.turn(false).then(() => order.push(`drain ${String(i)}`))
    )
    const read = pace.turn(true).then(() => order.push("read"))
    clock.pass(MS_PER_REQUEST)
    await settle()
    expect(order).toEqual(["read"])
    clock.pass(3 * MS_PER_REQUEST)
    await Promise.all([read, ...drain])
    expect(order).toEqual(["read", "drain 0", "drain 1", "drain 2"])
  })

  it("gives what a screen brings its turn after the person's and before the drain's, whenever each asked, and no side lets go of it (HERD9)", async () => {
    const clock = fakeClock()
    const pace = createPace(clock, null)
    await Promise.all(Array.from({ length: BURST }, () => pace.turn(false)))
    const order: Array<string> = []
    const left = pace
      .turn(false)
      .then((went) => order.push(`left ${String(went)}`))
    const screen = pace.screenTurn().then(() => order.push("screen"))
    pace.leave(false)
    pace.leave(true)
    const drain = pace.turn(false).then(() => order.push("drain"))
    const tap = pace.turn(true).then(() => order.push("tap"))
    await left
    clock.pass(3 * MS_PER_REQUEST)
    await Promise.all([screen, drain, tap])
    expect(order).toEqual(["left false", "tap", "screen", "drain"])
  })

  it("lets one side's waiting turns go, and keeps the other's", async () => {
    const clock = fakeClock()
    const pace = createPace(clock)
    await Promise.all(Array.from({ length: BURST }, () => pace.turn(false)))
    const drain = pace.turn(false)
    const read = pace.turn(true)
    pace.leave(false)
    await expect(drain).resolves.toBe(false)
    clock.pass(MS_PER_REQUEST)
    await expect(read).resolves.toBe(true)
  })

  it("after home's 429, has no burst left: what waits goes one each 2 s (HERD1)", async () => {
    const clock = fakeClock()
    const pace = createPace(clock)
    await pace.turn(false)
    pace.spend(null)
    let went = 0
    const herd = Array.from({ length: 5 }, () =>
      pace.turn(false).then(() => {
        went += 1
      })
    )
    await settle()
    expect(went).toBe(0)
    for (let n = 1; n <= 5; n += 1) {
      clock.pass(MS_PER_REQUEST)
      await settle()
      expect(went).toBe(n)
    }
    await Promise.all(herd)
  })

  it("is kept across page loads: a page opened right after a burst gets no new one (HERD1)", async () => {
    const kept = memory()
    const clock = fakeClock(1_000_000)
    const first = createPace(clock, kept)
    await Promise.all(Array.from({ length: BURST }, () => first.turn(false)))
    // The app closed and opened again, a second later.
    clock.pass(1_000)
    const second = createPace(clock, kept)
    let went = 0
    const turns = Array.from({ length: 3 }, () =>
      second.turn(false).then(() => {
        went += 1
      })
    )
    await settle()
    expect(went).toBe(0)
    clock.pass(MS_PER_REQUEST)
    await settle()
    expect(went).toBe(1)
    clock.pass(2 * MS_PER_REQUEST)
    await Promise.all(turns)
    // A page opened long after finds the burst whole again, and no more.
    clock.pass(600_000)
    const third = createPace(clock, kept)
    let later = 0
    void Promise.all(
      Array.from({ length: BURST + 1 }, () =>
        third.turn(false).then(() => {
          later += 1
        })
      )
    )
    await settle()
    expect(later).toBe(BURST)
  })

  it("across page loads, a wall clock frozen or set back neither stalls the new page nor gives it a burst; one jumped forward gives at most the burst (HERD1, #3491)", async () => {
    /** A page loaded at wall time `wall`, its own clock starting at 0. */
    const pageAt = (
      wall: () => number,
      kept: PaceMemory
    ): {
      pace: ReturnType<typeof createPace>
      own: ReturnType<typeof fakeClock>
    } => {
      const own = fakeClock()
      return {
        pace: createPace({ now: wall, since: own.now, after: own.after }, kept),
        own,
      }
    }
    const spent = async (kept: PaceMemory, wall: number): Promise<void> => {
      const { pace } = pageAt(() => wall, kept)
      await Promise.all(Array.from({ length: BURST }, () => pace.turn(false)))
    }
    const AT = 1_793_611_800_000
    for (const [what, later] of [
      ["frozen", AT],
      ["set back an hour", AT - 3_600_000],
    ] as const) {
      const kept = memory()
      await spent(kept, AT)
      // Opened again on a wall clock `what`: the burst is still spent, and
      // the page's own clock gives the next turn one pace on.
      const { pace, own } = pageAt(() => later, kept)
      let went = 0
      const turns = Array.from({ length: 3 }, () =>
        pace.turn(false).then(() => {
          went += 1
        })
      )
      await settle()
      expect(went, what).toBe(0)
      own.pass(MS_PER_REQUEST)
      await settle()
      expect(went, what).toBe(1)
      own.pass(2 * MS_PER_REQUEST)
      await Promise.all(turns)
    }
    // Jumped forward a day between loads: the wall says the bucket refilled,
    // and the most it gives is the burst (HERD1's Tolerance).
    const kept = memory()
    await spent(kept, AT)
    const { pace } = pageAt(() => AT + 86_400_000, kept)
    let went = 0
    void Promise.all(
      Array.from({ length: BURST + 1 }, () =>
        pace.turn(false).then(() => {
          went += 1
        })
      )
    )
    await settle()
    expect(went).toBe(BURST)
  })

  it("trusts nothing odd kept: a clock set back, more turns than the burst, or no number", async () => {
    const clock = fakeClock(1_000)
    const odd = memory()
    odd.write({ turns: 500, at: 9_999_999 })
    const pace = createPace(clock, odd)
    let went = 0
    void Promise.all(
      Array.from({ length: BURST + 1 }, () =>
        pace.turn(false).then(() => {
          went += 1
        })
      )
    )
    await settle()
    expect(went).toBe(BURST)

    const storage = inMemoryStorage()
    const stored = storedPace(storage)
    expect(stored?.read()).toBeNull()
    storage.setItem("home-link:pace", "{not json")
    expect(stored?.read()).toBeNull()
    storage.setItem("home-link:pace", JSON.stringify({ turns: "3", at: 1 }))
    expect(stored?.read()).toBeNull()
    stored?.write({ turns: 3, at: 1 })
    expect(stored?.read()).toEqual({ turns: 3, at: 1 })
    expect(storedPace(null)).toBeNull()
  })

  it("after home's 429, keeps to home's own rate: Retry-After added between requests, the burst as much smaller, for a day (HERD1)", async () => {
    const kept = memory()
    const clock = fakeClock(1_000_000)
    const pace = createPace(clock, kept)
    await pace.turn(false)
    // Home (RATE_LIMIT 10: one back each 6 s) fell 4 s short; a 2 s pace
    // learns at most 2 s more (4 s), and the next 429 the rest.
    pace.spend(4_000)
    pace.spend(2_000)
    let went = 0
    const take = (): Promise<void> =>
      pace.turn(false).then(() => {
        went += 1
      })
    const two = [take(), take()]
    clock.pass(MS_PER_REQUEST)
    await settle()
    expect(went).toBe(0)
    clock.pass(6_000 - MS_PER_REQUEST)
    await settle()
    expect(went).toBe(1)
    clock.pass(6_000)
    await Promise.all(two)
    expect(went).toBe(2)
    // Left alone, the burst refills only to its share of home's smaller bucket.
    clock.pass(3_600_000)
    const page = createPace(clock, kept)
    let burst = 0
    void Promise.all(
      Array.from({ length: BURST }, () =>
        page.turn(false).then(() => {
          burst += 1
        })
      )
    )
    await settle()
    expect(burst).toBe(Math.floor((BURST * MS_PER_REQUEST) / 6_000))
    page.leave(false)
    // A day on, it is home's default pace again.
    clock.pass(24 * 3_600_000)
    const later = createPace(clock, kept)
    let whole = 0
    void Promise.all(
      Array.from({ length: BURST }, () =>
        later.turn(false).then(() => {
          whole += 1
        })
      )
    )
    await settle()
    expect(whole).toBe(BURST)
  })

  it("learns nothing from a wait shorter than one turn of the pace: home's bucket emptied by a burst, not a slower refill (HERD1)", async () => {
    const clock = fakeClock()
    const pace = createPace(clock)
    pace.spend(1_000)
    let went = 0
    const two = [0, 1].map(() =>
      pace.turn(false).then(() => {
        went += 1
      })
    )
    clock.pass(MS_PER_REQUEST)
    await settle()
    expect(went).toBe(1)
    clock.pass(MS_PER_REQUEST)
    await Promise.all(two)
    expect(went).toBe(2)
  })

  it("keeps a learned pace kept with a clock since set back, as learned just now (HERD1)", async () => {
    const kept = memory()
    kept.write({ turns: 0, at: 0, learned: { ms: 8_000, at: 9_999_999 } })
    const clock = fakeClock(1_000)
    const pace = createPace(clock, kept)
    let went = false
    const turn = pace.turn(false).then(() => {
      went = true
    })
    clock.pass(MS_PER_REQUEST)
    await settle()
    expect(went).toBe(false)
    clock.pass(8_000)
    await turn
    expect(went).toBe(true)
  })
})
