/**
 * @vitest-environment jsdom
 *
 * What the phone makes, kept by the page (`signals-phone`, and the wake
 * alarm switch's `alarm-phone`) over a fake phone (C2254): each record the
 * phone holds is kept under the phone's id, the phone drops only those kept,
 * and one Clock won't keep is never dropped.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ONE_OF_EACH } from "./one-of-each"

const ALARM = ONE_OF_EACH.find((r) => r.kind === "alarm")

const phone: {
  held: Array<unknown>
  drained: Array<Array<string>>
  turned: Array<boolean>
} = vi.hoisted(() => ({ held: [], drained: [], turned: [] }))

vi.mock("@/lib/build-profile", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  MOBILE_APP: true,
}))

type Ok<T> = Promise<{ status: "succeeded"; value: T }>

const ok = <T>(value: T): Ok<T> =>
  Promise.resolve({ status: "succeeded" as const, value })

/** The id of a record the phone holds, or null. */
const idOf = (r: unknown): string | null =>
  typeof r === "object" && r !== null && "id" in r && typeof r.id === "string"
    ? r.id
    : null

vi.mock("@/lib/device-signals", () => ({
  lookSignals: (): Ok<Array<unknown>> => ok([...phone.held]),
  turnAlarm: (on: boolean): Ok<Array<unknown>> => {
    phone.turned.push(on)
    return ok([...phone.held])
  },
  readAlarmSignal: (): Ok<{ on: boolean; sentClosedAt: null }> =>
    ok({ on: false, sentClosedAt: null }),
  drainSignals: (ids: ReadonlyArray<string>): Ok<undefined> => {
    phone.drained.push([...ids])
    phone.held = phone.held.filter((r) => !ids.includes(idOf(r) ?? ""))
    return ok(undefined)
  },
  watchSignals: () => (): void => undefined,
  READ_DEADLINE_MS: 10_000,
}))

const reported: Array<unknown> = vi.hoisted(() => [])
vi.mock("@some-ui/intent-kit", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  reportFailure: (failure: unknown): void => {
    reported.push(failure)
  },
}))

const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  phone.held = []
  phone.drained = []
  phone.turned = []
  reported.length = 0
})

describe("the phone's wake alarm, kept by the page", () => {
  it("keeps what the phone holds at the page's start, then lets the phone drop it", async () => {
    phone.held = [ALARM]
    const runtime = await import("@/lib/clock/signals-phone")
    const records = await import("@/lib/clock/records")
    const stop = runtime.startReadingSignals()
    await flush()
    expect(records.clockRecords()).toEqual([ALARM])
    expect(phone.drained).toEqual([["al1"]])
    expect(phone.held).toEqual([])
    stop()
  })

  it("keeps one already kept as it is, and lets it go", async () => {
    const records = await import("@/lib/clock/records")
    if (ALARM !== undefined) records.keepClockRecord(ALARM)
    const runtime = await import("@/lib/clock/signals-phone")
    expect(runtime.keepHeld([ALARM])).toEqual(["al1"])
    expect(records.clockRecords()).toHaveLength(1)
  })

  it("leaves on the phone, and reports, a record it won't keep", async () => {
    const runtime = await import("@/lib/clock/signals-phone")
    const taken = { ...ALARM, body: { recordedAt: 1, seq: 9 } }
    const records = await import("@/lib/clock/records")
    if (ALARM !== undefined) records.keepClockRecord(ALARM)
    expect(runtime.keepHeld([{ kind: "alarm" }, taken])).toEqual([])
    expect(reported).toHaveLength(2)
  })

  it("turns the switch on and keeps what the phone read at once", async () => {
    phone.held = [ALARM]
    const runtime = await import("@/lib/clock/alarm-phone")
    await runtime.readWakeAlarm()
    await runtime.turnWakeAlarm(true)
    expect(phone.turned).toEqual([true])
    expect(runtime.wakeAlarmSwitch()).toMatchObject({ at: "shown", on: true })
    expect(phone.drained).toEqual([["al1"]])
  })
})

describe("WT1: what the wake alarm says while it waits", () => {
  it("says reading and turning, each a brief wait, and nothing once shown", async () => {
    const { alarmWaiting } = await import("@/lib/clock/alarm-phone")
    const { DEVICE_SIGNALS_WORDS: W } =
      await import("@/lib/device-signals/words")
    const reading = alarmWaiting({ at: "reading" })
    expect(reading?.said).toBe(W.reading)
    expect(reading?.letGo).toBeNull()
    const shown = { on: false, sentClosedAt: null, problem: null } as const
    expect(alarmWaiting({ at: "turning", ...shown })?.said).toBe(W.turningOn)
    expect(alarmWaiting({ at: "turning", ...shown, on: true })?.said).toBe(
      W.turningOff
    )
    expect(alarmWaiting({ at: "shown", ...shown })).toBeNull()
    expect(alarmWaiting({ at: "unread", problem: "x" })).toBeNull()
  })
})
