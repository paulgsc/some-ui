/**
 * Correcting the day (#3707, CLK4): what a tap on a block asks, what an
 * answer saves and what saving it changes, said before it is saved; the lines
 * Fill in offers for the gaps; a skip of planned practice and its undo. Pure:
 * the records, the time and the policy in, records out. Nothing Clock guessed
 * is saved unless the owner gives it (C1750).
 */
import { assertNever } from "@some-ui/core-utils"

import type { Block } from "@/lib/clock/blocks"
import type { DayView, Saying, Stamp } from "@/lib/clock/day"
import { checkInRecord, modeRecord } from "@/lib/clock/day"
import { shiftRecord } from "@/lib/clock/facts"
import type { Task } from "@/lib/clock/modes"
import { practiceOf } from "@/lib/clock/modes"
import type { World } from "@/lib/clock/observed"
import { checkInEnd } from "@/lib/clock/observed"
import { cellOf } from "@/lib/clock/plan"
import type { Around, Beside } from "@/lib/clock/reckon"
import { around, cutsIn, droppedAt, edgesIn, gaps } from "@/lib/clock/reckon"
import type { ClockRecord } from "@/lib/clock/record"
import { reviewEvidence } from "@/lib/clock/reporting"
import { endOf, lineOf, minus, readingOf, sameRuns } from "@/lib/clock/shown"
import type {
  Cell,
  CheckIn,
  Day,
  DayPlan,
  Facts,
  Kind,
  Minute,
  PlanVersion,
  PracticeId,
  Skip,
  Span,
} from "@/lib/clock/types"
import { covers, DAY, dayOf, STEP } from "@/lib/clock/types"

/**
 * A span said afterwards: what "What happened here?" and Fill in save. An
 * edit of something still going whose end the owner left alone says so
 * (`going`), so it stays going (CLE1).
 */
export type Answer = Saying & {
  readonly until: Minute
  readonly going?: true
}

/** Planned practice in a stretch of a day: which, and the first minute of each planned hour. */
export type Planned = {
  readonly practice: PracticeId
  readonly hours: ReadonlyArray<Minute>
}

/** The planned practice in `span` of `day`'s plan, or null when none is planned there. */
export function plannedIn(
  span: Span,
  day: Day,
  shown: DayPlan | null
): Planned | null {
  if (shown === null) return null
  let practice: PracticeId | null = null
  const hours: Array<Minute> = []
  const from = Math.max(span.from, day * DAY)
  const until = Math.min(span.until, (day + 1) * DAY)
  // The plan's cells, each read once: from the step `from` falls in.
  for (let m = Math.floor(from / STEP) * STEP; m < until; m += STEP) {
    const c = cellOf(shown, Math.max(m, from))
    if (c?.k !== "planned") continue
    practice ??= c.practice
    const hour = Math.floor(m / 60) * 60
    if (c.practice === practice && hours.at(-1) !== hour) hours.push(hour)
  }
  return practice === null ? null : { practice, hours }
}

/** The day whose shift covers `m`: a shift can start the evening before or run past midnight. */
function shiftDayAt(m: Minute, facts: Facts): Day | null {
  const day = dayOf(m)
  for (const d of [day, day - 1, day + 1]) {
    const shift = facts.shiftOn(d)
    if (shift !== null && covers(shift, m)) return d
  }
  return null
}

/** The skips of the practice planned in `span`, each hour once. */
const skipsIn = (span: Span, view: DayView): ReadonlyArray<Skip> => {
  const planned = plannedIn(span, view.day, view.shown)
  return planned === null
    ? []
    : view.world.happened.skips.filter(
        (k) => k.practice === planned.practice && planned.hours.includes(k.hour)
      )
}

