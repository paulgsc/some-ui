/**
 * Practice that fits now (#3933, RD3a; calls C2350, C2351): Clock's offer of a
 * practice the owner planned, in a window that can hold it. Optional
 * navigation, never a pledge: opening it is an open, and the practice module
 * alone records whether anything was practised (`recorded.ts`). Pure, over
 * what Now reads (`nowOf`) and the reminder's day (`clockDay`).
 *
 * - **Why it fits** is one of a closed family (`OfferReason`): practice
 *   today's plan holds for now with nothing said over it (Now's own guess,
 *   `face.guess`, so a skipped hour or a practice done today is none), or a
 *   stop the owner said (a meal, a break at work: `policy.offer.stops`) with
 *   room before its end. Each is a case the compiler checks, never a string.
 *   Only a stop said as it happens is one: Now reads only those as what is
 *   on (`reportedOf`).
 * - **The window** is the plan's run of that practice as Now's guess reads
 *   it, or the stop from its start to the end Clock expects
 *   (`expectedEndOf`, as Now and Today read it). It is
 *   offered while the time left holds the practice's least minutes
 *   (`policy.offer.minutes`); after that there is no offer, and the screen
 *   withdraws one it showed.
 * - **Never while driving or only in the car.** Driving said, or a task in
 *   the car under way, offers nothing, nor does a drive whose end is unsaid
 *   while it is still the last thing reported: whether the car is parked is
 *   unknown. The car sensed with nothing said
 *   is in the car, never parked or safe (C2312), so it offers nothing
 *   either. A stop the owner said is what tells Clock they have stopped.
 * - **No offer is a reason too** (`NoOffer`), so every silence is named.
 * - **An offer's id is what it is**: why, which practice and its window. An
 *   edit that moves the window is a new offer, never the old one rewritten.
 */
import type { Task } from "@/lib/clock/modes"
import { placeOf, practiceOf } from "@/lib/clock/modes"
import type { NowRead } from "@/lib/clock/now-say"
import type { ClockPolicy } from "@/lib/clock/policy"
import type { SensedPlace } from "@/lib/clock/sensors"
import { instantOf, minuteOf } from "@/lib/clock/time"
import type { Minute, PracticeId, Span } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"
import type { ClockDay, PlannedHour } from "@/lib/study-nudge"
import { plannedWithin } from "@/lib/study-nudge"

/** Why a practice fits now. */
type OfferReason =
  /** An hour today's plan holds for it, under way with nothing said over it. */
  | { readonly k: "planned-hour" }
  /** A stop the owner said, with room before its expected end. */
  | { readonly k: "reported-stop"; readonly task: Task }

export type PracticeOffer = {
  /** Stable for what it is: why, which practice, and its window. */
  readonly id: string
  readonly practice: PracticeId
  readonly window: Span
  readonly because: OfferReason
}

/** Why nothing is offered now. */
export type NoOffer =
  /** Driving is said, or a task in the car is under way. */
  | "driving"
  /** A drive said earlier has no end said, and may still be going. */
  | "drive-unended"
  /** Only the car is sensed: in the car, never parked or safe. */
  | "in-the-car"
  /** Something else is under way, said, recorded or a fact. */
  | "under-way"
  /** A stop is said, with no end Clock expects: its time is unknown. */
  | "no-expected-end"
  /** No planned practice is waiting now: none planned, done today, or the hour skipped. */
  | "no-hour-now"
  /** In a stop: nothing today's plan holds is left to practise. */
  | "nothing-planned"
  /** The time left is shorter than the practice takes. */
  | "too-short"
  /** The owner said Not now to this offer. */
  | "set-aside"

export type OfferRead =
  | { readonly k: "offer"; readonly offer: PracticeOffer }
  | { readonly k: "none"; readonly why: NoOffer }

/** A planned hour's length: how long a planned hour in `day` runs. */
const HOUR = 60

const none = (why: NoOffer): OfferRead => ({ k: "none", why })

/** An offer's id: what it is, so the same offer reads the same on every render. */
const idOf = (
  because: OfferReason,
  practice: PracticeId,
  window: Span
): string =>
  `${because.k}:${practice}:${String(window.from)}:${String(window.until)}`

