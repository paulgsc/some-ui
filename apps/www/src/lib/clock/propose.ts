/**
 * What Clock has learned of each number its guesses are made with (CLK11,
 * #3714), and the move it proposes, read from the weekly biases (`bias.ts`);
 * and the record of the owner's answer. Pure.
 *
 * **A proposal** stands when a number's bias held, the same way and at least
 * `tune.leastMinutes` off, for `tune.weeks` whole weeks in a row or more, up
 * to the last whole week. The run is those weeks; a week too little was said
 * in breaks it. It moves the number by the run's mean bias, in whole steps of
 * `tune.stepMinutes`, from the number Clock guesses with now.
 *
 * **A decline** (the newest tune of the number, "declined") stops the same
 * proposal until the bias changes, which here means both:
 *
 * - **a different move:** the proposal's `to` is not the one declined; and
 * - **a new run of weeks:** the run started after the last whole week before
 *   the decline was said, so the weeks the owner said no over are not in it.
 *   A run reaching back to the first week Clock reads may have started
 *   earlier, so it is taken as the same run.
 *
 * An accepted tune needs no rule: the weeks are read against the moved number
 * (`bias.ts`), so they propose only what is still off.
 */
import type { Measured, WeekBias } from "@/lib/clock/bias"
import { measure, weeksOf, weeksRead } from "@/lib/clock/bias"
import type { Stamp } from "@/lib/clock/day"
import type { Known } from "@/lib/clock/fold"
import type { ClockPolicy } from "@/lib/clock/policy"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import type { TunedParam } from "@/lib/clock/tune"
import { fits, TUNED, TUNED_PARAMS } from "@/lib/clock/tune"
import type { Minute, PredictorId, Tune } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"
import { weekStart } from "@/lib/clock/week"

export type Proposal = {
  readonly predictor: PredictorId
  readonly param: TunedParam
  readonly from: number
  readonly to: number
  readonly weeks: number
  readonly bias: number
}

/** The run of whole weeks up to the last, each off the same way by at least `least`; null when the last isn't. */
export function runOf(
  weeks: ReadonlyArray<WeekBias>,
  least: number
): {
  readonly weeks: ReadonlyArray<WeekBias>
  /** It reaches the first week read, so it may have started before. */
  readonly open: boolean
} | null {
  const last = weeks.at(-1)?.bias ?? null
  if (last === null || Math.abs(last) < least) return null
  const sign = Math.sign(last)
  let i = weeks.length
  while (i > 0) {
    const b = weeks[i - 1]?.bias ?? null
    if (b === null || Math.sign(b) !== sign || Math.abs(b) < least) break
    i--
  }
  return { weeks: weeks.slice(i), open: i === 0 }
}

/** The move Clock proposes for `param` from its whole weeks, or null. */
export function proposalOf(
  param: TunedParam,
  weeks: ReadonlyArray<WeekBias>,
  known: Pick<Known, "tunes">,
  policy: ClockPolicy
): Proposal | null {
  const { leastMinutes, stepMinutes } = policy.tune
  const run = runOf(weeks, leastMinutes)
  if (run === null || run.weeks.length < policy.tune.weeks) return null
  const bias = Math.round(
    run.weeks.reduce((n, w) => n + (w.bias ?? 0), 0) / run.weeks.length
  )
  const from = TUNED[param].read(policy)
  const to = from + Math.round(bias / stepMinutes) * stepMinutes
  if (to === from || !fits(param, to)) return null
  const said = known.tunes.newest.get(param)
  if (said?.decision === "declined") {
    const before = weekStart(said.day, -1)
    const start = run.weeks[0]?.start ?? before
    if (said.to === to || run.open || start <= before) return null
  }
  return {
    predictor: TUNED[param].predictor,
    param,
    from,
    to,
    weeks: run.weeks.length,
    bias,
  }
}

/** What Clock has learned of one number. */
export type Learned = {
  readonly param: TunedParam
  /** How far off it ran over the last `tune.weeks` whole weeks, in whole steps; null when too little was said. */
  readonly lately: number | null
  readonly proposal: Proposal | null
}

/** How far off `measured` ran, as a weighted mean in whole steps, or null with too few. */
function latelyOf(
  measured: ReadonlyArray<Measured>,
  policy: ClockPolicy
): number | null {
  const weight = measured.reduce((n, x) => n + x.weight, 0)
  if (measured.length < policy.tune.perWeek || weight === 0) return null
  const mean = measured.reduce((n, x) => n + x.weight * x.bias, 0) / weight
  const step = policy.tune.stepMinutes
  return Math.round(mean / step) * step || 0
}

/** Each number Clock's guesses learn, as Clock knows it at `now` and guesses with `policy`. */
export function learned(
  known: Known,
  policy: ClockPolicy,
  now: Minute
): ReadonlyArray<Learned> {
  const { first, last } = weeksRead(dayOf(now))
  const measured = measure(known, policy, now, first, last + 7)
  const lately = last + 7 - 7 * policy.tune.weeks
  return TUNED_PARAMS.map((param) => ({
    param,
    lately: latelyOf(
      measured.filter((x) => x.param === param && x.day >= lately),
      policy
    ),
    proposal: proposalOf(
      param,
      weeksOf(measured, param, first, last, policy),
      known,
      policy
    ),
  }))
}

/** The record that keeps the owner's answer to `proposal`. */
export function tuneRecord(
  proposal: Proposal,
  decision: Tune["decision"],
  stamp: Stamp
): ClockRecord {
  return {
    id: stamp.id,
    kind: "tune",
    day: dayOf(stamp.now),
    recordedAt: stamp.at,
    body: {
      predictor: proposal.predictor,
      param: proposal.param,
      from: proposal.from,
      to: proposal.to,
      policy: CLOCK_POLICY.version,
      weeks: proposal.weeks,
      bias: proposal.bias,
      decision,
    },
  }
}