/** What a tap on a block asks. */
export type Ask =
  /** Practice an app recorded: its own record, shown and never changed here. */
  | { readonly k: "recorded"; readonly practice: PracticeId }
  /** Planned practice the owner skipped: the skip can be taken back. */
  | { readonly k: "skipped"; readonly skips: ReadonlyArray<Skip> }
  /** Planned practice still ahead: it can be skipped. */
  | { readonly k: "ahead"; readonly planned: Planned }
  /** Anything before now: "What happened here?". */
  | {
      readonly k: "past"
      /** Practice planned and not done here, which can be skipped instead. */
      readonly planned: Planned | null
      /** What the owner said here, whose note an edit keeps. */
      readonly said: CheckIn | null
      /** The day whose shift this is, when the block is a shift: saving Work corrects it. */
      readonly shiftDay: Day | null
    }

/** What tapping `block` of `view` asks, or null when there is nothing to ask (a day ahead, nothing planned). */
export function askOf(block: Block, view: DayView): Ask | null {
  const { world } = view
  if (block.source === "skipped")
    return { k: "skipped", skips: skipsIn(block, view) }
  const o = block.past ? reviewEvidence(world).at(block.from) : null
  if (o?.src === "practice")
    return { k: "recorded", practice: o.recorded.practice }
  const planned =
    block.source === "planned" || block.source === "not-said"
      ? plannedIn(block, view.day, view.shown)
      : null
  if (!block.past) return planned === null ? null : { k: "ahead", planned }
  const shift =
    block.kind === "work" &&
    (block.source === "timesheet" || block.source === "corrected")
  return {
    k: "past",
    planned,
    said: o?.src === "said" ? o.checkIn : null,
    shiftDay: shift ? shiftDayAt(block.from, world.facts) : null,
  }
}

/** What saving an answer does. */
export type Outcome =
  /** The end is not after the start: nothing to save. */
  | { readonly k: "empty" }
  /** Work over a shift: the day's shift as corrected. */
  | { readonly k: "shift"; readonly day: Day; readonly span: Span }
  /** A span said afterwards, widened over slivers, and the guesses it drops. */
  | {
      readonly k: "said"
      readonly save: Span
      readonly beside: Around | null
      /**
       * What was said here that this edits (CLE1): saved in its place, so
       * it is never counted beside it. Null for a span said over a gap.
       */
      readonly replaces: CheckIn | null
      /** An edit of something still going that still reaches now: kept going, with no end. */
      readonly going: boolean
      /** What the save says, as `recordsOf` keeps it: its kind, note and times. */
      readonly saying: Saying
    }

/**
 * Whether a gap review's answer reaches past the gap into something it would
 * say over (CLRG1): a report, a session the app recorded, or a fact such as
 * the day's shift. Saving it would change more than the gap, so it is held.
 * A guess or a plan beside the gap is the owner's to say over.
 */
export function leavesGap(changes: ReadonlyArray<Change>): boolean {
  return changes.some(
    (change) =>
      change.k === "replaces" || change.k === "stays" || change.k === "covers"
  )
}

/** The last step of the grid at or before `now`: the latest end the sheet's To offers. */
export const lastStep = (now: Minute): Minute => Math.floor(now / STEP) * STEP

/**
 * What an edit of `said` opens on (CLE1): all of it, never only the part one
 * block shows (a block ends at midnight, or where a session the app
 * recorded starts), since saving replaces the whole saying with exactly what
 * the editor showed. Something still going runs to the latest step; an open
 * one a later report ended, to where Today draws its end.
 */
export function editSpan(
  said: CheckIn,
  world: World
): Span & { readonly going: boolean } {
  if (said.until !== undefined)
    return { from: said.from, until: said.until, going: false }
  const ends = reviewEvidence(world).cutoff(said) ?? checkInEnd(said, world)
  // Going while nothing has ended it yet, as Now reads it (`m < end`).
  const going = ends > world.now
  const end = Math.min(ends, world.now)
  return {
    from: said.from,
    until: going
      ? Math.max(said.from + STEP, lastStep(world.now))
      : Math.max(said.from + 1, end),
    going,
  }
}

/**
 * Whether `a` and `b` are versions of one entry: the same line of
 * corrections (CLE1), matched by where its first saying was said, never by
 * reference, since a save reads a fresh fold and an editor may have opened on
 * an older version.
 */
