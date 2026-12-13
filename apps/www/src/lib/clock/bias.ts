/**
 * How far off Clock's guesses run, week by week (CLK11, #3714): each guess
 * a learnable number makes (`tune.ts`) set against what the owner said over
 * it, and the practice the apps recorded. Pure, over what Clock knows.
 *
 * Each guess is measured against the guess as it stands now (`policy`, the
 * effective one), so once the owner accepts a move, the weeks before it are
 * read against the moved number and propose nothing they already moved.
 *
 * What is measured, guess by guess (a "measured" guess is one whose both
 * ends the owner said; any other is not measured, never guessed at):
 *
 * - **The night before a work day** (`sleep.workdayMinutes`): how long the
 *   owner said they slept, against the guess's length.
 * - **The night before a day off** (`sleep.offMinutes`, `sleep.offWake`): its
 *   length, and when the owner said they got up against the guessed wake.
 * - **Winding down** (`windDownMinutes`): when the owner, having said they
 *   were at leisure or resting on getting home, said something else (or an
 *   app recorded practice), against the guess's end. It ends at the next
 *   thing said, however long after, up to the first night's guessed start
 *   after getting home (a guess running past that start is not measured):
 *   Clock's cap on a live check-in (`checkInCap.other`) is a guess of its
 *   end, as for a night. Leisure with nothing said after it before that
 *   start is not measured. Something else said within 30 minutes of getting
 *   home, before any leisure, is a wind-down of none.
 *
 * A night is the runs of minutes said as sleep, joined across each wake
 * shorter than `tune.nightWake` (an hour) between them, said as awake or
 * nothing said, never across a sleep whose end nobody said; of those, the
 * one that meets the guess the most. Its length is the time asleep, the
 * wakes it was joined across left out, and its wake is the end of its last
 * run, so a night broken to go to the bathroom is never read as its longer
 * half. Minutes are read as `observed` reads them, to the plan's five
 * minutes, with one change: a night said live ends where the owner next said
 * anything (a live check-in) or an app recorded practice, however long
 * after, up to `tune.longestNight`. Clock's cap on a live check-in
 * (`checkInCap`) is a guess of when it ended, so a night that only the cap
 * ended has no end said and is not measured: the
 * before-work cap is the guess itself, and measuring by it would always find
 * the guess right. A guess clipped by a fact (a shift, an event, a game) is
 * not measured either, as it was not the guess's own length.
 *
 * A night is looked for from four hours before the guess to four hours after
 * it. One that began before that is not measured, as its start is not seen;
 * one still asleep at its end (a lie-in) is looked on to its end, up to
 * `tune.longestNight` from where it began, and one still asleep there is not
 * measured.
 *
 * **Only a night said, and only by its core.** A minute nothing was said
 * over is not taken as awake: not before the first thing said, nor once a
 * live check-in has run past its own end. So the night is the one said that
 * meets the guess the most, and it is measured when what was said bounds it,
 * or when it is the night's core: it covers the guess's midpoint and is
 * asleep for at least half the guess. A core with nothing said beside it
 * during the guess is measured, so a later bedtime or an earlier wake than
 * guessed counts as much as a longer night; were only nights bounded by
 * something said measured, the weeks would lean toward "slept as long as
 * guessed or more". Still not measured: a night asleep under half the guess,
 * or one lying wholly before or after its midpoint, with nothing said beside
 * it during the guess, and a night with a sleep said live in the guess whose
 * end nobody said, as the night may run on into it. The rule exists so a nap
 * or a doze in a night nobody said never stands in for that night. A nap
 * beside a night said, an hour or more after it, is left out, as the night
 * meets the guess the most.
 *
 * **Daylight saving.** Minutes are the wall clock's, so a night across a
 * change of the clocks measures an hour off what was slept. It is accepted:
 * one night at each change, which moves a week's mean past the 30-minute bar
 * (`tune.leastMinutes`) only in a week of few nights said, and a move needs
 * `tune.weeks` such weeks in a row.
 *
 * **Live and recalled.** A guess is "recalled" when any span said afterwards
 * gives part of it, and keeps its lag: the longest `recordedAt − from` of
 * those spans. A span recalled awake that cuts a live night counts toward
 * the night's length; toward its wake, only one at its end, beside the
 * check-in that said its last step asleep. A recall said
 * within `tune.freshLag` (a day) weighs as a live one; said later,
 * `tune.recalledWeight` (a half), since a memory days old rounds toward the
 * usual. A week's bias is the weighted mean of its
 * measured guesses, in whole minutes, once it has `tune.perWeek` of them.
 *
 * Left out, and why:
 *
 * - **`sleep.readyMinutes`**: its edge is the work-day night's end, which
 *   `sleep.workdayMinutes` already reads; two numbers moved by one fact
 *   would ask the owner twice for one thing.
 * - **`around.*`**: games come once a week at most and appointments seldom,
 *   so no week holds `perWeek` of them; and the guess is that the hours are
 *   taken, not that one thing runs so long, so nothing said over them is a
 *   length to set against it.
 * - **`shows`**: a show's time is the broadcast's, a fixed schedule. A show
 *   not watched is a fact to change, not a number to move.
 */
