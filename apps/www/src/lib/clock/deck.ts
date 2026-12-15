/**
 * The gap deck's cards (#3845): what Clock asks about the days it can still
 * ask about (`policy.deck.days`, today and yesterday). Two kinds, one family:
 *
 * - `unsaid`: a stretch nothing answers, split where Clock's guess changes
 *   as Fill in splits it (`fillLines`), with that guess;
 * - `stuck`: a check-in said live that nothing ended, so it ran to its cap
 *   ("Driving since 3:30 PM, 4 h. Really?"). The cap is the only trigger
 *   until there are per-context expectations (owner's ruling, 2026-12-12).
 * - `unended`: a place sensed whose end went unheard (the car's Bluetooth
 *   lost track of the disconnect): when did they leave? Asked on the stuck
 *   card's time face, from the last minute it was known to hold (the
 *   owner's ruling, C2243).
 *
 * A reader, not a record: a card leaves the deck once what is kept answers
 * it, a span said afterwards or a "Don't remember", which is the existing
 * `unknown` check-in with an end (C2180). A stretch still open at now is the
 * Now face's to say, never the deck's. Pure.
 */
import { taskOfCell } from "@/lib/clock/blocks"
import { fillLines } from "@/lib/clock/correct"
import type { DayView } from "@/lib/clock/day"
import type { Task } from "@/lib/clock/modes"
import { taskOfPractice } from "@/lib/clock/modes"
import type { World } from "@/lib/clock/observed"
import {
  capEnd,
  checkInEnd,
  disagreedAt,
  liveFacts,
  observed,
  vouchedUntil,
} from "@/lib/clock/observed"
import type { SensedPlace } from "@/lib/clock/sensors"
import { SENSED_PLACES } from "@/lib/clock/sensors"
import type { CheckIn, Day, Minute, Span } from "@/lib/clock/types"
import { DAY, dayOf, STEP } from "@/lib/clock/types"
import { usualOf } from "@/lib/clock/usual"

export type Card =
  | {
      readonly kind: "unsaid"
      readonly from: Minute
      readonly until: Minute
      /** What Clock guessed there, as a task, or null for no guess. */
      readonly guess: Task | null
    }
  | {
      readonly kind: "stuck"
      readonly from: Minute
      /** Where its cap ended it. */
      readonly until: Minute
      readonly checkIn: CheckIn
      /** What it was said as, as a task, or null for a kind said before the dial. */
      readonly task: Task | null
      /** Where the time face's hand starts for its real end: where it ran into a fact of another kind, else its usual length in, inside the stretch. */
      readonly endGuess: Minute
    }
  | {
      readonly kind: "unended"
      readonly place: SensedPlace
      /** The place as a task, which an answer says. */
      readonly task: Task
      readonly from: Minute
      /** The last minute it was known to hold. */
      readonly known: Minute
      /** The latest it can have ended: the place's next stretch, now, or the cap. */
      readonly until: Minute
      /** Where the hand starts: just past the last known. */
      readonly endGuess: Minute
    }

/** A card's key, stable while it stays in the deck. */
export const cardKey = (c: Card): string => `${c.kind}-${String(c.from)}`

/** What a card's answer keeps: a task over a span, or "Don't remember" over it. */
export type DeckAnswer =
  | {
      readonly case: "task"
      readonly task: Task
      readonly from: Minute
      readonly until: Minute
    }
  /** A check-in said before the dial really ran to its cap: its own kind, said over the whole stretch. */
  | {
      readonly case: "really"
      readonly checkIn: CheckIn
      readonly from: Minute
      readonly until: Minute
    }
  | {
      readonly case: "unrecalled"
      readonly from: Minute
      readonly until: Minute
    }

/** With nothing learned, where a stuck card's hand starts: an hour in. */
const END_GUESS_DEFAULT = 60

const taskOfCheckIn = (c: CheckIn): Task | null =>
  c.mode ?? (c.practice === undefined ? null : taskOfPractice(c.practice))

/** Unsaid cards for one day's view: Fill in's lines long enough and closed before now, each with its guess. */
function unsaidOf(view: DayView): ReadonlyArray<Card> {
  const { world } = view
  const { leastMinutes, longestMinutes } = world.policy.deck
  return fillLines(view)
    .filter((l) => l.until < world.now && l.until - l.from >= leastMinutes)
    .flatMap((l) =>
      piecesOf(l, longestMinutes, leastMinutes).map((p) => ({
        kind: "unsaid" as const,
        ...p,
        guess: taskOfCell(l.guess),
      }))
    )
}

/**
 * A stretch in pieces of at most `longest`, from its start, so one answer
 * never covers more than a person says in one go; a last piece shorter than
 * `least` joins the one before it.
 */
