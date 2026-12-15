/**
 * Now, prediction-first (#3938, CLOCK-RD1): Clock proposes what is going on
 * as a path down the modes tree, the owner fixes the first wrong piece and
 * says when it started. Pure: the face, the world and the place sensed come
 * in; the proposal, its layers and whether a start may be saved go out.
 *
 * - **The layers are the tree's.** A proposal is a `Task`, and its layers
 *   are the path's prefixes (`home`, `home/wake`, `home/wake/in-bed`), so
 *   `car` has one and a routine step three. A layer changed offers only the
 *   ring under the layers kept before it (`choicesAt`), and every layer
 *   after it is guessed again (`changeLayer`), never kept stale.
 * - **Each layer says where it came from**: sensed (the place, C2133,
 *   C2240), Clock's guess, or changed by the owner. A guess is never said.
 * - **A report holds still; the guess moves on.** What was last said stays
 *   what it was, its end unknown, once its expected length has passed or a
 *   fact of another kind began over it (#3900); Clock then proposes what it
 *   thinks now (`proposalOf`), and nothing is ended or started for the owner.
 * - **One check per intent** (`checkStart`): a start said now (a guess
 *   confirmed, or a switch) begins after the report under way and ends it
 *   there, in Today's terms (`reviewEvidence`); an edit replaces the entry it
 *   edits (CLE1), matched by its line as the correction sheet matches one
 *   (`sameLine`), and names the report before it when they meet; neither
 *   writes over another entry, said or recorded.
 */
import { taskOfCell } from "@/lib/clock/blocks"
import { sameLine } from "@/lib/clock/correct"
import type { DayView } from "@/lib/clock/day"
import { earliest } from "@/lib/clock/dial"
import type { Kept } from "@/lib/clock/dial-kept"
import type { Leaving } from "@/lib/clock/keeping"
import type { Mode, ModeTree, Task } from "@/lib/clock/modes"
import {
  around,
  parentOf,
  placeOf,
  practiceOf,
  taskOfPractice,
} from "@/lib/clock/modes"
import type { NowFace } from "@/lib/clock/now-face"
import { nowFace } from "@/lib/clock/now-face"
import type { Observed, World } from "@/lib/clock/observed"
import {
  capEnd,
  checkInEnd,
  liveFacts,
  liveNow,
  observed,
  spanEnd,
  vouchedUntil,
} from "@/lib/clock/observed"
import {
  expectedEndOf,
  expectedMinutes,
  reviewBoundary,
} from "@/lib/clock/reporting"
import type { SensedPlace } from "@/lib/clock/sensors"
import { elsewhere } from "@/lib/clock/sensors"
import type { CheckIn, Minute, PracticeId } from "@/lib/clock/types"

/** Where a layer of a proposal came from. */
export type LayerSource = "sensed" | "guessed" | "changed"

/** What a layer is in the path: where, a kind of thing, a routine, a step of one, or the activity itself. */
export type Role = "place" | "kind" | "routine" | "step" | "activity"

export type Layer = {
  readonly mode: Mode
  readonly role: Role
  readonly source: LayerSource
}

/** What a proposal came from, for "Why this guess?". */
type Basis =
  /** Today's kept plan has it for now (C2206): one of Clock's guesses, or a planned practice. */
  | {
      readonly k: "plan"
      readonly source: "guess" | "planned"
      readonly from: Minute
    }
  /** A fact under way now, such as a shift, that began after what was said (#3900). */
  | { readonly k: "fact"; readonly label: string; readonly since: Minute }
  /** The routine under way's next step (C2186). */
  | { readonly k: "routine"; readonly routine: Mode }
  /** What usually comes after what was last said: the next on its ring. */
  | { readonly k: "after"; readonly task: Task }
  /** Only the place sensed now. */
  | { readonly k: "place"; readonly place: SensedPlace }
  /** Nothing to go on: the tree's first. */
  | { readonly k: "none" }

/** Why a proposal is what it is: Clock's own guess, or one the owner changed. */
export type Why =
  | Basis
  /** The owner changed a layer of Clock's guess `was`, which came from `why`. */
  | { readonly k: "changed"; readonly was: Task; readonly why: Basis }

