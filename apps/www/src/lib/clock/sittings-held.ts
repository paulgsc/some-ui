/**
 * The `left`s this phone holds of home's (CLK15): an answer read as home
 * serves it (`LeftsSchema`, the contract `app_events.lefts`), and what one
 * read's answer replaces. Pure.
 *
 * An answered read replaces exactly what it covers, the held `left`s of its
 * affordances with `at` in its window, so a window home didn't answer keeps
 * what it last gave. A `left` before the first day Clock reads is let go:
 * home keeps it, and Clock shows nothing that old.
 *
 * Promise CLS3: held by `__tests__/sittings-home.test.ts`.
 */
import type { SittingLeft } from "@some-ui/engagement"
import { z } from "zod"

import type { Window } from "@/lib/clock/sittings-asks"
import type { LeftsAsk } from "@/lib/home-link/app-event-lefts"

const LeftSchema = z.object({
  pipeline: z.string().min(1),
  affordance: z.string().min(1),
  surface: z.enum(["apk", "web"]),
  at: z.iso.datetime(),
  startedAt: z.iso.datetime(),
  place: z.string().min(1),
  next: z.string().min(1).optional(),
  entry: z.string().min(1).optional(),
})

/** Home's answer to one read. */
export const LeftsSchema = z.object({
  lefts: z.array(LeftSchema),
  partial: z.boolean(),
})

/** One read home answered: its window, the affordances it asked, and the `left`s it gave. */
export type Answered = {
  readonly window: Window
  readonly affordances: LeftsAsk["affordances"]
  readonly lefts: ReadonlyArray<SittingLeft>
}

const keyOf = (a: {
  readonly pipeline: string
  readonly affordance: string
  readonly surface: string
}): string => `${a.pipeline}.${a.affordance}.${a.surface}`

const covers = (answered: Answered, left: SittingLeft): boolean => {
  const at = Date.parse(left.at)
  return (
    at >= answered.window.fromMs &&
    at <= answered.window.toMs &&
    answered.affordances.some((a) => keyOf(a) === keyOf(left))
  )
}

/** What `held` becomes once `answers` land: each replaces what it covers, and nothing before `sinceMs` stays. Oldest first. */
export function replaced(
  held: ReadonlyArray<SittingLeft>,
  answers: ReadonlyArray<Answered>,
  sinceMs: number
): ReadonlyArray<SittingLeft> {
  const kept = held.filter(
    (left) =>
      Date.parse(left.at) >= sinceMs && !answers.some((a) => covers(a, left))
  )
  return [...kept, ...answers.flatMap((a) => a.lefts)].sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at)
  )
}
