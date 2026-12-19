/**
 * The car's Bluetooth (#3907, C2240): the app's `CarLink` plugin, which lists
 * the phone's paired devices, keeps the one the owner chose, and turns its
 * connects and disconnects into stretches even while the app is closed
 * (C2242), held until the app has kept them. Every call
 * goes through `callForeign` (F1). A build without the plugin, a phone with
 * no Bluetooth, or a refused permission answers `unavailable`.
 *
 * Only the Android app carries the plugin; elsewhere nothing here is called
 * (`MOBILE_APP` in `lib/clock/sensed-car`).
 */
import type {
  ForeignOutcome,
  ForeignPort,
  ForeignVerdict,
} from "@some-ui/intent-kit"
import {
  callForeign,
  ForeignDeadlineError,
  reportFailure,
} from "@some-ui/intent-kit"

import { isMissingPlugin, pluginCode } from "@/lib/intent/foreign"

import type * as NativeModule from "./native"
import { CAR_LINK_WORDS as W } from "./words"

let loading: Promise<typeof NativeModule> | null = null
function native(): Promise<typeof NativeModule> {
  loading ??= import("./native")
  return loading
}

/** A paired device as the owner sees it. */
export type CarDevice = { readonly id: string; readonly name: string }

/** A stretch the chosen device was connected, in epoch ms; `unknown` when its end went unheard (`until` then when the phone found it so). */
type CarStretch = {
  readonly from: number
  readonly until: number
  readonly unknown: boolean
}

/** What the phone holds: the stretches ended since the last drain, and since when one is open (null: none). */
export type CarRead = {
  readonly ended: ReadonlyArray<CarStretch>
  readonly open: number | null
  /** In how many ms to read again: the phone couldn't yet vouch for what is open. */
  readonly lookAgainMs?: number | null
}

/** Every call answers from the phone's own state: none waits on a person. */
export const READ_DEADLINE_MS = 10_000

function classify(error: unknown): ForeignVerdict {
  if (error instanceof ForeignDeadlineError)
    return { kind: "unreachable", retryable: true, summary: W.late }
  if (isMissingPlugin(error))
    return { kind: "unavailable", retryable: false, summary: W.noBluetooth }
  const code = pluginCode(error)
  if (code === "DENIED")
    return { kind: "unavailable", retryable: false, summary: W.denied }
  if (code === "NO_BLUETOOTH")
    return { kind: "unavailable", retryable: false, summary: W.noBluetooth }
  if (code === "BLUETOOTH_OFF")
    return { kind: "unavailable", retryable: true, summary: W.bluetoothOff }
  return { kind: "unknown", retryable: true, summary: W.failed }
}

const PORT: ForeignPort = {
  name: "android bluetooth connections",
  classify,
  report: reportFailure,
}

function ask<T>(
  deadlineMs: number,
  start: (module: typeof NativeModule) => PromiseLike<T>,
  signal?: AbortSignal
): Promise<ForeignOutcome<T>> {
  return callForeign<T>({
    port: PORT,
    deadlineMs,
    start: async (stopped) => {
      const module = await native()
      // Let go while the plugin loaded: the phone is never asked.
      if (stopped.aborted) throw new Error("let go before the plugin loaded")
      return start(module)
    },
    signal,
  }).outcome
}

/**
 * The devices this phone is paired with. "Nearby devices" is asked for first
 * (`@/lib/phone-permissions`' `askPhone`); without it this fails.
 */
export const pairedDevices = (
  signal?: AbortSignal
): Promise<ForeignOutcome<ReadonlyArray<CarDevice>>> =>
  ask(
    READ_DEADLINE_MS,
    async (m) =>
      (await m.paired()).devices.map(({ id, name }) => ({
        id,
        name: name === "" ? W.unnamed : name,
      })),
    signal
  )

/** The device chosen, or null. */
export const chosenDevice = (): Promise<ForeignOutcome<CarDevice | null>> =>
  ask(READ_DEADLINE_MS, async (m) => (await m.chosen()).device)

/** Chooses `device`, or stops sensing the car: what the phone had queued goes. */
export const chooseDevice = (
  device: CarDevice | null
): Promise<ForeignOutcome<void>> =>
  ask(READ_DEADLINE_MS, (m) =>
    m.choose(device === null ? null : { id: device.id, name: device.name })
  )

/** What the phone holds of the chosen device. */
export const readCar = (): Promise<ForeignOutcome<CarRead>> =>
  ask(READ_DEADLINE_MS, (m) => m.read())

/** Tells the phone the stretches ending at or before `through` are kept. */
export function drainCar(through: number): void {
  // Ignored: a failure is reported by the port, and the stretches stay for
  // the next read, which keeps them again to the same end.
  void ask(READ_DEADLINE_MS, (m) => m.drained(through))
}

/** Calls `listener` whenever a stretch opens or ends while the app runs; returns what stops it. */
export function watchCar(listener: () => void): () => void {
  let stopped = false
  const handle = ask(READ_DEADLINE_MS, (m) =>
    m.onEdge(() => {
      if (!stopped) listener()
    })
  )
  return (): void => {
    stopped = true
    void ask(READ_DEADLINE_MS, async () => {
      const outcome = await handle
      if (outcome.status === "succeeded") await outcome.value.remove()
    })
  }
}
