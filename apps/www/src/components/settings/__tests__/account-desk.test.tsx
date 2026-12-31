/**
 * @vitest-environment jsdom
 *
 * The owner's desk on Settings › Account (RR43): a code with the command to
 * type it into, unpairing asked first, and nothing over a home that has no
 * desk to pair.
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import type { DeskSeen } from "@/lib/auth/desk/runtime"
import { createDesk } from "@/lib/auth/desk/runtime"
import { DESK, DESK_SAID } from "@/lib/auth/desk/words"
import { AccountDesk } from "@/components/settings/account-desk"

afterEach(cleanup)

async function shown(desk: DeskSeen): Promise<{ unpair: () => Promise<void> }> {
  const ports = {
    read: (): Promise<DeskSeen> => Promise.resolve(desk),
    startPairing: (): Promise<{ code: string; expiresAt: number }> =>
      Promise.resolve({ code: "K7QF2M9X", expiresAt: 1_800_000_000_000 }),
    unpair: vi.fn(() => Promise.resolve()),
  }
  await act(async () => {
    render(<AccountDesk make={() => createDesk(ports)} />)
    await Promise.resolve()
  })
  return ports
}

async function press(name: string): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }))
    await Promise.resolve()
  })
}

it("shows a code and the command to type it into", async () => {
  await shown({ kind: "unpaired" })
  expect(screen.getByText(DESK.unpaired)).toBeTruthy()
  await press(DESK.pair)
  expect(screen.getByText("K7QF 2M9X")).toBeTruthy()
  expect(screen.getByText(DESK.command)).toBeTruthy()
  await press(DESK.typed)
  expect(screen.getByText(DESK_SAID.notYet)).toBeTruthy()
})

it("says until when it is paired, and asks before unpairing", async () => {
  const expiresAt = 1_900_000_000_000
  const { unpair } = await shown({ kind: "paired", expiresAt })
  expect(screen.getByText(DESK.paired(expiresAt))).toBeTruthy()
  await press(DESK.unpair)
  expect(unpair).not.toHaveBeenCalled()
  await press(DESK.confirmYes)
  expect(unpair).toHaveBeenCalledOnce()
  expect(screen.getByText(DESK.unpaired)).toBeTruthy()
  expect(screen.getByText(DESK_SAID.unpaired)).toBeTruthy()
})

it("shows nothing over a home from before desks", async () => {
  await shown({ kind: "none-here" })
  expect(screen.queryByText(DESK.heading)).toBeNull()
})
