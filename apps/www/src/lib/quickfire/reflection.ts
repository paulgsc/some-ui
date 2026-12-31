/**
 * The reflection after a round of Quickfire (paulgsc/some-ui#4697): one
 * recording a set, said on a page after its last card, in which the owner may
 * ask for a reading. The night's run answers each (`CameAnswer`), and home
 * keeps the answer.
 */
import type { QuickfireSet } from "@some-ui/interview-week"

import type { Asked } from "@/lib/readings-asked"

/** The first week with a reflection: the one before it went out without. */
const FIRST_OPENS = Date.parse("2027-01-04T00:00:00-08:00")

/** Whether `set` ends in a reflection. */
export const reflects = ({ opens }: Pick<QuickfireSet, "opens">): boolean =>
  Date.parse(opens) >= FIRST_OPENS

/** What a reflection names: its whole set. No card has this id. */
export const reflectionRef = (set: string): string => `${set}:reflection`

/** What home says came of a recording, or why this phone can't say. */
export type CameAnswer =
  /** Home lists it: `came` null while the night's run has yet to read it. */
  | { readonly kind: "listed"; readonly came: Asked["answer"] }
  | { readonly kind: "notHeld" }
  /** A home from before it kept these. */
  | { readonly kind: "olderHome" }
  | { readonly kind: "unpaired" }
  | { readonly kind: "busy" }
  | { readonly kind: "unreadable" }
  | { readonly kind: "unreachable" }

/** Whether `answer` is home's last word: an answer is never written over. */
export const isSettled = (answer: CameAnswer | undefined): boolean =>
  answer?.kind === "listed" && answer.came !== null
