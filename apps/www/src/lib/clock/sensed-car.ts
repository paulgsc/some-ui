/**
 * The runtime that keeps the car sensed (#3907, C2240): it reads what the
 * phone holds of the owner's car Bluetooth (`lib/car-link`) when the page
 * starts, comes to the front, or hears a stretch open or end while it runs;
 * keeps each ended stretch as a `mode` record with `via: "bluetooth"`; and,
 * only once every one read was kept, tells the phone to let them go. A
 * stretch not kept stays on the phone and is kept by the next read. When
 * the page is put away it keeps the stretch under way so far
 * (`./sensed-stretches`). One per page load, started by the Android app's
 * shell; its snapshot is what the dial and the Now face read. With no
 * device chosen the phone holds nothing, and nothing is kept.
 */
import { createListeners } from "@some-ui/core-utils"

import { MOBILE_APP } from "@/lib/build-profile"
import type { CarRead } from "@/lib/car-link"
import { drainCar, readCar, watchCar } from "@/lib/car-link"
import { sensedRecord } from "@/lib/clock/day"
import { clockRecords, keepClockRecord } from "@/lib/clock/records"
import type {
  Owed,
  StretchRead,
  StretchSensing,
} from "@/lib/clock/sensed-stretches"
import {
  drainThrough,
  keptTo,
  readStretches,
  settleStretch,
  STRETCHES_START,
} from "@/lib/clock/sensed-stretches"
import { stampNow } from "@/lib/clock/stamp"
import { minuteOf } from "@/lib/clock/time"
import type { Minute } from "@/lib/clock/types"

const listeners = createListeners()
let sensing: StretchSensing = STRETCHES_START

const minute = (ms: number): Minute => minuteOf(new Date(ms))

function become(next: StretchSensing): void {
  if (next === sensing) return
  sensing = next
  listeners.notify()
}

/** Keeps `span` as the car's, with no end when it ended unheard; whether it was kept. */
const keep = (span: Owed): boolean =>
  keepClockRecord(
    sensedRecord({ sensor: "bluetooth", span }, clockRecords(), stampNow())
  ) === "kept"

/** The phone's read in minutes. */
export const minutesOf = (read: CarRead): StretchRead => ({
  ended: read.ended.map((e) => ({
    from: minute(e.from),
    until: e.unknown ? null : minute(e.until),
  })),
  open: read.open === null ? null : minute(read.open),
})

/**
 * Reads the phone once and keeps what it owes. Resolves whether it all
 * holds: read, kept and let go; false leaves the phone holding what it had.
 */
async function readOnce(): Promise<boolean> {
  const outcome = await readCar()
  if (outcome.status !== "succeeded") return false
  const { sensing: next, keep: owed } = readStretches(
    sensing,
    minutesOf(outcome.value)
  )
  become(next)
  // Every one, even after one fails: what is kept twice holds the same.
  const kept = owed.map(keep).every(Boolean)
  const through = drainThrough(outcome.value.ended)
  // Let go only once all are kept: otherwise the phone keeps them for the next read.
  if (kept && through !== null) drainCar(through)
  const again = outcome.value.lookAgainMs
  if (again !== undefined && again !== null) lookAgain(again)
  return kept
}

/** The one read waiting on the phone's grace, while the page senses. */
let later: ReturnType<typeof setTimeout> | null = null
let sensingPage = false

/** Reads again in `ms`: the phone couldn't yet vouch for what is open, and no edge will come to say. */
function lookAgain(ms: number): void {
  if (!sensingPage) return
  // Lifetime: cleared by the next lookAgain and by startSensingCar's stop.
  if (later !== null) clearTimeout(later)
  later = setTimeout(() => {
    later = null
    void refresh()
  }, ms)
}

/** One read at a time: a read asked for during one runs once it ends, and every asker waits for it. */
let reading: Promise<boolean> = Promise.resolve(true)
let next: Promise<boolean> | null = null
function refresh(): Promise<boolean> {
  next ??= reading
    // Ignored: a read that threw kept nothing and let nothing go, so the
    // phone still holds its stretches for this next read.
    .catch(() => false)
    .then(() => {
      next = null
      return readOnce()
    })
  reading = next
  return next
}

/** Keeps the stretch under way so far, when the page is put away. */
function settle(): void {
  const owed = settleStretch(sensing, stampNow().now)
  if (owed !== null && keep(owed)) become(keptTo(sensing, owed.until))
}

/**
 * Keeps the stretch under way up to now, whatever was kept before: when a
 * choice is about to let the phone's stretches go. False when it couldn't
 * be kept.
 */
export function keepCarSoFar(): boolean {
  const now = stampNow().now
  const open = sensing.open
  if (open === null || now <= open) return true
  if (!keep({ from: open, until: now })) return false
  become(keptTo(sensing, now))
  return true
}

/** The sensing as it stands. */
export const sensedCar = (): StretchSensing => sensing

export const subscribeSensedCar = listeners.add

/**
 * Reads the phone now and keeps all it holds: before a choice lets the
 * phone's stretches go, and after. False when it couldn't all be kept.
 */
export async function rereadCar(): Promise<boolean> {
  return MOBILE_APP ? refresh() : true
}

/** Starts reading the car's Bluetooth and the page's visibility; returns what stops it. */
export function startSensingCar(): () => void {
  if (!MOBILE_APP) return (): void => undefined
  sensingPage = true
  const onVisibility = (): void => {
    if (document.visibilityState === "hidden") settle()
    else void refresh()
  }
  void refresh()
  const stopWatch = watchCar(() => {
    void refresh()
  })
  document.addEventListener("visibilitychange", onVisibility)
  return (): void => {
    stopWatch()
    sensingPage = false
    if (later !== null) clearTimeout(later)
    later = null
    document.removeEventListener("visibilitychange", onVisibility)
    settle()
  }
}
