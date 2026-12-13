/**
 * @vitest-environment jsdom
 *
 * The car's runtime (`sensed-car`) over a fake phone (#3907): it keeps what
 * the phone holds and lets it go only once kept, and reads again when the
 * phone couldn't yet vouch for what is open.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { CarRead } from "@/lib/car-link"

const phone: {
  reads: Array<CarRead>
  drained: Array<number>
  calls: number
} = vi.hoisted(() => ({ reads: [], drained: [], calls: 0 }))

vi.mock("@/lib/build-profile", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  MOBILE_APP: true,
}))

vi.mock("@/lib/car-link", () => ({
  readCar: (): Promise<{ status: "succeeded"; value: CarRead }> => {
    phone.calls += 1
    const value = phone.reads.shift() ?? { ended: [], open: null }
    return Promise.resolve({ status: "succeeded" as const, value })
  },
  drainCar: (through: number): void => {
    phone.drained.push(through)
  },
  watchCar: () => (): void => undefined,
}))

const kept: { records: Array<unknown>; next: string } = vi.hoisted(() => ({
  records: [],
  next: "kept",
}))

vi.mock("@/lib/clock/records", () => ({
  clockRecords: (): ReadonlyArray<unknown> => kept.records,
  keepClockRecord: (r: unknown): string => {
    if (kept.next !== "kept") return kept.next
    kept.records.push(r)
    return "kept"
  },
}))

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

beforeEach(() => {
  vi.useFakeTimers()
  phone.reads = []
  phone.drained = []
  phone.calls = 0
  kept.records = []
  kept.next = "kept"
  vi.resetModules()
})
afterEach(() => {
  vi.useRealTimers()
})

const T = new Date(2026, 11, 13, 9, 0).getTime()

describe("the car's runtime", () => {
  it("keeps an ended stretch, then lets the phone go of it", async () => {
    phone.reads = [
      {
        ended: [{ from: T, until: T + 30 * 60_000, unknown: false }],
        open: null,
      },
    ]
    const { startSensingCar } = await import("@/lib/clock/sensed-car")
    const stop = startSensingCar()
    await flush()
    expect(kept.records).toHaveLength(1)
    expect(phone.drained).toEqual([T + 30 * 60_000])
    stop()
  })

  it("lets nothing go when a keep fails, so the next read keeps it", async () => {
    kept.next = "full"
    phone.reads = [
      {
        ended: [{ from: T, until: T + 30 * 60_000, unknown: false }],
        open: null,
      },
    ]
    const { startSensingCar } = await import("@/lib/clock/sensed-car")
    const stop = startSensingCar()
    await flush()
    expect(kept.records).toHaveLength(0)
    expect(phone.drained).toEqual([])
    stop()
  })

  it("reads again once the phone's grace has passed", async () => {
    phone.reads = [{ ended: [], open: T, lookAgainMs: 90_000 }]
    const { startSensingCar } = await import("@/lib/clock/sensed-car")
    const stop = startSensingCar()
    await flush()
    expect(phone.calls).toBe(1)
    await vi.advanceTimersByTimeAsync(90_000)
    await flush()
    expect(phone.calls).toBe(2)
    stop()
  })

  it("reads nothing more once sensing stops, though a read was waiting", async () => {
    phone.reads = [
      { ended: [], open: T, lookAgainMs: 90_000 },
      { ended: [], open: T, lookAgainMs: 90_000 },
    ]
    const { startSensingCar } = await import("@/lib/clock/sensed-car")
    const stop = startSensingCar()
    await flush()
    expect(phone.calls).toBe(1)
    stop()
    await vi.advanceTimersByTimeAsync(180_000)
    await flush()
    expect(phone.calls).toBe(1)
  })
})
