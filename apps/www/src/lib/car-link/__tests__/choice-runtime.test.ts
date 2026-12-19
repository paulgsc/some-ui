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
  /** When set, each choice the phone keeps waits here until the test answers it. */
  chooses: Array<Pending<ForeignOutcome<void>>> | null
  /** When set, each read of what is chosen waits here until the test answers it. */
  chosenReads: Array<Pending<ForeignOutcome<CarDevice | null>>> | null
  /** Whether reading the car before keeping a choice works. */
  rereadOk: boolean
}

const ports: Ports = vi.hoisted(() => ({
  asks: [],
  lists: [],
  chosen: null,
  on: false,
  reads: 0,
  held: null,
  chooses: null,
  chosenReads: null,
  rereadOk: true,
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
    ports.chosenReads === null
      ? Promise.resolve({ status: "succeeded", value: ports.chosen })
      : deferred(ports.chosenReads, undefined),
  pairedDevices: (
    signal?: AbortSignal
  ): Promise<ForeignOutcome<ReadonlyArray<CarDevice>>> =>
    deferred(ports.lists, signal),
  chooseDevice: (): Promise<unknown> =>
    ports.chooses === null
      ? Promise.resolve({ status: "succeeded", value: undefined })
      : deferred(ports.chooses, undefined),
  READ_DEADLINE_MS: 10_000,
}))