export type Proposal = {
  readonly task: Task
  /** One per layer, place first. */
  readonly sources: ReadonlyArray<LayerSource>
  readonly basis: Why
}

/**
 * The layers a task is drawn as: its path's prefixes, place first. A task
 * that is a place of its own (the car) is drawn as the place and then as
 * what is done there, so being in the car (sensed) and driving (said) stay
 * two things (#3937, rule 1).
 */
export function layersOf(task: Task): ReadonlyArray<Mode> {
  const out: Array<Mode> = []
  for (let m: Mode | null = task; m !== null; m = parentOf(m)) out.unshift(m)
  return out.length === 1 ? [task, task] : out
}

function roleOf(mode: Mode, i: number, modes: ModeTree): Role {
  if (i === 0) return "place"
  if (parentOf(mode) === null) return "activity"
  if (modes.isTask(mode))
    return modes.routineOf(mode) === null ? "activity" : "step"
  return modes.isRoutine(mode) ? "routine" : "kind"
}

/** A proposal's layers, each with its role and source. */
export const layersOfProposal = (
  p: Proposal,
  modes: ModeTree
): ReadonlyArray<Layer> =>
  layersOf(p.task).map((mode, i) => ({
    mode,
    role: roleOf(mode, i, modes),
    source: p.sources[i] ?? "guessed",
  }))

/** A task's layers as something said: every one the owner's. */
export const saidLayers = (task: Task, modes: ModeTree): ReadonlyArray<Layer> =>
  layersOf(task).map((mode, i) => ({
    mode,
    role: roleOf(mode, i, modes),
    source: "changed",
  }))

/** The first task down the tree from `mode`, each ring's first: its usual start. */
export function firstTaskUnder(mode: Mode, modes: ModeTree): Task {
  let m = mode
  while (!modes.isTask(m)) {
    const first = modes.ringOf(m).at(0)
    if (first === undefined) throw new Error(`no task under ${m}`)
    m = first
  }
  return m
}

/**
 * What layer `i` of `task` may be changed to: the ring under the layers kept
 * before it; under a place that is itself the task, that task alone.
 */
export function choicesAt(
  task: Task,
  i: number,
  modes: ModeTree
): ReadonlyArray<Mode> {
  if (i === 0) return modes.ringOf(null)
  const above = layersOf(task).at(i - 1)
  if (above === undefined) return []
  const ring = modes.ringOf(above)
  return ring.length === 0 ? [above] : ring
}

/** `p` with layer `i` changed to `mode`: the layers before it kept, those after guessed again. */
export function changeLayer(
  p: Proposal,
  i: number,
  mode: Mode,
  modes: ModeTree
): Proposal {
  if (!choicesAt(p.task, i, modes).includes(mode)) return p
  if (layersOf(p.task)[i] === mode) return p
  const task = firstTaskUnder(mode, modes)
  const n = layersOf(task).length
  return {
    task,
    sources: Array.from({ length: n }, (_, j) =>
      j < i ? (p.sources[j] ?? "guessed") : j === i ? "changed" : "guessed"
    ),
    // What Clock first guessed, and why, however many layers were changed.
    basis:
      p.basis.k === "changed"
        ? p.basis
        : { k: "changed", was: p.task, why: p.basis },
  }
}

/**
 * `p` as the place sensed now says it: a place kept as sensed is no longer
 * so once nothing senses it there (the car link dropped), and reads as
 * Clock's guess.
 */
export function senseNow(p: Proposal, placeNow: SensedPlace | null): Proposal {
  if (p.sources[0] !== "sensed" || placeOf(p.task) === placeNow) return p
  return { ...p, sources: ["guessed", ...p.sources.slice(1)] }
}

const sourcesOf = (
  task: Task,
  placeNow: SensedPlace | null
): ReadonlyArray<LayerSource> =>
  layersOf(task).map((_, i) =>
    i === 0 && placeNow !== null && placeOf(task) === placeNow
      ? "sensed"
      : "guessed"
  )