import type { Known } from "@/lib/clock/fold"
import type { Observed, World } from "@/lib/clock/observed"
import { liveFacts, observed, spanEnd } from "@/lib/clock/observed"
import type { ClockPolicy } from "@/lib/clock/policy"
import type { TunedParam } from "@/lib/clock/tune"
import type { CheckIn, Day, Minute, Span } from "@/lib/clock/types"
import { covers, DAY, STEP } from "@/lib/clock/types"
import { weekStart } from "@/lib/clock/week"

/** How many whole weeks back Clock reads: four times the run it asks on. */
const WEEKS_READ = 12

/** How far either side of a guess a night is looked for, before a lie-in is looked on to its end. */
const REACH = 4 * 60

/** How soon after getting home the owner must have said something for the wind-down to have a start. */
const ARRIVE = 30

/** One guess, measured. */
export type Measured = {
  readonly param: TunedParam
  /** The day the guess is about: the day a night is before, the day of a shift. */
  readonly day: Day
  /** What was said, less what was guessed, in minutes: more (or later) is positive. */
  readonly bias: number
  readonly said: "live" | "recalled"
  /** For a recalled guess, the longest a span it rests on was said after it started. */
  readonly lag: number | null
  readonly weight: number
}

/** One whole week of one number's guesses. */
export type WeekBias = {
  /** The week's Monday. */
  readonly start: Day
  /** The weighted mean, in whole minutes; null with fewer than `tune.perWeek` measured. */
  readonly bias: number | null
  readonly live: number
  readonly recalled: number
}

const alignDown = (m: Minute): Minute => Math.floor(m / STEP) * STEP

/** The steps of `span`, on the plan's grid. */
function* steps(span: Span): Generator<Minute> {
  for (let m = alignDown(span.from); m < span.until; m += STEP) yield m
}

const weightOf = (lag: number | null, policy: ClockPolicy): number =>
  lag === null || lag <= policy.tune.freshLag ? 1 : policy.tune.recalledWeight

/** What a measure rests on: the check-ins that gave it. */
function saidOf(
  given: ReadonlyArray<CheckIn>,
  policy: ClockPolicy
): Pick<Measured, "said" | "lag" | "weight"> {
  let lag: number | null = null
  for (const c of given)
    if (c.until !== undefined) lag = Math.max(lag ?? 0, c.recordedAt - c.from)
  return {
    said: lag === null ? "live" : "recalled",
    lag,
    weight: weightOf(lag, policy),
  }
}

/** Whether any minute of `span` is a fact in the plan as the facts stand. */
const clipped = (span: Span, factAt: (m: Minute) => Observed): boolean => {
  for (const m of steps(span)) if (factAt(m).src === "fact") return true
  return false
}

/** Whether `a` was said after `b`, as `observed` breaks a tie. */
const laterSaid = (a: CheckIn, b: CheckIn): boolean =>
  a.recordedAt !== b.recordedAt ? a.recordedAt > b.recordedAt : a.seq > b.seq

/**
 * `world` with only what was said or recorded near `window`: a live check-in
 * starting more than `longestNight` before it can't run into it.
 */
function nearOf(world: World, window: Span): World {
  const reach = world.policy.tune.longestNight
  const { checkIns, recorded } = world.happened
  return {
    ...world,
    happened: {
      ...world.happened,
      checkIns: checkIns.filter(
        (c) =>
          c.from < window.until &&
          (c.until ?? c.from + reach) > window.from - reach
      ),
      recorded: recorded.filter(
        (r) => r.from < window.until && r.from + r.minutes > window.from - reach
      ),
    },
  }
}

