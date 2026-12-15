/**
 * @vitest-environment jsdom
 *
 * CBT1 (#3959) on Settings › Permissions: Turn on says at once what it
 * waits on and holds "Not now", which lets go of the wait and brings the
 * button back.
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { PERMISSIONS_WORDS, waitWords } from "@/lib/phone-permissions/words"
import { PhonePermissions } from "@/components/settings/phone-permissions"

const held = vi.hoisted(() => {
  const signals: Array<AbortSignal | undefined> = []
  return { signals }
})

vi.mock("@/lib/phone-permissions", async () => {
  const { createPermissionsRuntime } =
    await import("@/lib/phone-permissions/runtime")
  const runtime = createPermissionsRuntime({
    read: () =>
      Promise.resolve({
        kind: "ok",
        value: { readings: ["off", "off", "off", "off"], phone: "Galaxy S26" },
      }),
    ask: (_ask, signal) => {
      held.signals.push(signal)
      return new Promise(() => undefined)
    },
    open: () => new Promise(() => undefined),
  })
  return {
    phonePermissions: (): ReturnType<typeof createPermissionsRuntime> =>
      runtime,
  }
})

afterEach(cleanup)

describe("Settings › Permissions", () => {
  it("says what Turn on waits on, and lets go of it on Not now", async () => {
    render(<PhonePermissions />)
    const row = await vi.waitFor(() => {
      const found = document.querySelector('[data-permission="nearby"]')
      if (found === null) throw new Error("no nearby row yet")
      return found
    })
    const turnOn = await vi.waitFor(() => {
      const button = row.querySelector("button")
      if (button === null) throw new Error("no Turn on yet")
      return button
    })
    await act(async () => {
      fireEvent.click(turnOn)
      await Promise.resolve()
    })

    const waiting = waitWords({ id: "nearby", on: "ask" })
    expect(screen.getByRole("status").textContent).toContain(waiting)
    expect(turnOn).toHaveProperty("disabled", true)

    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: PERMISSIONS_WORDS.notNow })
      )
      await Promise.resolve()
    })

    expect(screen.queryByText(waiting)).toBeNull()
    expect(held.signals[0]?.aborted).toBe(true)
    await vi.waitFor(() => {
      const button = row.querySelector("button")
      expect(button?.textContent).toBe(PERMISSIONS_WORDS.turnOn)
      expect(button).toHaveProperty("disabled", false)
    })
  })
})
