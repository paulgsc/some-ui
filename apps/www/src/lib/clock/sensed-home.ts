/**
 * The runtime that keeps home sensed (#3845, C2133): it reads each answer home
 * gives (`home-link/answered`), steps `./sensed` and keeps the stretch it owes
 * as a `mode` record with `via: "link"`, and settles when the page is put
 * away. It starts from the stretch kept last, so a page reopened at home goes
 * on with the same stretch. One per page load, started by the app shell; its
 * snapshot is what the dial reads. What a page reclaimed or crashed before
 * the next keep loses is in `./sensed`.
 */
import { createListeners } from "@some-ui/core-utils"

import { sensedRecord } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import { clockRecords, keepClockRecord } from "@/lib/clock/records"
import type { Sensing, SensingEvent } from "@/lib/clock/sensed"
import { sensingFrom, stepSensed } from "@/lib/clock/sensed"
import { stampNow } from "@/lib/clock/stamp"
import { minuteOf } from "@/lib/clock/time"
import { lastAnswer, subscribeAnswers } from "@/lib/home-link/answered"

const listeners = createListeners()
let sensing: Sensing | null = null

function current(): Sensing {
  sensing ??= sensingFrom(
    fold(clockRecords()).happened.sensed.home.at(-1) ?? null
  )
  return sensing
}

function dispatch(event: SensingEvent): void {
  const { sensing: next, keep } = stepSensed(current(), event)
  if (keep !== null)
    keepClockRecord(
      sensedRecord({ sensor: "link", span: keep }, clockRecords(), stampNow())
    )
  if (next !== sensing) {
    sensing = next
    listeners.notify()
  }
}

/** The sensing as it stands. */
export const sensedHome = (): Sensing => current()

export const subscribeSensedHome = listeners.add

/** Starts reading home's answers and the page's visibility; returns what stops it. */
export function startSensingHome(): () => void {
  const onAnswer = (): void => {
    const at = lastAnswer()
    if (at !== null) dispatch({ type: "answered", at: minuteOf(new Date(at)) })
  }
  const onVisibility = (): void => {
    if (document.visibilityState === "hidden") dispatch({ type: "settle" })
  }
  onAnswer()
  const stopAnswers = subscribeAnswers(onAnswer)
  document.addEventListener("visibilitychange", onVisibility)
  return (): void => {
    stopAnswers()
    document.removeEventListener("visibilitychange", onVisibility)
    dispatch({ type: "settle" })
  }
}
