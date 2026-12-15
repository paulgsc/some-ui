/**
 * Now's practice slot in the person's words (#3933, RD3a): the practice that
 * fits now and why, or why nothing does, each by what it is, never by how
 * Clock works it out. Pure, and tested for that
 * (`__tests__/offer-words.test.ts`).
 */
import { assertNever } from "@some-ui/core-utils"

import type { ModeTree } from "@/lib/clock/modes"
import type { NoOffer, PracticeOffer } from "@/lib/clock/offer"
import { timeOf } from "@/lib/clock/time"
import type { Minute, PracticeId } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

const left = (offer: PracticeOffer, now: Minute): string =>
  `${String(offer.window.until - now)} min left`

/** Why nothing is offered, one line each. */
const NONE: Readonly<Record<NoOffer, string>> = {
  driving: "Nothing while you're driving.",
  "drive-unended":
    "Your drive has no end yet. Practice waits until you report what's next.",
  "in-the-car":
    "Your phone is in the car. Practice waits until you report a stop.",
  "under-way": "Practice comes up in a break, or in an hour planned for it.",
  "no-expected-end":
    "Clock doesn't know yet when this ends, so nothing comes up.",
  "no-hour-now": "No planned practice is waiting right now.",
  "nothing-planned": "Nothing planned for today is left to practise.",
  "too-short": "Not enough time left for what's planned today.",
  "set-aside": "Set aside for now.",
}

export const OFFER_WORDS = {
  /** The slot's heading, and its name to a screen reader. */
  heading: "Practice that fits now",
  practice: (practice: PracticeId): string => CLOCK_WORDS.practice(practice),
  /** Why it fits, in one line. */
  why: (offer: PracticeOffer, now: Minute, modes: ModeTree): string => {
    const until = timeOf(offer.window.until)
    switch (offer.because.k) {
      case "planned-hour": {
        return `Planned until ${until}, ${left(offer, now)}.`
      }
      case "reported-stop": {
        return `${CLOCK_WORDS.dial.mode(offer.because.task, modes)} until about ${until}, ${left(offer, now)}.`
      }
      default: {
        return assertNever(offer.because)
      }
    }
  },
  /** What opening it is: an open, never a promise. */
  optional: "Optional. Only the practice itself counts.",
  open: (practice: PracticeId): string =>
    `Open ${CLOCK_WORDS.practice(practice)}`,
  notNow: "Not now",
  /** What Not now did, for the Notice. */
  setAside: (practice: PracticeId): string =>
    `${CLOCK_WORDS.practice(practice)} set aside for now. Nothing else changed.`,
  /** Why nothing is offered. */
  none: (why: NoOffer): string => NONE[why],
} as const
