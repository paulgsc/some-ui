/**
 * @vitest-environment jsdom
 *
 * CBT1 (#3959) on the screen: tapping Choose says at once what it waits on
 * and holds "Not now", which brings the buttons back.
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { CAR_LINK_WORDS as W } from "@/lib/car-link/words"
import { CarBluetooth } from "@/components/settings/car-bluetooth"

vi.mock("@/lib/phone-permissions", () => ({
  // Android's question is up, and nobody has answered it.
  askPhone: (): Promise<unknown> => new Promise(() => undefined),
}))

vi.mock("@/lib/car-link/index", () => ({
  chosenDevice: (): Promise<unknown> =>
    Promise.resolve({ status: "succeeded", value: null }),
  pairedDevices: (): Promise<unknown> => new Promise(() => undefined),
  chooseDevice: (): Promise<unknown> => new Promise(() => undefined),
}))

vi.mock("@/lib/clock/sensed-car", () => ({
  rereadCar: (): Promise<boolean> => Promise.resolve(true),
  keepCarSoFar: (): boolean => true,
}))

afterEach(cleanup)

describe("My car's Bluetooth", () => {
  it("says what Choose waits on, and lets go of it on Not now", async () => {
    render(<CarBluetooth />)
    const choose = await screen.findByRole("button", { name: W.choose })
    await vi.waitFor(() => {
      expect(choose).toHaveProperty("disabled", false)
    })
    await act(async () => {
      fireEvent.click(choose)
      await Promise.resolve()
    })

    expect(screen.getByRole("status").textContent).toContain(W.asking)
    expect(screen.getByRole("button", { name: W.choose })).toHaveProperty(
      "disabled",
      true
    )

    fireEvent.click(screen.getByRole("button", { name: W.cancel }))

    expect(screen.queryByText(W.asking)).toBeNull()
    expect(screen.getByRole("button", { name: W.choose })).toHaveProperty(
      "disabled",
      false
    )
  })
})
