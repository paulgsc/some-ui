/**
 * What a refused version of the owner's tree of modes says (#3965): each
 * refusal in the owner's words, by the names they gave, what can't be done
 * and, where there is one, the way that can. Pure, and in one table its test
 * holds to the person's terms.
 */
import { assertNever } from "@some-ui/core-utils"

import type { Hue } from "@/lib/clock/mode-basket"
import { RING_MAX } from "@/lib/clock/mode-basket"
import type { Refusal } from "@/lib/clock/mode-schema"
import { PRACTICES } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

/** Each hue, more than one of it. */
const HUES: Readonly<Record<Hue, string>> = {
  red: "reds",
  orange: "oranges",
  yellow: "yellows",
  green: "greens",
  teal: "teals",
  blue: "blues",
  violet: "violets",
}

/** The most a ring holds, in words: a new `RING_MAX` is a case the compiler asks for. */
const MOST: Readonly<Record<typeof RING_MAX, string>> = { 12: "twelve" }

const practices = PRACTICES.map(CLOCK_WORDS.practice)

/** The practices by name: "TOPIK, Rust Rounds and Interview prep". */
const listed = `${practices.slice(0, -1).join(", ")} and ${practices.at(-1) ?? ""}`

export const MODE_WORDS = {
  /** Why an edit can't be saved, in one line. */
  refused: (r: Refusal): string => {
    switch (r.k) {
      case "newer": {
        return "These modes were saved on a newer Clock, so this phone keeps the ones before."
      }
      case "no-name": {
        return "Every mode needs a name."
      }
      case "same-hue": {
        return `${r.names[0]} and ${r.names[1]} are side by side. Two ${HUES[r.hue]} can't sit side by side.`
      }
      case "full": {
        return r.under === null
          ? `There can be at most ${MOST[RING_MAX]} places.`
          : `${r.under} holds at most ${MOST[RING_MAX]}. Hide one to make room.`
      }
      case "practice": {
        return `${r.name} can't be practice: only ${listed} are, each where it is.`
      }
      case "empty": {
        return `${r.name} would have nothing on the dial under it. Show one of its tasks, or hide it too.`
      }
      case "kept": {
        return `${r.name} can't be taken away: what you kept names it. You can hide it instead.`
      }
      case "kind": {
        return `${r.name} stays ${CLOCK_WORDS.kind(r.was).toLowerCase()}. Add a new one and hide this one.`
      }
      case "was": {
        return "What you kept before stays read as it was."
      }
      case "anchor": {
        return `Clock plans with ${r.name}, so it stays. You can rename it or change its icon.`
      }
      default: {
        return assertNever(r)
      }
    }
  },
} as const
