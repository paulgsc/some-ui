/**
 * Choosing the car's Bluetooth asks for "Nearby devices" through the phone's
 * one permissions path (#3907, #3908) before listing anything, and says a
 * refusal in the owner's words.
 *
 * CBT1 (#3959): every outcome of the ask and of the list, from every tap
 * that starts them, ends back on the choice with the buttons live, and a
 * failure said; and while the screen waits, it says what for and offers
 * "Not now", which lets go of the call. Late answers to a pick let go of
 * step nothing.
 */
import type { ForeignOutcome } from "@some-ui/intent-kit"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type * as RuntimeModule from "@/lib/car-link/choice-runtime"

import type { Choice } from "@/lib/car-link/choice"
import type { CarDevice } from "@/lib/car-link/index"
import { CAR_LINK_WORDS as W } from "@/lib/car-link/words"
import type { AskAnswer } from "@/lib/phone-permissions/model"
import type { PortResult } from "@/lib/phone-permissions/runtime"

type Pending<T> = {
  readonly resolve: (value: T) => void
  readonly signal: AbortSignal | undefined
}

type Ports = {
  readonly asks: Array<Pending<PortResult<AskAnswer>>>
  readonly lists: Array<Pending<ForeignOutcome<ReadonlyArray<CarDevice>>>>
  chosen: CarDevice | null
  /** Whether "Nearby devices" reads as on, and how many reads. */
  on: boolean
  reads: number
  /** When set, each read waits here until the test answers it. */
  held: Array<Pending<boolean>> | null
}

const ports: Ports = vi.hoisted(() => ({
  asks: [],
  lists: [],
  chosen: null,
  on: false,
  reads: 0,
  held: null,
}))

function deferred<T>(
  into: Array<Pending<T>>,
  signal: AbortSignal | undefined
): Promise<T> {
  return new Promise<T>((resolve) => {
    into.push({ resolve, signal })
  })
}

vi.mock("@/lib/phone-permissions", () => ({
  askPhone: (
    _ask: string,
    signal?: AbortSignal
  ): Promise<PortResult<AskAnswer>> => deferred(ports.asks, signal),
  isOnPhone: (): Promise<boolean> => {
    ports.reads += 1
    return ports.held === null
      ? Promise.resolve(ports.on)
      : deferred(ports.held, undefined)
  },
}))

vi.mock("@/lib/car-link/index", () => ({
  chosenDevice: (): Promise<unknown> =>
    Promise.resolve({ status: "succeeded", value: ports.chosen }),
  pairedDevices: (
    signal?: AbortSignal
  ): Promise<ForeignOutcome<ReadonlyArray<CarDevice>>> =>
    deferred(ports.lists, signal),
  chooseDevice: (): Promise<unknown> =>
    Promise.resolve({ status: "succeeded", value: undefined }),
}))

vi.mock("@/lib/clock/sensed-car", () => ({
  rereadCar: (): Promise<boolean> => Promise.resolve(true),
  keepCarSoFar: (): boolean => true,
}))

const RADIO: CarDevice = { id: "00:11:22:33:44:55", name: "Car radio" }

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

type Runtime = typeof RuntimeModule

beforeEach(() => {
  ports.asks.length = 0
  ports.lists.length = 0
  ports.on = false
  ports.reads = 0
  ports.held = null
  vi.resetModules()
})

/** A fresh runtime, read, showing `chosen`. */
async function shownWith(chosen: CarDevice | null): Promise<Runtime> {
  ports.chosen = chosen
  const runtime = await import("@/lib/car-link/choice-runtime")
  runtime.readCarChoice()
  await flush()
  expect(runtime.carChoice()).toEqual({ at: "shown", chosen, problem: null })
  return runtime
}

const last = <T>(list: ReadonlyArray<T>): T => {
  const item = list.at(-1)
  if (item === undefined) throw new Error("nothing was called")
  return item
}