export const sameLine = (a: CheckIn, b: CheckIn | null): boolean => {
  if (b === null) return false
  const x = a.line ?? a
  const y = b.line ?? b
  return x.recordedAt === y.recordedAt && x.seq === y.seq
}

/**
 * The version of `editing`'s line the records hold now (CLE1): an editor
 * can stay open on an older one while a newer correction comes in.
 */
const currentOf = (editing: CheckIn, world: World): CheckIn =>
  world.happened.checkIns.find((c) => sameLine(c, editing)) ?? editing

/** `world` without any version of `editing`'s line: what a save of it reads beside. */
const withoutLine = (world: World, editing: CheckIn): World => ({
  ...world,
  happened: {
    ...world.happened,
    checkIns: world.happened.checkIns.filter((c) => !sameLine(c, editing)),
  },
})

/**
 * `world` as it reads once `saying` is saved (CLE1), as the records it
 * writes fold (`editRecord`, which keeps a task dialled by `opened`, the
 * version the editor opened on): as a new version of `current`'s line in place
 * of the old, the task dialled kept or a check-in, still going or ended,
 * carrying where its live start was, so it ends what that start ended; or,
 * with no `current`, as a new span said afterwards, which ends nothing.
 */
function afterSave(
  world: World,
  current: CheckIn | null,
  saying: Saying,
  opened: CheckIn | null = current
): { readonly world: World; readonly saved: CheckIn } {
  const key = `${current === null ? "" : lineOf(current)}|${opened === null ? "" : `${String(opened.recordedAt)}:${String(opened.seq)}`}|${JSON.stringify(saying)}`
  const cached = afterCache.get(world)?.get(key)
  if (cached !== undefined) return cached
  // Kept as `recordsOf` keeps it: by the version the editor opened on.
  const task = taskKept(saying, opened)
  const practice = task === null ? null : practiceOf(task)
  const note = saying.note.trim()
  const said: CheckIn = {
    from: saying.since,
    ...(saying.until === undefined ? {} : { until: saying.until }),
    ...(task === null
      ? {
          kind: saying.kind,
          ...(saying.kind === "practice" ? { practice: saying.practice } : {}),
          ...(note === "" ? {} : { note }),
          via: saying.via,
        }
      : {
          kind: world.policy.modes.kindOf(task),
          ...(practice === null ? {} : { practice }),
          via: "dial" as const,
          mode: task,
        }),
    // Where its live start was: this version's, if still going, else the
    // one its line already carries, as the fold reads it.
    ...(current === null
      ? {}
      : current.until === undefined
        ? { startedLive: { from: current.from, seq: current.seq } }
        : current.startedLive === undefined
          ? {}
          : { startedLive: current.startedLive }),
    ...(current === null
      ? {}
      : {
          line: current.line ?? {
            recordedAt: current.recordedAt,
            seq: current.seq,
          },
        }),
    recordedAt: world.now,
    seq: Number.MAX_SAFE_INTEGER,
  }
  const without = current === null ? world : withoutLine(world, current)
  const out = {
    saved: said,
    world: {
      ...without,
      happened: {
        ...without.happened,
        checkIns: [...without.happened.checkIns, said],
      },
    },
  }
  const byKey: Map<string, { readonly world: World; readonly saved: CheckIn }> =
    afterCache.get(world) ?? new Map()
  afterCache.set(world, byKey.set(key, out))
  return out
}

/** Each world's saves, read once: the preview and the kept end read the same ones. */
const afterCache = new WeakMap<
  World,
  Map<string, { readonly world: World; readonly saved: CheckIn }>
>()

/**
 * Where saving `saved` over `current` can change what Today shows (#3946),
 * in order. Around the edit: from a day before the earlier start, which an
 * open report can reach back no further than, to a day past the later end,
 * which a report it regrows or stops runs on no further than. Then the
 * whole run of each open report from that start on, for as long as a usual
 * length reads those days (`usualOf`, `policy.usual.days`), whose cut or end
 * moves: a run changed there, or the kind of a day there, moves where Today
 * cuts a task dialled. A span said anew ends nothing, but can make a day a
 * late night, so it is read the same way.
 */
