/**
 * The Now face (#3845, CLOCK-LIVE): Today as one ring, the task under way
 * drawn on it from when it started, how long it usually runs, and the task
 * Clock predicts comes next. A reader, not a record: what is under way is
 * `liveNow`'s, what comes next is the first block of the day's plan ahead
 * (`blocksOf`) that is something else, and the usual length is learned from
 * what was said and recorded (`policy.usual`).
 *
 * With nothing under way, the face shows what today's kept plan guesses for
 * now, Clock's guess or a planned practice, for the owner to confirm with one
 * tap, kept from now (C2206).
 *
 * An overrun says what it costs (`costOf`, C2202): the planned slot today
 * it pushes back, or the week it squeezes; with no cost, it stays calm
 * (C2176). It says why and offers nothing. Pure: the day's view and whether
 * home is sensed come in, the face goes out.
 */
import { assertNever } from "@some-ui/core-utils"

import type { Block } from "@/lib/clock/blocks"
import { blocksOf, taskOfCell } from "@/lib/clock/blocks"
import type { Cost } from "@/lib/clock/cost"
import { costOf } from "@/lib/clock/cost"
import type { DayView } from "@/lib/clock/day"
import type { Mode, Place, Task } from "@/lib/clock/modes"
import {
  isTask,
  placeOf,
  practiceOf,
  ringOf,
  routineOf,
  taskOfPractice,
} from "@/lib/clock/modes"
import type { Observed, World } from "@/lib/clock/observed"
import {
  checkInEnd,
  liveFacts,
  liveNow,
  observed,
  saidUntil,
} from "@/lib/clock/observed"
import { sessionsOn } from "@/lib/clock/reckon"
import type { Cell, CheckIn, Minute, StepMark } from "@/lib/clock/types"
import { covers, DAY, STEP } from "@/lib/clock/types"
import type { Source } from "@/lib/clock/words"
import { CLOCK_WORDS } from "@/lib/clock/words"

/** What a task's time is measured against: a routine step's target, the owner's, or the length Clock learned. */
type Against = "target" | "usual"

/** What the hub's pill says of a task's time against its target or usual length. */
type Pill =
  /** Under it: this much is left. */
  | { readonly case: "left"; readonly minutes: number; readonly of: Against }
  /** Past it, with nothing planned waiting on it. */
  | { readonly case: "calm"; readonly of: Against }
  /** Past it, and going on costs this (C2202). */
  | { readonly case: "costly"; readonly of: Against; readonly cost: Cost }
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
  /** A routine step's target, the owner's (`policy.targets`); null for anything else. */
  readonly target: number | null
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
  readonly source: Extract<Source, "guess" | "planned"> | "fact" | "routine"
}

/** A step of the routine under way, as the ring draws it. */
type Step = {
  readonly task: Task
  /** Done with a time, under way, still to do, or marked with none: done, or skipped (C2187). */
  readonly state: "done" | "live" | "ahead" | "ticked" | "skipped"
  readonly from: Minute
  readonly until: Minute
  readonly target: number | null
}

/** The run of a routine under way: its steps in their order, each done, under way or ahead. */
type Run = {
  readonly routine: Mode
  /** Where the run started: what a step marked in it is tied to. */
  readonly start: Minute
  readonly steps: ReadonlyArray<Step>
}

export type NowFace = {
  readonly now: Minute
  /** Where the owner is: the place of the task under way, or home while home is sensed. */
  readonly place: Place | null
  readonly live: Live | null
  readonly next: Next | null
  /** The routine under way, when what is under way is one of its steps. */
  readonly routine: Run | null
  /** The stretch the ring shows, clockwise from the top. */
  readonly face: { readonly from: Minute; readonly minutes: number }
  /** With nothing under way: what today's plan guesses for now, the owner's to confirm (C2206). */
  readonly guess: Guess | null
}