/** How the ask ends: an answer from Android, a port result, or the owner's "Not now". */
type AskEnd =
  | { readonly by: "answer"; readonly answer: AskAnswer }
  | { readonly by: "port"; readonly result: PortResult<AskAnswer> }
  | { readonly by: "not now" }

/** How the list ends, once allowed. */
type ListEnd =
  | { readonly by: "devices"; readonly devices: ReadonlyArray<CarDevice> }
  | { readonly by: "failed"; readonly summary: string }
  | { readonly by: "not now" }

const ASK_ENDS: ReadonlyArray<readonly [AskEnd, Choice["at"], string | null]> =
  [
    [{ by: "answer", answer: "granted" }, "listing", null],
    [{ by: "answer", answer: "denied" }, "shown", W.denied],
    [{ by: "answer", answer: "blocked" }, "shown", W.blocked],
    [{ by: "answer", answer: "settings-only" }, "shown", W.blocked],
    [{ by: "port", result: { kind: "unavailable" } }, "shown", W.cantAsk],
    // A deadline, a plugin's own failure: the port says `failed`.
    [{ by: "port", result: { kind: "failed" } }, "shown", W.unasked],
    [{ by: "not now" }, "shown", null],
  ]

const LIST_ENDS: ReadonlyArray<
  readonly [ListEnd, Choice["at"], string | null]
> = [
  [{ by: "devices", devices: [RADIO] }, "picking", null],
  [{ by: "devices", devices: [] }, "picking", null],
  [{ by: "failed", summary: W.late }, "shown", W.late],
  [{ by: "failed", summary: W.bluetoothOff }, "shown", W.bluetoothOff],
  [{ by: "failed", summary: W.denied }, "shown", W.denied],
  [{ by: "not now" }, "shown", null],
]

function endAsk(runtime: Runtime, end: AskEnd): void {
  const ask = last(ports.asks)
  if (end.by === "not now") {
    runtime.cancelCarPick()
    expect(ask.signal?.aborted).toBe(true)
  } else {
    ask.resolve(
      end.by === "answer" ? { kind: "ok", value: end.answer } : end.result
    )
  }
}

function endList(runtime: Runtime, end: ListEnd): void {
  const list = last(ports.lists)
  if (end.by === "not now") {
    runtime.cancelCarPick()
    expect(list.signal?.aborted).toBe(true)
  } else if (end.by === "devices") {
    list.resolve({ status: "succeeded", value: end.devices })
  } else {
    list.resolve({
      status: "failed",
      error: {
        kind: "unknown",
        retryable: true,
        summary: end.summary,
        cause: null,
      },
    })
  }
}

