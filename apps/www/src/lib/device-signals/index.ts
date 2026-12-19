/**
 * What the phone itself says about the owner's day, read on the phone with
 * no network (Clock epic #3703, C2254): today, the next alarm its clock will
 * ring, while the owner has turned it on for this phone. The phone makes
 * each record itself, holds it for the page and sends it home, also with the
 * app closed; the page keeps what it holds (`lib/clock/signals-phone`). The
 * app's `DeviceSignals` plugin answers; every call goes through
 * `callForeign` (F1). A build without the plugin answers `unavailable`.
 *
 * Only the Android app carries the plugin; elsewhere nothing here is called.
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

import { isMissingPlugin } from "@/lib/intent/foreign"

import type * as NativeModule from "./native"
import { DEVICE_SIGNALS_WORDS as W } from "./words"

let loading: Promise<typeof NativeModule> | null = null
function native(): Promise<typeof NativeModule> {
  loading ??= import("./native")
  return loading
}

/** Whether this phone's alarm plans the wake, and when a send with the app closed last reached home (epoch ms), or null before one. */
export type AlarmSignal = {
  readonly on: boolean
  readonly sentClosedAt: number | null
}

/** Each answers from the phone's own state. */
export const READ_DEADLINE_MS = 10_000

function classify(error: unknown): ForeignVerdict {
  if (error instanceof ForeignDeadlineError)
    return { kind: "unreachable", retryable: true, summary: W.late }
  if (isMissingPlugin(error))
    return { kind: "unavailable", retryable: false, summary: W.missing }
  return { kind: "unknown", retryable: true, summary: W.failed }
}

const PORT: ForeignPort = {
  name: "android device signals",
  classify,
  report: reportFailure,
}

function ask<T>(
  start: (module: typeof NativeModule) => PromiseLike<T>
): Promise<ForeignOutcome<T>> {
  return callForeign<T>({
    port: PORT,
    deadlineMs: READ_DEADLINE_MS,
    start: async () => start(await native()),
  }).outcome
}

/** Whether this phone's alarm is on, and when a send with the app closed last reached home. */
export const readAlarmSignal = (): Promise<ForeignOutcome<AlarmSignal>> =>
  ask(async (m) => {
    const { on, sentClosedAt } = await m.alarmSignal()
    return { on, sentClosedAt: sentClosedAt > 0 ? sentClosedAt : null }
  })

/** Turns this phone's alarm on or off; resolves what the phone holds (on reads it at once). */
export const turnAlarm = (
  on: boolean
): Promise<ForeignOutcome<ReadonlyArray<unknown>>> =>
  ask(async (m) => (await m.turnAlarm(on)).records)

/** Reads every signal now (each only while on) and resolves what the phone holds; it then sends that home itself. */
export const lookSignals = (): Promise<
  ForeignOutcome<ReadonlyArray<unknown>>
> => ask(async (m) => (await m.look()).records)

/** Tells the phone the records with these ids are kept. */
export const drainSignals = (
  ids: ReadonlyArray<string>
): Promise<ForeignOutcome<void>> => ask((m) => m.drained([...ids]))

/** Calls `listener` whenever a signal that is on changes while the app runs (the next alarm); returns what stops it. */
export function watchSignals(listener: () => void): () => void {
  let stopped = false
  const handle = ask((m) =>
    m.onChanged(() => {
      if (!stopped) listener()
    })
  )
  return (): void => {
    stopped = true
    void ask(async () => {
      const outcome = await handle
      if (outcome.status === "succeeded") await outcome.value.remove()
    })
  }
}
