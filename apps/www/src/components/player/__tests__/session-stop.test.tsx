/**
 * @vitest-environment jsdom
 *
 * The dialog of a session just stopped says whether it was kept (#2122).
 */
import type { ReactNode } from "react"
import { seedStop, stopRecord } from "@/test-support/session-stop"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { StopScreen } from "@/components/player/session-stop"

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }): ReactNode => children,
}))

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const noop = (): void => undefined

it("says Saved only of a stop this device kept", () => {
  const stop = seedStop(stopRecord(0, { via: "tap" }))
  render(
    <StopScreen stop={stop} returning={false} onPickUp={noop} onDone={noop} />
  )
  expect(screen.getByText("Saved")).toBeTruthy()
  expect(screen.getByText(/You can pick this up/)).toBeTruthy()
})

it("says it wasn't saved, and what going now costs, when this device refused it", () => {
  vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError")
  })
  const stop = seedStop(stopRecord(0, { via: "tap" }))
  render(
    <StopScreen stop={stop} returning={false} onPickUp={noop} onDone={noop} />
  )
  expect(screen.queryByText("Saved")).toBeNull()
  expect(screen.getByText("Not saved")).toBeTruthy()
  expect(screen.queryByText(/You can pick this up/)).toBeNull()
  expect(screen.getByText(/only while this screen stays open/)).toBeTruthy()
})

it("says on coming back that the place wasn't kept, while it can still be picked up", () => {
  const stop = stopRecord(120_000)
  const { rerender } = render(
    <StopScreen stop={stop} returning onPickUp={noop} onDone={noop} />
  )
  expect(screen.getByText(/only while this screen stays open/)).toBeTruthy()
  seedStop(stop)
  rerender(
    <StopScreen stop={{ ...stop }} returning onPickUp={noop} onDone={noop} />
  )
  expect(screen.queryByText(/only while this screen stays open/)).toBeNull()
})

it("says Saved once picking a reason has kept the stop after all", () => {
  render(
    <StopScreen
      stop={stopRecord(0, { via: "tap" })}
      returning={false}
      onPickUp={noop}
      onDone={noop}
    />
  )
  expect(screen.getByText("Not saved")).toBeTruthy()
  // The phone has room again: the reason's write keeps the whole stop.
  fireEvent.click(screen.getByRole("button", { name: /Call or message/ }))
  expect(screen.getByText("Saved")).toBeTruthy()
})