vi.mock("@/lib/clock/sensed-car", () => ({
  rereadCar: (): Promise<boolean> => Promise.resolve(ports.rereadOk),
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
  ports.chooses = null
  ports.chosenReads = null
  ports.rereadOk = true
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
  it("says every wait, with a way out for all but the brief read", async () => {
    const { cancelCarPick, carWaiting, letGoOfKeeping } =
      await import("@/lib/car-link/choice-runtime")
    const reading = carWaiting({ at: "reading" })
    expect(reading?.said).toBe(W.reading)
    expect(reading?.letGo).toBeNull()
    const asking = carWaiting({ at: "asking", chosen: null })
    expect(asking?.said).toBe(W.asking)
    expect(asking?.letGo).toBe(cancelCarPick)
    expect(carWaiting({ at: "listing", chosen: null })?.letGo).toBe(
      cancelCarPick
    )
    const saving = carWaiting({ at: "saving", chosen: null, to: RADIO })
    expect(saving?.said).toBe(W.saving)
    expect(saving?.letGo).toBe(letGoOfKeeping)
    const quiet: ReadonlyArray<Choice> = [
      { at: "shown", chosen: null, problem: null },
      { at: "picking", chosen: null, devices: [RADIO] },
    ]
    for (const c of quiet) expect(carWaiting(c)).toBeNull()
  })

  it.each(["succeeded", "failed"] as const)(
    "let go while keeping, shows the choice as it was, then what the phone holds once the keep %s",
    async (status) => {
      const runtime = await shownWith(null)
      ports.chooses = []
      runtime.chooseCar(null)
      await flush()
      expect(runtime.carChoice().at).toBe("saving")
      runtime.letGoOfKeeping()
      expect(runtime.carChoice()).toEqual({
        at: "shown",
        chosen: null,
        problem: null,
      })
      ports.chosen = status === "succeeded" ? RADIO : null
      last(ports.chooses).resolve(
        status === "succeeded"
          ? { status, value: undefined }
          : {
              status,
              error: {
                kind: "unknown",
                retryable: true,
                summary: "no",
                cause: null,
              },
            }
      )
      await flush()
      expect(runtime.carChoice()).toEqual({
        at: "shown",
        chosen: ports.chosen,
        problem: null,
      })
    }
  )

  it("a keep let go never lands over a newer one", async () => {
    const runtime = await shownWith(null)
    ports.chooses = []
    runtime.chooseCar(null)
    await flush()
    runtime.letGoOfKeeping()
    const first = last(ports.chooses)
    runtime.chooseCar(null)
    await flush()
    expect(runtime.carChoice().at).toBe("saving")
    first.resolve({ status: "succeeded", value: undefined })
    await flush()
    expect(runtime.carChoice().at).toBe("saving")
    last(ports.chooses).resolve({ status: "succeeded", value: undefined })
    await flush()
    expect(runtime.carChoice()).toEqual({
      at: "shown",
      chosen: null,
      problem: null,
    })
  })

  it("a read after a keep let go never lands over a newer keep that ended first", async () => {
    const runtime = await shownWith(RADIO)
    ports.chooses = []
    runtime.chooseCar(null)
    await flush()
    runtime.letGoOfKeeping()
    ports.chosenReads = []
    last(ports.chooses).resolve({ status: "succeeded", value: undefined })
    await flush()
    const staleRead = last(ports.chosenReads)
    runtime.chooseCar(null)
    await flush()
    last(ports.chooses).resolve({ status: "succeeded", value: undefined })
    await flush()
    expect(runtime.carChoice()).toEqual({
      at: "shown",
      chosen: null,
      problem: null,
    })
    staleRead.resolve({ status: "succeeded", value: RADIO })
    await flush()
    expect(runtime.carChoice()).toEqual({
      at: "shown",
      chosen: null,
      problem: null,
    })
  })

  it("a failed read after a keep let go says nothing into a newer pick", async () => {
    const runtime = await shownWith(RADIO)
    ports.chooses = []
    runtime.chooseCar(null)
    await flush()
    runtime.letGoOfKeeping()
    ports.chosenReads = []
    last(ports.chooses).resolve({ status: "succeeded", value: undefined })
    await flush()
    runtime.pickCar()
    await flush()
    last(ports.chosenReads).resolve({
      status: "failed",
      error: { kind: "unknown", retryable: true, summary: "no", cause: null },
    })
    await flush()
    expect(runtime.carChoice().at).toBe("asking")
  })

  it("a keep let go is read back even when a newer keep fails before it sends", async () => {
    const runtime = await shownWith(RADIO)
    ports.chooses = []
    runtime.chooseCar(null)
    await flush()
    runtime.letGoOfKeeping()
    ports.rereadOk = false
    runtime.chooseCar(null)
    await flush()
    expect(runtime.carChoice()).toEqual({
      at: "shown",
      chosen: RADIO,
      problem: W.failed,
    })
    ports.chosen = null
    last(ports.chooses).resolve({ status: "succeeded", value: undefined })
    await flush()
    expect(runtime.carChoice()).toEqual({
      at: "shown",
      chosen: null,
      problem: W.failed,
    })
  })

  it("a keep let go is read back into a pick under way, so Not now shows it", async () => {
    const runtime = await shownWith(RADIO)
    ports.chooses = []
    runtime.chooseCar(null)
    await flush()
    runtime.letGoOfKeeping()
    runtime.pickCar()
    await flush()
    ports.chosen = null
    last(ports.chooses).resolve({ status: "succeeded", value: undefined })
    await flush()
    expect(runtime.carChoice()).toEqual({ at: "asking", chosen: null })
    runtime.cancelCarPick()
    expect(runtime.carChoice()).toEqual({
      at: "shown",
      chosen: null,
      problem: null,
    })
  })

  it("let go before the choice is sent, sends none", async () => {
    const runtime = await shownWith(RADIO)
    ports.chooses = []
    runtime.chooseCar(null)
    runtime.letGoOfKeeping()
    await flush()
    expect(ports.chooses).toHaveLength(0)
    expect(runtime.carChoice()).toEqual({
      at: "shown",
      chosen: RADIO,
      problem: null,
    })
  })

  it("a keep that starts and ends while the read back runs gets its own read", async () => {
    const runtime = await shownWith(RADIO)
    ports.chooses = []
    runtime.chooseCar(null)
    await flush()
    runtime.letGoOfKeeping()
    ports.chosenReads = []
    ports.chosen = null
    last(ports.chooses).resolve({ status: "succeeded", value: undefined })
    await flush()
    const stale = last(ports.chosenReads)
    ports.rereadOk = false
    runtime.chooseCar(null)
    await flush()
    // What the phone held before the newer keep began: stale once it did.
    stale.resolve({ status: "succeeded", value: RADIO })
    await flush()
    expect(runtime.carChoice()).toMatchObject({ chosen: RADIO })
    expect(ports.chosenReads).toHaveLength(2)
    last(ports.chosenReads).resolve({ status: "succeeded", value: null })
    await flush()
    expect(runtime.carChoice()).toEqual({
      at: "shown",
      chosen: null,
      problem: W.failed,
    })
  })

  it("a read back that failed reads again when the app comes back to the front", async () => {
    const runtime = await shownWith(RADIO)
    const target = new EventTarget()
    const seen: { visibilityState: DocumentVisibilityState } = {
      visibilityState: "visible",
    }
    const doc = Object.assign(target, seen)
    const stop = runtime.watchCarChoice(doc)
    ports.chooses = []
    runtime.chooseCar(null)
    await flush()
    runtime.letGoOfKeeping()
    ports.chosenReads = []
    last(ports.chooses).resolve({ status: "succeeded", value: undefined })
    await flush()
    last(ports.chosenReads).resolve({
      status: "failed",
      error: { kind: "unknown", retryable: true, summary: "no", cause: null },
    })
    await flush()
    expect(runtime.carChoice()).toMatchObject({ at: "shown", chosen: RADIO })
    ports.chosenReads = null
    ports.chosen = null
    doc.visibilityState = "hidden"
    target.dispatchEvent(new Event("visibilitychange"))
    doc.visibilityState = "visible"
    target.dispatchEvent(new Event("visibilitychange"))
    await flush()
    expect(runtime.carChoice()).toEqual({
      at: "shown",
      chosen: null,
      problem: null,
    })
    stop()
  })
})
