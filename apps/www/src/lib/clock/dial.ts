/**
 * The dial (#3845): where the owner is in the chain from place to task to
 * time, as one closed state and a pure `step`. The rings turn one step a
 * swipe (the pager); a tap on the hub drills into the mode under the marker,
 * or back up from a task's time face. The time face is a window (C2137):
 *
 * - `open`, the usual case: the hand is the start, the window runs on, still
 *   going, until the next kept task closes it;
 * - `pinned`: a start pinned for a window already past, the hand previewing
 *   its end;
 * - `closed`: both pinned.
 *
 * The hand never leaves `[start of yesterday, now]` (C2134) and settles on a
 * quarter hour, or on now. Pure: `now` comes in with each event that needs it.
 */
import { assertNever } from "@some-ui/core-utils"

import type { Mode, Task } from "@/lib/clock/modes"
import { isTask, parentOf, placeOf, ringOf } from "@/lib/clock/modes"
import type { Minute } from "@/lib/clock/types"
import { DAY, dayOf } from "@/lib/clock/types"

/** The steps the hand settles on. */
const QUARTER = 15
/** Where the start is put with nothing kept to start after: an hour back. */
const FIRST_START_BACK = 60

export type Window =
  | { readonly case: "open"; readonly hand: Minute }
  | { readonly case: "pinned"; readonly start: Minute; readonly hand: Minute }
  | { readonly case: "closed"; readonly start: Minute; readonly end: Minute }

export type Dial =
  /** A ring: `under` is the mode whose ring it is (null: the places), `at` the one under the marker. */
  | { readonly at: "ring"; readonly under: Mode | null; readonly marked: Mode }
  /** A task's time face. */
  | { readonly at: "time"; readonly task: Task; readonly window: Window }

export type DialEvent =
  /** The ring turned to `mode` (a turn of the finger, C2207, or a tap on a glyph that holds tasks, C2208). */
  | { readonly type: "turn"; readonly mode: Mode }
  /** A tap on the hub: drill into the marked mode, or back up from a task's face. */
  | {
      readonly type: "hub"
      readonly defaultStart: Minute
      /** Home is sensed now (C2133): a task away from home is refused. */
      readonly homeNow?: boolean
    }
  /** Straight to a task's face (the ribbon). */
  | {
      readonly type: "task"
      readonly task: Task
      readonly defaultStart: Minute
      readonly homeNow?: boolean
    }
  /** The time face turned by `minutes` (negative: back), the finger still down. */
  | { readonly type: "drag"; readonly minutes: number; readonly now: Minute }
  /** The finger let go of the time face. */
  | { readonly type: "settle"; readonly now: Minute }
  | { readonly type: "pinStart" }
  | { readonly type: "pinEnd" }
  | { readonly type: "clear"; readonly defaultStart: Minute }

/** The first minute the hand may reach: yesterday's midnight. */
export const earliest = (now: Minute): Minute => (dayOf(now) - 1) * DAY

/** Whether a window's start or end may be at `m`: since yesterday's midnight, and not after now. */
export const inBounds = (m: Minute, now: Minute): boolean =>
  m >= earliest(now) && m <= now

const clamp = (m: Minute, now: Minute): Minute =>
  Math.min(now, Math.max(earliest(now), m))

/** Where the hand settles: the nearest quarter, or now when that is nearer. */
export function settled(m: Minute, now: Minute): Minute {
  const quarter = Math.round(m / QUARTER) * QUARTER
  return clamp(Math.abs(now - m) <= Math.abs(quarter - m) ? now : quarter, now)
}

/**
 * Where a new window starts: where the last kept one ended, up to the next
 * quarter so it never starts inside it, or an hour back when nothing was kept
 * since yesterday began; never in the future.
 */
export function defaultStart(lastEnd: Minute | null, now: Minute): Minute {
  if (lastEnd === null) return settled(now - FIRST_START_BACK, now)
  return clamp(Math.ceil(lastEnd / QUARTER) * QUARTER, now)
}