export function piecesOf(
  span: Span,
  longest: number,
  least: number
): ReadonlyArray<Span> {
  const out: Array<{ from: Minute; until: Minute }> = []
  for (let from = span.from; from < span.until; from += longest)
    out.push({ from, until: Math.min(span.until, from + longest) })
  const last = out.at(-1)
  const before = out.at(-2)
  if (
    last !== undefined &&
    before !== undefined &&
    last.until - last.from < least
  ) {
    before.until = last.until
    out.pop()
  }
  return out
}

/**
 * Stuck cards since `since`: each live check-in that nothing ended before
 * its cap, whose last stretch is still read as it (nothing said over its
 * tail yet), and whose cap is behind now.
 */
function stuckOf(world: World, since: Minute): ReadonlyArray<Card> {
  const factAt = liveFacts(world)
  const out: Array<Card> = []
  for (const c of world.happened.checkIns) {
    if (c.until !== undefined || c.from < since) continue
    const cap = capEnd(c, world)
    if (cap > world.now || checkInEnd(c, world) !== cap) continue
    // A fact of its kind vouched for it to its cap: it ended with the fact.
    const vouched = vouchedUntil(c, world)
    if (vouched !== null && vouched >= cap) continue
    const tail = observed(cap - STEP, world, factAt)
    if (tail?.src !== "said" || tail.checkIn !== c) continue
    const task = taskOfCheckIn(c)
    const usual = task === null ? null : usualOf(task, world, c.from, factAt)
    // Run into a fact of another kind (the drive into the shift): it most
    // likely ended where that fact began (#3900); else its usual length in.
    const into = disagreedAt(c, cap - STEP, world, factAt)
    const endGuess = Math.min(
      cap - STEP,
      Math.max(c.from + STEP, into ?? c.from + (usual ?? END_GUESS_DEFAULT))
    )
    out.push({
      kind: "stuck",
      from: c.from,
      until: cap,
      checkIn: c,
      task,
      endGuess,
    })
  }
  return out
}

/**
 * Unended cards since `since`: each sensed stretch whose end went unheard
 * (C2243), at a place that is a task, with room past its last known minute,
 * and with nothing said or recorded running on past that minute yet.
 */
function unendedOf(world: World, since: Minute): ReadonlyArray<Card> {
  const out: Array<Card> = []
  for (const place of SENSED_PLACES) {
    if (!world.policy.modes.isTask(place)) continue
    const spans = world.happened.sensed[place]
    spans.forEach((s) => {
      if (s.unended !== true || s.from < since) return
      const known = s.until
      // Ended by the latest: the first stretch sensed, thing said or session
      // recorded after the last known minute (never to be said over), now,
      // or the cap from the last known.
      const after = [
        ...SENSED_PLACES.flatMap((p) =>
          world.happened.sensed[p].map((n) => n.from)
        ),
        ...world.happened.checkIns.map((c) => c.from),
        ...world.happened.recorded.map((r) => r.from),
      ].filter((m) => m > known)
      const until = Math.min(
        world.now,
        known + world.policy.checkInCap.other,
        ...after
      )
      if (until <= known + STEP) return
      // Something said since the stretch began, or recorded, runs on past
      // the last known minute (a live check-in, a span, a session): what
      // followed is accounted for. One said before the car, which the drive
      // overtook, accounts for nothing.
      const accounted =
        world.happened.checkIns.some(
          (c) =>
            c.from >= s.from && c.from <= known && checkInEnd(c, world) > known
        ) ||
        world.happened.recorded.some(
          (r) => r.from <= known && r.from + r.minutes > known
        )
      if (accounted) return
      out.push({
        kind: "unended",
        place,
        task: place,
        from: s.from,
        known,
        until,
        endGuess: Math.min(until, known + STEP),
      })
    })
  }
  return out
}

/**
 * The deck: the cards of `views` (the days it asks about, each with its
 * plan), check-ins run to their cap first, then the newest first, at most
 * the policy's many.
 */
export function deckOf(views: ReadonlyArray<DayView>): ReadonlyArray<Card> {
  const world = views.at(0)?.world
  if (world === undefined) return []
  const first = Math.min(...views.map((v) => v.day))
  const cards = [
    ...views.flatMap(unsaidOf),
    ...stuckOf(world, first * DAY),
    ...unendedOf(world, first * DAY),
  ]
  // A check-in run to its cap, or a place left unheard, first: still open until answered.
  const rank = (c: Card): number => (c.kind === "unsaid" ? 1 : 0)
  return cards
    .sort((a, b) => rank(a) - rank(b) || b.from - a.from)
    .slice(0, world.policy.deck.most)
}

/** The days the deck asks about, today last: today and the days before it, `policy.deck.days` in all. */
export const deckDays = (world: World): ReadonlyArray<Day> => {
  const today = dayOf(world.now)
  return Array.from(
    { length: world.policy.deck.days },
    (_, i) => today - world.policy.deck.days + 1 + i
  )
}
