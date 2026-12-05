/**
 * Hiding behind a cover (#3659), part of the living layer (`./host-live`):
 * how much of a character shows from behind what it hides behind, a pure
 * function of its words' loudness, its seed and the time. The owner: "I'm
 * hiding behind a prop, you can see my visage, I pop out to show my face
 * for a moment, then disappear." Their voice tapers, so loudness guides the
 * pose, but never wholly explains it: a seeded temperature, a debounce and a
 * least dwell give the hide and the reveal each room to breathe.
 *
 * - **A pose** is a member of `POSES`: hidden, peeking (the visage shows),
 *   out, or a glance out from a long peek. `step` is the machine: one tick's
 *   event (the loudness heard, whether the turn is on) and the state give
 *   the next state, drawing its randomness from the seeded stream it is
 *   handed (`unitIntervalsBySeed`), never `Math.random`.
 * - **The schedule** (`exposureScheduleOf`) is `step` folded over the
 *   beat's ticks: each change of pose, and each tremor burst. It is kept per
 *   word list and seed, since every frame asks again.
 * - **Exposure at a moment** (`exposureAt`) reads the schedule: how far out
 *   the character is (a pop out, a slink back), how ghostly it shows while
 *   hidden (lagging behind its position), and its tremor.
 *
 * Every number is policy (`EXPOSURE_POLICY`), resting on the owner's
 * tiebreaker (C1545): natural, not jarring. The machine's numbers are the
 * preview the owner approved (B v2, #3659), recorded in C1674.
 */

import { unitIntervalsBySeed } from "@some-ui/core-utils"

import { clamp, smooth, TAU } from "./host-draw"

/** Where a character stands to its cover: hidden, peeking, out, or glancing out from a long peek. */
export const POSES = ["hide", "peek", "out", "glance"] as const
export type Pose = (typeof POSES)[number]

/** How far out each pose stands, 0 (hidden) to 1 (wholly out). */
export const POSE_REACH: Readonly<Record<Pose, number>> = {
  hide: 0,
  peek: 0.42,
  out: 1,
  glance: 1,
}

/** The pose machine's numbers (C1674, resting on C1545). */
export const EXPOSURE_POLICY = {
  /** How often the machine steps. */
  tickMs: 50,
  /** How slowly the loudness it hears follows the words'. */
  smoothMs: 600,
  /** Out above this loudness, back to a peek below that, each moved by up to `temperature` each way, drawn afresh at each change. */
  outAbove: 0.62,
  peekBelow: 0.38,
  temperature: 0.08,
  /** How long a pose holds at least, each moved by up to `dwellJitter` of itself; a glance's is how long it lasts. */
  dwellMs: { hide: 900, peek: 1300, out: 1700, glance: 700 },
  dwellJitter: 0.25,
  /** How long a wish to change holds before it is acted on. */
  debounceMs: 300,
  /** How long the change then takes to start, drawn between these. */
  reactLeastMs: 50,
  reactMostMs: 300,
  /** The reveal: how long, and how far it overshoots (ease-out-back's constant): a pop. */
  revealMs: 480,
  revealOvershoot: 1.5,
  /** The retreat: how long, eased in and out: a slink. */
  retreatMs: 800,
  /** How long after the last word it hides, and the shorter dwell that holds there. */
  endHideAfterMs: 250,
  endDwellMs: 500,
  /** Quiet this long, under this loudness, mid-turn: it hides. */
  silenceHideMs: 900,
  silenceBelow: 0.2,
  /** A peek this long may glance out, at this chance a second. */
  glanceAfterMs: 2200,
  glancePerS: 0.25,
  /** Wholly ghostly at this reach and under, and how far the ghost lags the reach. */
  ghostFullBelow: 0.8,
  ghostLagMs: 350,
  /** A tremor: while this ghostly, a burst at this chance a second, this long, this wide (in the 96 box's units), this fast, then a rest. */
  tremorFrom: 0.45,
  tremorPerS: 0.9,
  tremorLeastMs: 180,
  tremorMostMs: 350,
  tremorLeastUnits: 0.35,
  tremorMostUnits: 0.7,
  tremorHz: 17,
  tremorRestMs: 600,
} as const

/** A word as the machine hears it: when, and how loud (0 to 1, the take's; a word with none is quiet). */
export type HeardWord = {
  readonly startMs: number
  readonly endMs: number
  readonly level?: number
}

/** The machine's state between ticks. */
export type ExposureState = {
  readonly pose: Pose
  /** When the pose began, and how long it holds at least. */
  readonly sinceMs: number
  readonly dwellMs: number
  /** The loudness heard, smoothed, and since when it has been quiet (null while it isn't). */
  readonly level: number
  readonly quietSinceMs: number | null
  /** The thresholds drawn at the last change. */
  readonly outAbove: number
  readonly peekBelow: number
  /** A pose wished for, and since when. */
  readonly wish: { readonly pose: Pose; readonly sinceMs: number } | null
  /** A change decided, and when it lands. */
  readonly pending: { readonly pose: Pose; readonly atMs: number } | null
}

