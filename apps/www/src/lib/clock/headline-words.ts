/**
 * The foyer's Clock headline in the person's words (#3942): what is going
 * on now and what Clock nudges next, each by what it is, never by how Clock
 * reads it. Pure, and tested for that (`__tests__/headline-words.test.ts`).
 */
import { assertNever } from "@some-ui/core-utils"

import type { Headline, Nudge } from "@/lib/clock/headline"
import type { ModeTree } from "@/lib/clock/modes"
import { timeOf } from "@/lib/clock/time"
import type { Minute } from "@/lib/clock/types"
import type { Source } from "@/lib/clock/words"
import { CLOCK_WORDS } from "@/lib/clock/words"

/**
 * Where what holds now came from, as the headline says it: short for what
 * the owner reported and what an app recorded, the two it says most, and
 * Clock's own source words for the rest.
 */
const from = (source: Source): string =>
  source === "said"
    ? "Reported"
    : source === "recorded"
      ? "Recorded"
      : source === "not-said"
        ? "Not reported"
        : CLOCK_WORDS.source(source)

export const HEADLINE_WORDS = {
  /** The headline's name, as a screen reader says it. */
  label: "What Clock has for now",
  now: (at: Minute): string => `Now · ${timeOf(at)}`,
  /** The headline's two lines: what, and how Clock knows it. */
  lines: (
    h: Headline,
    modes: ModeTree
  ): { readonly what: string; readonly how: string } => {
    switch (h.k) {
      case "doing": {
        return {
          what: h.what,
          how: `Since ${timeOf(h.since)} · ${from(h.source)}`,
        }
      }
      case "guess": {
        return {
          what: `${CLOCK_WORDS.dial.mode(h.task, modes)}?`,
          how: "Clock's guess · not saved",
        }
      }
      case "last": {
        return {
          what: CLOCK_WORDS.now.what(h.checkIn, modes),
          how: `Last reported ${timeOf(h.checkIn.from)} · end unconfirmed`,
        }
      }
      case "nothing": {
        return {
          what: "Nothing reported yet",
          how: "Tap to tell Clock",
        }
      }
      default: {
        return assertNever(h)
      }
    }
  },
  /** The nudge line under it. */
  nudge: (n: Nudge | null): string =>
    n === null
      ? "Nothing else planned today"
      : n.now
        ? `${CLOCK_WORDS.practice(n.practice)} is planned now`
        : `Next: ${CLOCK_WORDS.practice(n.practice)} at ${timeOf(n.at)}`,
  /** The nudge line as a screen reader says what tapping it opens. */
  open: (n: Nudge): string => `Open ${CLOCK_WORDS.practice(n.practice)}`,
} as const
