/**
 * The runtime that keeps the car sensed (#3907, C2240): it reads what the
 * phone heard of the owner's car Bluetooth (`lib/car-link`) when the page
 * starts, comes to the front, or hears an edge while it runs; steps
 * `./sensed-edges`; keeps each stretch owed as a `mode` record with
 * `via: "bluetooth"`; and, once all it owed is kept, tells the phone to
 * drain the queue through the last disconnect read (`drainThrough`), so a
 * stretch still open is read again by the next page. It settles when the
 * page is put away. One per page
 * load, started by the Android app's shell; its snapshot is what the dial
 * and the Now face read. With no device chosen the phone hears nothing, and
 * nothing is kept.
 */
import { createListeners } from "@some-ui/core-utils"

import { MOBILE_APP } from "@/lib/build-profile"
import type { CarRead } from "@/lib/car-link"
import { drainCar, readCar, watchCar } from "@/lib/car-link"
import { sensedRecord } from "@/lib/clock/day"
import { clockRecords, keepClockRecord } from "@/lib/clock/records"
import type { EdgeEvent, EdgeSensing } from "@/lib/clock/sensed-edges"
import { drainThrough, EDGES_START, stepEdges } from "@/lib/clock/sensed-edges"
import { stampNow } from "@/lib/clock/stamp"
import { minuteOf } from "@/lib/clock/time"
import type { Minute } from "@/lib/clock/types"

const listeners = createListeners()
let sensing: EdgeSensing = EDGES_START

const minute = (ms: number): Minute => minuteOf(new Date(ms))

/** Steps by `event` and keeps what it owes; false when a stretch owed wasn't kept. */
function dispatch(event: EdgeEvent): boolean {
  const { sensing: next, keep } = stepEdges(sensing, event)
  let all = true
  for (const span of keep) {
    const kept = keepClockRecord(
      sensedRecord("bluetooth", span, clockRecords(), stampNow())
    )
    if (kept !== "kept") all = false
  }
  if (next !== sensing) {
    sensing = next
    listeners.notify()
  }
  return all
}

/** The events a read of the phone makes, in order: each edge, then the look. */
export function eventsOf(read: CarRead, at: Minute): ReadonlyArray<EdgeEvent> {
  const edges = [...read.edges]
    .sort((a, b) => a.at - b.at)
    .map((e): EdgeEvent => ({ type: e.on ? "on" : "off", at: minute(e.at) }))
  const since = read.since === null ? null : minute(read.since)
  return [...edges, { type: "seen", at, since }]
}

/** Reads the phone once and steps by what it heard; false when the read failed. */
async function readOnce(): Promise<boolean> {
  const outcome = await readCar()
  if (outcome.status !== "succeeded") return false
  let all = true
  for (const event of eventsOf(outcome.value, stampNow().now))
    if (!dispatch(event)) all = false
  const through = drainThrough(outcome.value.edges)
  // Drained only once all it owed is kept: otherwise the next read keeps it.
  if (all && through !== null) drainCar(through)
  return true
}

/** One read at a time: a read asked for during one runs once it ends, and every asker waits for it. */
let reading: Promise<boolean> = Promise.resolve(true)
let next: Promise<boolean> | null = null
function refresh(): Promise<boolean> {
  next ??= reading
    // Ignored: a read that threw kept nothing and drained nothing, so the
    // phone still holds its edges for this next read.
    .catch(() => false)
    .then(() => {
      next = null
      return readOnce()
    })
  reading = next
  return next
}

/** The sensing as it stands. */
export const sensedCar = (): EdgeSensing => sensing

export const subscribeSensedCar = listeners.add

/** Reads the phone now, keeping what it heard: before a choice drops its queue, and after. False when the read failed. */
export async function rereadCar(): Promise<boolean> {
  return MOBILE_APP ? refresh() : true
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
