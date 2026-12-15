/**
 * The app's own `Permissions` plugin (`apps/mobile`'s
 * `PermissionsPlugin.java`), as the port `./runtime` runs over. Every wait
 * goes through `callForeign` (F1); a build without the plugin answers
 * `unavailable`, and the page says it can't read them here.
 *
 * Only ever imported dynamically, by `./runtime`'s caller on the Android app.
 * The plugin proxy is never resolved from a promise (it answers `then`).
 */
import { registerPlugin } from "@capacitor/core"
import type { ForeignPort, ForeignVerdict } from "@some-ui/intent-kit"
import {
  callForeign,
  ForeignDeadlineError,
  reportFailure,
} from "@some-ui/intent-kit"

import { isMissingPlugin } from "@/lib/intent/foreign"

import type { AskAnswer, ReadKey } from "./model"
import type { PermissionsPort, PhoneReading, PortResult } from "./runtime"
import type { PhoneAsk, PhoneScreen } from "./table"

type PermissionsPlugin = {
  read: (options: {
    keys: ReadonlyArray<ReadKey>
  }) => Promise<{ readings: ReadonlyArray<"on" | "off">; phone: string }>
  ask: (options: { ask: PhoneAsk }) => Promise<{ answer: AskAnswer }>
  open: (options: { screen: PhoneScreen }) => Promise<void>
}

const Permissions = registerPlugin<PermissionsPlugin>("Permissions")

/** Reading and opening answer at once. */
const QUICK_MS = 10_000
/** Android's question waits on a person, who may leave it up a while. */
const ASK_MS = 300_000

/**
 * Why the plugin gave up on an ask it could not see through
 * (`PermissionsPlugin.java`), said for the app's failure log, which is
 * where the owner reads it; the native message, naming the permission,
 * follows in its parenthesis.
 */
const NATIVE_GIVE_UPS: ReadonlyMap<string, string> = new Map([
  [
    "NO_QUESTION",
    "Android didn't show its question about a permission, so nothing was asked.",
  ],
  [
    "NO_ANSWER",
    "Android's question about a permission closed, and its answer never reached the app.",
  ],
  [
    "STILL_ASKING",
    "Android hadn't finished with an earlier question, so it didn't ask this one.",
  ],
  [
    "ANSWER_FAILED",
    "Android answered about a permission, and the app couldn't read the answer.",
  ],
  ["ASK_FAILED", "The app couldn't ask Android about a permission."],
])

const codeOf = (error: unknown): string | undefined =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  typeof error.code === "string"
    ? error.code
    : undefined

/** What a failure of the plugin means here; exported for its test. */
export function classify(error: unknown): ForeignVerdict {
  const gaveUp = NATIVE_GIVE_UPS.get(codeOf(error) ?? "")
  if (gaveUp !== undefined) {
    return { kind: "unreachable", retryable: true, summary: gaveUp }
  }
  if (error instanceof ForeignDeadlineError) {
    return {
      kind: "unreachable",
      retryable: true,
      summary: "Android didn't answer about the app's permissions in time.",
    }
  }
  return isMissingPlugin(error)
    ? {
        kind: "unavailable",
        retryable: false,
        summary: "This build of the app can't read its permissions.",
      }
    : {
        kind: "unknown",
        retryable: true,
        summary: "Reading or changing the app's permissions didn't work.",
      }
}

const PORT: ForeignPort = {
  name: "phone permissions",
  classify,
  report: reportFailure,
}

/** One call, its answer read once it is in: the plugin's promise is never chained. */
async function through<Raw, T>(
  deadlineMs: number,
  start: () => Promise<Raw>,
  answer: (raw: Raw) => T,
  signal?: AbortSignal
): Promise<PortResult<T>> {
  const outcome = await callForeign<Raw>({
    port: PORT,
    deadlineMs,
    start,
    signal,
  }).outcome
  if (outcome.status === "succeeded") {
    return { kind: "ok", value: answer(outcome.value) }
  }
  if (outcome.status === "failed" && outcome.error.kind === "unavailable") {
    return { kind: "unavailable" }
  }
  return { kind: "failed" }
}

export const nativePermissions: PermissionsPort = {
  read: (keys) =>
    through(
      QUICK_MS,
      () => Permissions.read({ keys }),
      ({ readings, phone }): PhoneReading => ({ readings, phone })
    ),
  ask: (ask, signal) =>
    through(
      ASK_MS,
      () => Permissions.ask({ ask }),
      ({ answer }): AskAnswer => answer,
      signal
    ),
  open: (screen, signal) =>
    through(
      QUICK_MS,
      () => Permissions.open({ screen }),
      (): null => null,
      signal
    ),
}
