/**
 * Choosing the car's Bluetooth asks for "Nearby devices" through the phone's
 * one permissions path (#3907, #3908) before listing anything, and says a
 * refusal in the owner's words.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Choice } from "@/lib/car-link/choice"
import type { CAR_LINK_WORDS as CarLinkWords } from "@/lib/car-link/words"
import type { AskAnswer } from "@/lib/phone-permissions/model"

const asked: { answer: AskAnswer; calls: number; listed: number } = vi.hoisted(
  () => ({ answer: "granted", calls: 0, listed: 0 })
)

vi.mock("@/lib/phone-permissions", () => ({
  askPhone: (): Promise<{ kind: "ok"; value: AskAnswer }> => {
    asked.calls += 1
    return Promise.resolve({ kind: "ok", value: asked.answer })
  },
}))

vi.mock("@/lib/car-link/index", () => ({
  chosenDevice: (): Promise<unknown> =>
    Promise.resolve({ status: "succeeded", value: null }),
  pairedDevices: (): Promise<unknown> => {
    asked.listed += 1
    return Promise.resolve({
      status: "succeeded",
      value: [{ id: "00:11:22:33:44:55", name: "Car radio" }],
    })
  },
  chooseDevice: (): Promise<unknown> =>
    Promise.resolve({ status: "succeeded", value: undefined }),
}))

vi.mock("@/lib/clock/sensed-car", () => ({
  rereadCar: (): Promise<boolean> => Promise.resolve(true),
  keepCarSoFar: (): boolean => true,
}))

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

beforeEach(() => {
  asked.calls = 0
  asked.listed = 0
  vi.resetModules()
})

async function pickWith(answer: AskAnswer): Promise<{
  choice: Choice
  W: typeof CarLinkWords
}> {
  asked.answer = answer
  const runtime = await import("@/lib/car-link/choice-runtime")
  const { CAR_LINK_WORDS } = await import("@/lib/car-link/words")
  runtime.readCarChoice()
  await flush()
  runtime.pickCar()
  await flush()
  return { choice: runtime.carChoice(), W: CAR_LINK_WORDS }
}

describe("picking the car's Bluetooth", () => {
  it("asks first, then lists the paired devices", async () => {
    const { choice } = await pickWith("granted")
    expect(asked.calls).toBe(1)
    expect(asked.listed).toBe(1)
    expect(choice.at).toBe("picking")
  })

  it("lists nothing when refused, and says so", async () => {
    const { choice, W } = await pickWith("denied")
    expect(asked.listed).toBe(0)
    expect(choice).toMatchObject({ at: "shown", problem: W.denied })
  })

  it("points to Settings › Permissions once Android won't ask again", async () => {
    const { choice, W } = await pickWith("blocked")
    expect(asked.listed).toBe(0)
    expect(choice).toMatchObject({ at: "shown", problem: W.blocked })
  })
})
