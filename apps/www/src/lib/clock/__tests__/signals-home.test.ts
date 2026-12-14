/**
 * @vitest-environment jsdom
 */
import type { HomeAnswer } from "@some-ui/core-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Asked } from "@/lib/home-link/while-busy"

import { ONE_OF_EACH } from "./one-of-each"

const home: {
  next: Asked | null
  asked: Array<[number, number]>
} = vi.hoisted(() => ({ next: null, asked: [] }))

vi.mock("@/lib/home-link/clock-read", () => ({
  askClockRecords: (from: number, until: number): Promise<Asked> => {
    home.asked.push([from, until])
    return Promise.resolve(home.next ?? { kind: "unreachable" })
  },
}))

const answered = (body: unknown): Asked => {
  const answer: HomeAnswer = { status: 200, body: JSON.stringify(body) }
  return { kind: "answered", answer }
}

const ALARM = ONE_OF_EACH.find((r) => r.kind === "alarm")

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  home.next = null
  home.asked = []
})

describe("Clock keeps the phones' signals home last gave", () => {
  it("keeps only the signals of home's answer, about yesterday to tomorrow, for the next time Clock opens", async () => {
    home.next = answered({ records: ONE_OF_EACH })
    const alarms = await import("@/lib/clock/signals-home")
    await alarms.refreshHeardSignals()
    expect(alarms.heardSignals()).toEqual([ALARM])
    expect(home.asked).toHaveLength(1)
    const [from, until] = home.asked[0] ?? [0, 0]
    expect(until - from).toBe(3)
    vi.resetModules()
    const reopened = await import("@/lib/clock/signals-home")
    expect(reopened.heardSignals()).toEqual([ALARM])
  })

  it("replaces them with a newer answer, none included", async () => {
    home.next = answered({ records: ONE_OF_EACH })
    const alarms = await import("@/lib/clock/signals-home")
    await alarms.refreshHeardSignals()
    home.next = answered({ records: [] })
    await alarms.refreshHeardSignals()
    expect(alarms.heardSignals()).toEqual([])
  })

  it.each<[string, Asked]>([
    ["away from home", { kind: "unreachable" }],
    ["busy", { kind: "busy" }],
    ["not paired", { kind: "unpaired" }],
    ["refusing", { kind: "answered", answer: { status: 403, body: "{}" } }],
    [
      "answering with something that isn't records",
      { kind: "answered", answer: { status: 200, body: '{"seasons":[]}' } },
    ],
  ])("leaves the last ones when home is %s", async (_, asked) => {
    home.next = answered({ records: ONE_OF_EACH })
    const alarms = await import("@/lib/clock/signals-home")
    await alarms.refreshHeardSignals()
    home.next = asked
    await alarms.refreshHeardSignals()
    expect(alarms.heardSignals()).toEqual([ALARM])
  })
})