describe("CBT1: a pick always comes back, said", () => {
  for (const chosen of [null, RADIO]) {
    for (const [askEnd, askTo, askProblem] of ASK_ENDS) {
      it(`from ${chosen === null ? "Choose" : "Change"}, the ask ends ${JSON.stringify(askEnd)}`, async () => {
        const runtime = await shownWith(chosen)
        runtime.pickCar()
        await flush()
        expect(runtime.carChoice().at).toBe("asking")

        endAsk(runtime, askEnd)
        await flush()
        const after = runtime.carChoice()
        expect(after.at).toBe(askTo)
        if (after.at === "shown") {
          expect(after).toEqual({ at: "shown", chosen, problem: askProblem })
          expect(ports.lists).toHaveLength(0)
        }
      })
    }

    for (const [listEnd, listTo, listProblem] of LIST_ENDS) {
      it(`from ${chosen === null ? "Choose" : "Change"}, the list ends ${JSON.stringify(listEnd)}`, async () => {
        const runtime = await shownWith(chosen)
        runtime.pickCar()
        await flush()
        endAsk(runtime, { by: "answer", answer: "granted" })
        await flush()
        expect(runtime.carChoice().at).toBe("listing")

        endList(runtime, listEnd)
        await flush()
        const after = runtime.carChoice()
        expect(after.at).toBe(listTo)
        if (after.at === "shown") {
          expect(after).toEqual({ at: "shown", chosen, problem: listProblem })
        }
        if (after.at === "picking") {
          runtime.cancelCarPick()
          expect(runtime.carChoice()).toEqual({
            at: "shown",
            chosen,
            problem: null,
          })
        }
      })
    }
  }

  it("says what it keeps while saving, and comes back with the choice", async () => {
    const runtime = await shownWith(RADIO)
    runtime.chooseCar(null)
    expect(runtime.carChoice().at).toBe("saving")
    await flush()
    expect(runtime.carChoice()).toEqual({
      at: "shown",
      chosen: null,
      problem: null,
    })
  })

  it("on coming back to the front while asking, lists if it is on now, and never asks again", async () => {
    const runtime = await shownWith(null)
    const target = new EventTarget()
    const seen: { visibilityState: DocumentVisibilityState } = {
      visibilityState: "visible",
    }
    const doc = Object.assign(target, seen)
    const show = (state: DocumentVisibilityState): void => {
      doc.visibilityState = state
      target.dispatchEvent(new Event("visibilitychange"))
    }
    const stop = runtime.watchCarChoice(doc)

    runtime.pickCar()
    await flush()
    const first = last(ports.asks)

    // Away and back with it still off: the ask goes on.
    show("hidden")
    show("visible")
    await flush()
    expect(ports.reads).toBe(1)
    expect(first.signal?.aborted).toBe(false)
    expect(runtime.carChoice().at).toBe("asking")

    // Turned on in Android's settings meanwhile: listed, without asking again.
    ports.on = true
    show("hidden")
    await flush()
    expect(ports.reads).toBe(1)
    show("visible")
    await flush()
    expect(ports.reads).toBe(2)
    expect(first.signal?.aborted).toBe(true)
    expect(ports.asks).toHaveLength(1)
    expect(runtime.carChoice().at).toBe("listing")

    first.resolve({ kind: "ok", value: "denied" })
    await flush()
    expect(runtime.carChoice().at).toBe("listing")

    stop()
    endList(runtime, { by: "not now" })
    runtime.pickCar()
    await flush()
    show("visible")
    await flush()
    expect(ports.reads).toBe(2)
    expect(runtime.carChoice().at).toBe("asking")
  })

  it("looks once as the section shows again while asking", async () => {
    const runtime = await shownWith(null)
    runtime.pickCar()
    await flush()
    ports.on = true
    const seen: { visibilityState: DocumentVisibilityState } = {
      visibilityState: "visible",
    }
    const stop = runtime.watchCarChoice(Object.assign(new EventTarget(), seen))
    await flush()
    expect(ports.reads).toBe(1)
    expect(runtime.carChoice().at).toBe("listing")
    stop()
  })

  describe("a read on coming back that lands after the pick moved on steps nothing", () => {
    type Meanwhile = (runtime: Runtime) => Promise<void>
    const MEANWHILE: ReadonlyArray<
      readonly [string, Meanwhile, Choice["at"], number, boolean]
    > = [
      [
        "not now",
        (runtime): Promise<void> => {
          runtime.cancelCarPick()
          return Promise.resolve()
        },
        "shown",
        0,
        true,
      ],
      [
        "not now, then a new pick",
        async (runtime): Promise<void> => {
          runtime.cancelCarPick()
          runtime.pickCar()
          await flush()
        },
        "asking",
        0,
        false,
      ],
      [
        "the ask answered granted",
        async (runtime): Promise<void> => {
          endAsk(runtime, { by: "answer", answer: "granted" })
          await flush()
        },
        "listing",
        1,
        false,
      ],
      [
        "the ask answered denied",
        async (runtime): Promise<void> => {
          endAsk(runtime, { by: "answer", answer: "denied" })
          await flush()
        },
        "shown",
        0,
        false,
      ],
    ]

    for (const [name, meanwhile, at, lists, letGo] of MEANWHILE) {
      it(name, async () => {
        const runtime = await shownWith(null)
        const target = new EventTarget()
        const seen: { visibilityState: DocumentVisibilityState } = {
          visibilityState: "visible",
        }
        const stop = runtime.watchCarChoice(Object.assign(target, seen))
        ports.held = []

        target.dispatchEvent(new Event("visibilitychange"))
        expect(ports.reads).toBe(0)

        runtime.pickCar()
        await flush()
        target.dispatchEvent(new Event("visibilitychange"))
        const read = last(ports.held)
        await meanwhile(runtime)

        read.resolve(true)
        await flush()
        expect(runtime.carChoice().at).toBe(at)
        expect(ports.lists).toHaveLength(lists)
        expect(last(ports.asks).signal?.aborted).toBe(letGo)
        stop()
      })
    }

    it("two returns in a row list once", async () => {
      const runtime = await shownWith(null)
      const target = new EventTarget()
      const seen: { visibilityState: DocumentVisibilityState } = {
        visibilityState: "visible",
      }
      const stop = runtime.watchCarChoice(Object.assign(target, seen))
      ports.held = []
      runtime.pickCar()
      await flush()
      target.dispatchEvent(new Event("visibilitychange"))
      target.dispatchEvent(new Event("visibilitychange"))
      for (const read of ports.held) read.resolve(true)
      await flush()
      expect(runtime.carChoice().at).toBe("listing")
      expect(ports.lists).toHaveLength(1)
      stop()
    })
  })

  it("steps nothing on a late list answer to a pick let go of, a newer pick's included", async () => {
    const runtime = await shownWith(null)
    runtime.pickCar()
    await flush()
    endAsk(runtime, { by: "answer", answer: "granted" })
    await flush()
    const first = last(ports.lists)
    runtime.cancelCarPick()
    runtime.pickCar()
    await flush()
    endAsk(runtime, { by: "answer", answer: "granted" })
    await flush()
    expect(ports.lists).toHaveLength(2)

    first.resolve({ status: "succeeded", value: [RADIO] })
    await flush()
    expect(runtime.carChoice().at).toBe("listing")

    endList(runtime, { by: "devices", devices: [] })
    await flush()
    expect(runtime.carChoice()).toMatchObject({ at: "picking", devices: [] })
  })

  it("steps nothing on a late answer to a pick let go of, a newer pick's included", async () => {
    const runtime = await shownWith(null)
    runtime.pickCar()
    await flush()
    const first = last(ports.asks)
    runtime.cancelCarPick()
    runtime.pickCar()
    await flush()
    expect(ports.asks).toHaveLength(2)

    first.resolve({ kind: "ok", value: "granted" })
    await flush()
    expect(runtime.carChoice().at).toBe("asking")
    expect(ports.lists).toHaveLength(0)

    endAsk(runtime, { by: "answer", answer: "denied" })
    await flush()
    expect(runtime.carChoice()).toEqual({
      at: "shown",
      chosen: null,
      problem: W.denied,
    })
  })
})

describe("WT1: what the screen says while a tap waits", () => {
  it("says asking and listing with a way out, and nothing else", async () => {
    const { cancelCarPick, carWaiting } =
      await import("@/lib/car-link/choice-runtime")
    const asking = carWaiting({ at: "asking", chosen: null })
    expect(asking?.said).toBe(W.asking)
    expect(asking?.letGo).toBe(cancelCarPick)
    expect(carWaiting({ at: "listing", chosen: null })?.said).toBe(W.listing)
    const quiet: ReadonlyArray<Choice> = [
      { at: "reading" },
      { at: "shown", chosen: null, problem: null },
      { at: "picking", chosen: null, devices: [RADIO] },
      { at: "saving", chosen: null, to: RADIO },
    ]
    for (const c of quiet) expect(carWaiting(c)).toBeNull()
  })
})
