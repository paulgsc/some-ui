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
import type { Kind, PracticeId } from "@/lib/clock/types"
import { PRACTICES } from "@/lib/clock/types"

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
  | "repo"
  | "screen"
  | "broom"
  | "sunset"
  | "bed"
  | "tools"
  | "cup"
  | "calendar"
  | "bag"
  | "ticket"
  | "alarm"
  | "drops"
  | "shirt"
  | "moon"
  | "smile"
  | "bath"
  | "bed-made"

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
  /**
   * A routine (#3845): its ring is its steps in the order they are done,
   * each a task with a target the owner sets (`policy.targets`), ticked on
   * the Now face as they are done.
   */
  readonly routine?: true
}

/** The tree. Every ring at most `RING_MAX` long; neighbours differ in hue, the ring wrapping. */
const MODES = [
  {
    id: "home",
    glyph: "house",
    hue: "orange",
    cycle: [
      {
        id: "wake",
        glyph: "sunrise",
        hue: "yellow",
        routine: true,
        cycle: [
          { id: "in-bed", glyph: "alarm", hue: "violet" },
          { id: "wash", glyph: "drops", hue: "teal" },
          { id: "dress", glyph: "shirt", hue: "orange" },
        ],
      },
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
      { id: "projects", glyph: "repo", hue: "yellow" },
      { id: "leisure", glyph: "screen", hue: "violet" },
      { id: "clean", glyph: "broom", hue: "teal" },
      { id: "wind-down", glyph: "sunset", hue: "green" },
      {
        id: "sleep",
        glyph: "bed",
        hue: "red",
        cycle: [
          {
            id: "prepare",
            glyph: "moon",
            hue: "blue",
            routine: true,
            cycle: [
              { id: "teeth", glyph: "smile", hue: "teal" },
              { id: "bathe", glyph: "bath", hue: "blue" },
              { id: "clothes", glyph: "shirt", hue: "orange" },
              { id: "bed", glyph: "bed-made", hue: "violet" },
            ],
          },
          { id: "asleep", glyph: "bed", hue: "red" },
        ],
      },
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

/** Whether `mode` is a routine: its children are steps done in order. */
export const isRoutine = (mode: Mode): boolean => nodeOf(mode).routine === true

/** The routine a task is a step of, or null. */
export function routineOf(task: Task): Mode | null {
  const up = parentOf(task)
  return up !== null && isRoutine(up) ? up : null
}

/**
 * Paths a kept record may hold that the tree has since turned into a parent
 * (owner's ruling 6, #3845, 2026-12-12: the mapping only adds; C2184): each
 * reads as the step it meant, and the record itself is never rewritten.
 */
const WAS: Readonly<Record<string, Task>> = {
  "home/wake": "home/wake/in-bed",
  "home/sleep": "home/sleep/asleep",
}

/** The task a kept record's path is read as: itself, what it was before the tree grew, or null. */
export const taskOfPath = (path: string): Task | null =>
  isTask(path) ? path : (WAS[path] ?? null)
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

/** The item `by` steps clockwise from `at` on `ring`, wrapping: the usual next is one step. */
export function around<T>(ring: ReadonlyArray<T>, at: T, by: number): T {
  const n = ring.length
  const i = Math.max(0, ring.indexOf(at))
  const out = ring.at((((i + by) % n) + n) % n)
  if (out === undefined) throw new Error("an empty ring")
  return out
}

/** Every task, in the tree's order (depth first, each ring clockwise). */
export const TASKS: ReadonlyArray<Task> = [...NODES.keys()].filter(isTask)

/** Each practice's task: where the dial keeps it. */
const TASK_OF_PRACTICE = {
  topik: "home/study/topik",
  "rust-rounds": "home/study/rust-rounds",
  interview: "home/study/interview",
} as const satisfies Readonly<Record<PracticeId, Task>>

/** The task a practice is kept as. */
export const taskOfPractice = (practice: PracticeId): Task =>
  TASK_OF_PRACTICE[practice]

/** The practice a task is, if it is one. */
export const practiceOf = (task: Task): PracticeId | null =>
  PRACTICES.find((p) => TASK_OF_PRACTICE[p] === task) ?? null

/** Each task as the `Kind` the plan, the guesses and Held up read. */
export const KIND_OF: Readonly<Record<Task, Kind>> = {
  "home/wake/in-bed": "other",
  "home/wake/wash": "other",
  "home/wake/dress": "other",
  "home/eat": "other",
  "home/study/topik": "practice",
  "home/study/rust-rounds": "practice",
  "home/study/interview": "practice",
  "home/projects": "work",
  "home/leisure": "leisure",
  "home/clean": "other",
  "home/wind-down": "leisure",
  "home/sleep/prepare/teeth": "other",
  "home/sleep/prepare/bathe": "other",
  "home/sleep/prepare/clothes": "other",
  "home/sleep/prepare/bed": "other",
  "home/sleep/asleep": "sleep",
  car: "drive",
  "work/working": "work",
  "work/break": "rest",
  "out/appointment": "appointment",
  "out/errand": "other",
  "out/leisure": "leisure",
}
