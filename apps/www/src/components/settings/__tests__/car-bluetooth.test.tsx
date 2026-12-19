/**
 * @vitest-environment jsdom
 *
 * CBT1 (#3959) on the screen: tapping Choose says what it waits on, asking
 * and then listing, and holds "Not now", which brings the buttons back;
 * keeping a choice holds it too (WT1).
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { CAR_LINK_WORDS as W } from "@/lib/car-link/words"
import { CarBluetooth } from "@/components/settings/car-bluetooth"

type Device = { readonly id: string; readonly name: string }
const asked: { granted: boolean; on: boolean; chosen: Device | null } =
  vi.hoisted(() => ({ granted: false, on: false, chosen: null }))

vi.mock("@/lib/phone-permissions", () => ({
  askPhone: (): Promise<unknown> =>
    asked.granted
      ? Promise.resolve({ kind: "ok", value: "granted" })
      : new Promise(() => undefined),
  isOnPhone: (): Promise<boolean> => Promise.resolve(asked.on),
}))

vi.mock("@/lib/car-link/index", () => ({
  chosenDevice: (): Promise<unknown> =>
    Promise.resolve({ status: "succeeded", value: asked.chosen }),
  pairedDevices: (): Promise<unknown> => new Promise(() => undefined),
  chooseDevice: (): Promise<unknown> => new Promise(() => undefined),
  READ_DEADLINE_MS: 10_000,
}))

vi.mock("@/lib/clock/sensed-car", () => ({
  rereadCar: (): Promise<boolean> => Promise.resolve(true),
  keepCarSoFar: (): boolean => true,
}))

afterEach(cleanup)

describe("My car's Bluetooth", () => {
  it.each([
    [false, W.asking],
    [true, W.listing],
  ])(
    "says what Choose waits on, and lets go of it on Not now (allowed: %s)",
    async (granted, waiting) => {
      asked.granted = granted
      render(<CarBluetooth />)
      const choose = await screen.findByRole("button", { name: W.choose })
      await vi.waitFor(() => {
        expect(choose).toHaveProperty("disabled", false)
      })
      await act(async () => {
        fireEvent.click(choose)
        for (let i = 0; i < 5; i++) await Promise.resolve()
      })

      expect(screen.getByRole("status").textContent).toContain(waiting)
      expect(choose).toHaveProperty("disabled", true)

      fireEvent.click(screen.getByRole("button", { name: W.cancel }))

      expect(screen.queryByText(waiting)).toBeNull()
      expect(screen.getByRole("button", { name: W.choose })).toHaveProperty(
        "disabled",
        false
      )
    }
  )

  it("lists once back at the front with Nearby devices turned on meanwhile", async () => {
    asked.granted = false
    asked.on = false
    render(<CarBluetooth />)
    const choose = await screen.findByRole("button", { name: W.choose })
    await vi.waitFor(() => {
      expect(choose).toHaveProperty("disabled", false)
    })
    await act(async () => {
      fireEvent.click(choose)
      for (let i = 0; i < 5; i++) await Promise.resolve()
    })
    expect(screen.getByRole("status").textContent).toContain(W.asking)

    asked.on = true
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"))
      for (let i = 0; i < 5; i++) await Promise.resolve()
    })
    expect(screen.getByRole("status").textContent).toContain(W.listing)
    fireEvent.click(screen.getByRole("button", { name: W.cancel }))
  })

  it("says it keeps a choice, and lets go of it on Not now", async () => {
    asked.chosen = { id: "00:11", name: "Car radio" }
    // A fresh runtime, one per module load, so it reads the choice above.
    vi.resetModules()
    const { CarBluetooth: Fresh } =
      await import("@/components/settings/car-bluetooth")
    render(<Fresh />)
    const stop = await screen.findByRole("button", { name: W.stop })
    await act(async () => {
      fireEvent.click(stop)
      for (let i = 0; i < 5; i++) await Promise.resolve()
    })
    expect(screen.getByRole("status").textContent).toContain(W.saving)
    expect(stop).toHaveProperty("disabled", true)

    fireEvent.click(screen.getByRole("button", { name: W.cancel }))

    expect(screen.queryByText(W.saving)).toBeNull()
    expect(screen.getByText(W.chosen("Car radio"))).not.toBeNull()
    expect(screen.getByRole("button", { name: W.stop })).toHaveProperty(
      "disabled",
      false
    )
  })
})
