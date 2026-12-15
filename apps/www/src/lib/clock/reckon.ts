/**
 * Reckoning a day against its kept plan (#3703, CLK1): what is still unsaid,
 * how the plan held up, and what a correction does to the guesses beside it.
 * Pure, over `World` and the day's kept `PlanVersion`.
 */
import type { Observed, World } from "@/lib/clock/observed"
import {
  checkInEnd,
  liveFacts,
  observed,
  saidUntil,
} from "@/lib/clock/observed"
import { cellOf } from "@/lib/clock/plan"
import { reviewEvidence } from "@/lib/clock/reporting"
import type {
  Cell,
  CheckIn,
  Day,
  Kind,
  Minute,
  PlanVersion,
  PracticeId,
  PredictorId,
  Span,
} from "@/lib/clock/types"
import { covers, DAY, dayOf, STEP } from "@/lib/clock/types"

const skippedAt = (world: World, m: Minute): boolean =>
  world.happened.skips.some((k) =>
    covers({ from: k.hour, until: k.hour + 60 }, m)
  )

/** Whether a correction contradicted Clock's guess at `m`: no longer shown or offered as a guess. */
export const droppedAt = (world: World, m: Minute): boolean =>
  world.happened.dropped.some((r) => covers(r, m))

/**
 * Where a saying or a recorded session starts or ends inside `span`, in
 * order: the day's own boundaries, which fall on any minute, so a reading on
 * the plan's grid can cut there too (#3935). The timeline and the
 * correction's preview read them.
 */
export function edgesIn(span: Span, world: World): ReadonlyArray<Minute> {
  const out = new Set<Minute>()
  const add = (m: Minute | undefined): void => {
    if (m !== undefined && m > span.from && m < span.until) out.add(m)
  }
  for (const c of world.happened.checkIns) {
    add(c.from)
    add(c.until)
  }
  for (const r of world.happened.recorded) {
    add(r.from)
    add(r.from + r.minutes)
  }
  return [...out].sort((a, b) => a - b)
}

/** How far before a span an open report can start and still end inside it: its cap (8 h at most) or a shift that vouches for it is shorter. */
const REACH = DAY

/**
 * Where a reading of `span` cuts it, in order from its start: each step of
 * the plan's grid, each saying's and session's own start and end
 * (`edgesIn`), where an open report runs out (its cap, or the next start),
 * and where Today stops a stale report (`cutoff`, C2262). The timeline
 * (`blocksOf`) and `gaps` read the same cuts, so a stretch not said starts
 * and ends at the same minute in both (#3935). Without the grid, what was
 * said and recorded, read alone, is the same between any two cuts: an
 * edit's preview reads it that way (`readingOf`, #3946).
 */
export function cutsIn(
  span: Span,
  world: World,
  cutoff: (report: CheckIn) => Minute | null,
  /** Whether to cut on the plan's grid too: what was said, read alone, changes only at the other cuts. */
  grid = true
): ReadonlyArray<Minute> {
  const out = new Set<Minute>([span.from, ...edgesIn(span, world)])
  const add = (m: Minute | null): void => {
    if (m !== null && m > span.from && m < span.until) out.add(m)
  }
  for (const c of world.happened.checkIns) {
    // Only what can reach the span: an open report runs out within its cap
    // or the fact that vouches for it, well inside `REACH`.
    if (c.from >= span.until) continue
    if (
      c.until !== undefined ? c.until <= span.from : c.from < span.from - REACH
    )
      continue
    // Only an open report runs out, or is cut (C2262).
    if (c.until !== undefined) continue
    add(checkInEnd(c, world))
    add(cutoff(c))
  }
  if (grid) for (let m = span.from; m < span.until; m += STEP) out.add(m)
  return [...out].sort((a, b) => a - b)
}

/** Stretches of a day before now that nothing answers: not said, not a fact, not a skipped hour. */
export function gaps(
  day: Day,
  world: World,
  atLeast = 15
): ReadonlyArray<Span> {
  // Today's reading: a stale report's tail is a gap here as on the timeline.
  const evidence = reviewEvidence(world)
  const end = Math.min((day + 1) * DAY, world.now)
  const points = cutsIn({ from: day * DAY, until: end }, world, evidence.cutoff)
  const out: Array<{ from: Minute; until: Minute }> = []
  points.forEach((m, j) => {
    const o = evidence.at(m)
    if (o?.src !== "none" || skippedAt(world, m)) return
    const last = out.at(-1)
    const until = points[j + 1] ?? end
    if (last?.until === m) last.until = until
    else out.push({ from: m, until })
  })
  return out.filter((g) => g.until - g.from >= atLeast)
}

