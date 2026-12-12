/**
 * What Clock has learned of each number its guesses are made with (CLK11,
 * #3714), and the move it proposes, read from the weekly biases (`bias.ts`);
 * and the record of the owner's answer. Pure.
 *
 * **A proposal** stands when a number's bias held, the same way and at least
 * `tune.leastMinutes` off, for `tune.weeks` whole weeks in a row or more, up
 * to the last whole week. The run is those weeks; a week too little was said
 * in breaks it. It moves the number by the run's median week (with an even
 * count, the middle one nearer zero), in whole steps of `tune.stepMinutes`,
 * from the number Clock guesses with now: one far-off week never drives it.
 *
 * **A decline** (the newest tune of the number, "declined") is "not now": it
 * holds back the run of weeks it was said over, and only that run. The run
 * now is that one when its first week is no later than the last whole week
 * before the decline was said, as the run declined ran up to that week. A
 * run that starts later is a new one, after a week that broke the streak,
 * and asks again, even for the same move. A decline older than the weeks
 * Clock reads holds nothing back: twelve weeks on, the owner is asked again.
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
import type {
  Day,
  PredictorId,
  RemindProposal,
  SplitProposal,
  Tune,
} from "@/lib/clock/types"
import { DAY, dayOf } from "@/lib/clock/types"
import { weekStart } from "@/lib/clock/week"

/** A move of one of a guess's numbers: the tune member of the proposals' family. */
export type TuneProposal = {
  readonly of: "tune"
  readonly predictor: PredictorId
  readonly param: TunedParam
  readonly from: number
  readonly to: number
  readonly weeks: number
  readonly bias: number
}

/**
 * Everything Clock proposes and the owner answers (C2201): a move of a
 * guess's number, a context made its own case, a step pointed out. One
 * family, answered through one path (`keepAnswerTo`); a tune keeps its own
 * record on home, the rest an answer record.
 */
export type Proposal = TuneProposal | SplitProposal | RemindProposal

/** The run of whole weeks up to the last, each off the same way by at least `least`; null when the last isn't. */
export function runOf(
  weeks: ReadonlyArray<WeekBias>,
  least: number
): ReadonlyArray<WeekBias> | null {
  const last = weeks.at(-1)?.bias ?? null
  if (last === null || Math.abs(last) < least) return null
  const sign = Math.sign(last)
  let i = weeks.length
  while (i > 0) {
    const b = weeks[i - 1]?.bias ?? null
    if (b === null || Math.sign(b) !== sign || Math.abs(b) < least) break
    i--
  }
  return weeks.slice(i)
}

/**
 * The run's median week: with an even count, the middle one nearer zero, so
 * one far-off week never moves it. (A run's weeks are all off the same way.)
 */
function medianWeek(run: ReadonlyArray<WeekBias>): number {
  const biases = run
    .map((w) => w.bias ?? 0)
    .sort((a, b) => Math.abs(a) - Math.abs(b))
  return biases[Math.floor((biases.length - 1) / 2)] ?? 0
}

/** The move Clock proposes for `param` from its whole weeks, or null. */
export function proposalOf(
  param: TunedParam,
  weeks: ReadonlyArray<WeekBias>,
  known: Pick<Known, "tunes">,
  policy: ClockPolicy
): TuneProposal | null {
  const { leastMinutes, stepMinutes } = policy.tune
  const run = runOf(weeks, leastMinutes)
  if (run === null || run.length < policy.tune.weeks) return null
  const bias = medianWeek(run)
  const from = TUNED[param].read(policy)
  const to = from + Math.round(bias / stepMinutes) * stepMinutes
  if (to === from || !fits(param, to)) return null
  const said = known.tunes.newest.get(param)
  // Not now: not over the run it was said over, which ran up to the week before.
  if (said?.decision === "declined" && run[0].start <= weekStart(said.day, -1))
    return null
  return {
    of: "tune",
    predictor: TUNED[param].predictor,
    param,
    from,
    to,
    weeks: run.length,
    bias,
  }
}

/** What Clock has learned of one number. */
export type Learned = {
  readonly param: TunedParam
  /** How far off it ran over the last `tune.weeks` whole weeks, in whole steps; null when too little was said. */
  readonly lately: number | null
  readonly proposal: TuneProposal | null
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

/**
 * Each number Clock's guesses learn, as Clock knows it on `today` and guesses
 * with `policy`. Read at the day's start, so it holds all day: the minute
 * matters only to a night or wind-down of the last whole week whose window
 * runs into this one, which waits for the next day instead of the next minute.
 */
export function learned(
  known: Known,
  policy: ClockPolicy,
  today: Day
): ReadonlyArray<Learned> {
  const { first, last } = weeksRead(today)
  const measured = measure(known, policy, today * DAY, first, last + 7)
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
  proposal: TuneProposal,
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
