/**
 * Where the reminder reads Clock's day from, on the phone (CLK10): Clock's
 * modules are the Android app's alone, so shared code (the settings' status
 * line) asks through here, and the phone's nudge plumbing (`./native`) sets
 * the reader when it loads. Elsewhere nothing is set, and there is no Clock
 * day: the reminder reads as it did before Clock.
 */
import type { ClockDay } from "./index"

let read: ((at: Date) => ClockDay | null) | null = null

/** Sets how Clock's day is read; the phone's plumbing calls it once. */
export function setClockDaySource(source: (at: Date) => ClockDay | null): void {
  read = source
}

/** Clock's day from `at`, or null where Clock isn't (another build, or not yet used). */
export const clockDayAt = (at: Date): ClockDay | null => read?.(at) ?? null
