import type { DayView } from "@/lib/clock/day"
/**
 * Practice that fits now (#3933, RD3a; calls C2350, C2351): Clock's offer of a
 * practice the owner planned, in a window that can hold it. Optional
 * navigation, never a pledge: opening it is an open, and the practice module
 * alone records whether anything was practised (`recorded.ts`). Pure, over
 * what Now reads (`nowOf`) and the reminder's day (`clockDay`).
 *
 * - **Why it fits** is one of a closed family (`OfferReason`): practice
 *   today's plan holds for now with nothing said over it (its run in the
 *   day's cells, cut at skipped hours; none when now's hour was skipped or
 *   the practice is done today, as Now's guess decides), or a
 *   stop the owner said (a meal, a break at work: `policy.offer.stops`) with
 *   room before its end. Each is a case the compiler checks, never a string.
 *   Only a stop said as it happens is one: Now reads only those as what is
 *   on (`reportedOf`).
 * - **The window** is the plan's run of that practice, one offer for the
 *   whole run whatever was said before it, or the stop from its start to the end Clock expects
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
 *   The first time one is on screen it is kept as made (`offer-slot`,
 *   `keepOffer`, RD3b), so it can be read after it has passed.
 */
import type { Task } from "@/lib/clock/modes"
import { placeOf } from "@/lib/clock/modes"
import type { NowRead } from "@/lib/clock/now-say"
import type { ClockPolicy } from "@/lib/clock/policy"
import { sessionsOn } from "@/lib/clock/reckon"
import type { ClockRecord } from "@/lib/clock/record"
import type { SensedPlace } from "@/lib/clock/sensors"
import { instantOf, minuteOf } from "@/lib/clock/time"
import type { Minute, PracticeId, Span } from "@/lib/clock/types"
import { covers, DAY, dayOf, STEP } from "@/lib/clock/types"
import type { ClockDay, PlannedHour } from "@/lib/study-nudge"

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

/**
 * An offer's id: what it is, so the same offer reads the same on every
 * render and is kept once (`keepOffer`). Letters, digits and `-` only, so it
 * is an id home takes both as the record's and as a way in's `offer`.
 */
const idOf = (
  because: OfferReason,
  practice: PracticeId,
  window: Span
): string =>
  `${because.k}-${practice}-${String(window.from)}-${String(window.until)}`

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

/**
 * The run of one practice today's plan holds at `now`, as Now's guess reads
 * the plan (`guessOf`): the cells of that practice around now, cut where an
 * hour of it was skipped; none when now's hour was skipped or the practice
 * is done today by Clock's count (`sessionsOn`).
 */
function runAt(
  view: DayView,
  now: Minute
): { practice: PracticeId; from: Minute; until: Minute } | null {
  const cells = view.shown ?? []
  const start = view.day * DAY
  const i = Math.floor((now - start) / STEP)
  const cell = cells[i] ?? null
  if (cell?.k !== "planned") return null
  const { practice } = cell
  const skipped = (m: Minute): boolean =>
    view.world.happened.skips.some(
      (k) =>
        k.practice === practice &&
        covers({ from: k.hour, until: k.hour + 60 }, m)
    )
  if (skipped(now)) return null
  if (sessionsOn(view.day, view.world).some((x) => x.practice === practice))
    return null
  const holds = (j: number): boolean => {
    const c = cells[j] ?? null
    return (
      c?.k === "planned" &&
      c.practice === practice &&
      !skipped(start + j * STEP)
    )
  }
  let first = i
  while (first > 0 && holds(first - 1)) first--
  let last = i + 1
  while (last < cells.length && holds(last)) last++
  return { practice, from: start + first * STEP, until: start + last * STEP }
}

/** What Clock offers now, or why it offers nothing. */
export function offerOf(
  read: NowRead,
  view: DayView,
  day: ClockDay,
  now: Minute,
  placeNow: SensedPlace | null,
  policy: ClockPolicy,
  setAside: ReadonlySet<string>
): OfferRead {
  const { holding, reported } = read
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

  // Today's plan's practice for now: its run in the day's cells, read the
  // same whatever was said before it, so the run is one offer.
  const run = runAt(view, now)
  if (run === null) return none("no-hour-now")
  const practice = run.practice
  const window = { from: run.from, until: run.until }
  const because: OfferReason = { k: "planned-hour" }
  if (!fits(practice, window)) return none("too-short")
  return kept({
    id: idOf(because, practice, window),
    practice,
    window,
    because,
  })
}

/**
 * `offer` as Clock keeps it (RD3b, #3950): under its own id, on the day its
 * window opens, recorded `at` (ISO 8601), with its window as instants and
 * why it fit. Nothing of the stop's task: that was said, and is kept as said.
 */
export const offerRecord = (
  offer: PracticeOffer,
  at: string
): Extract<ClockRecord, { kind: "offer" }> => ({
  id: offer.id,
  kind: "offer",
  day: dayOf(offer.window.from),
  recordedAt: at,
  body: {
    practice: offer.practice,
    from: instantOf(offer.window.from).toISOString(),
    until: instantOf(offer.window.until).toISOString(),
    because: offer.because.k,
  },
})
