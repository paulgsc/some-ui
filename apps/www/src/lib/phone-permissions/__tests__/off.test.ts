/** Which permissions are off, for what home is told of this phone (#4345). */
import { beforeEach, expect, it, vi } from "vitest"

import type { PortResult, PhoneReading } from "@/lib/phone-permissions/runtime"

const native = vi.hoisted((): { answer: unknown } => ({ answer: null }))
vi.mock("@/lib/phone-permissions/native", () => ({
  nativePermissions: {
    read: (): Promise<unknown> => Promise.resolve(native.answer),
  },
}))

beforeEach(() => {
  vi.resetModules()
  vi.stubEnv("VITE_DEVICE_BACKEND", "true")
})

const off = async (
  answer: PortResult<PhoneReading>
): Promise<ReadonlyArray<string> | null> => {
  native.answer = answer
  return (await import("@/lib/phone-permissions")).permissionsOff()
}

const read = (
  readings: PhoneReading["readings"]
): PortResult<PhoneReading> => ({ kind: "ok", value: { readings, phone: "x" } })

it("names each that is off, by what turns it on", async () => {
  expect(await off(read(["on", "off", "on", "off"]))).toEqual([
    "notifications",
    "usage",
  ])
  expect(await off(read(["on", "on", "on", "on"]))).toEqual([])
})

it("says none where they can't all be read, never that they are on", async () => {
  expect(await off(read(["on", "off", "on", "unknown"]))).toBeNull()
  expect(await off(read(["on"]))).toBeNull()
  expect(await off({ kind: "failed" })).toBeNull()
  expect(await off({ kind: "unavailable" })).toBeNull()
})