export const AT_PLACES: Dial = { at: "ring", under: null, marked: "home" }

/** Where the hand is: the end of a closed window. */
export const handOf = (w: Window): Minute =>
  w.case === "closed" ? w.end : w.hand

function moved(w: Window, to: Minute): Window {
  switch (w.case) {
    case "open": {
      return { case: "open", hand: to }
    }
    case "pinned": {
      return { ...w, hand: to }
    }
    case "closed": {
      return w
    }
    default: {
      return assertNever(w)
    }
  }
}

/** Whether `mode` claims a place away from home while home is sensed now: an impossible claim. */
export const awayFromHome = (mode: Mode, homeNow = false): boolean =>
  homeNow && placeOf(mode) !== "home"

function faceOf(task: Task, start: Minute): Dial {
  return { at: "time", task, window: { case: "open", hand: start } }
}

export function step(dial: Dial, event: DialEvent): Dial {
  switch (event.type) {
    case "turn": {
      return dial.at === "ring" && ringOf(dial.under).includes(event.mode)
        ? { ...dial, marked: event.mode }
        : dial
    }
    case "hub": {
      if (dial.at === "time") {
        const up = parentOf(dial.task)
        return { at: "ring", under: up, marked: dial.task }
      }
      if (isTask(dial.marked))
        return awayFromHome(dial.marked, event.homeNow)
          ? dial
          : faceOf(dial.marked, event.defaultStart)
      const ring = ringOf(dial.marked)
      const first = ring.at(0)
      return first === undefined
        ? dial
        : { at: "ring", under: dial.marked, marked: first }
    }
    case "task": {
      return awayFromHome(event.task, event.homeNow)
        ? dial
        : faceOf(event.task, event.defaultStart)
    }
    case "drag": {
      if (dial.at !== "time") return dial
      const to = clamp(handOf(dial.window) + event.minutes, event.now)
      return { ...dial, window: moved(dial.window, to) }
    }
    case "settle": {
      if (dial.at !== "time") return dial
      const to = settled(handOf(dial.window), event.now)
      return { ...dial, window: moved(dial.window, to) }
    }
    case "pinStart": {
      if (dial.at !== "time" || dial.window.case !== "open") return dial
      const at = dial.window.hand
      return {
        ...dial,
        window: { case: "pinned", start: at, hand: at },
      }
    }
    case "pinEnd": {
      if (dial.at !== "time" || dial.window.case !== "pinned") return dial
      const { start, hand: end } = dial.window
      if (end === start) return dial
      return {
        ...dial,
        window: {
          case: "closed",
          start: Math.min(start, end),
          end: Math.max(start, end),
        },
      }
    }
    case "clear": {
      if (dial.at !== "time") return dial
      return { ...dial, window: { case: "open", hand: event.defaultStart } }
    }
    default: {
      return assertNever(event)
    }
  }
}

/** What the bubble offers on a window: only what its case allows. */
export function offers(
  w: Window
): ReadonlyArray<"pinStart" | "pinEnd" | "clear"> {
  switch (w.case) {
    case "open": {
      return ["pinStart"]
    }
    case "pinned": {
      return w.hand === w.start ? ["clear"] : ["pinEnd", "clear"]
    }
    case "closed": {
      return ["clear"]
    }
    default: {
      return assertNever(w)
    }
  }
}

/** The window as it would be kept: a start, and an end unless still going. Null while a pin waits for its end. */
export function keptSpan(
  w: Window
): { readonly from: Minute; readonly until?: Minute } | null {
  switch (w.case) {
    case "open": {
      return { from: w.hand }
    }
    case "pinned": {
      return null
    }
    case "closed": {
      return { from: w.start, until: w.end }
    }
    default: {
      return assertNever(w)
    }
  }
}