const expected = (c: Exclude<Cell, null>): Kind | "practice" =>
  c.k === "planned" ? "practice" : c.kind

const happenedKind = (o: Observed): Kind | null =>
  o.src === "practice" ? "practice" : o.src === "said" ? o.checkIn.kind : null

type Different = {
  readonly from: Minute
  readonly until: Minute
  readonly planned: Kind
  readonly was: Kind
}

export type HeldUp = {
  /** Minutes said or practiced as the plan expected. */
  readonly asPlanned: number
  readonly different: ReadonlyArray<Different>
  readonly notSaid: number
  readonly dontRemember: number
  /** Minutes the plan had no guess for, said or not: counted neither way. */
  readonly unguessed: number
  /** Minutes covered by facts, or said where the plan had a fact: counted neither way (C1769). */
  readonly facts: number
  readonly practice: {
    readonly planned: number
    readonly done: number
    readonly inPlannedHour: number
    readonly skipped: number
  }
}

/** How the kept plan held up, up to now: only what was said or practiced is compared. */
export function heldUp(kept: PlanVersion, world: World): HeldUp {
  const factAt = liveFacts(world)
  const evidence = reviewEvidence(world, factAt).at
  let asPlanned = 0
  let notSaid = 0
  let dontRemember = 0
  let unguessed = 0
  let facts = 0
  const spans: Array<{ -readonly [K in keyof Different]: Different[K] }> = []
  const start = kept.day * DAY
  for (let m = start; m < start + DAY && m < world.now; m += STEP) {
    const o = evidence(m)
    if (o === null) break
    if (o.src === "none") {
      if (!skippedAt(world, m)) notSaid += STEP
      continue
    }
    if (o.src === "fact") {
      facts += STEP
      continue
    }
    const was = happenedKind(o)
    if (was === "unknown") {
      dontRemember += STEP
      continue
    }
    const c = cellOf(kept.cells, m)
    if (c?.k === "fact") {
      facts += STEP
      continue
    }
    if (c === null || was === null) {
      unguessed += STEP
      continue
    }
    const planned = expected(c)
    if (was === planned) {
      asPlanned += STEP
      continue
    }
    const last = spans.at(-1)
    if (last?.until === m && last.planned === planned && last.was === was)
      last.until = m + STEP
    else spans.push({ from: m, until: m + STEP, planned, was })
  }
  return {
    asPlanned,
    different: spans,
    notSaid,
    dontRemember,
    unguessed,
    facts,
    practice: practiceOn(kept, world, factAt),
  }
}

/**
 * The practice of the kept plan's day, up to now: hours planned, sessions
 * started (`sessionsOn`), how many of those in a planned hour, and hours
 * skipped. Over time reads it for every day it shows.
 */
export function practiceOn(
  kept: PlanVersion,
  world: World,
  factAt: (m: Minute) => Observed = liveFacts(world)
): HeldUp["practice"] {
  const sessions = sessionsOn(kept.day, world, factAt)
  const isPlanned = (m: Minute): boolean =>
    cellOf(kept.cells, m)?.k === "planned"
  const start = kept.day * DAY
  let planned = 0
  for (let m = start; m < start + DAY; m += 60) if (isPlanned(m)) planned++
  return {
    planned,
    done: sessions.length,
    inPlannedHour: sessions.filter((x) => isPlanned(x.from)).length,
    skipped: world.happened.skips.filter((k) => dayOf(k.hour) === kept.day)
      .length,
  }
}

/**
 * The practice sessions started on `day`, up to now, each with its start and
 * practice: each one an app recorded, and each one the owner said that is
 * still in force and that no recorded session of the same practice falls
 * inside. Only the day's own check-ins are checked for whether they still
 * hold.
 */