/**
 * A step of a night's window: said as sleep, said as anything else, a sleep
 * said live whose end nobody said (`unsure`), or nothing said (`unsaid`):
 * neither before nor after a live check-in's own end, nor under a span or a
 * recorded session.
 */
type SleepStep =
  | { readonly k: "sleep"; readonly by: CheckIn }
  /** Awake; `by` when a recalled span says so over a live sleep, and so shapes the night. */
  | { readonly k: "awake"; readonly by?: CheckIn }
  | { readonly k: "unsure" }
  | { readonly k: "unsaid" }

/**
 * Each step of `window` as sleep or not, with the night's live end read as
 * the owner said it (see the module's doc).
 */
function sleepSteps(
  window: Span,
  world: World
): ReadonlyArray<{ readonly m: Minute; readonly step: SleepStep }> {
  const { recorded, checkIns } = world.happened
  const longest = world.policy.tune.longestNight
  const near = checkIns.filter(
    (c) =>
      c.from < window.until &&
      (c.until === undefined
        ? c.from >= window.from - longest
        : c.until > window.from)
  )
  const live = near.filter((c) => c.until === undefined)
  const recalled = near.filter((c) => c.until !== undefined)
  // A night may run to `longestNight`: the caps are lifted to it, so only what is said next ends one first.
  const long: World = {
    ...world,
    policy: {
      ...world.policy,
      checkInCap: {
        ...world.policy.checkInCap,
        sleepBeforeWork: longest,
        sleepBeforeOff: longest,
      },
    },
  }
  // The next thing said may come after the window: a lie-in said live is ended by it all the same.
  const saidLive = checkIns.filter((c) => c.until === undefined)
  const ends = new Map<CheckIn, { end: Minute; said: boolean }>()
  for (const c of live) {
    let next: Minute | null = null
    for (const o of saidLive)
      if (o !== c && o.from > c.from) next = Math.min(next ?? o.from, o.from)
    for (const r of recorded)
      if (r.from >= c.from) next = Math.min(next ?? r.from, r.from)
    const bound = spanEnd(c, long)
    ends.set(
      c,
      next !== null && next <= bound
        ? { end: next, said: true }
        : { end: bound, said: false }
    )
  }
  const out: Array<{ m: Minute; step: SleepStep }> = []
  for (const m of steps(window)) {
    if (
      recorded.some((r) =>
        covers({ from: r.from, until: r.from + r.minutes }, m)
      )
    ) {
      out.push({ m, step: { k: "awake" } })
      continue
    }
    let top: CheckIn | null = null
    for (const c of recalled)
      if (c.until !== undefined && covers({ from: c.from, until: c.until }, m))
        if (top === null || laterSaid(c, top)) top = c
    const said = liveStep(m)
    if (top !== null) {
      out.push({
        m,
        step:
          top.kind === "sleep"
            ? { k: "sleep", by: top }
            : said.k === "sleep" || said.k === "unsure"
              ? { k: "awake", by: top }
              : { k: "awake" },
      })
      continue
    }
    out.push({ m, step: said })
  }
  return out

  /** The step at `m` as the live check-ins alone say it. */
  function liveStep(m: Minute): SleepStep {
    let last: CheckIn | null = null
    for (const c of live)
      if (
        c.from <= m &&
        (last === null ||
          c.from > last.from ||
          (c.from === last.from && c.seq > last.seq))
      )
        last = c
    const end = last === null ? undefined : ends.get(last)
    // Nothing said here, or the last live check-in ran past its own end: not said as awake.
    if (last === null || end === undefined || m >= end.end)
      return { k: "unsaid" }
    if (last.kind !== "sleep") return { k: "awake" }
    return end.said ? { k: "sleep", by: last } : { k: "unsure" }
  }
}

/** A night measured: what gave its length (`by`) and what gave its wake. */
type SaidNight = Night & { readonly wakeBy: ReadonlyArray<CheckIn> }

/** A night said: its span, the time asleep in it, and what gave it. */
type Night = {
  readonly span: Span
  /** Minutes asleep: the span less the wakes it was joined across. */
  readonly asleep: number
  readonly by: ReadonlyArray<CheckIn>
}

/**
 * The runs of sleep in `all`, each joined to the next across a wake shorter
 * than `nightWake` (said as awake, or nothing said), never across a sleep
 * whose end nobody said.
 */