/**
 * Today's planned practice not done yet, in the order a stop offers it: the
 * hour under way, then the hours to come, then the hours already past.
 */
function todaysLeft(day: ClockDay, now: Minute): ReadonlyArray<PlannedHour> {
  const today = dayOf(now)
  const left = day.planned.filter(
    (p) => !p.done && dayOf(minuteOf(p.at)) === today
  )
  const at = (p: PlannedHour): Minute => minuteOf(p.at)
  const under = left.filter((p) => at(p) <= now && now < at(p) + HOUR)
  const later = left.filter((p) => at(p) > now)
  const past = left.filter((p) => at(p) + HOUR <= now)
  // A practice planned twice is offered once, at its first place.
  const seen = new Set<PracticeId>()
  return [...under, ...later, ...past].filter((p) => {
    if (seen.has(p.practice)) return false
    seen.add(p.practice)
    return true
  })
}

/** What Clock offers now, or why it offers nothing. */
export function offerOf(
  read: NowRead,
  day: ClockDay,
  now: Minute,
  placeNow: SensedPlace | null,
  policy: ClockPolicy,
  setAside: ReadonlySet<string>
): OfferRead {
  const { face, holding, reported } = read
  const current = reported !== null && !reported.stale ? reported : null
  const kept = (offer: PracticeOffer): OfferRead =>
    setAside.has(offer.id) ? none("set-aside") : { k: "offer", offer }
  const fits = (practice: PracticeId, window: Span): boolean =>
    window.until - now >= policy.offer.minutes[practice]

  if (
    current?.checkIn.kind === "drive" ||
    (holding?.task != null && placeOf(holding.task) === "car")
  )
    return none("driving")
  // A drive with no end said, still the last thing reported: nothing says
  // the car has stopped until the owner reports what came next.
  if (
    reported !== null &&
    reported.checkIn.kind === "drive" &&
    reported.checkIn.until === undefined
  )
    return none("drive-unended")

  // A stop said as it happens, and not yet past what Clock expects of it.
  const stop =
    current !== null &&
    current.checkIn.until === undefined &&
    current.task !== null &&
    policy.offer.stops.includes(current.task)
      ? { task: current.task, from: current.from, end: current.expectedEnd }
      : null
  if (stop !== null) {
    if (stop.end === null) return none("no-expected-end")
    const left = todaysLeft(day, now)
    if (left.length === 0) return none("nothing-planned")
    const window = { from: stop.from, until: stop.end }
    const because: OfferReason = { k: "reported-stop", task: stop.task }
    const practice = left.find((p) => fits(p.practice, window))?.practice
    if (practice === undefined) return none("too-short")
    return kept({
      id: idOf(because, practice, window),
      practice,
      window,
      because,
    })
  }

  if (holding !== null) return none("under-way")
  if (placeNow === "car") return none("in-the-car")

  // The plan's practice for now, as Now guesses it: its run, not skipped,
  // not done today. Past a report gone quiet, Now guesses from the plan's
  // block under way (`face.next`) instead; the reminder's day says whether
  // that hour is still waiting.
  // A block under way is drawn from now, so its offer is held to the hour's
  // own start: one offer for the run, not one a minute.
  const hour = plannedWithin(day, instantOf(now), HOUR)
  const under =
    face.guess?.source === "planned"
      ? face.guess
      : face.next?.source === "planned" &&
          face.next.task !== null &&
          face.next.at <= now &&
          now < face.next.until &&
          hour !== undefined &&
          !hour.done
        ? {
            task: face.next.task,
            from: minuteOf(hour.at),
            until: face.next.until,
          }
        : null
  const practice = under === null ? null : practiceOf(under.task)
  if (
    under === null ||
    practice === null ||
    (face.guess === null && hour?.practice !== practice)
  )
    return none("no-hour-now")
  const guess = under
  const window = { from: guess.from, until: guess.until }
  const because: OfferReason = { k: "planned-hour" }
  if (!fits(practice, window)) return none("too-short")
  return kept({
    id: idOf(because, practice, window),
    practice,
    window,
    because,
  })
}