export function sessionsOn(
  day: Day,
  world: World,
  factAt: (m: Minute) => Observed = liveFacts(world)
): ReadonlyArray<{ readonly from: Minute; readonly practice: PracticeId }> {
  const onDay = (m: Minute): boolean => dayOf(m) === day
  const { recorded, checkIns } = world.happened
  // Practice the owner said counts only where the app recorded no session of
  // the same practice inside it.
  const recordedIn = (c: CheckIn): boolean => {
    const until = c.until ?? saidUntil(c, world)
    return recorded.some(
      (r) =>
        r.practice === c.practice &&
        r.from < until &&
        c.from < r.from + r.minutes
    )
  }
  // A check-in counts while some of it is still in force: a later save over all of it supersedes it.
  const inForce = (c: CheckIn): boolean => {
    const until = Math.min(c.until ?? saidUntil(c, world), world.now)
    for (let m = c.from; m < until; m += STEP) {
      const o = observed(m, world, factAt)
      if (o?.src === "said" && o.checkIn === c) return true
    }
    return false
  }
  return [
    ...recorded
      .filter((r) => onDay(r.from))
      .map(({ from, practice }) => ({ from, practice })),
    ...checkIns
      .filter(
        (c) =>
          c.kind === "practice" && onDay(c.from) && inForce(c) && !recordedIn(c)
      )
      .flatMap(({ from, practice }) =>
        practice === undefined ? [] : [{ from, practice }]
      ),
  ]
}

/** A guess the owner can still see: in the kept plan, not answered, not dropped. */
function openGuess(
  kept: PlanVersion,
  world: World,
  m: Minute
): Extract<Cell, { k: "guess" }> | null {
  const c = cellOf(kept.cells, m)
  if (c?.k !== "guess" || droppedAt(world, m)) return null
  const o = observed(m, world)
  return o?.src === "none" ? c : null
}

/** A guess beside a span the owner gave, and on which side of it. */
export type Beside = Span & {
  readonly label: string
  readonly predictor: PredictorId
  readonly side: "before" | "after"
}

export type Around = {
  /** The span to save, widened over slivers beside it. */
  readonly save: Span
  /** Guesses of the same kind past the edges given: no longer shown as guesses. */
  readonly drop: ReadonlyArray<Beside>
  /** Guesses of another kind shorter than the policy's sliver: the save takes them in. */
  readonly takenIn: ReadonlyArray<Beside>
}

/**
 * What saving `kind` over `span` does to Clock's guesses beside it, within the
 * day: a guess of the same kind past an edge the owner gave is contradicted
 * and dropped; a guess shorter than the policy's sliver is taken in.
 */
export function around(
  span: Span,
  kind: Kind,
  kept: PlanVersion,
  world: World
): Around {
  let { from, until } = span
  const drop: Array<Beside> = []
  const takenIn: Array<Beside> = []
  const dayStart = kept.day * DAY
  // The run of one open guess beside an edge, going forward (1) or back (-1).
  const run = (
    edge: Minute,
    dir: 1 | -1
  ): {
    readonly span: Span
    readonly guess: Extract<Cell, { k: "guess" }>
  } | null => {
    const first = openGuess(kept, world, dir > 0 ? edge : edge - STEP)
    if (first === null) return null
    let x = edge
    for (;;) {
      const next = dir > 0 ? x : x - STEP
      if (next < dayStart || next >= dayStart + DAY || next >= world.now) break
      const c = openGuess(kept, world, next)
      if (c?.label !== first.label) break
      x += dir * STEP
    }
    const r = dir > 0 ? { from: edge, until: x } : { from: x, until: edge }
    return r.until > r.from ? { span: r, guess: first } : null
  }
  for (const dir of [1, -1] as const) {
    const r = run(dir > 0 ? span.until : span.from, dir)
    if (r === null) continue
    const beside: Beside = {
      ...r.span,
      label: r.guess.label,
      predictor: r.guess.predictor,
      side: dir > 0 ? "after" : "before",
    }
    if (r.guess.kind === kind) drop.push(beside)
    else if (r.span.until - r.span.from < world.policy.sliverMinutes) {
      takenIn.push(beside)
      if (dir > 0) until = r.span.until
      else from = r.span.from
    }
  }
  return { save: { from, until }, drop, takenIn }
}
