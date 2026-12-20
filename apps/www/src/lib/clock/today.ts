/**
 * Today's plan, kept the first time Clock opens the day (#3706, CLK3; C1755),
 * and re-planned when the owner asks; whether the phone refused to keep it,
 * which Today says rather than claim no plan was made. A refusal is said to
 * the native log too.
 */
import { createListeners } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

import { planRecord, planToKeep } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import { homeRecords } from "@/lib/clock/home-records"
import { replan } from "@/lib/clock/plan-version"
import type { ClockPolicy } from "@/lib/clock/policy"
import { clockRecords, keepClockRecord } from "@/lib/clock/records"
import { seasonGames } from "@/lib/clock/season-home"
import { stampNow } from "@/lib/clock/stamp"
import { policyOf } from "@/lib/clock/tune"
import type { Day, Facts, Minute, PlanVersion } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"

const listeners = createListeners()
let refusedOn: Day | null = null

/** Says to the native log that the phone refused to keep a plan. */
function refused(what: string, kept: string): void {
  reportFailure({
    port: "Clock (keep today's plan)",
    error: toIntentError(new Error(`${what} not kept: ${kept}`)),
  })
}

/** The policy a new plan is made under: with every move the owner accepted (CLK11). */
const policyNow = (): ClockPolicy =>
  policyOf(fold(clockRecords(), [], [], homeRecords()))

/** Keeps today's plan if none is kept yet. */
export function keepTodaysPlan(): void {
  const stamp = stampNow()
  const policy = policyNow()
  const plan = planToKeep(
    clockRecords(),
    policy,
    stamp,
    seasonGames(),
    homeRecords()
  )
  if (plan === null) return
  const kept = keepClockRecord(plan)
  const was = refusedOn
  refusedOn = kept === "kept" ? null : dayOf(stamp.now)
  if (kept !== "kept") refused("today's plan", kept)
  if (refusedOn !== was) listeners.notify()
}

/** Re-plans the rest of today from `kept`: the minute it was made, or null when the phone didn't keep it. */
export function replanToday(kept: PlanVersion, facts: Facts): Minute | null {
  const stamp = stampNow()
  const policy = policyNow()
  const outcome = keepClockRecord(
    planRecord(replan(kept, facts, policy, stamp.now), policy, stamp)
  )
  if (outcome !== "kept") refused("a re-plan", outcome)
  return outcome === "kept" ? stamp.now : null
}

export const subscribeTodaysPlan = listeners.add

/** The day whose plan the phone last refused to keep, or null. */
export const planRefusedOn = (): Day | null => refusedOn
