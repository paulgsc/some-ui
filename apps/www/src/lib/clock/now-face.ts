/**
 * The Now face (#3845, CLOCK-LIVE): Today as one ring, the task under way
 * drawn on it from when it started, how long it usually runs, and the task
 * Clock predicts comes next. A reader, not a record: what is under way is
 * `liveNow`'s, what comes next is the first block of the day's plan ahead
 * (`blocksOf`) that is something else, and the usual length is learned from
 * what was said and recorded (`policy.usual`).
 *
 * An overrun says only that nothing waits on it: what it costs the plan
 * (`costOf`, the week's squeeze) comes later in this story, and until then
 * the face stays calm (C2176). Pure: the day's view and whether home is
 * sensed come in, the face goes out.
 */
import { assertNever } from "@some-ui/core-utils"

import type { Block } from "@/lib/clock/blocks"
import { blocksOf, taskOfCell } from "@/lib/clock/blocks"
import type { DayView } from "@/lib/clock/day"
import type { Place, Task } from "@/lib/clock/modes"
import { placeOf, practiceOf, taskOfPractice } from "@/lib/clock/modes"
import type { Observed, World } from "@/lib/clock/observed"
import { checkInEnd, liveFacts, liveNow, saidUntil } from "@/lib/clock/observed"
import type { Minute } from "@/lib/clock/types"
import { DAY, STEP } from "@/lib/clock/types"
import type { Source } from "@/lib/clock/words"
import { CLOCK_WORDS } from "@/lib/clock/words"

/** What the hub's pill says of a task's time against its usual length. */
type Pill =
  /** Under its usual length: this much is left. */
  | { readonly case: "left"; readonly minutes: number }
  /** Past it, with nothing planned waiting on it. */
  | { readonly case: "calm" }
  /** No usual length to measure against, or a fact, which runs to its own end. */
  | { readonly case: "none" }

/** What is under way now. */
type Live = {
  /** The task of the dial's tree, or null where none is clear (a note said before the dial). */
  readonly task: Task | null
  readonly label: string
  readonly from: Minute
  /** Where it came from: said, an app's own record, or a fact such as a shift. */
  readonly source: Source
  /** How long it usually runs, learned; null until it ran often enough to say. */
  readonly usual: number | null
  /** A fact's own end (the shift's last minute); null for what runs until something ends it. */
  readonly until: Minute | null
  readonly pill: Pill
}

/** What Clock predicts comes next: never set by hand (C2177). */
export type Next = {
  readonly task: Task | null
  readonly label: string
  readonly at: Minute
  readonly until: Minute
  readonly source: Extract<Source, "guess" | "planned"> | "fact"
}

export type NowFace = {
  readonly now: Minute
  /** Where the owner is: the place of the task under way, or home while home is sensed. */
  readonly place: Place | null
  readonly live: Live | null
  readonly next: Next | null
  /** The stretch the ring shows, clockwise from the top. */
  readonly face: { readonly from: Minute; readonly minutes: number }
}

/** How far past what the ring must hold it reaches, so the hand never sits on its end. */
const ROOM = 1.12
/** The ring's steps, and its least span. */
const QUARTER = 15
const LEAST_FACE = 60
/** A next further off than this past the ring's end stays off the ring. */
const NEXT_REACH = 180
/** The most of what comes next the ring shows. */
const NEXT_SHOWN = 60
/** With nothing under way, the ring starts this long before now. */
const NOTHING_BACK = 60

/** The middle of `xs`, the lower of the two on an even count. */
function median(xs: ReadonlyArray<number>): number {
  const sorted = [...xs].sort((a, b) => a - b)
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0
}

/**
 * How long `task` usually runs, from what was said or recorded of it before
 * `before` over the policy's days, rounded to the plan's step; null until it
 * ran `policy.usual.least` times. A check-in runs as the timeline reads it
 * (`checkInEnd`); a practice dialled and then recorded by its app counts
 * once, as the app recorded it.
 */
export function usualOf(
  task: Task,
  world: World,
  before: Minute,
  factAt: (m: Minute) => Observed = liveFacts(world)
): number | null {
  const { days, least } = world.policy.usual
  const since = before - days * DAY
  const within = (m: Minute): boolean => m >= since && m < before
  const practice = practiceOf(task)
  const sittings =
    practice === null
      ? []
      : world.happened.recorded.filter(
          (r) => r.practice === practice && r.running !== true && within(r.from)
        )
  const lengths: Array<number> = sittings.map((r) => r.minutes)
  for (const c of world.happened.checkIns) {
    if (c.mode !== task || !within(c.from)) continue
    // The app's own record of the same sitting is the one counted: one
    // that starts inside the check-in's own span, before what else ends it.
    const own = c.until ?? saidUntil(c, world, factAt)
    if (sittings.some((r) => r.from >= c.from && r.from < own)) continue
    lengths.push(checkInEnd(c, world, factAt) - c.from)
  }
  const counted = lengths.filter((n) => n > 0)
  if (counted.length < least) return null
  return Math.max(STEP, Math.round(median(counted) / STEP) * STEP)
}

