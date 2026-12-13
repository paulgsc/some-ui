/**
 * The runtime that keeps the car sensed (#3907, C2240): it reads what the
 * phone heard of the owner's car Bluetooth (`lib/car-link`) when the page
 * starts, comes to the front, or hears an edge while it runs; steps
 * `./sensed-edges`; keeps each stretch owed as a `mode` record with
 * `via: "bluetooth"`; and tells the phone the edges it read are kept. It
 * settles when the page is put away. It starts from the stretch kept last,
 * so a page reopened in the car goes on with the same stretch. One per page
 * load, started by the Android app's shell; its snapshot is what the dial
 * and the Now face read. With no device chosen the phone hears nothing, and
 * nothing is kept.
 */
import { createListeners } from "@some-ui/core-utils"

import { MOBILE_APP } from "@/lib/build-profile"
import type { CarRead } from "@/lib/car-link"
import { drainCar, readCar, watchCar } from "@/lib/car-link"
import { sensedRecord } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import { clockRecords, keepClockRecord } from "@/lib/clock/records"
import type { EdgeEvent, EdgeSensing } from "@/lib/clock/sensed-edges"
import { edgesFrom, stepEdges } from "@/lib/clock/sensed-edges"
import { stampNow } from "@/lib/clock/stamp"
import { minuteOf } from "@/lib/clock/time"
import type { Minute } from "@/lib/clock/types"

const listeners = createListeners()
let sensing: EdgeSensing | null = null

function current(): EdgeSensing {
  sensing ??= edgesFrom(fold(clockRecords()).happened.sensed.car.at(-1) ?? null)
  return sensing
}

const minute = (ms: number): Minute => minuteOf(new Date(ms))

function dispatch(event: EdgeEvent): void {
  const { sensing: next, keep } = stepEdges(current(), event)
  for (const span of keep)
    keepClockRecord(sensedRecord("bluetooth", span, clockRecords(), stampNow()))
  if (next !== sensing) {
    sensing = next
    listeners.notify()
  }
}

/** The events a read of the phone makes, in order: each edge, then the look. */
export function eventsOf(read: CarRead, at: Minute): ReadonlyArray<EdgeEvent> {
  const edges = [...read.edges]
    .sort((a, b) => a.at - b.at)
    .map((e): EdgeEvent => ({ type: e.on ? "on" : "off", at: minute(e.at) }))
  const since = read.since === null ? null : minute(read.since)
  return [...edges, { type: "seen", at, since }]
}

/** Reads the phone once and steps by what it heard. */
async function readOnce(): Promise<void> {
  const outcome = await readCar()
  if (outcome.status !== "succeeded") return
  for (const event of eventsOf(outcome.value, stampNow().now)) dispatch(event)
  const last = outcome.value.edges.reduce((m, e) => Math.max(m, e.at), 0)
  if (last > 0) drainCar(last)
}

/** One read at a time: a read asked for during one runs once it ends, and every asker waits for it. */
let reading: Promise<void> = Promise.resolve()
let next: Promise<void> | null = null
function refresh(): Promise<void> {
  next ??= reading
    // Ignored: a read that threw kept nothing and drained nothing, so the
    // phone still holds its edges for this next read.
    .catch(() => undefined)
    .then(() => {
      next = null
      return readOnce()
    })
  reading = next
  return next
}

/** The sensing as it stands. */
export const sensedCar = (): EdgeSensing => current()

export const subscribeSensedCar = listeners.add

/** Reads the phone now, keeping what it heard: before a choice drops its queue, and after. */
export async function rereadCar(): Promise<void> {
  if (MOBILE_APP) await refresh()
}

/** Starts reading the car's Bluetooth and the page's visibility; returns what stops it. */
export function startSensingCar(): () => void {
  if (!MOBILE_APP) return (): void => undefined
  const onVisibility = (): void => {
    if (document.visibilityState === "hidden")
      dispatch({ type: "settle", at: stampNow().now })
    else void refresh()
  }
  void refresh()
  const stopWatch = watchCar(() => {
    void refresh()
  })
  document.addEventListener("visibilitychange", onVisibility)
  return (): void => {
    stopWatch()
    document.removeEventListener("visibilitychange", onVisibility)
    dispatch({ type: "settle", at: stampNow().now })
  }
}
