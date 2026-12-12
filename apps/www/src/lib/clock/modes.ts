/**
 * Clock's modes as one typed tree (#3845, C2131): places at the root, what is
 * done there below, each node with its glyph and hue. A level's children are
 * an ordered ring, and the order is the cycle the owner lives through:
 * clockwise is the usual next. A path is a string the tree's own type derives
 * (`"home/study/topik"`), so a mode under the wrong parent can't be written.
 * A `Task` is a leaf, the only thing the dial keeps; `KIND_OF` reads each as
 * the `Kind` the plan, the guesses and Held up already speak, so they read the
 * dial's records unchanged. Pure. The order and the hues are policy
 * ("Policy limits move with the story").
 */
import { assertNever } from "@some-ui/core-utils"

import type { Kind, PracticeId } from "@/lib/clock/types"

/** What a mode is drawn with: a glyph id, drawn in code (`components/clock/glyphs`). */
export type Glyph =
  | "house"
  | "car"
  | "briefcase"
  | "pin"
  | "sunrise"
  | "meal"
  | "book"
  | "hangul"
  | "code"
  | "talk"
  | "screen"
  | "broom"
  | "sunset"
  | "bed"
  | "tools"
  | "cup"
  | "calendar"
  | "bag"
  | "ticket"

/** A mode's colour: one of a rainbow of seven, a theme token each (`--mode-<hue>`, C2138). */
export type Hue =
  | "red"
  | "orange"
  | "yellow"
  | "green"
  | "teal"
  | "blue"
  | "violet"

type Node = {
  readonly id: string
  readonly glyph: Glyph
  readonly hue: Hue
  readonly cycle?: readonly [Node, ...Array<Node>]
}

/** The tree. Every ring at most `RING_MAX` long; neighbours differ in hue, the ring wrapping. */
export const MODES = [
  {
    id: "home",
    glyph: "house",
    hue: "orange",
    cycle: [
      { id: "wake", glyph: "sunrise", hue: "yellow" },
      { id: "eat", glyph: "meal", hue: "orange" },
      {
        id: "study",
        glyph: "book",
        hue: "blue",
        cycle: [
          { id: "topik", glyph: "hangul", hue: "red" },
          { id: "rust-rounds", glyph: "code", hue: "orange" },
          { id: "interview", glyph: "talk", hue: "teal" },
        ],
      },
      { id: "leisure", glyph: "screen", hue: "violet" },
      { id: "clean", glyph: "broom", hue: "teal" },
      { id: "wind-down", glyph: "sunset", hue: "green" },
      { id: "sleep", glyph: "bed", hue: "red" },
    ],
  },
  { id: "car", glyph: "car", hue: "red" },
  {
    id: "work",
    glyph: "briefcase",
    hue: "blue",
    cycle: [
      { id: "working", glyph: "tools", hue: "blue" },
      { id: "break", glyph: "cup", hue: "yellow" },
    ],
  },
  {
    id: "out",
    glyph: "pin",
    hue: "green",
    cycle: [
      { id: "appointment", glyph: "calendar", hue: "teal" },
      { id: "errand", glyph: "bag", hue: "green" },
      { id: "leisure", glyph: "ticket", hue: "violet" },
    ],
  },
] as const satisfies readonly [Node, ...Array<Node>]

/** The most a ring holds: twelve, a clock's face. */
export const RING_MAX = 12

type Paths<N, P extends string> = N extends {
  readonly id: infer I extends string
  readonly cycle: infer C extends ReadonlyArray<unknown>
}
  ? `${P}${I}` | Paths<C[number], `${P}${I}/`>
  : N extends { readonly id: infer I extends string }
    ? `${P}${I}`
    : never

type Leaves<N, P extends string> = N extends {
  readonly id: infer I extends string
  readonly cycle: infer C extends ReadonlyArray<unknown>
}
  ? Leaves<C[number], `${P}${I}/`>
  : N extends { readonly id: infer I extends string }
    ? `${P}${I}`
    : never

type Root = (typeof MODES)[number]

/** Any node of the tree, by its path. */
export type Mode = Paths<Root, "">
/** A leaf: what the dial keeps. */
export type Task = Leaves<Root, "">
/** A root: where the owner is. */
export type Place = Root["id"]