/** One tick: when, the loudness of the word being said (0 between words), and whether the turn is still on. */
export type ExposureEvent = {
  readonly tMs: number
  readonly level: number
  readonly inTurn: boolean
}

const P = EXPOSURE_POLICY

/** `base` moved by up to `share` of itself either way, by a draw. */
const jittered = (base: number, share: number, u: number): number =>
  base * (1 + share * (2 * u - 1))

/** The state before anything is heard: hidden. */
export function exposureStart(tMs: number, draw: () => number): ExposureState {
  return {
    pose: "hide",
    sinceMs: tMs,
    dwellMs: 0,
    level: 0,
    quietSinceMs: null,
    outAbove: P.outAbove + P.temperature * (2 * draw() - 1),
    peekBelow: P.peekBelow + P.temperature * (2 * draw() - 1),
    wish: null,
    pending: null,
  }
}

/** The pose the character wants at this tick. */
function wantOf(s: ExposureState, e: ExposureEvent, draw: () => number): Pose {
  if (!e.inTurn) return "hide"
  if (s.quietSinceMs !== null && e.tMs - s.quietSinceMs >= P.silenceHideMs)
    return "hide"
  if (s.level > s.outAbove) return "out"
  if (s.pose === "glance")
    return e.tMs - s.sinceMs >= s.dwellMs ? "peek" : "glance"
  if (s.level < s.peekBelow || s.pose === "hide") {
    const peeking = s.pose === "peek" && e.tMs - s.sinceMs >= P.glanceAfterMs
    return peeking && draw() < (P.glancePerS * P.tickMs) / 1000
      ? "glance"
      : "peek"
  }
  return s.pose
}

/**
 * The machine's one step: the state after `e`, drawing from `draw`. A
 * decided change lands when its reaction time is up, drawing the pose's own
 * dwell and the next thresholds; a wish is decided once it has held the
 * debounce and the pose its dwell (a shorter one once the turn is over),
 * its reaction time drawn then. A glance needs no debounce: it is the
 * draw itself.
 */
export function step(
  s: ExposureState,
  e: ExposureEvent,
  draw: () => number
): ExposureState {
  const k = 1 - Math.exp(-P.tickMs / P.smoothMs)
  const level = s.level + (e.level - s.level) * k
  const heard: ExposureState = {
    ...s,
    level,
    quietSinceMs: level >= P.silenceBelow ? null : (s.quietSinceMs ?? e.tMs),
  }
  if (heard.pending !== null && e.tMs >= heard.pending.atMs) {
    const pose = heard.pending.pose
    return {
      ...heard,
      pose,
      sinceMs: e.tMs,
      dwellMs: jittered(P.dwellMs[pose], P.dwellJitter, draw()),
      outAbove: P.outAbove + P.temperature * (2 * draw() - 1),
      peekBelow: P.peekBelow + P.temperature * (2 * draw() - 1),
      wish: null,
      pending: null,
    }
  }
  if (heard.pending !== null) return heard
  const want = wantOf(heard, e, draw)
  if (want === heard.pose) return { ...heard, wish: null }
  const wish =
    heard.wish?.pose === want ? heard.wish : { pose: want, sinceMs: e.tMs }
  const held =
    e.tMs - heard.sinceMs >= (e.inTurn ? heard.dwellMs : P.endDwellMs)
  const settled = want === "glance" || e.tMs - wish.sinceMs >= P.debounceMs
  if (!held || !settled) return { ...heard, wish }
  const react = P.reactLeastMs + (P.reactMostMs - P.reactLeastMs) * draw()
  return { ...heard, wish, pending: { pose: want, atMs: e.tMs + react } }
}

/** A change of pose: when it lands, the pose, and the reach it starts from. */
type PoseChange = {
  readonly atMs: number
  readonly pose: Pose
  readonly fromReach: number
}

/** A tremor burst: when, how long, how wide. */
type Tremor = {
  readonly atMs: number
  readonly ms: number
  readonly units: number
}

/** The beat's schedule: each change of pose, in order, and each tremor burst. */
export type ExposureSchedule = {
  readonly changes: ReadonlyArray<PoseChange>
  readonly tremors: ReadonlyArray<Tremor>
}

/** The loudness of the word said at `tMs`, or 0 between words. */
const levelAt = (words: ReadonlyArray<HeardWord>, tMs: number): number =>
  words.find((w) => tMs >= w.startMs && tMs < w.endMs)?.level ?? 0

/** ease-out-back: past 1 and back, a pop. */
const popOf = (u: number): number => {
  const c = P.revealOvershoot
  const v = u - 1
  return 1 + (c + 1) * v * v * v + c * v * v
}

/** The last of `items` at or before `tMs`. */
const lastBy = <T extends { readonly atMs: number }>(
  items: ReadonlyArray<T>,
  tMs: number
): T | undefined => {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]
    if (item !== undefined && item.atMs <= tMs) return item
  }
  return undefined
}