function nightsIn(
  all: ReadonlyArray<{ readonly m: Minute; readonly step: SleepStep }>,
  nightWake: number
): ReadonlyArray<Night> {
  const runs: Array<{
    span: { from: Minute; until: Minute }
    asleep: number
    by: Array<CheckIn>
  }> = []
  let open = false
  let unsure = false
  for (const { m, step } of all) {
    if (step.k !== "sleep") {
      open = false
      if (step.k === "unsure") unsure = true
      continue
    }
    const run = runs.at(-1)
    if (open && run !== undefined) {
      run.span.until = m + STEP
      run.asleep += STEP
    } else if (run !== undefined && !unsure && m - run.span.until < nightWake) {
      run.span.until = m + STEP
      run.asleep += STEP
    } else
      runs.push({ span: { from: m, until: m + STEP }, asleep: STEP, by: [] })
    open = true
    unsure = false
    const cur = runs.at(-1)
    if (cur !== undefined && !cur.by.includes(step.by)) cur.by.push(step.by)
  }
  return runs
}

/**
 * The night said around `guess`, or null when not measured. A night still
 * asleep at the window's end is looked on to its end, up to `longestNight`
 * from where it began; one still asleep there has no end seen.
 */
function nightOf(guess: Span, world: World): SaidNight | null {
  const { longestNight, nightWake } = world.policy.tune
  const from = alignDown(guess.from - REACH)
  let until = guess.until + REACH
  for (;;) {
    const window = { from, until }
    if (window.until > world.now) return null
    const all = sleepSteps(window, world)
    // A sleep said whose end nobody said, during the guess: the night may be it, or run on into it.
    if (all.some((s) => s.step.k === "unsure" && covers(guess, s.m)))
      return null
    const meets = (r: Span): number =>
      Math.min(r.until, guess.until) - Math.max(r.from, guess.from)
    let night: Night | undefined
    for (const r of nightsIn(all, nightWake))
      if (
        meets(r.span) > 0 &&
        (night === undefined || meets(r.span) > meets(night.span))
      )
        night = r
    if (night === undefined) return null
    // A night that began before the window may have begun anywhere: its start is not seen.
    if (night.span.from <= window.from) return null
    if (night.span.until >= window.until) {
      // Still asleep at the window's end: look on, but no further than the longest night.
      const last = night.span.from + longestNight
      if (until >= last) return null
      until = last
      continue
    }
    if (!boundedBySaid(night.span, night.asleep, guess, all)) return null
    const { span } = night
    return {
      ...night,
      by: [...night.by, ...shapedBy(all, span.from - STEP, span.until)],
      wakeBy: [
        ...lastSleptBy(all, span),
        ...shapedBy(all, span.until, span.until),
      ],
    }
  }
}

/** What said the last step asleep in `span`: the check-in that gave the night's wake. */
function lastSleptBy(
  all: ReadonlyArray<{ readonly m: Minute; readonly step: SleepStep }>,
  span: Span
): ReadonlyArray<CheckIn> {
  const last = all.find((s) => s.m === span.until - STEP)?.step
  return last?.k === "sleep" ? [last.by] : []
}

/**
 * The recalled spans awake that cut a live sleep in the steps `[from, to]`:
 * at a night's ends or inside it they shape its length, and at its end its
 * wake, as much as its sleep does, so their lag counts.
 */
function shapedBy(
  all: ReadonlyArray<{ readonly m: Minute; readonly step: SleepStep }>,
  from: Minute,
  to: Minute
): ReadonlyArray<CheckIn> {
  const out: Array<CheckIn> = []
  for (const { m, step } of all)
    if (
      step.k === "awake" &&
      step.by !== undefined &&
      m >= from &&
      m <= to &&
      !out.includes(step.by)
    )
      out.push(step.by)
  return out
}

/**
 * Whether `run` is the night's core: it covers the guess's midpoint and is
 * asleep for at least half the guess. A nap or a doze is neither, so it never
 * stands in for a night.
 */
function isCore(run: Span, asleep: number, guess: Span): boolean {
  const mid = guess.from + (guess.until - guess.from) / 2
  return covers(run, mid) && 2 * asleep >= guess.until - guess.from
}