function spansOf(
  current: CheckIn | null,
  saved: CheckIn,
  world: World,
  compared: ReadonlyArray<World>
): ReadonlyArray<Span> {
  const from =
    current === null ? saved.from : Math.min(current.from, saved.from)
  const end =
    current === null
      ? (saved.until ?? world.now)
      : (current.until ?? checkInEnd(current, world))
  const near = {
    from: from - DAY,
    until: Math.max(end, saved.until ?? world.now) + DAY,
  }
  const reach = near.until + world.policy.usual.days * DAY
  // Outside `near`, only an open report's run can move, and only where
  // Today cuts it or it ends: a task dialled's expectation reads the task's
  // runs, and the kind of each day they fell on, over `policy.usual.days`,
  // and the edit can change either. Each open report is checked, whatever
  // moves its cut, and read whole, in every world compared, where its cut
  // or own end differs.
  const cutoffs = compared.map((w) => reviewEvidence(w).cutoff)
  const later = world.happened.checkIns
    .filter(
      (c) =>
        c.until === undefined &&
        c.from >= near.from &&
        c.from < Math.min(reach, world.now)
    )
    .flatMap((c) => {
      const ends = compared.map((w) => checkInEnd(c, w))
      const moves =
        new Set(cutoffs.map((cut) => cut(c))).size > 1 || new Set(ends).size > 1
      return moves ? [{ from: c.from, until: Math.max(...ends) }] : []
    })
  return [near, ...later]
}

/**
 * Whether an edit of `editing` that left its end alone keeps it going: it
 * was going, and from the answer's start it would still run through now,
 * by the same rule that ends anything going (a later start, a session the
 * app recorded, its cap), read without the saying it replaces.
 */
function staysGoing(
  answer: Answer,
  editing: CheckIn | null,
  world: World
): boolean {
  if (editing === null || editing.until !== undefined) return false
  if (answer.going !== true) return false
  const { until: _end, going: _going, since, ...saying } = answer
  const candidate: CheckIn = {
    ...saying,
    from: since,
    recordedAt: world.now,
    seq: Number.MAX_SAFE_INTEGER,
  }
  const without = withoutLine(world, editing)
  return checkInEnd(candidate, without) > world.now
}

/**
 * What saving `answer` does. Work saved over a shift (`shiftDay`) corrects
 * that day's shift; anything else is said over the span, up to now, beside
 * the guesses of the day's kept plan (`around`), if one was kept. An answer
 * that edits something said (`editing`) replaces it (CLE1), and one still
 * going whose end was left alone stays going (`staysGoing`).
 */
export function outcomeOf(
  answer: Answer,
  kept: PlanVersion | null,
  world: World,
  shiftDay: Day | null,
  editing: CheckIn | null = null
): Outcome {
  const going = staysGoing(answer, editing, world)
  // Still going, it runs to now, whatever step To shows (#3936).
  const until = going ? world.now : answer.until
  if (until <= answer.since) return { k: "empty" }
  if (shiftDay !== null && answer.kind === "work")
    return {
      k: "shift",
      day: shiftDay,
      span: { from: answer.since, until },
    }
  const span = {
    from: answer.since,
    until: Math.min(until, world.now),
  }
  if (span.until <= span.from) return { k: "empty" }
  const beside = kept === null ? null : around(span, answer.kind, kept, world)
  const save = beside?.save ?? span
  return {
    k: "said",
    save,
    beside,
    replaces: editing,
    going,
    saying: sayingOf(answer, save, going),
  }
}

/** What saving `answer` over `save` says: its kind and note, from the save's start, with its end unless still going. */
function sayingOf(answer: Answer, save: Span, going: boolean): Saying {
  const { until: _said, going: _going, ...saying } = answer
  return {
    ...saying,
    since: save.from,
    ...(going ? {} : { until: save.until }),
  }
}

/**
 * What ends a report where Today shows it once saved (C2262, C2344): its own
 * end; Today's cut at its expected end, its own run longer than before or
 * not; or no cut where Today cut it before, at `from`.
 */
