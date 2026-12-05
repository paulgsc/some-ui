/**
 * Where a week leaves the team, read off the engine's poles: each
 * objective's standing and how far it is from changing, and the best and
 * worst playoff rung still open. The engine (paulgsc/server's
 * `crates/playoff_delta`) solves every way the rest of the season can go;
 * these are the comparisons over its output that name the result.
 */

import type { Poles, StoryWeek } from "./story"

/** Our two groups of rivals. */
export type GroupKey = "division" | "conference"

/** Where an objective stands: clinched, in our hands, needs help, or out. */
export type Standing = "clinched" | "hands" | "help" | "out"

/** A rung of the ladder, best first. */
export type Rung = "top" | "division" | "wildcard" | "out"

/** What the ladder says after a week. */
export type Call = "keep-driving" | "arrived" | "dead-end"

/** Where an objective stands against a group, under ties to us. */
export function standingOf(poles: Poles, key: GroupKey): Standing {
  const g = poles[key]
  if (poles.us.low >= g.ceiling.lose) return "clinched"
  if (poles.us.high >= g.ceiling.win) return "hands"
  if (poles.us.high >= g.floor) return "help"
  return "out"
}

/** Wins and rival losses still needed to clinch; 0 once clinched. */
export const greensOf = (poles: Poles, key: GroupKey): number =>
  Math.max(0, poles[key].ceiling.lose - poles.us.low)

/** Losses we can still afford before an objective is gone; below 0 once out. */
export const redsOf = (poles: Poles, key: GroupKey): number =>
  poles.us.high - poles[key].floor

/** The rung a seed stands on. */
export function rungOf(seed: number | null): Rung {
  if (seed === null) return "out"
  if (seed === 1) return "top"
  return seed <= 4 ? "division" : "wildcard"
}

/** The best rung still reachable and the worst already ours. */
export const ladderOf = (
  poles: Poles
): { readonly best: Rung; readonly worst: Rung } => ({
  best: rungOf(poles.seeds.best),
  worst: rungOf(poles.seeds.worst),
})

/** The call after the week, read off its ladder. */
export function callOf(week: StoryWeek): Call {
  const { best, worst } = ladderOf(week.poles.after)
  if (best === "out") return "dead-end"
  return best === worst ? "arrived" : "keep-driving"
}
