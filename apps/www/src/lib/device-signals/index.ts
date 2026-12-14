/**
 * What the phone itself says about the owner's day, read on the phone with
 * no network (Clock epic #3703): today, the next alarm its clock will ring.
 * The app's `DeviceSignals` plugin answers; every call goes through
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

/** The next alarm clock, in epoch ms, and the app that set it (an Android package name); null when none is set. */
export type NextAlarm = {
  readonly at: number
  readonly by: string | null
} | null

/** Each answers from the phone's own state. */
const READ_DEADLINE_MS = 10_000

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

/** The next alarm the phone will ring, or null when none is set. */
export const readNextAlarm = (): Promise<ForeignOutcome<NextAlarm>> =>
  ask(async (m) => {
    const { at, by } = await m.nextAlarm()
    return at === null ? null : { at, by }
  })

/** Calls `listener` whenever the next alarm changes while the app runs; returns what stops it. */
export function watchNextAlarm(listener: () => void): () => void {
  let stopped = false
  const handle = ask((m) =>
    m.onAlarm(() => {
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