/** What was last said, still the last thing said now: Now's "Last reported". */
export type Reported = {
  readonly checkIn: CheckIn
  /** Its task, when it has one (dialled, or a practice). */
  readonly task: Task | null
  readonly from: Minute
  /** Where it is expected to end (`expectedEndOf`), or null with nothing to expect. */
  readonly expectedEnd: Minute | null
  /**
   * Where Today stops taking it as said when something starts well after it
   * (`reviewBoundary`): the later of its expected end and the end of a fact
   * vouching for it, such as a shift; null with neither.
   */
  readonly boundary: Minute | null
  /**
   * The guess has moved on from it: its expected length has passed, a
   * fact of another kind began over it (#3900), or it is past what Clock
   * reads a report as holding (`checkInCap`). Its end is still unknown.
   */
  readonly stale: boolean
  /** Whether Clock still reads it as under way now; past its cap it is not, though nothing ended it. */
  readonly live: boolean
}

/** The report under way now, or null: nothing said runs now. */
export function reportedOf(
  world: World,
  face: NowFace,
  factAt: (m: Minute) => Observed = liveFacts(world)
): Reported | null {
  const o = liveNow(world)
  if (o.src === "said") {
    const expectedEnd = expectedEndOf(o.checkIn, world, factAt)
    return {
      checkIn: o.checkIn,
      task: face.live?.task ?? null,
      from: o.checkIn.from,
      expectedEnd,
      boundary: reviewBoundary(o.checkIn, world, factAt),
      stale:
        face.doubt !== null ||
        (expectedEnd !== null && expectedEnd <= world.now),
      live: true,
    }
  }
  // Nothing said holds now, yet the last thing said may still be the last:
  // open, since yesterday, with nothing said or recorded after it. It stays
  // as said, its end unknown, rather than vanish at its cap. Something
  // under way now (an app's own session, a fact) is what Now shows instead.
  if (face.live !== null) return null
  const last = lastOpen(world)
  if (last === null) return null
  return {
    checkIn: last,
    task:
      last.mode ??
      (last.practice === undefined ? null : taskOfPractice(last.practice)),
    from: last.from,
    expectedEnd: expectedEndOf(last, world, factAt),
    boundary: reviewBoundary(last, world, factAt),
    stale: true,
    live: false,
  }
}

/**
 * The last thing said that nothing ended: open, said since yesterday, no
 * fact vouching for its end (a shift ends work said in it), and running
 * all the way to its cap, so no later saying or recorded session cut it.
 * Clock no longer reads it as under way, yet its end is still unknown.
 */
function lastOpen(world: World): CheckIn | null {
  const { now } = world
  const lapsed = world.happened.checkIns.filter(
    (c) =>
      c.until === undefined &&
      c.from >= earliest(now) &&
      vouchedUntil(c, world) === null &&
      capEnd(c, world) <= now &&
      checkInEnd(c, world) === capEnd(c, world) &&
      // A session the app recorded since, even past the cap, came after it.
      !world.happened.recorded.some((r) => r.from >= c.from && r.from <= now)
  )
  const last =
    [...lapsed].sort((a, b) => a.from - b.from || a.seq - b.seq).at(-1) ?? null
  // Anything said after it, a span said afterwards or work a shift vouched
  // for included, means it is not the last thing said.
  if (
    last === null ||
    world.happened.checkIns.some((c) => c.from > last.from && c.from <= now)
  )
    return null
  return last
}

/**
 * The first task down the tree from `mode` that is not a practice done
 * today, each ring in its order; null when every one under it is (CNG1).
 */
function firstUndoneUnder(
  mode: Mode,
  done: ReadonlySet<PracticeId>,
  modes: ModeTree
): Task | null {
  if (modes.isTask(mode)) {
    const practice = practiceOf(mode)
    return practice !== null && done.has(practice) ? null : mode
  }
  for (const child of modes.ringOf(mode)) {
    const task = firstUndoneUnder(child, done, modes)
    if (task !== null) return task
  }
  return null
}

