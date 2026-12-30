/**
 * The practice the apps recorded, from home (CLK15): the owner's `left`s of
 * every affordance Clock counts, asked of home each time a Clock screen opens
 * or the day turns (`watchRecorded`), as `sittingsOf` (`@some-ui/engagement`)
 * makes sittings of them and `recordedOf` makes those Clock's sessions.
 *
 * - **Asked** in the windows and groups `sittings-asks` gives, one read at a
 *   time through the link, each asked again while the link is busy
 *   (`readHome`).
 * - **Kept** on this phone for as long as the app runs: each answered read
 *   replaces what it covers (`sittings-held`), and a read home doesn't
 *   answer (away, busy, not paired) leaves what it last gave. Home keeps the
 *   record; nothing of it is written to the phone, so an app opened away
 *   from home counts only what the owner said until home answers.
 * - **Partial**: an answer that says more matched than home reads at once is
 *   asked again as two narrower windows, so no `left` is silently dropped;
 *   one an hour long still partial is kept as given, and that is reported.
 * - **A refusal or an answer that doesn't read** (a 422, a 500, a body that
 *   isn't `left`s) is reported, and the window keeps what it held.
 * - Of two refreshes in flight only the later one's answers land.
 *
 * Promise CLS3: held by `__tests__/sittings-home.test.ts`.
 */
import {
  assertNever,
  canonicalJson,
  createListeners,
} from "@some-ui/core-utils"
import type { SittingLeft } from "@some-ui/engagement"
import { PIPELINES, sittingsOf } from "@some-ui/engagement"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

import { CLOCK_POLICY } from "@/lib/clock/policy"
import { recordedOf } from "@/lib/clock/recorded"
import type { Window } from "@/lib/clock/sittings-asks"
import {
  affordanceGroups,
  halves,
  leftsAsk,
  readFrom,
  windowsOf,
} from "@/lib/clock/sittings-asks"
import type { Answered } from "@/lib/clock/sittings-held"
import { LeftsSchema, replaced } from "@/lib/clock/sittings-held"
import { instantOf, minuteOf } from "@/lib/clock/time"
import type { Recorded } from "@/lib/clock/types"
import { DAY, dayOf } from "@/lib/clock/types"
import type { LeftsAsk } from "@/lib/home-link/app-event-lefts"
import { askLefts } from "@/lib/home-link/app-event-lefts"
import { createFresh, createShown } from "@/lib/home-link/freshness"
import { readHome } from "@/lib/home-link/home-read"
import { pairing } from "@/lib/home-link/index"

const PORT = "clock: the sittings home recorded"

const listeners = createListeners()
let held: ReadonlyArray<SittingLeft> = []
/** The sessions `held` makes, and the zone they were placed in. */
let placed: { zone: string; recorded: ReadonlyArray<Recorded> } | null = null
let asking = 0
const fresh = createFresh({ pairing })

const said = (summary: string): void => {
  reportFailure({ port: PORT, error: { ...toIntentError(null), summary } })
}

/**
 * The practice the apps recorded, in Clock's minutes: the same array until
 * home's answer or the phone's time zone changes.
 */
export function recordedPractice(): ReadonlyArray<Recorded> {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  if (placed?.zone !== zone) {
    const sittings = sittingsOf(
      held,
      PIPELINES,
      CLOCK_POLICY.rejoinMinutes * 60_000
    )
    placed = { zone, recorded: recordedOf(sittings, CLOCK_POLICY) }
  }
  return placed.recorded
}

export const subscribeRecorded = listeners.add

/**
 * The reads of `window` home answered: the whole of it, or, when home says
 * it holds more than one read gives, each half read the same way.
 */
async function readWindow(
  window: Window,
  affordances: LeftsAsk["affordances"],
  stale: () => boolean,
  /** Told that home gave no answer to some of it. */
  missed: () => void
): Promise<ReadonlyArray<Answered>> {
  const read = await readHome(
    () => askLefts(leftsAsk(window, affordances)),
    LeftsSchema
  )
  // A newer refresh took over: ask no further halves, and keep nothing.
  if (stale()) return []
  switch (read.kind) {
    case "unpaired":
    case "away":
    case "busy": {
      missed()
      return []
    }
    // A home that serves no such read yet is not a failure: Clock goes on
    // with what the owner said, as the season's read does.
    case "older": {
      missed()
      return []
    }
    case "unreadable": {
      missed()
      said("Home's record of the sittings couldn't be read.")
      return []
    }
    case "read": {
      const { lefts, partial } = read.value
      const answered: Answered = { window, affordances, lefts }
      if (!partial) return [answered]
      const split = halves(window)
      if (split === null) {
        said("Home held more sittings in an hour than it reads at once.")
        return [answered]
      }
      const [early, late] = split
      return [
        ...(await readWindow(early, affordances, stale, missed)),
        ...(await readWindow(late, affordances, stale, missed)),
      ]
    }
    default: {
      return assertNever(read)
    }
  }
}

/** Asks home for the `left`s Clock reads as of `now`, and keeps what it says, as the module's rules have it. */
export async function refreshRecorded(now: Date = new Date()): Promise<void> {
  const mine = ++asking
  const today = dayOf(minuteOf(now))
  const answers: Array<Answered> = []
  const under = pairing()
  let isWhole = true
  for (const window of windowsOf(today, now.getTime()))
    for (const affordances of affordanceGroups(CLOCK_POLICY)) {
      const read = await readWindow(
        window,
        affordances,
        () => mine !== asking,
        () => {
          isWhole = false
        }
      )
      if (mine !== asking) return
      answers.push(...read)
    }
  fresh.ended(isWhole, under.kind === "paired" ? under.id : null)
  const sinceMs = instantOf(readFrom(today) * DAY).getTime()
  const next = replaced(held, answers, sinceMs)
  if (canonicalJson(next) === canonicalJson(held)) return
  held = next
  placed = null
  listeners.notify()
}

/** The same while a screen shows it, moments after a whole answer as that ages (`home-link/freshness`, #4572); returns the stop. */
export const watchRecorded = createShown(() => refreshRecorded(), fresh.left, {
  opensAsking: true,
})