export type Shows =
  | { readonly k: "end" }
  | { readonly k: "cut"; readonly runsOn: boolean }
  | { readonly k: "uncut"; readonly from: Minute }

/** One thing a save changes, as the preview says it. */
export type Change =
  | { readonly k: "empty" }
  | { readonly k: "shift"; readonly span: Span }
  /** A session an app recorded inside the span: it stays as recorded. */
  | {
      readonly k: "stays"
      readonly practice: PracticeId
      readonly from: Minute
    }
  /** Something said before over part of the span, which this replaces there. */
  | { readonly k: "replaces"; readonly was: CheckIn; readonly overlap: Span }
  /**
   * A report Today shows again where it didn't before the save (#3946): the
   * span said over it moved off it, or the edit no longer ends it there.
   */
  | { readonly k: "shows-again"; readonly was: CheckIn; readonly run: Span }
  /**
   * A report whose shown run ends somewhere else once an edit is saved
   * (C2320, #3946): one it ran up to or one said over its tail. One boundary
   * moves; nothing is added between them.
   */
  | {
      readonly k: "boundary"
      readonly was: CheckIn
      /** Where Today shows it ending once saved. */
      readonly at: Minute
      /** It ends where this edit now starts. */
      readonly meets: boolean
      /** What ends it there on Today, as the line says it. */
      readonly shows: Shows
    }
  | { readonly k: "covers"; readonly fact: Extract<Cell, { k: "fact" }> }
  | { readonly k: "drops"; readonly guess: Beside }
  | { readonly k: "takes-in"; readonly guess: Beside }

/**
 * The minutes of `span` to read what it says over: every step from its
 * start, its last minute, and where each saying or session inside it starts
 * or ends (`edgesIn`), so a run off the grid (a report at 10:47, or back at
 * 10:17 after a session) is never stepped over. In order.
 */
function minutesIn(span: Span, world: World): ReadonlyArray<Minute> {
  const out = new Set<Minute>([
    span.from,
    span.until - 1,
    ...edgesIn(span, world),
  ])
  for (let m = span.from; m < span.until; m += STEP) out.add(m)
  return [...out].sort((a, b) => a - b)
}

/**
 * The edit that keeps the report before at its old end, when an edit moves
 * a linked start later (C2322): the owner's explicit choice to leave the
 * minutes between unsaid, so that report gets the end it had, in its place
 * (CLE1). Decided by Today's readings (#3946): offered only where Today
 * showed it to that end before and, after both saves, shows it over exactly
 * the minutes it did, nothing else moves with the second save, and nothing
 * is said from there to the edit's new start.
 */
export function keptEndOf(
  change: Change,
  given: CheckIn | null,
  world: World,
  outcome: Outcome
): Answer | null {
  if (change.k !== "boundary" || given === null || outcome.k !== "said")
    return null
  const editing = currentOf(given, world)
  const { save } = outcome
  if (save.from <= editing.from) return null
  const { was } = change
  const base = {
    since: was.from,
    until: editing.from,
    note: was.note ?? "",
    // A task dialled is kept as the task again (CLE1); `via` names a sheet.
    via: was.via === "dial" ? ("tap" as const) : was.via,
  }
  const answer: Answer =
    was.kind === "practice"
      ? { ...base, kind: "practice", practice: was.practice ?? "topik" }
      : { ...base, kind: was.kind }
  const edit = afterSave(
    world,
    editing,
    outcome.saying,
    outcome.replaces ?? editing
  )
  const once = edit.world
  const keep = afterSave(
    once,
    was,
    sayingOf(answer, { from: was.from, until: editing.from }, false)
  )
  const both = keep.world
  // Every reading either save can change (#3955): the edit's reach, and the
  // second save's own, which runs over all of the report it keeps, however
  // far back it starts.
  const worlds = [world, once, both]
  const span = [
    ...spansOf(editing, edit.saved, world, worlds),
    ...spansOf(was, keep.saved, once, worlds),
  ]
  const key = lineOf(was)
  const before = readingOf(span, world).get(key)?.runs ?? []
  if (endOf(before) !== editing.from) return null
  const saved = readingOf(span, once)
  const kept = readingOf(span, both)
  const keptRuns = kept.get(key)?.runs ?? []
  if (!sameRuns(keptRuns, before)) return null
  // Every minute the second save changes (#3946): beyond giving the report
  // back the minutes it showed before, it only takes it off minutes between
  // its old end and the edit's new start, and moves nothing else.
  const between = { from: editing.from, until: save.from }
  const afterEdit = saved.get(key)?.runs ?? []
  if (
    minus(afterEdit, keptRuns, Number.POSITIVE_INFINITY).some(
      (r) => r.from < between.from || r.until > between.until
    )
  )
    return null
  for (const k of new Set([...saved.keys(), ...kept.keys()]))
    if (
      k !== key &&
      !sameRuns(saved.get(k)?.runs ?? [], kept.get(k)?.runs ?? [])
    )
      return null
  const evidence = reviewEvidence(both)
  for (const m of cutsIn(between, both, evidence.cutoff, false)) {
    const o = evidence.at(m)
    if (o?.src === "said" || o?.src === "practice") return null
  }
  return answer
}

