/**
 * Study reminders ask Android through the phone's one permissions path
 * (CBT1, #3959): the ask has its deadline, says what it waits on, and can be
 * let go of. The plugin's own question, which had none of those, is never
 * asked.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { AskAnswer } from "@/lib/phone-permissions/model"
import type { PortResult } from "@/lib/phone-permissions/runtime"

type Asks = {
  readonly calls: Array<{ ask: string; signal: AbortSignal | undefined }>
  answer: ((result: PortResult<AskAnswer>) => void) | null
}

const asks = vi.hoisted((): Asks => ({ calls: [], answer: null }))

vi.mock("@/lib/phone-permissions", () => ({
  askPhone: (
    ask: string,
    signal?: AbortSignal
  ): Promise<PortResult<AskAnswer>> => {
    asks.calls.push({ ask, signal })
    return new Promise((resolve) => {
      asks.answer = resolve
    })
  },
}))

// The old path: the plugin's own question, with no deadline and no way out.
vi.mock("@capacitor/local-notifications", () => ({
  LocalNotifications: {
    requestPermissions: (): never => {
      throw new Error("asked through the plugin's own question")
    },
  },
}))

const permission = await import("@/lib/study-nudge/permission")
const { nativeNudgePermission } = await import("@/lib/study-nudge/nudge-record")

const flush = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0))

beforeEach(() => {
  asks.calls.length = 0
  asks.answer = null
})

describe("asking for study reminders", () => {
  it("asks through the phone's one path, and waits visibly", async () => {
    const asked = permission.requestNudgePermission()
    expect(permission.nudgeAsking()).toBe(true)
    await flush()
    expect(asks.calls.map(({ ask }) => ask)).toEqual(["notifications"])
    asks.answer?.({ kind: "ok", value: "granted" })
    expect(await asked).toBe("granted")
    expect(permission.nudgeAsking()).toBe(false)
    expect(nativeNudgePermission()).toBe("granted")
  })

  it("lets go on Not now, and reads no late answer", async () => {
    const asked = permission.requestNudgePermission()
    await flush()
    permission.letGoOfNudgeAsk()
    expect(permission.nudgeAsking()).toBe(false)
    expect(asks.calls[0]?.signal?.aborted).toBe(true)
    asks.answer?.({ kind: "ok", value: "granted" })
    expect(await asked).toBe("let-go")
  })

  it.each([
    [{ kind: "ok", value: "denied" }, "default"],
    [{ kind: "ok", value: "blocked" }, "denied"],
    [{ kind: "ok", value: "settings-only" }, "denied"],
    [{ kind: "failed" }, "failed"],
    [{ kind: "unavailable" }, "failed"],
  ] as const)("ends %j as %s", async (result, said) => {
    const asked = permission.requestNudgePermission()
    await flush()
    asks.answer?.(result)
    expect(await asked).toBe(said)
    expect(permission.nudgeAsking()).toBe(false)
  })
})