/**
 * What usually follows `task`: the next on its ring, at its first task not
 * a practice done today, which is never put forward again (CNG1). A ring
 * whose every other node is passed over gives way to the ring above it, so
 * what follows is never a practice done today, and never `task` itself.
 */
function afterOf(
  task: Task,
  done: ReadonlySet<PracticeId>,
  modes: ModeTree
): Task {
  for (let node: Mode | null = task; node !== null; node = parentOf(node)) {
    const up = parentOf(node)
    // A ring under a mode hidden since (#3965) is off the dial: the search
    // goes on above it.
    if (up !== null && !modes.onDial(up)) continue
    const ring = modes.ringOf(up)
    // What follows a node on its ring: the rest, clockwise from it; every
    // one on it, the first included, for a node hidden since (#3965).
    const at = node
    const after = ring.includes(at)
      ? ring.slice(1).map((_, i) => around(ring, at, i + 1))
      : ring
    for (const m of after) {
      const next = firstUndoneUnder(m, done, modes)
      if (next !== null) return next
    }
  }
  // Every other place is all practice done today: nothing the tree holds.
  return firstTaskUnder(task, modes)
}

/** The fact under way now as a task, when it is one: what a doubted report gave way to. */
function factTask(world: World, factAt: (m: Minute) => Observed): Task | null {
  const o = factAt(world.now)
  return o.src === "fact" ? taskOfCell(o.cell) : null
}

/**
 * What Clock proposes for now: the fact a report ran into, today's plan's
 * guess, the routine's next step, the plan's block under way, what usually
 * follows the last report, or the place sensed; a guess at another place
 * than the one sensed gives way to the place (C2133).
 */
export function proposalOf(
  face: NowFace,
  world: World,
  reported: Reported | null,
  placeNow: SensedPlace | null,
  factAt: (m: Minute) => Observed = liveFacts(world)
): Proposal {
  const fact = face.doubt === null ? null : factTask(world, factAt)
  const next = face.next
  const guessed: { task: Task; basis: Basis } | null =
    face.doubt !== null && fact !== null
      ? {
          task: fact,
          basis: { k: "fact", label: face.doubt.fact, since: face.doubt.since },
        }
      : face.guess === null
        ? next !== null && next.task !== null && next.source === "routine"
          ? {
              task: next.task,
              basis: {
                k: "routine",
                routine: world.policy.modes.routineOf(next.task) ?? next.task,
              },
            }
          : next?.task != null &&
              next.at <= world.now &&
              (next.source === "guess" || next.source === "planned")
            ? {
                task: next.task,
                basis: { k: "plan", source: next.source, from: next.at },
              }
            : reported?.task != null
              ? {
                  task: afterOf(reported.task, face.done, world.policy.modes),
                  basis: { k: "after", task: reported.task },
                }
              : null
        : {
            task: face.guess.task,
            basis: {
              k: "plan",
              source: face.guess.source,
              from: face.guess.from,
            },
          }
  const settled =
    guessed !== null && !elsewhere(guessed.task, placeNow)
      ? guessed
      : placeNow !== null
        ? {
            task: firstTaskUnder(placeNow, world.policy.modes),
            basis: { k: "place", place: placeNow } as const,
          }
        : {
            task: firstTaskUnder("home", world.policy.modes),
            basis: { k: "none" } as const,
          }
  return {
    task: settled.task,
    sources: sourcesOf(settled.task, placeNow),
    basis: settled.basis,
  }
}

/** How long `task` is expected to run from `from`, as an estimate: never an end. */
export const expectedOf = (
  task: Task,
  world: World,
  from: Minute = world.now
): number | null =>
  expectedMinutes(task, world.policy.modes.kindOf(task), world, from)

/** The places a layer may be changed to: any but one away from the place sensed. */
export const placeAllowed = (
  mode: Mode,
  placeNow: SensedPlace | null
): boolean => !elsewhere(mode, placeNow)

/** What saving a start is for. */
export type Intent =
  /** A task said from a start, still going: Clock's guess confirmed, or a switch. */
  | { readonly k: "say"; readonly task: Task }
  /** The start of something said, edited in its place (CLE1). */
  | { readonly k: "edit"; readonly checkIn: CheckIn }

