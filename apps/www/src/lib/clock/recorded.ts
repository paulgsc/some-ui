/**
 * Practice the apps recorded (CLK15): home's sittings (`sittingsOf`,
 * `@some-ui/engagement`) as Clock's `Recorded` sessions. A sitting is the
 * practice whose `sources` name its affordance, and one no source names is
 * no practice. How far it got is what its last place says (finished or
 * exercised), else stayed once it ran `stayedMinutes`, else opened. Pure;
 * the minutes are this phone's wall clock (`minuteOf`).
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
    const from = minuteOf(new Date(sitting.from))
    // An hour the clocks repeat can put the end before the start: none long.
    const minutes = Math.max(0, minuteOf(new Date(sitting.until)) - from)
    const reached: Reached =
      sitting.ending === "finished" || sitting.ending === "exercised"
        ? sitting.ending
        : minutes >= policy.stayedMinutes
          ? "stayed"
          : "opened"
    return [{ from, minutes, practice, reached }]
  })
}
