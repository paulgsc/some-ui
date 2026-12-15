import { describe, expect, it, vi } from "vitest"

import type {
  AskAnswer,
  PermissionsState,
  SwitchableId,
} from "@/lib/phone-permissions/model"
import { ASKED } from "@/lib/phone-permissions/model"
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
    expect(port.ask).toHaveBeenCalledWith("notifications", expect.anything())
    expect(port.open).toHaveBeenCalledWith(
      "app-notifications",
      expect.anything()
    )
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

type Waiting<T> = {
  readonly resolve: (result: PortResult<T>) => void
  readonly signal: AbortSignal | undefined
}

/** A port whose asks and opens wait until the test answers them. */
function heldPort(): {
  port: PermissionsPort
  asks: Array<Waiting<AskAnswer>>
  opens: Array<Waiting<null>>
} {
  const asks: Array<Waiting<AskAnswer>> = []
  const opens: Array<Waiting<null>> = []
  const port: PermissionsPort = {
    read: vi.fn(() =>
      Promise.resolve({
        kind: "ok",
        value: { readings: ["off", "off", "off", "off"], phone: "Galaxy S26" },
      } as const)
    ),
    ask: (_ask, signal) =>
      new Promise((resolve) => {
        asks.push({ resolve, signal })
      }),
    open: (_screen, signal) =>
      new Promise((resolve) => {
        opens.push({ resolve, signal })
      }),
  }
  return { port, asks, opens }
}

/** How a wait on Android ends: an answer, a failure, or the person letting go. */
type End =
  | { readonly by: "port"; readonly result: PortResult<AskAnswer> }
  | { readonly by: "let-go" }

const ENDS: ReadonlyArray<End> = [
  ...(["granted", "denied", "blocked"] as const).map((value): End => ({
    by: "port",
    result: { kind: "ok", value },
  })),
  { by: "port", result: { kind: "failed" } },
  { by: "port", result: { kind: "unavailable" } },
  { by: "let-go" },
]

/** How opening Android's screen ends, after a row with no question. */
const OPEN_ENDS: ReadonlyArray<PortResult<null> | "let-go"> = [
  { kind: "ok", value: null },
  { kind: "failed" },
  "let-go",
]

/** Settled: nothing waits, and the page either read anew (`reads` past the first) or says why. */
function expectSettled(
  state: PermissionsState,
  reads: number,
  end: string
): void {
  expect(state.busy, end).toBeNull()
  if (state.phase === "unavailable") return
  expect(reads > 1 || state.note !== null, end).toBe(true)
}

const readsOf = (port: PermissionsPort): number =>
  vi.mocked(port.read).mock.calls.length

/**
 * CBT1 (#3959), widened to Settings › Permissions: every tap that waits on
 * Android, for every row Android asks about, waits visibly (the page shows
 * what it waits on and "Not now" while `busy` is set), and every outcome,
 * the person letting go included, ends with nothing waiting and the page
 * reading anew or saying why. An answer to a wait let go of steps nothing.
 */
describe("CBT1: every wait on Settings › Permissions comes back, said", () => {
  const turnOn = async (
    id: SwitchableId
  ): Promise<
    ReturnType<typeof heldPort> & {
      runtime: ReturnType<typeof createPermissionsRuntime>
    }
  > => {
    const held = heldPort()
    const runtime = createPermissionsRuntime(held.port, fakeDoc().doc)
    runtime.start()
    await settle()
    runtime.dispatch({ type: "turn-on", id })
    await settle()
    expect(runtime.snapshot().busy).toEqual({ id, on: "ask" })
    return { ...held, runtime }
  }

  for (const id of ASKED) {
    for (const end of ENDS) {
      it(`${id}: the ask ends ${JSON.stringify(end)}`, async () => {
        const { runtime, asks, port } = await turnOn(id)
        if (end.by === "let-go") runtime.dispatch({ type: "let-go" })
        else asks[0]?.resolve(end.result)
        await settle()
        expectSettled(runtime.snapshot(), readsOf(port), JSON.stringify(end))
        if (end.by === "let-go") expect(asks[0]?.signal?.aborted).toBe(true)
      })
    }

    for (const openEnd of OPEN_ENDS) {
      it(`${id}: no question, and opening the screen ends ${JSON.stringify(openEnd)}`, async () => {
        const { runtime, asks, opens, port } = await turnOn(id)
        asks[0]?.resolve({ kind: "ok", value: "settings-only" })
        await settle()
        expect(runtime.snapshot().busy).toEqual({ id, on: "open" })
        if (openEnd === "let-go") runtime.dispatch({ type: "let-go" })
        else opens[0]?.resolve(openEnd)
        await settle()
        expectSettled(
          runtime.snapshot(),
          readsOf(port),
          JSON.stringify(openEnd)
        )
      })
    }
  }

  it("never steps an answer to a wait let go of, even on the same row asked again", async () => {
    const { runtime, asks } = await turnOn("nearby")
    runtime.dispatch({ type: "let-go" })
    await settle()
    runtime.dispatch({ type: "turn-on", id: "nearby" })
    await settle()
    asks[0]?.resolve({ kind: "ok", value: "denied" })
    await settle()
    expect(runtime.snapshot().busy).toEqual({ id: "nearby", on: "ask" })
    expect(runtime.snapshot().note).toBeNull()
    asks[1]?.resolve({ kind: "ok", value: "blocked" })
    await settle()
    expect(runtime.snapshot().note).toEqual({
      kind: "offer-screen",
      id: "nearby",
    })
  })
})