/** What the report before an edited one does at its new start. */
type Before =
  /** It ends there, as it ran up to this one before (an open report). */
  | { readonly k: "ends"; readonly checkIn: CheckIn; readonly at: Minute }
  /** The new start is past where Today ends it (its cap, or well past its expectation): its end is not said. */
  | { readonly k: "unknown"; readonly checkIn: CheckIn }
  | null

/**
 * Whether a report running up to a new start at `at` will end at an unsaid
 * time in Today rather than there: `at` is past its own span's end (its
 * cap, or the fact vouching for it), or well past its expectation, where
 * `reviewEvidence` cuts it. One rule for a start said now and for an edit.
 */
function endsUnsaid(
  report: CheckIn,
  at: Minute,
  world: World,
  factAt: (m: Minute) => Observed
): boolean {
  const boundary = reviewBoundary(report, world, factAt)
  return (
    at > spanEnd(report, world) ||
    (boundary !== null && at > boundary + world.policy.reviewGraceMinutes)
  )
}

export type StartCheck =
  | {
      readonly k: "ok"
      readonly at: Minute
      /**
       * For a start said now: what the report under way does there. It ends
       * there, or, past its expected end and Today's grace, its end stays
       * unknown. Null with no report under way.
       */
      readonly ends:
        | { readonly k: "at"; readonly checkIn: CheckIn }
        | { readonly k: "unknown"; readonly checkIn: CheckIn }
        | null
      /** For an edit: the report before it, ended at the new start (a linked boundary). */
      readonly before: Before
    }
  /** It must start after this began. */
  | { readonly k: "early"; readonly after: Minute }
  /** Before yesterday began, or after now. */
  | { readonly k: "outside" }
  /** For an edit with an end: it must start before it ends. */
  | { readonly k: "pastEnd"; readonly until: Minute }
  /** A switch to what is already under way. */
  | { readonly k: "same" }
  /** It would write over these: nothing is saved. */
  | { readonly k: "overlaps"; readonly with: ReadonlyArray<Kept> }

/** The report said before `c` that runs up to it: open, and what held the minute before it began. */
function beforeOf(
  c: CheckIn,
  world: World,
  factAt: (m: Minute) => Observed
): CheckIn | null {
  const o = observed(c.from - 1, world, factAt)
  return o?.src === "said" &&
    !sameLine(o.checkIn, c) &&
    o.checkIn.until === undefined &&
    o.checkIn.from < c.from
    ? o.checkIn
    : null
}

/** Whether a start at `at` may be saved for `intent`, and what it does to what is beside it. */
export function checkStart(
  intent: Intent,
  at: Minute,
  world: World,
  reported: Reported | null,
  factAt: (m: Minute) => Observed = liveFacts(world)
): StartCheck {
  const { now } = world
  if (at < earliest(now) || at > now) return { k: "outside" }
  if (intent.k === "say") {
    if (reported !== null) {
      // Saying again what has gone stale, or what Clock no longer reads as
      // under way, is a new start: Clock's guess moved on and proposes it.
      if (
        reported.live &&
        !reported.stale &&
        reported.task !== null &&
        reported.task === intent.task
      )
        return { k: "same" }
      if (at <= reported.from) return { k: "early", after: reported.from }
    }
    const meets = overlapping(world, at, now, [reported?.checkIn ?? null])
    if (meets.length > 0) return { k: "overlaps", with: meets }
    return {
      k: "ok",
      at,
      // As Today will read it once saved.
      ends:
        reported === null
          ? null
          : endsUnsaid(reported.checkIn, at, world, factAt)
            ? { k: "unknown", checkIn: reported.checkIn }
            : { k: "at", checkIn: reported.checkIn },
      before: null,
    }
  }
  const c = intent.checkIn
  const before = beforeOf(c, world, factAt)
  if (before !== null && at <= before.from)
    return { k: "early", after: before.from }
  if (c.until !== undefined && at >= c.until)
    return { k: "pastEnd", until: c.until }
  const meets = overlapping(world, at, c.until ?? now, [c, before])
  if (meets.length > 0) return { k: "overlaps", with: meets }
  return {
    k: "ok",
    at,
    ends: null,
    before:
      before === null
        ? null
        : endsUnsaid(before, at, world, factAt)
          ? { k: "unknown", checkIn: before }
          : { k: "ends", checkIn: before, at },
  }
}