/**
 * What a save changes in how Today shows the reports beside it (RDB1,
 * #3946): Today read over the edit's window before the save and after it,
 * compared report by report, the edited one aside. Gone: each run it showed
 * is replaced. Shown to another end, by an edit: one boundary. Any other
 * minutes lost are replaced, and any gained show again.
 */
function movedBy(
  outcome: Extract<Outcome, { k: "said" }>,
  world: World,
  current: CheckIn | null
): ReadonlyArray<Change> {
  const { save } = outcome
  const { world: after, saved } = afterSave(
    world,
    current,
    outcome.saying,
    outcome.replaces ?? current
  )
  const span = spansOf(current, saved, world, [world, after])
  const was = readingOf(span, world)
  const now = readingOf(span, after)
  const edited = lineOf(saved)
  const cutoff = reviewEvidence(after).cutoff
  const cutBefore = reviewEvidence(world).cutoff
  const out: Array<Change> = []
  // A span said anew says over what it covers outright: those minutes are
  // replaced. Anything else that moves (a cut, through the kind of a day it
  // makes) is read as an edit's is.
  const said: ReadonlyArray<Span> = current === null ? [save] : []
  for (const key of new Set([...was.keys(), ...now.keys()])) {
    if (key === edited) continue
    const b = was.get(key)
    const a = now.get(key)
    const shownBefore = b?.runs ?? []
    const shown = a?.runs ?? []
    if (sameRuns(shownBefore, shown)) continue
    const report = b?.report ?? a?.report
    if (report === undefined) continue
    const before = minus(shownBefore, said, Number.POSITIVE_INFINITY)
    const over = minus(shownBefore, before, Number.POSITIVE_INFINITY)
    const oldEnd = endOf(before)
    const newEnd = endOf(shown)
    const moved =
      !sameRuns(before, shown) &&
      shown.length > 0 &&
      oldEnd !== null &&
      newEnd !== null &&
      oldEnd !== newEnd
    // Past the nearer end, the boundary says the rest.
    const limit = moved ? Math.min(oldEnd, newEnd) : Number.POSITIVE_INFINITY
    // What a span said anew covers is replaced, all of it: that is what
    // holds a gap review that reaches past its gap (CLRG1, C2343).
    for (const overlap of over)
      out.push({ k: "replaces", was: report, overlap })
    if (sameRuns(before, shown)) continue
    if (shown.length === 0) {
      for (const overlap of before)
        out.push({ k: "replaces", was: report, overlap })
      continue
    }
    if (moved) {
      const now = a?.report ?? report
      const end = cutoff(now)
      const shows: Shows =
        end === newEnd
          ? {
              k: "cut",
              // Its own run, as Today would show it uncut, runs longer.
              runsOn:
                (endOf(readingOf(span, after, false).get(key)?.runs ?? []) ??
                  0) >
                (endOf(readingOf(span, world, false).get(key)?.runs ?? []) ??
                  0),
            }
          : cutBefore(report) === oldEnd && newEnd > oldEnd
            ? { k: "uncut", from: oldEnd }
            : { k: "end" }
      out.push({
        k: "boundary",
        was: report,
        at: newEnd,
        meets: newEnd === save.from,
        shows,
      })
    }
    for (const overlap of minus(before, shown, limit))
      out.push({ k: "replaces", was: report, overlap })
    for (const run of minus(shown, before, limit))
      out.push({ k: "shows-again", was: report, run })
  }
  return out
}

