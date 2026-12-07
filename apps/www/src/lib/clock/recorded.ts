/**
 * Practice the apps recorded (CLK15): home's sittings (`sittingsOf`,
 * `@some-ui/engagement`) as Clock's `Recorded` sessions. A sitting is the
 * practice whose `sources` name its affordance, and one no source names is
 * no practice. How far it got is the furthest its places reached (finished
 * or exercised), else stayed once it ran `stayedMinutes`. A sitting only
 * opened, shorter than that, is no practice either (C1861), so it never
 * reaches what Clock reads. Pure; it covers this phone's wall-clock minutes
 * (`minuteOf`) from its start through the minute it was left, and whether it
 * stayed is by its real length.
 *
 * Promise CLS2: held by `__tests__/recorded.test.ts`.
 */
import type { Sitting } from "@some-ui/engagement"

import type { ClockPolicy } from "@/lib/clock/policy"
import { minuteOf } from "@/lib/clock/time"
import type { PracticeId, Reached, Recorded } from "@/lib/clock/types"

/** The practice whose sources name `sitting`'s affordance, or null. */
function practiceOf(sitting: Sitting, policy: ClockPolicy): PracticeId | null {
  const isPractice = (key: string): key is PracticeId => key in policy.sources
  const names = (practice: PracticeId): boolean =>
    policy.sources[practice].some(
      (s) =>
        s.pipeline === sitting.pipeline &&
        s.affordance === sitting.affordance &&
        s.surface === sitting.surface
    )
  return Object.keys(policy.sources).filter(isPractice).find(names) ?? null
}

/** The sessions `sittings` are, in Clock's minutes; a sitting of no practice is left out. */
export function recordedOf(
  sittings: ReadonlyArray<Sitting>,
  policy: ClockPolicy
): ReadonlyArray<Recorded> {
  return sittings.flatMap((sitting): Array<Recorded> => {
    const practice = practiceOf(sitting, policy)
    if (practice === null) return []
    const fromMs = Date.parse(sitting.from)
    const untilMs = Date.parse(sitting.until)
    // On the phone's wall clock, as everything Clock shows is: from the
    // minute it started through the minute it was last left, at least that
    // one. Across a change of the clocks that is the minutes the wall showed,
    // so Now never shows it past the minute it was left; the hour the clocks repeat can
    // put its end before its start, and it then covers its first minute.
    const from = minuteOf(new Date(fromMs))
    const minutes = Math.max(1, minuteOf(new Date(untilMs)) - from + 1)
    // Stayed by its real length: nine and a half minutes is not ten.
    const stayed = untilMs - fromMs >= policy.stayedMinutes * 60_000
    const reached: Reached | null =
      sitting.ending === "finished" || sitting.ending === "exercised"
        ? sitting.ending
        : stayed
          ? "stayed"
          : null
    if (reached === null) return []
    return [{ from, minutes, practice, reached }]
  })
}
