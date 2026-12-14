import { describe, expect, it, vi } from "vitest"

import type { AskAnswer } from "@/lib/phone-permissions/model"
import type {
  PermissionsPort,
  PortResult,
} from "@/lib/phone-permissions/runtime"
import { createPermissionsRuntime } from "@/lib/phone-permissions/runtime"

const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 0))

function fakeDoc(): {
  doc: Parameters<typeof createPermissionsRuntime>[1]
  show: () => void
} {
  const target = new EventTarget()
  const visibilityState: DocumentVisibilityState = "visible"
  const doc = Object.assign(target, { visibilityState })
  return {
    doc,
    show: () => target.dispatchEvent(new Event("visibilitychange")),
  }
}

describe("Settings › Permissions' runtime", () => {
  it("reads on start and again on every return to the front", async () => {
    const port: PermissionsPort = {
      read: vi.fn(() =>
        Promise.resolve({
          kind: "ok",
          value: { readings: ["off", "on", "off", "on"], phone: "Galaxy S21" },
        } as const)
      ),
      ask: vi.fn(),
      open: vi.fn(),
    }
    const { doc, show } = fakeDoc()
    const runtime = createPermissionsRuntime(port, doc)
    const stop = runtime.start()
    await settle()
    expect(runtime.snapshot().readings).toEqual({
      microphone: "off",
      notifications: "on",
      nearby: "off",
      usage: "on",
    })
    expect(runtime.snapshot().phone).toBe("Galaxy S21")
    show()
    await settle()
    expect(port.read).toHaveBeenCalledTimes(2)
    stop()
    show()
    expect(port.read).toHaveBeenCalledTimes(2)
  })

  it("opens the screen where Android has no question", async () => {
    const port: PermissionsPort = {
      read: vi.fn(() =>
        Promise.resolve({
          kind: "ok",
          value: { readings: ["off", "off"], phone: "Galaxy S21" },
        } as const)
      ),
      ask: vi.fn(() =>
        Promise.resolve({ kind: "ok", value: "settings-only" } as const)
      ),
      open: vi.fn(() => Promise.resolve({ kind: "ok", value: null } as const)),
    }
    const { doc } = fakeDoc()
    const runtime = createPermissionsRuntime(port, doc)
    runtime.start()
    await settle()
    runtime.dispatch({ type: "turn-on", id: "notifications" })
    await settle()
    expect(port.ask).toHaveBeenCalledWith("notifications")
    expect(port.open).toHaveBeenCalledWith("app-notifications")
    expect(runtime.snapshot().note).toEqual({
      kind: "opened-screen",
      id: "notifications",
    })
  })

  it("settles an answer that lands after the page closed, so no row stays busy", async () => {
    let answer: (value: "granted") => void = () => undefined
    const port: PermissionsPort = {
      read: vi.fn(() =>
        Promise.resolve({
          kind: "ok",
          value: { readings: ["off", "off"], phone: "Galaxy S21" },
        } as const)
      ),
      ask: vi.fn(
        (): Promise<PortResult<AskAnswer>> =>
          new Promise<PortResult<AskAnswer>>((resolve) => {
            answer = (value): void => resolve({ kind: "ok", value })
          })
      ),
      open: vi.fn(),
    }
    const runtime = createPermissionsRuntime(port, fakeDoc().doc)
    const stop = runtime.start()
    await settle()
    runtime.dispatch({ type: "turn-on", id: "microphone" })
    stop()
    answer("granted")
    await settle()
    expect(runtime.snapshot().busy).toBeNull()
  })

  it("says it can't when the build has no plugin", async () => {
    const port: PermissionsPort = {
      read: vi.fn(() => Promise.resolve({ kind: "unavailable" } as const)),
      ask: vi.fn(),
      open: vi.fn(),
    }
    const runtime = createPermissionsRuntime(port, fakeDoc().doc)
    runtime.start()
    await settle()
    expect(runtime.snapshot().phase).toBe("unavailable")
  })
})