/** What saving `outcome` changes, in order: each boundary, then what it replaces, shows again or leaves, by time, then the guesses; `editing` is the check-in being edited, not replaced. */
export function changesOf(
  outcome: Outcome,
  world: World,
  editing: CheckIn | null
): ReadonlyArray<Change> {
  if (outcome.k === "empty") return [{ k: "empty" }]
  if (outcome.k === "shift") return [{ k: "shift", span: outcome.span }]
  const current = editing === null ? null : currentOf(editing, world)
  const moved = movedBy(outcome, world, current)
  const timed: Array<{ readonly at: Minute; readonly change: Change }> = []
  for (const change of moved)
    if (change.k === "replaces") timed.push({ at: change.overlap.from, change })
    else if (change.k === "shows-again")
      timed.push({ at: change.run.from, change })
  // What the span says over that is no report: sessions the app recorded,
  // which stay, and facts, which it covers. Each once.
  const seen = new Set<unknown>()
  const evidence = reviewEvidence(world).at
  for (const m of minutesIn(outcome.save, world)) {
    const o = evidence(m)
    if (o === null) break
    if (o.src === "practice" && !seen.has(o.recorded)) {
      seen.add(o.recorded)
      timed.push({
        at: m,
        change: {
          k: "stays",
          practice: o.recorded.practice,
          from: o.recorded.from,
        },
      })
    } else if (o.src === "fact" && !seen.has(o.cell.label)) {
      seen.add(o.cell.label)
      timed.push({ at: m, change: { k: "covers", fact: o.cell } })
    }
  }
  timed.sort((x, y) => x.at - y.at)
  return [
    ...moved.filter((c) => c.k === "boundary"),
    ...timed.map((t) => t.change),
    ...(outcome.beside?.takenIn ?? []).map((guess): Change => ({
      k: "takes-in",
      guess,
    })),
    ...(outcome.beside?.drop ?? []).map((guess): Change => ({
      k: "drops",
      guess,
    })),
  ]
}

/**
 * The task dialled that saving `saying` over `replaces` keeps (CLE1): its
 * own, when the answer keeps its kind and practice and gives no note (a task
 * dialled holds none); null when the save is a check-in.
 */
function taskKept(saying: Saying, replaces: CheckIn | null): Task | null {
  const task = replaces?.mode
  if (task === undefined) return null
  // A task dialled was read as its kind (`fold`), so `replaces.kind` is it.
  const same =
    saying.note.trim() === "" &&
    replaces?.kind === saying.kind &&
    (saying.kind === "practice"
      ? practiceOf(task) === saying.practice
      : practiceOf(task) === null)
  return same ? task : null
}

/** The id of the `i`th record one save makes: the stamp's own, then numbered. */
const idOf = (stamp: Stamp, i: number): string =>
  i === 0 ? stamp.id : `${stamp.id}.${String(i)}`

/**
 * The record of `saying`, in place of `replaces` when it edits a saying
 * (CLE1): a task dialled stays the same task when the answer keeps its kind
 * and practice, so Now still names it; anything else is a check-in.
 */
export function editRecord(
  saying: Saying,
  replaces: CheckIn | null,
  records: ReadonlyArray<ClockRecord>,
  stamp: Stamp
): ClockRecord {
  if (replaces === null) return checkInRecord(saying, records, stamp)
  const at = { recordedAt: replaces.recordedAt, seq: replaces.seq }
  const task = taskKept(saying, replaces)
  return task !== null
    ? modeRecord(
        task,
        {
          from: saying.since,
          ...(saying.until === undefined ? {} : { until: saying.until }),
        },
        records,
        stamp,
        at
      )
    : checkInRecord(saying, records, stamp, at)
}

