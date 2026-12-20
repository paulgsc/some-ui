/**
 * A voice note heard by home while a screen waits (KP4, CLK9): the shop's
 * hunch and Clock's day each read their own reading through one wait.
 */
import { describe, expect, it } from "vitest"

import type { HearPorts, Reading } from "@/lib/home-hearing"
import { hearOnHome } from "@/lib/home-hearing"
import type { FastTracked } from "@/lib/home-link/fast-track"

const TIMING = { pollMs: 5, deadlineMs: 20 }
const LIVE = new AbortController().signal

function ports(
  tracks: Array<FastTracked>,
  heards: Array<Reading<string>>
): { ports: HearPorts<string>; tracked: () => number } {
  let clock = 0
  let tracked = 0
  return {
    ports: {
      fastTrack: (): Promise<FastTracked> => {
        tracked += 1
        return Promise.resolve(tracks.shift() ?? "asked")
      },
      read: () => Promise.resolve(heards.shift() ?? { kind: "notYet" }),
      wait: (ms): Promise<void> => {
        clock += ms
        return Promise.resolve()
      },
      now: () => clock,
    },
    tracked: () => tracked,
  }
}

describe("a take heard on home", () => {
  it("asks home to hear the take next until it holds it, then reads its words", async () => {
    const { ports: p, tracked } = ports(
      ["notHeld", "asked"],
      [
        { kind: "notHeld" },
        { kind: "notYet" },
        { kind: "heard", value: "where's my phone" },
      ]
    )
    expect(await hearOnHome("n1", p, LIVE, TIMING)).toEqual({
      kind: "heard",
      value: "where's my phone",
    })
    expect(tracked()).toBe(2)
  })

  it("says home has the take but hasn't heard it, once its time is up", async () => {
    const { ports: p } = ports(["asked"], [])
    expect(await hearOnHome("n1", p, LIVE, TIMING)).toEqual({ kind: "held" })
  })

  it("says a take home never said it holds is still on its way", async () => {
    const { ports: p } = ports(
      Array.from({ length: 9 }, () => "notHeld" as const),
      Array.from({ length: 9 }, () => ({ kind: "notHeld" }) as const)
    )
    expect(await hearOnHome("n1", p, LIVE, TIMING)).toEqual({ kind: "going" })
  })

  it("stops once the screen is gone", async () => {
    const gone = new AbortController()
    gone.abort()
    const { ports: p } = ports([], [])
    await expect(hearOnHome("n1", p, gone.signal, TIMING)).rejects.toThrow()
  })

  it("rejects when home can't give the words of a take it never said it holds", async () => {
    const away = ports(["notHeld"], [{ kind: "unreachable" }])
    await expect(hearOnHome("n1", away.ports, LIVE, TIMING)).rejects.toThrow()
  })

  it("says home holds a take it said it holds, though it can't give its words now", async () => {
    const away = ports(["asked"], [{ kind: "unreachable" }])
    expect(await hearOnHome("n1", away.ports, LIVE, TIMING)).toEqual({
      kind: "held",
    })
  })
  // An unpaired phone reads as a home that can't give its reading; a
  // reading this build can't read is never said as "not heard yet".
  it("reads an unpaired phone as home unable to give the reading", async () => {
    const before = ports(["notHeld"], [{ kind: "unpaired" }])
    await expect(hearOnHome("n1", before.ports, LIVE, TIMING)).rejects.toThrow()
    const held = ports(["asked"], [{ kind: "unpaired" }])
    expect(await hearOnHome("n1", held.ports, LIVE, TIMING)).toEqual({
      kind: "held",
    })
  })

  it("rejects a reading this phone can't read, held or not", async () => {
    for (const track of ["notHeld", "asked"] as const) {
      const odd = ports([track], [{ kind: "unreadable" }])
      await expect(hearOnHome("n1", odd.ports, LIVE, TIMING)).rejects.toThrow()
    }
  })
})
