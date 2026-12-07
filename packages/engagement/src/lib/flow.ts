/**
 * What a `left` says about its affordance, read one way everywhere (CLK15):
 * where its `next` went (`nextStep`), and what leaving at a place means for
 * an affordance that is a flow (`flowEnding`). Friction's weekly read and
 * the sittings Clock counts (`sittings.ts`) both read a `left` through these,
 * so neither keeps a copy of the rule. Pure.
 */
import type { Affordance } from "@engagement/lib/registry"

/** What leaving a flow at a place means (`Affordance.flow`). */
export type FlowEnding = "finished" | "exercised" | "part-way"

/**
 * Where a `left`'s `next` went, from the affordance it left:
 *
 * - `within`: one of its own places, a bare id: the same item, one step on;
 * - `again`: one of its own places as `<affordance>.<place>`: its screen
 *   closed and came on again in the same turn (the next item of the same
 *   affordance);
 * - `out`: anything else: another affordance's place, or `elsewhere`.
 */
export type NextStep = "within" | "again" | "out"

/** The part of an affordance `nextStep` reads. */
type WithPlaces = Pick<Affordance, "id"> & {
  readonly places?: ReadonlyArray<{ readonly id: string }>
}

/** Where `next`, as a `left` of `affordance` names it, went (`NextStep`). */
export function nextStep(affordance: WithPlaces, next: string): NextStep {
  const own = (place: string): boolean =>
    (affordance.places ?? []).some((p) => p.id === place)
  if (own(next)) return "within"
  const dot = next.indexOf(".")
  return dot > 0 &&
    next.slice(0, dot) === affordance.id &&
    own(next.slice(dot + 1))
    ? "again"
    : "out"
}

/**
 * What leaving `affordance` at `place` for another screen means: the flow
 * list `place` is in, or null for an affordance that is no flow or a place
 * none of its lists names. The registry names a place in one list at most
 * (`findRegistryProblems`), so the order here never decides.
 */
export function flowEnding(
  affordance: Pick<Affordance, "flow">,
  place: string
): FlowEnding | null {
  const { flow } = affordance
  if (flow === undefined) return null
  if (flow.finishedAt.includes(place)) return "finished"
  if (flow.exercisedAt.includes(place)) return "exercised"
  if (flow.partWayAt.includes(place)) return "part-way"
  return null
}