/** Whether `c` is one of `but`, matched by its line (CLE1). */
const sayingIn = (c: CheckIn, but: ReadonlyArray<CheckIn | null>): boolean =>
  but.some((b) => sameLine(c, b))

/**
 * What was said or recorded over `from`–`until`, other than `but`: what a
 * start may not write over. Exact to the minute: what holds changes only
 * where something said or recorded starts or ends, so each such minute in
 * the span is read, however short the entry (a 20:01–20:02 saying).
 */
function overlapping(
  world: World,
  from: Minute,
  until: Minute,
  but: ReadonlyArray<CheckIn | null>
): ReadonlyArray<Kept> {
  if (until <= from) return []
  const factAt = liveFacts(world)
  const edges = new Set<Minute>([from])
  const edge = (m: Minute): void => {
    if (m > from && m < until) edges.add(m)
  }
  for (const c of world.happened.checkIns) {
    edge(c.from)
    edge(checkInEnd(c, world))
  }
  for (const r of world.happened.recorded) {
    edge(r.from)
    edge(r.from + r.minutes)
  }
  // Between two edges one thing holds: each stretch is named for the
  // minutes it really holds there, joined with the stretch before when
  // that is the same entry.
  const at = [...edges].sort((x, y) => x - y)
  const out: Array<Kept> = []
  at.forEach((m, i) => {
    const o = observed(m, world, factAt)
    if (o === null || (o.src !== "said" && o.src !== "practice")) return
    if (o.src === "said" && sayingIn(o.checkIn, but)) return
    const end = at[i + 1] ?? until
    const last = out.at(-1)
    if (last !== undefined && last.until === m && sameHeldAs(last.held, o))
      out[out.length - 1] = { ...last, until: end }
    else out.push({ from: m, until: end, held: o })
  })
  return out
}

/** Whether two held things are the same entry. */
const sameHeldAs = (a: Kept["held"], b: Kept["held"]): boolean =>
  a.src === "said"
    ? b.src === "said" && a.checkIn === b.checkIn
    : b.src === "practice" && a.recorded === b.recorded

/**
 * The routine run a start at `from` leaves, if it leaves one (C2188): only a
 * start from when the step under way began, or later, leaves it; an earlier
 * one is a past window and finishes nothing.
 */
export function leavingOf(face: NowFace, from: Minute): Leaving | null {
  const run = face.routine
  if (run === null || face.live === null || from < face.live.from) return null
  return {
    routine: run.routine,
    start: run.start,
    undone: run.steps.filter((st) => st.state === "ahead").map((st) => st.task),
  }
}

/**
 * Now's projection of a day at its minute: the face, the report under way
 * or last, Clock's proposal, and whether something holds now (said in
 * time, an app's own record, or a fact such as a shift) and the guess
 * hasn't moved on from it. Now draws it, and the foyer's headline reads it
 * (#3942), so the two never read the record two ways.
 */
export type NowRead = {
  readonly face: NowFace
  readonly reported: Reported | null
  /** Clock's own proposal, before any change the owner is drafting. */
  readonly proposal: Proposal
  /** What holds now, or null when Clock proposes instead. */
  readonly holding: NonNullable<NowFace["live"]> | null
}

export function nowOf(view: DayView, placeNow: SensedPlace | null): NowRead {
  const { world } = view
  const factAt = liveFacts(world)
  const face = nowFace(view, placeNow)
  const reported = reportedOf(world, face, factAt)
  const proposal = proposalOf(face, world, reported, placeNow, factAt)
  const holding =
    face.live !== null && !(reported?.stale ?? false) ? face.live : null
  return { face, reported, proposal, holding }
}