/**
 * Whether what was said bounds `run`, from the step either side of it. A
 * sleep whose end wasn't said may be the same night, so it never bounds it.
 * Nothing said during the guess bounds only the night's core (`isCore`): a
 * later bedtime or an earlier wake than guessed is still the night, but a
 * shorter run, or one off the guess's middle, may be a nap or a doze in a
 * night nobody said. (A sleep without its end within the guess already left
 * the night unmeasured.)
 */
function boundedBySaid(
  run: Span,
  asleep: number,
  guess: Span,
  all: ReadonlyArray<{ readonly m: Minute; readonly step: SleepStep }>
): boolean {
  const at = new Map(all.map((s) => [s.m, s.step.k]))
  const core = isCore(run, asleep, guess)
  const said = (m: Minute): boolean => {
    const k = at.get(m)
    if (k === "unsure") return false
    return k !== "unsaid" || !covers(guess, m) || core
  }
  return said(run.from - STEP) && said(run.until)
}

type Wind = "wind" | "else" | "none" | "unsure"

const windOf = (o: Observed | null): Wind => {
  if (o === null) return "unsure"
  if (o.src === "practice") return "else"
  if (o.src !== "said") return "none"
  const { kind } = o.checkIn
  if (kind === "unknown") return "unsure"
  return kind === "leisure" || kind === "rest" ? "wind" : "else"
}

/**
 * Whether the minute `m` is a fact the wind-down ran into: with nothing
 * said there, or with a live check-in said before that fact began.
 */
function ranInto(
  m: Minute,
  by: CheckIn | null,
  factAt: (m: Minute) => Observed
): boolean {
  const fact = factAt(m)
  if (fact.src !== "fact") return false
  if (by === null) return true
  if (by.until !== undefined) return false
  const said = factAt(by.from)
  return !(
    said.src === "fact" &&
    said.cell.kind === fact.cell.kind &&
    said.cell.label === fact.cell.label &&
    said.cell.source === fact.cell.source
  )
}

/**
 * When the wind-down after getting home at `home` ended, as said, and what
 * gave it; null when not measured. It ends at the next thing said or practice
 * recorded, however long after, up to `bedtime` (the night's guessed start):
 * Clock's cap on a live check-in is a guess of its end, as for a night.
 */
function windDownEnd(
  home: Minute,
  bedtime: Minute,
  world: World,
  factAt: (m: Minute) => Observed
): { readonly end: Minute; readonly by: ReadonlyArray<CheckIn> } | null {
  const window = { from: home, until: bedtime }
  if (window.until > world.now) return null
  const { checkInCap } = world.policy
  // Leisure may run to bedtime: the cap is lifted to it, so only what is said ends it first.
  const long: World = {
    ...world,
    policy: {
      ...world.policy,
      checkInCap: { ...checkInCap, other: window.until - window.from },
    },
  }
  const near = nearOf(long, window)
  const all = [...steps(window)].map((m) => {
    const o = observed(m, near, factAt)
    // A live check-in said before getting home (in the shift, on the drive)
    // runs on over the facts (C1769), but it is no answer about the evening.
    const before =
      o?.src === "said" &&
      o.checkIn.until === undefined &&
      o.checkIn.from < window.from
    return before
      ? { m, wind: "none" as const, by: null }
      : { m, wind: windOf(o), by: o?.src === "said" ? o.checkIn : null }
  })
  const first = all.findIndex((s) => s.wind !== "none")
  if (first === -1) return null
  const at = all[first]
  if (at.m - window.from > ARRIVE) return null
  const by: Array<CheckIn> = []
  const give = (c: CheckIn | null): void => {
    if (c !== null && !by.includes(c)) by.push(c)
  }
  // Something else said soon after getting home: no wind-down at all.
  if (at.wind === "else") {
    give(at.by)
    return { end: home, by }
  }
  if (at.wind !== "wind") return null
  for (const s of all.slice(first)) {
    give(s.by)
    if (s.wind === "else") return { end: s.m, by }
    // A wind-down said live that runs into a fact (an event, a game) is not
    // its own length: it runs on over the fact (C1769), but is not measured.
    // One said during that fact, or a span said afterwards over it, is the
    // owner's own account of it.
    if (ranInto(s.m, s.by, factAt)) return null
    if (s.wind === "wind") continue
    return null
  }
  return null
}