/** The records saving `answer` keeps: none, the corrected shift, or the span said and the guesses it drops. */
export function recordsOf(
  outcome: Outcome,
  answer: Answer,
  records: ReadonlyArray<ClockRecord>,
  stamp: Stamp
): ReadonlyArray<ClockRecord> {
  switch (outcome.k) {
    case "empty": {
      return []
    }
    case "shift": {
      return [
        shiftRecord(outcome.day, { k: "shift", span: outcome.span }, stamp),
      ]
    }
    case "said": {
      const { save, replaces, going } = outcome
      const said = editRecord(
        sayingOf(answer, save, going),
        replaces,
        records,
        stamp
      )
      const drops = (outcome.beside?.drop ?? []).map((d, i): ClockRecord => ({
        id: idOf(stamp, i + 1),
        kind: "dropped",
        day: dayOf(d.from),
        recordedAt: stamp.at,
        body: { from: d.from, until: d.until, predictor: d.predictor },
      }))
      return [said, ...drops]
    }
    default: {
      return assertNever(outcome)
    }
  }
}

/** Skipping each planned hour of `planned`, with why in the owner's words or a chosen reason. */
export function skipRecords(
  planned: Planned,
  why: string,
  stamp: Stamp
): ReadonlyArray<ClockRecord> {
  return planned.hours.map((hour, i) => ({
    id: idOf(stamp, i),
    kind: "skip",
    day: dayOf(hour),
    recordedAt: stamp.at,
    body: { hour, practice: planned.practice, why: why.trim() },
  }))
}

/** Taking back each of `skips` (C1756): a newer skip record of the same hour, `undone`. */
export function undoRecords(
  skips: ReadonlyArray<Skip>,
  stamp: Stamp
): ReadonlyArray<ClockRecord> {
  return skips.map((skip, i) => ({
    id: idOf(stamp, i),
    kind: "skip",
    day: dayOf(skip.hour),
    recordedAt: stamp.at,
    body: { ...skip, undone: true },
  }))
}

/** One line Fill in offers: a stretch of a gap with one guess, unticked. */
export type FillLine = Span & {
  /** What Clock planned or guessed here, or null for nothing. */
  readonly guess: Exclude<Cell, { k: "fact" }>
  /** What the line offers first: skipping the planned practice, or the guess's kind. */
  readonly first:
    | { readonly k: "skip"; readonly planned: Planned }
    | { readonly k: "kind"; readonly kind: Kind }
}

const keyOf = (c: Cell): string =>
  c === null ? "" : c.k === "planned" ? `planned ${c.practice}` : c.label

/** Fill in's lines for `view`'s day: each gap, split where the plan's guess changes. */
export function fillLines(view: DayView): ReadonlyArray<FillLine> {
  const lines: Array<FillLine> = []
  // No fact (a gap has none), and no guess a correction dropped.
  const cell = (m: Minute): Exclude<Cell, { k: "fact" }> => {
    const c = view.shown === null ? null : cellOf(view.shown, m)
    return c?.k === "fact" || (c?.k === "guess" && droppedAt(view.world, m))
      ? null
      : c
  }
  const line = (from: Minute, until: Minute): FillLine => {
    const guess = cell(from)
    const planned =
      guess?.k === "planned"
        ? plannedIn({ from, until }, view.day, view.shown)
        : null
    return {
      from,
      until,
      guess,
      first:
        planned !== null
          ? { k: "skip", planned }
          : { k: "kind", kind: guess?.k === "guess" ? guess.kind : "other" },
    }
  }
  for (const gap of gaps(view.day, view.world)) {
    let from = gap.from
    // A gap can start off the grid (7:04): the guess changes on it (7:05).
    for (
      let m = (Math.floor(gap.from / STEP) + 1) * STEP;
      m < gap.until;
      m += STEP
    )
      if (keyOf(cell(m)) !== keyOf(cell(from))) {
        lines.push(line(from, m))
        from = m
      }
    lines.push(line(from, gap.until))
  }
  return lines
}
