/**
 * Every word the phone's own signals show (Clock epic #3703, C2254):
 * Settings' wake alarm row, and what a failed look at the phone says. Pure,
 * and the one place these words live, so they say what is kept where and
 * never the machinery behind it (`./__tests__/words.test.ts`).
 */
import { dayAndTime } from "@/lib/format"

export const DEVICE_SIGNALS_WORDS = {
  title: "My wake alarm",
  about:
    "While this is on, the alarm set on this phone is when Clock plans for you to wake, on each of your phones. Each alarm you set or cancel is kept on this phone and on home.",
  on: "Clock plans your wake from this phone’s alarm.",
  off: "Clock doesn’t use this phone’s alarm.",
  turnOn: "Use this phone’s alarm",
  turnOff: "Stop using it",
  /** When the phone last got an alarm to home without the app open, epoch ms. */
  sentClosed: (at: number): string =>
    `Last reached home with the app closed: ${dayAndTime(at)}.`,
  neverClosed: "Hasn’t reached home with the app closed yet.",
  reading: "Looking at this phone’s alarm…",
  turningOn: "Starting to use this phone’s alarm…",
  turningOff: "Stopping Clock’s use of this phone’s alarm…",
  missing: "This phone can’t say when its next alarm is.",
  late: "The phone didn’t answer. Try again.",
  failed: "That didn’t work. Try again.",
} as const