/** What Clock guesses for `day`: its shift, if any, and the night before it. */
function guessOf(
  day: Day,
  known: Known,
  policy: ClockPolicy
): { readonly shift: Span | null; readonly night: Span } {
  const { sleep, driveMinutes } = policy
  const shift = known.facts.shiftOn(day)
  const wake =
    shift === null
      ? day * DAY + sleep.offWake
      : shift.from - driveMinutes - sleep.readyMinutes
  const asleep = shift === null ? sleep.offMinutes : sleep.workdayMinutes
  return { shift, night: { from: wake - asleep, until: wake } }
}

/**
 * The guessed start of the first night not over by `m`, which may have begun
 * before it; null when none is near.
 */
function bedtimeAfter(
  m: Minute,
  known: Known,
  policy: ClockPolicy
): Minute | null {
  const day = Math.floor(m / DAY)
  for (let d = day; d <= day + 2; d++) {
    const { from, until } = guessOf(d, known, policy).night
    if (until > m) return from
  }
  return null
}

/** The guesses of every learnable number on the days `[from, until)`, measured. */
export function measure(
  known: Known,
  policy: ClockPolicy,
  now: Minute,
  from: Day,
  until: Day
): ReadonlyArray<Measured> {
  const out: Array<Measured> = []
  const span = { from: (from - 1) * DAY, until: (until + 1) * DAY }
  // Only what was said near the days read: the rest can't reach them.
  const happened = {
    ...known.happened,
    checkIns: known.happened.checkIns.filter(
      (c) =>
        c.from < span.until &&
        (c.until ?? c.from + policy.tune.longestNight) > span.from - DAY
    ),
    recorded: known.happened.recorded.filter(
      (r) => r.from < span.until && r.from + r.minutes > span.from - DAY
    ),
  }
  const world: World = { facts: known.facts, happened, policy, now }
  const factAt = liveFacts(world)
  const { driveMinutes } = policy
  for (let day = from; day < until; day++) {
    const { shift, night: guess } = guessOf(day, known, policy)
    const asleep = guess.until - guess.from
    const night = clipped(guess, factAt) ? null : nightOf(guess, world)
    if (night !== null) {
      const said = saidOf(night.by, policy)
      if (shift === null) {
        out.push({
          param: "sleep.offMinutes",
          day,
          bias: night.asleep - asleep,
          ...said,
        })
        out.push({
          param: "sleep.offWake",
          day,
          bias: night.span.until - guess.until,
          ...saidOf(night.wakeBy, policy),
        })
      } else
        out.push({
          param: "sleep.workdayMinutes",
          day,
          bias: night.asleep - asleep,
          ...said,
        })
    }
    if (shift !== null) {
      const home = shift.until + driveMinutes
      const guessed = policy.windDownMinutes
      // The first night after getting home bounds it; a guess running past that bedtime is not measured.
      const bedtime = bedtimeAfter(home, known, policy)
      const down =
        bedtime === null ||
        bedtime < home + guessed ||
        clipped({ from: home, until: home + guessed }, factAt)
          ? null
          : windDownEnd(home, bedtime, world, factAt)
      if (down !== null)
        out.push({
          param: "windDownMinutes",
          day,
          bias: down.end - (home + guessed),
          ...saidOf(down.by, policy),
        })
    }
  }
  return out
}

/** One number's whole weeks from `first` to `last` (Mondays), oldest first. */
export function weeksOf(
  measured: ReadonlyArray<Measured>,
  param: TunedParam,
  first: Day,
  last: Day,
  policy: ClockPolicy
): ReadonlyArray<WeekBias> {
  const out: Array<WeekBias> = []
  for (let start = first; start <= last; start += 7) {
    const of = measured.filter(
      (x) => x.param === param && x.day >= start && x.day < start + 7
    )
    const weight = of.reduce((n, x) => n + x.weight, 0)
    out.push({
      start,
      bias:
        of.length < policy.tune.perWeek || weight === 0
          ? null
          : Math.round(of.reduce((n, x) => n + x.weight * x.bias, 0) / weight),
      live: of.filter((x) => x.said === "live").length,
      recalled: of.filter((x) => x.said === "recalled").length,
    })
  }
  return out
}

/** The whole weeks Clock reads at `now`: the last `WEEKS_READ` before this one, as Mondays. */
export function weeksRead(today: Day): {
  readonly first: Day
  readonly last: Day
} {
  return { first: weekStart(today, -WEEKS_READ), last: weekStart(today, -1) }
}