/** What the plan guesses for now (C2206): a guess or a planned practice, and since when it is planned. */
type Guess = {
  readonly task: Task
  readonly label: string
  readonly from: Minute
  /** Where its run of the plan ends: what comes next is what comes after. */
  readonly until: Minute
  readonly source: "guess" | "planned"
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

function pillOf(
  target: number | null,
  usual: number | null,
  elapsed: number
): Pill {
  const of: Against = target === null ? "usual" : "target"
  const measure = target ?? usual
  if (measure === null) return { case: "none" }
  return elapsed <= measure
    ? { case: "left", minutes: measure - elapsed, of }
    : { case: "calm", of }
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
      const target = task === null ? null : targetOf(task, world)
      return {
        task,
        label: note === undefined ? what : `${what} · ${note}`,
        from,
        source: "said",
        usual,
        target,
        until: null,
        pill: pillOf(target, usual, world.now - from),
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
        target: null,
        until: null,
        pill: pillOf(null, usual, world.now - from),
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
        target: null,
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

/** A routine step's target, or null for a task that isn't one or has none. */
const targetOf = (task: Task, world: World): number | null =>
  routineOf(task) === null ? null : (world.policy.targets[task] ?? null)

/** When something was said: the minute, and the order within it. */
type Said = { readonly recordedAt: Minute; readonly seq: number }

/** Whether `a` was said before `b`: by minute, then by order within it, as `observed` orders them. */
const saidBefore = (a: Said, b: Said): boolean =>
  a.recordedAt !== b.recordedAt ? a.recordedAt < b.recordedAt : a.seq < b.seq

/** A step's length on the ring when it has no target. */
const STEP_SHOWN = 10

/**
 * The run of the routine `live` is a step of: the steps said on the dial
 * before it, each starting within the policy's gap of the one before's end,
 * done; it, under way; the rest of the routine's steps, ahead, one after
 * another from where it is meant to end.
 */
function runOf(
  live: Live,
  world: World,
  factAt: (m: Minute) => Observed
): Run | null {
  if (live.task === null || live.source !== "said") return null
  const routine = routineOf(live.task)
  if (routine === null) return null
  const ring = ringOf(routine)
  // Every saying of the routine's steps but the one under way: an earlier
  // saying of the same step is still a link in the chain back.
  const ofRing = world.happened.checkIns.filter(
    (c) =>
      c.mode !== undefined &&
      ring.includes(c.mode) &&
      !(c.mode === live.task && c.from === live.from && c.until === undefined)
  )
  const done = new Map<Mode, { from: Minute; until: Minute }>()
  // Ticked while this step is under way: a window said with its end (C2186).
  // A saying a later one took over in full (the dial's "takes the
  // overlap") is no longer what happened there, so it ticks nothing.
  const holds = (c: CheckIn, until: Minute): boolean => {
    // Its first minute, then the plan's grid after it: a window off the
    // grid, or shorter than a step, is still read where it begins.
    const minutes = [c.from]
    for (let m = (Math.floor(c.from / STEP) + 1) * STEP; m < until; m += STEP)
      minutes.push(m)
    return minutes.some((m) => {
      const o = observed(m, world, factAt)
      return o?.src === "said" && o.checkIn === c
    })
  }
  for (const c of ofRing)
    if (
      c.mode !== live.task &&
      c.until !== undefined &&
      c.from >= live.from &&
      c.from < world.now &&
      holds(c, c.until)
    )
      done.set(c.mode ?? live.task, { from: c.from, until: c.until })
  // Said before it, back while each began within the gap of the one after,
  // and nothing outside the routine was said between them: leaving it ended
  // that run (C2188), so a return starts a new one.
  let start = live.from
  // When the step after each link was said: a task kept before then, while
  // the link was under way, is what left the routine (as the dial reads it).
  const saying = world.happened.checkIns.find(
    (c) => c.mode === live.task && c.from === live.from && c.until === undefined
  )
  let nextSaid: Said = saying ?? { recordedAt: world.now, seq: Infinity }
  for (const c of ofRing
    .filter((c) => c.from < live.from)
    .sort((a, b) => b.from - a.from)) {
    const end = checkInEnd(c, world, factAt)
    // Taken over in full: not part of the run at all.
    if (!holds(c, end)) continue
    const until = Math.min(end, start)
    if (start - until > world.policy.routineGapMinutes) break
    // The same rule the dial finishes a routine by (C2188): a task outside
    // it, kept still going, from when this step began, said after this step
    // and before the next. One said before the step is what the step replaced.
    const left = world.happened.checkIns.some(
      (o) =>
        // Only a task dialled leaves it: a sheet says no task, and finishes nothing.
        o.via === "dial" &&
        o.mode !== undefined &&
        !ring.includes(o.mode) &&
        o.until === undefined &&
        o.from >= c.from &&
        o.from <= start &&
        saidBefore(c, o) &&
        saidBefore(o, nextSaid)
    )
    if (left) break
    nextSaid = c
    if (c.mode !== undefined && c.mode !== live.task && !done.has(c.mode))
      done.set(c.mode, { from: c.from, until })
    start = c.from
  }
  const tasks = ring.filter(isTask)
  const marked = marksIn(world, ring, live.task, start)
  const at = tasks.indexOf(live.task)
  // Ahead in the order still to do: the steps after this one, then any
  // before it left undone.
  const ahead = [...tasks.slice(at + 1), ...tasks.slice(0, at)].filter(
    (m) => !done.has(m) && !marked.has(m)
  )
  const placed = new Map<Task, { from: Minute; until: Minute }>()
  let cursor = Math.max(world.now, live.from + (live.target ?? STEP_SHOWN))
  for (const m of ahead) {
    const from = cursor
    cursor += targetOf(m, world) ?? STEP_SHOWN
    placed.set(m, { from, until: cursor })
  }
  const steps = tasks.map((m): Step => {
    const target = targetOf(m, world)
    if (m === live.task)
      return {
        task: m,
        state: "live",
        from: live.from,
        until: Math.max(world.now, live.from + (target ?? 0)),
        target,
      }
    const was = done.get(m)
    if (was !== undefined) return { task: m, state: "done", ...was, target }
    const mark = marked.get(m)
    // Marked with no time: drawn at the run's start, taking no time on the ring.
    if (mark !== undefined)
      return {
        task: m,
        state: mark === "done" ? "ticked" : "skipped",
        from: start,
        until: start,
        target,
      }
    const slot = placed.get(m) ?? { from: cursor, until: cursor }
    return { task: m, state: "ahead", ...slot, target }
  })
  return { routine, start, steps }
}

/**
 * The steps of `ring` marked with no time in the run that started at
 * `start` or since, each by its newest mark; never the one under way. A mark
 * is tied to the start its run had when it was kept, so a mark of a run
 * left and then begun again does not carry over.
 */
function marksIn(
  world: World,
  ring: ReadonlyArray<Mode>,
  live: Task,
  start: Minute
): ReadonlyMap<Mode, StepMark["mark"]> {
  const newest = new Map<Mode, StepMark>()
  for (const m of world.happened.marks) {
    if (m.task === live || !ring.includes(m.task)) continue
    if (m.routine < start || m.routine > world.now) continue
    const was = newest.get(m.task)
    if (
      was === undefined ||
      m.recordedAt > was.recordedAt ||
      (m.recordedAt === was.recordedAt && m.seq > was.seq)
    )
      newest.set(m.task, m)
  }
  return new Map([...newest].map(([task, m]) => [task, m.mark]))
}

/** The routine's next step ahead, soonest first: what comes next in a routine. */
function nextInRun(run: Run): Next | null {
  // The step ahead placed soonest: after this one in order, then one left undone before it.
  const next = run.steps
    .filter((st) => st.state === "ahead")
    .sort((a, b) => a.from - b.from)
    .at(0)
  return next === undefined
    ? null
    : {
        task: next.task,
        label: CLOCK_WORDS.dial.mode(next.task),
        at: next.from,
        until: next.until,
        source: "routine",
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
  run: Run | null,
  now: Minute
): NowFace["face"] {
  const from = Math.min(
    live === null ? now - NOTHING_BACK : live.from,
    ...(run?.steps.filter((st) => st.state === "done").map((st) => st.from) ??
      [])
  )
  let end = now
  const measure = live?.target ?? live?.usual
  if (live != null && measure != null) end = Math.max(end, live.from + measure)
  for (const st of run?.steps ?? []) end = Math.max(end, st.until)
  if (live?.until != null)
    end = Math.max(end, Math.min(live.until, now + NEXT_REACH))
  if (next !== null && next.at - end < NEXT_REACH)
    end = Math.max(end, next.at + Math.min(next.until - next.at, NEXT_SHOWN))
  const span = Math.ceil(((end - from) * ROOM) / QUARTER) * QUARTER
  const minutes = Math.min(DAY, Math.max(LEAST_FACE, span))
  // Under way for longer than a day's ring holds: the ring ends past now, as ever.
  return { from: Math.max(from, end - minutes / ROOM), minutes }
}

/** `live` with what going on costs, once it is past its measure. */
function costed(live: Live | null, view: DayView): Live | null {
  if (live?.pill.case !== "calm") return live
  const practice = live.task === null ? null : practiceOf(live.task)
  // Looked ahead no further than the task's own measure (C2202).
  const measure = live.target ?? live.usual ?? Infinity
  const cost = costOf(
    view,
    practice,
    Math.min(view.world.policy.cost.reachMinutes, measure)
  )
  return cost === null
    ? live
    : { ...live, pill: { case: "costly", of: live.pill.of, cost } }
}

/** Today's Now face. `view` is today's; `homeNow`, whether home is sensed now. */
/** Whether two cells of a plan are the same guess or the same practice planned. */
const sameCell = (a: Cell, b: Cell): boolean =>
  a !== null &&
  b !== null &&
  a.k === b.k &&
  (a.k === "planned"
    ? b.k === "planned" && a.practice === b.practice
    : a.k === "guess" && b.k === "guess" && a.label === b.label)

/**
 * What today's plan has for now, when nothing is under way (C2206): a guess
 * of Clock's or a planned practice, with the task it is, from where its run
 * of the plan starts. A skipped hour, a cell with no task, and free time are
 * no guess.
 */
function guessOf(view: DayView, factAt: (m: Minute) => Observed): Guess | null {
  const { world } = view
  const cells = view.shown ?? []
  const start = view.day * DAY
  const i = Math.floor((world.now - start) / STEP)
  const cell = cells[i] ?? null
  if (cell === null || (cell.k !== "guess" && cell.k !== "planned")) return null
  const task = taskOfCell(cell)
  if (task === null) return null
  const skipped = (m: Minute): boolean =>
    cell.k === "planned" &&
    world.happened.skips.some(
      (k) =>
        k.practice === cell.practice &&
        covers({ from: k.hour, until: k.hour + 60 }, m)
    )
  if (skipped(world.now)) return null
  // A practice done today is not asked about again.
  if (
    cell.k === "planned" &&
    sessionsOn(view.day, world, factAt).some(
      (x) => x.practice === cell.practice
    )
  )
    return null
  // Back to where its run starts, stopping at what was said, recorded or
  // skipped: the guess is only for the time nothing answers.
  let first = i
  while (first > 0) {
    const m = start + (first - 1) * STEP
    if (!sameCell(cells[first - 1] ?? null, cell) || skipped(m)) break
    if (observed(m, world, factAt)?.src !== "none") break
    first--
  }
  // A span said or recorded that ends between two of the plan's steps is missed by
  // the walk: the guess starts after the last one to end before now.
  const ended = [
    // A check-in said live ends where the timeline ends it (its cap, say).
    ...world.happened.checkIns.map((c) => checkInEnd(c, world, factAt)),
    ...world.happened.recorded.map((r) => r.from + r.minutes),
  ].filter((m) => m <= world.now)
  const from = Math.max(start + first * STEP, ...ended)
  let last = i + 1
  while (last < cells.length && sameCell(cells[last] ?? null, cell)) last++
  return {
    task,
    label:
      cell.k === "guess" ? cell.label : CLOCK_WORDS.practice(cell.practice),
    from,
    until: start + last * STEP,
    source: cell.k,
  }
}

export function nowFace(view: DayView, homeNow: boolean): NowFace {
  const { world } = view
  const factAt = liveFacts(world)
  const live = costed(liveOf(world, factAt), view)
  const routine = live === null ? null : runOf(live, world, factAt)
  const guess = live === null ? guessOf(view, factAt) : null
  // With a guess for now, what comes next is what comes after its run.
  const blocks = blocksOf(view)
  const next =
    (routine === null ? null : nextInRun(routine)) ??
    (guess === null
      ? nextOf(blocks, live, world.now)
      : nextOf(
          blocks.filter((b) => b.from >= guess.until),
          null,
          world.now
        ))
  const place =
    live?.task != null ? placeOf(live.task) : homeNow ? "home" : null
  return {
    now: world.now,
    place,
    live,
    next,
    routine,
    face: faceOf(live, next, routine, world.now),
    guess,
  }
}
