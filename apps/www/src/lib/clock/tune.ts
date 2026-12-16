/**
 * The numbers Clock's guesses can learn (CLK11), as one closed family, and
 * the policy with the owner's accepted moves applied. Each member names its
 * predictor, reads its number from a policy and writes a policy with it
 * moved, so a new member is a case the compiler checks, never a branch on a
 * string. Pure.
 *
 * The policy also carries the cases the owner made, from each split they
 * accepted (C2203), and the steps they asked to be pointed out (C2205).
 *
 * Only an accepted tune moves a number (never a silent move): `policyOf`
 * applies the newest accepted tune of each member, and nothing else. A tune
 * of a path this phone doesn't know (one a newer phone kept) is left as kept
 * and read by nothing here. A number out of its member's range is not
 * applied either: no record moves a guess past a day.
 */
import type { Known } from "@/lib/clock/fold"
import type { Case, ClockPolicy } from "@/lib/clock/policy"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import { remindersOf } from "@/lib/clock/remind"
import type { PlanAnswer, PredictorId } from "@/lib/clock/types"
import { DAY } from "@/lib/clock/types"

/** A number a guess is made with, by its path in the policy. */
export type TunedParam =
  | "sleep.workdayMinutes"
  | "sleep.offMinutes"
  | "sleep.offWake"
  | "windDownMinutes"

type Member = {
  readonly predictor: PredictorId
  /** A length (minutes long) or an edge (a time of day, minutes from midnight). */
  readonly unit: "length" | "edge"
  readonly read: (p: ClockPolicy) => number
  readonly write: (p: ClockPolicy, value: number) => ClockPolicy
}

export const TUNED: { readonly [P in TunedParam]: Member } = {
  "sleep.workdayMinutes": {
    predictor: "sleep",
    unit: "length",
    read: (p) => p.sleep.workdayMinutes,
    write: (p, workdayMinutes) => ({
      ...p,
      sleep: { ...p.sleep, workdayMinutes },
    }),
  },
  "sleep.offMinutes": {
    predictor: "sleep",
    unit: "length",
    read: (p) => p.sleep.offMinutes,
    write: (p, offMinutes) => ({ ...p, sleep: { ...p.sleep, offMinutes } }),
  },
  "sleep.offWake": {
    predictor: "sleep",
    unit: "edge",
    read: (p) => p.sleep.offWake,
    write: (p, offWake) => ({ ...p, sleep: { ...p.sleep, offWake } }),
  },
  windDownMinutes: {
    predictor: "windDown",
    unit: "length",
    read: (p) => p.windDownMinutes,
    write: (p, windDownMinutes) => ({ ...p, windDownMinutes }),
  },
}

/** Every member, in the order Facts lists them. */
export const TUNED_PARAMS: ReadonlyArray<TunedParam> = [
  "sleep.workdayMinutes",
  "sleep.offMinutes",
  "sleep.offWake",
  "windDownMinutes",
]

const isTunedParam = (param: string): param is TunedParam =>
  Object.hasOwn(TUNED, param)

/** Whether `value` is a number `param` can take: a length longer than nothing and shorter than a day, an edge within the day. */
export function fits(param: TunedParam, value: number): boolean {
  return TUNED[param].unit === "length"
    ? value > 0 && value < DAY
    : value >= 0 && value < DAY
}

/** The policy Clock guesses with now: `base`, with each accepted tune applied. */
export function policyOf(
  known: Pick<Known, "tunes" | "answers" | "modes">,
  base: ClockPolicy = CLOCK_POLICY
): ClockPolicy {
  // The owner's tree (#3965): the seed's own when they saved none, so a
  // policy nothing moved is the base itself.
  let policy =
    known.modes === base.modes ? base : { ...base, modes: known.modes }
  for (const [param, tune] of known.tunes.accepted)
    if (isTunedParam(param) && fits(param, tune.to))
      policy = TUNED[param].write(policy, tune.to)
  const cases = casesOf(known.answers)
  const reminders = remindersOf(known.answers)
  return cases.length === 0 && reminders.length === 0
    ? policy
    : {
        ...policy,
        cases: [...policy.cases, ...cases],
        reminders: [...policy.reminders, ...reminders],
      }
}

/**
 * The cases the owner made (C2203): the newest answer to each task's split
 * in a context, when it was accepted, with the number they named.
 */
function casesOf(answers: ReadonlyArray<PlanAnswer>): ReadonlyArray<Case> {
  const newest = new Map<string, PlanAnswer & { of: "split" }>()
  for (const a of answers)
    if (a.of === "split") newest.set(`${a.task} ${a.context}`, a)
  return [...newest.values()]
    .filter((a) => a.decision === "accepted")
    .map(({ task, context, as, minutes }) => ({ task, context, as, minutes }))
}
