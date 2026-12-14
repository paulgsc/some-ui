/**
 * The runtime that keeps the records this phone makes itself (Clock epic
 * #3703, C2254; `./signals`): the phone reads each signal, makes each record
 * and sends it home, also with the app closed (`lib/device-signals`); this
 * keeps each record the phone holds in Clock's own list, under the same id,
 * and only then lets the phone drop it. The clock lane's send of it then
 * finds home holding it unchanged.
 *
 * - **A look** reads every signal and keeps what the phone holds: when the
 *   page starts, comes to the front, or hears a signal change while it runs.
 *   A signal the owner hasn't turned on is not read.
 * - **A record Clock won't keep** (not a signal's kind, malformed, or an id
 *   already taken by another) stays on the phone and is reported, never
 *   dropped.
 *
 * One per page load, started by the Android app's shell (`ClockSensing`).
 */
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

import { MOBILE_APP } from "@/lib/build-profile"
import { keepClockRecord } from "@/lib/clock/records"
import { isSignalRecord } from "@/lib/clock/signals"
import { drainSignals, lookSignals, watchSignals } from "@/lib/device-signals"

/**
 * The ids of `held` Clock keeps (or already kept as it is), each kept as it
 * goes. One it won't keep is reported and left on the phone.
 */
export function keepHeld(held: ReadonlyArray<unknown>): ReadonlyArray<string> {
  const kept: Array<string> = []
  for (const record of held) {
    const outcome = isSignalRecord(record)
      ? keepClockRecord(record)
      : "malformed"
    if (outcome === "kept" && isSignalRecord(record)) kept.push(record.id)
    else
      reportFailure({
        port: "Clock (keep what the phone read)",
        error: toIntentError(new Error(`signal record not kept: ${outcome}`)),
      })
  }
  return kept
}

/** Keeps what the phone answered it holds, then lets the phone drop those. */
export async function keepAndDrain(
  held: ReadonlyArray<unknown>
): Promise<void> {
  const kept = keepHeld(held)
  // Ignored: a drain that fails leaves them on the phone, and the next
  // look keeps them again under the same ids, which holds them as they are.
  if (kept.length > 0) await drainSignals(kept)
}

/** One look at a time: a look asked for during one runs once it ends. */
let looking: Promise<void> = Promise.resolve()
function look(): Promise<void> {
  looking = looking.then(async () => {
    const outcome = await lookSignals()
    if (outcome.status === "succeeded") await keepAndDrain(outcome.value)
  })
  return looking
}

/** Starts looking at the phone's signals and the page's visibility; returns what stops it. */
export function startReadingSignals(): () => void {
  if (!MOBILE_APP) return (): void => undefined
  const onVisibility = (): void => {
    if (document.visibilityState === "visible") void look()
  }
  void look()
  const stopWatch = watchSignals(() => {
    void look()
  })
  document.addEventListener("visibilitychange", onVisibility)
  return (): void => {
    stopWatch()
    document.removeEventListener("visibilitychange", onVisibility)
  }
}