/** How far out the character stands `tMs` into `changes`. */
function reachIn(changes: ReadonlyArray<PoseChange>, tMs: number): number {
  const at = lastBy(changes, tMs)
  if (at === undefined) return 0
  const to = POSE_REACH[at.pose]
  if (to === at.fromReach) return to
  const revealing = to > at.fromReach
  const u = clamp(
    (tMs - at.atMs) / (revealing ? P.revealMs : P.retreatMs),
    0,
    1
  )
  return at.fromReach + (to - at.fromReach) * (revealing ? popOf(u) : smooth(u))
}

/** How ghostly a reach shows, before the lag. */
const ghostOfReach = (reach: number): number =>
  clamp(1 - reach / P.ghostFullBelow, 0, 1)

/** How ghostly the character shows at `tMs`: the reach's ghost, lagged (a first-order lag, summed over the last four lags). */
function ghostIn(changes: ReadonlyArray<PoseChange>, tMs: number): number {
  const n = 16
  const dt = (4 * P.ghostLagMs) / n
  let sum = 0
  let weights = 0
  for (let j = 0; j < n; j++) {
    const w = Math.exp((-j * dt) / P.ghostLagMs)
    sum += w * ghostOfReach(reachIn(changes, tMs - j * dt))
    weights += w
  }
  return sum / weights
}

const schedules = new WeakMap<
  ReadonlyArray<HeardWord>,
  Map<number, ExposureSchedule>
>()

/**
 * The beat's schedule for `words`, seeded by `seed`: `step` folded over
 * each tick from the first word to past the hide after the last, then the
 * tremor bursts over the ghost it leaves. Cost: O(ticks × words) once per
 * word list and seed, then kept.
 */
export function exposureScheduleOf(
  words: ReadonlyArray<HeardWord>,
  seed: number
): ExposureSchedule {
  const kept = schedules.get(words)?.get(seed)
  if (kept !== undefined) return kept
  const first = words[0]
  const last = words.at(-1)
  const changes: Array<PoseChange> = []
  const tremors: Array<Tremor> = []
  if (first !== undefined && last !== undefined) {
    const draw = unitIntervalsBySeed(seed)
    const endMs = last.endMs + P.endHideAfterMs
    let s = exposureStart(first.startMs, draw)
    const until = endMs + P.endDwellMs + P.reactMostMs + P.tickMs
    for (let t = first.startMs; t <= until; t += P.tickMs) {
      const next = step(
        s,
        { tMs: t, level: levelAt(words, t), inTurn: t < endMs },
        draw
      )
      if (next.pose !== s.pose)
        changes.push({
          atMs: t,
          pose: next.pose,
          fromReach: reachIn(changes, t),
        })
      s = next
    }
    const shake = unitIntervalsBySeed(seed + 1)
    const doneMs = until + P.retreatMs + 4 * P.ghostLagMs
    let restUntil = -Infinity
    for (let t = first.startMs; t <= doneMs; t += P.tickMs) {
      if (t < restUntil || ghostIn(changes, t) <= P.tremorFrom) continue
      if (shake() >= (P.tremorPerS * P.tickMs) / 1000) continue
      const ms = P.tremorLeastMs + (P.tremorMostMs - P.tremorLeastMs) * shake()
      const units =
        P.tremorLeastUnits + (P.tremorMostUnits - P.tremorLeastUnits) * shake()
      tremors.push({ atMs: t, ms, units })
      restUntil = t + ms + P.tremorRestMs
    }
  }
  const schedule = { changes, tremors }
  const bySeed = schedules.get(words) ?? new Map<number, ExposureSchedule>()
  bySeed.set(seed, schedule)
  schedules.set(words, bySeed)
  return schedule
}

/** What shows of a character behind its cover at a moment. */
export type Exposure = {
  readonly pose: Pose
  /** How far out it stands, 0 (hidden) to 1 (out), a little past 1 at a pop's peak. */
  readonly reach: number
  /** How ghostly it shows, 0 to 1: anxious and pale while hidden. */
  readonly ghost: number
  /** Its tremor's sideways shake, in the 96 box's units. */
  readonly tremor: number
}

/** The exposure `tMs` into the beat that says `words`, seeded by `seed`. */
export function exposureAt(
  words: ReadonlyArray<HeardWord>,
  seed: number,
  tMs: number
): Exposure {
  const { changes, tremors } = exposureScheduleOf(words, seed)
  const burst = lastBy(tremors, tMs)
  const into = burst === undefined ? Infinity : tMs - burst.atMs
  const tremor =
    burst !== undefined && into < burst.ms
      ? burst.units *
        Math.sin((Math.PI * into) / burst.ms) *
        Math.sin((TAU * P.tremorHz * into) / 1000)
      : 0
  return {
    pose: lastBy(changes, tMs)?.pose ?? "hide",
    reach: reachIn(changes, tMs),
    ghost: ghostIn(changes, tMs),
    tremor,
  }
}