/** A fact's run around now: where the same fact began, back to a day, and where it ends. */
function factRun(
  label: string,
  now: Minute,
  factAt: (m: Minute) => Observed
): { readonly from: Minute; readonly until: Minute } {
  const same = (m: Minute): boolean => {
    const o = factAt(m)
    return o.src === "fact" && o.cell.label === label
  }
  const grid = Math.floor(now / STEP) * STEP
  let from = grid
  while (from > now - DAY && same(from - STEP)) from -= STEP
  let until = grid + STEP
  while (until < now + DAY && same(until)) until += STEP
  return { from, until }
}

function pillOf(usual: number | null, elapsed: number): Pill {
  if (usual === null) return { case: "none" }
  return elapsed <= usual
    ? { case: "left", minutes: usual - elapsed }
    : { case: "calm" }
}

function liveOf(world: World, factAt: (m: Minute) => Observed): Live | null {
  const o = liveNow(world)
  const W = CLOCK_WORDS
  switch (o.src) {
    case "said": {
      const { mode, kind, practice, note, from } = o.checkIn
      const task =
        mode ?? (practice === undefined ? null : taskOfPractice(practice))
      const what =
        task === null
          ? practice === undefined
            ? W.kind(kind)
            : W.practice(practice)
          : W.dial.mode(task)
      const usual = task === null ? null : usualOf(task, world, from, factAt)
      return {
        task,
        label: note === undefined ? what : `${what} · ${note}`,
        from,
        source: "said",
        usual,
        until: null,
        pill: pillOf(usual, world.now - from),
      }
    }
    case "practice": {
      const { practice, from } = o.recorded
      const task = taskOfPractice(practice)
      const usual = usualOf(task, world, from, factAt)
      return {
        task,
        label: W.practice(practice),
        from,
        source: "recorded",
        usual,
        until: null,
        pill: pillOf(usual, world.now - from),
      }
    }
    case "fact": {
      const { cell } = o
      const run = factRun(cell.label, world.now, factAt)
      return {
        task: taskOfCell(cell),
        label: cell.label,
        from: run.from,
        source: cell.source,
        usual: null,
        until: run.until,
        pill: { case: "none" },
      }
    }
    case "none": {
      return null
    }
    default: {
      return assertNever(o)
    }
  }
}

/** Whether a block of the plan is what is under way, so it isn't what comes next. */
const sameAs = (live: Live, b: Block): boolean =>
  live.task !== null && b.task !== null
    ? live.task === b.task
    : live.label === b.label

/** The first block of the plan ahead that is something other than what is under way. */
function nextOf(
  blocks: ReadonlyArray<Block>,
  live: Live | null,
  now: Minute
): Next | null {
  for (const b of blocks) {
    if (b.past || b.until <= now) continue
    if (live !== null && sameAs(live, b)) continue
    switch (b.source) {
      case "guess":
      case "planned": {
        return {
          task: b.task,
          label: b.label,
          at: Math.max(b.from, now),
          until: b.until,
          source: b.source,
        }
      }
      case "timesheet":
      case "corrected":
      case "shift":
      case "schedule":
      case "event": {
        return {
          task: b.task,
          label: b.label,
          at: Math.max(b.from, now),
          until: b.until,
          source: "fact",
        }
      }
      case "free":
      case "skipped":
      case "said":
      case "recorded":
      case "not-said": {
        continue
      }
      default: {
        return assertNever(b.source)
      }
    }
  }
  return null
}

/** The stretch the ring shows: from the start of what is under way to past what it must hold. */
function faceOf(
  live: Live | null,
  next: Next | null,
  now: Minute
): NowFace["face"] {
  const from = live === null ? now - NOTHING_BACK : live.from
  let end = now
  if (live?.usual != null) end = Math.max(end, live.from + live.usual)
  if (live?.until != null)
    end = Math.max(end, Math.min(live.until, now + NEXT_REACH))
  if (next !== null && next.at - end < NEXT_REACH)
    end = Math.max(end, next.at + Math.min(next.until - next.at, NEXT_SHOWN))
  const span = Math.ceil(((end - from) * ROOM) / QUARTER) * QUARTER
  const minutes = Math.min(DAY, Math.max(LEAST_FACE, span))
  // Under way for longer than a day's ring holds: the ring ends past now, as ever.
  return { from: Math.max(from, end - minutes / ROOM), minutes }
}

/** Today's Now face. `view` is today's; `homeNow`, whether home is sensed now. */
export function nowFace(view: DayView, homeNow: boolean): NowFace {
  const { world } = view
  const factAt = liveFacts(world)
  const live = liveOf(world, factAt)
  const next = nextOf(blocksOf(view), live, world.now)
  const place =
    live?.task != null ? placeOf(live.task) : homeNow ? "home" : null
  return {
    now: world.now,
    place,
    live,
    next,
    face: faceOf(live, next, world.now),
  }
}