/** Each node by its path, read once from the tree. */
const NODES: ReadonlyMap<string, Node> = (() => {
  const out = new Map<string, Node>()
  const walk = (nodes: ReadonlyArray<Node>, prefix: string): void => {
    for (const n of nodes) {
      const path = `${prefix}${n.id}`
      out.set(path, n)
      if (n.cycle !== undefined) walk(n.cycle, `${path}/`)
    }
  }
  walk(MODES, "")
  return out
})()

const isMode = (v: unknown): v is Mode => typeof v === "string" && NODES.has(v)

export const isTask = (v: unknown): v is Task =>
  isMode(v) && NODES.get(v)?.cycle === undefined

const isPlace = (v: unknown): v is Place => isMode(v) && !v.includes("/")

/** The node at `mode`. */
function nodeOf(mode: Mode): Node {
  const node = NODES.get(mode)
  if (node === undefined) throw new Error(`no mode ${mode}`)
  return node
}

export const glyphOf = (mode: Mode): Glyph => nodeOf(mode).glyph
export const hueOf = (mode: Mode): Hue => nodeOf(mode).hue

/** The place a mode is under. */
export const placeOf = (mode: Mode): Place => {
  const root = mode.split("/")[0]
  if (!isPlace(root)) throw new Error(`no place for ${mode}`)
  return root
}

/** The parent of `mode`, or null for a place. */
export function parentOf(mode: Mode): Mode | null {
  const cut = mode.lastIndexOf("/")
  if (cut < 0) return null
  const up = mode.slice(0, cut)
  return isMode(up) ? up : null
}

/** The ring under `mode` (null: the places), in its cycle's order; empty under a task. */
export function ringOf(mode: Mode | null): ReadonlyArray<Mode> {
  if (mode === null) return MODES.map((n) => n.id)
  return (nodeOf(mode).cycle ?? []).map((n) => {
    const path = `${mode}/${n.id}`
    if (!isMode(path)) throw new Error(`no mode ${path}`)
    return path
  })
}

/** The mode clockwise after `mode` on its own ring, wrapping: the usual next. */
export function nextOf(mode: Mode): Mode {
  const ring = ringOf(parentOf(mode))
  const at = ring.indexOf(mode)
  return ring[(at + 1) % ring.length] ?? mode
}

/** Every task, in the tree's order (depth first, each ring clockwise). */
export const TASKS: ReadonlyArray<Task> = [...NODES.keys()].filter(isTask)

const PRACTICE_OF: Readonly<Partial<Record<Task, PracticeId>>> = {
  "home/study/topik": "topik",
  "home/study/rust-rounds": "rust-rounds",
  "home/study/interview": "interview",
}

/** The practice a task is, if it is one. */
export const practiceOf = (task: Task): PracticeId | null =>
  PRACTICE_OF[task] ?? null

/** Each task as the `Kind` the plan, the guesses and Held up read. */
export const KIND_OF: Readonly<Record<Task, Kind>> = {
  "home/wake": "other",
  "home/eat": "other",
  "home/study/topik": "practice",
  "home/study/rust-rounds": "practice",
  "home/study/interview": "practice",
  "home/leisure": "leisure",
  "home/clean": "other",
  "home/wind-down": "leisure",
  "home/sleep": "sleep",
  car: "drive",
  "work/working": "work",
  "work/break": "rest",
  "out/appointment": "appointment",
  "out/errand": "other",
  "out/leisure": "leisure",
}

/**
 * What a check-in said before the dial (a `Kind`) reads as on the dial: a
 * task only where the kind names its place (work, the drive, an
 * appointment). Sleep, leisure, rest and the rest say nothing of where, so
 * they stay as said, never placed after the fact (#3845, "Never lose the
 * record").
 */
export function taskOfKind(kind: Kind): Task | null {
  switch (kind) {
    case "work": {
      return "work/working"
    }
    case "drive": {
      return "car"
    }
    case "appointment": {
      return "out/appointment"
    }
    case "sleep":
    case "leisure":
    case "rest":
    case "practice":
    case "other":
    case "unknown": {
      return null
    }
    default: {
      return assertNever(kind)
    }
  }
}
