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

/** The practices by name: "TOPIK, Rust Rounds and Interview". */
const listed = `${practices.slice(0, -1).join(", ")} and ${practices.at(-1) ?? ""}`

/** The first `n` characters of `text` as a person counts them, never one cut in two. */
const first = (text: string, n: number): string =>
  Array.from(new Intl.Segmenter().segment(text), (s) => s.segment)
    .slice(0, n)
    .join("")

export const MODE_WORDS = {
  /** Why an edit can't be saved, in one line. */
  refused: (r: Refusal): string => {
    switch (r.k) {
      case "long-name": {
        return `“${first(r.name, 12)}…” is too long a name. Make it shorter.`
      }
      case "shape": {
        return "Clock can't keep the modes as they are. Start again from the ones you have."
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
      case "routine": {
        return `${r.name} is a routine, so each of its steps is a task. Add the steps one by one.`
      }
      case "practice": {
        return `${r.name} can't count as practice: only ${listed} do.`
      }
      case "empty": {
        return `${r.name} would have nothing on the dial under it. Show one of its tasks, or hide it too.`
      }
      case "kept": {
        return `${r.name} can't be taken away, since Clock keeps every mode it has had. You can hide it instead.`
      }
      case "kind": {
        return r.ring
          ? `${r.name} is a task, so it can't hold others. Add a new mode for them, and hide this one if you like.`
          : `${r.name} counts as “${CLOCK_WORDS.kind(r.was)}”, and stays so. Add a new one and hide this one.`
      }
      case "was": {
        return "What you kept before stays read as it was."
      }
      case "anchor": {
        return `Clock plans with ${r.name}, so it stays. You can rename it or change its icon.`
      }
      case "size": {
        return "That's more modes than Clock keeps in one save. Shorten some names, or add fewer."
      }
      case "basket": {
        return "These modes were saved on a phone with a newer Clock. Update Clock on this phone to read them."
      }
      default: {
        return assertNever(r)
      }
    }
  },
} as const
