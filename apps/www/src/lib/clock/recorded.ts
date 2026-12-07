/**
 * Practice the apps recorded (CLK15): home's sittings (`sittingsOf`,
 * `@some-ui/engagement`) as Clock's `Recorded` sessions. A sitting is the
 * practice whose `sources` name its affordance, and one no source names is
 * no practice. How far it got is the furthest its places reached (finished
 * or exercised), else stayed once it ran `stayedMinutes`. A sitting only
 * opened, shorter than that, is no practice either (C1861), so it never
 * reaches what Clock reads. Pure; it starts at this phone's wall-clock
 * minute (`minuteOf`), and runs as long as it really did.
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
    // It starts at its wall-clock minute and covers through the minute of its
    // last leaving, by the real time between them, whatever the wall clock
    // did across a change of hour.
    const from = minuteOf(new Date(fromMs))
    const minutes = Math.max(
      0,
      Math.ceil((untilMs - Math.floor(fromMs / 60_000) * 60_000) / 60_000)
    )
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
