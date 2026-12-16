/**
 * Clock's modes as one typed tree (#3845, C2131): places at the root, what is
 * done there below, each node with its name, glyph and hue. A level's
 * children are an ordered ring, and the order is the cycle the owner lives
 * through: clockwise is the usual next. A `Task` is a leaf, the only thing
 * the dial keeps, each with the `Kind` the plan, the guesses and Held up
 * already speak, so they read the dial's records unchanged.
 *
 * The tree is the owner's (#3965, C2398): a `ModeTree` value, built from one
 * version of it (`TreeBody`, the shape a `modes` record keeps), and read
 * from `policy.modes`. The basket it is built from stays compile-time
 * (`./mode-basket`, and `./types`' `Kind`s and practices), and `SEED` is the tree
 * an owner who never edits reads (`./mode-seed`). A path is
 * either a seed path, a string literal the seed's own type derives
 * (`"home/study/topik"`), or one the owner made, which only a tree mints
 * (`Owned`), so no code branches on a path it was handed as a plain string.
 * Pure.
 */
import type { Glyph, Hue, TreeBody, TreeNode } from "@/lib/clock/mode-basket"
import type { SeedRoot as Root } from "@/lib/clock/mode-seed"
import { SEED } from "@/lib/clock/mode-seed"
import type { Kind, PracticeId } from "@/lib/clock/types"
import { PRACTICES } from "@/lib/clock/types"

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

declare const OWNED: unique symbol

/**
 * A path the owner made in Settings (#3965), which only a `ModeTree` mints,
 * by what it is there: a mode, a task, a place, or a place that is a task.
 */
type Owned<K extends "mode" | "task" | "place" | "place-task"> = string & {
  readonly [OWNED]: K
}

/** Any node of a tree, by its path. */
export type Mode =
  | Paths<Root, "">
  | Owned<"mode" | "task" | "place" | "place-task">
/** A leaf: what the dial keeps. */
export type Task = Leaves<Root, ""> | Owned<"task" | "place-task">
/** A root: where the owner is. */
export type Place = Root["id"] | Owned<"place" | "place-task">

/** One version of the tree, read: every question a reader asks of it. */
export type ModeTree = {
  /** The version read: what an edit starts from, and what the next one is checked against. */
  readonly body: TreeBody
  /** Every node by its path, hidden or not, depth first, each ring in its order. */
  readonly nodes: ReadonlyMap<string, TreeNode>
  /** The ring under `mode` (null: the places), in its cycle's order, hidden ones left out; empty under a task. */
  readonly ringOf: (mode: Mode | null) => ReadonlyArray<Mode>
  /** Whether `v` is a path of this tree: hidden or not. */
  readonly isMode: (v: unknown) => v is Mode
  /** Whether `mode`, and every mode above it, is on the dial. */
  readonly onDial: (mode: Mode) => boolean
  readonly isTask: (v: unknown) => v is Task
  /** Whether `mode` is a routine: its children are steps done in order. */
  readonly isRoutine: (mode: Mode) => boolean
  /** The routine a task is a step of, or null. */
  readonly routineOf: (task: Task) => Mode | null
  /**
   * The ring under `mode` (null: the places) in its cycle's order, hidden
   * ones too: where a node sits on its ring, though it is off the dial.
   */
  readonly cycleOf: (mode: Mode | null) => ReadonlyArray<Mode>
  /**
   * Every step of `routine` in the order they are done, hidden ones too: a
   * run of it is read by these (what is in it, what left it, where a step
   * sits), and only those on the dial are put forward.
   */
  readonly stepsOf: (routine: Mode) => ReadonlyArray<Task>
  /** The `Kind` the plan, the guesses and Held up read a task as. */
  readonly kindOf: (task: Task) => Kind
  readonly glyphOf: (mode: Mode) => Glyph
  readonly hueOf: (mode: Mode) => Hue
  /** What the owner calls `mode`. */
  readonly nameOf: (mode: Mode) => string
  /** Every task on the dial, in the tree's order (depth first, each ring clockwise). */
  readonly tasks: ReadonlyArray<Task>
  /** The task a kept record's path is read as: itself, what it was before the tree grew, or null. */
  readonly taskOfPath: (path: string) => Task | null
}

/** Every node of a tree by its path, depth first, each ring in its order: one walk for a tree read and one kept. */
export function byPath<
  N extends { readonly id: string; readonly cycle?: ReadonlyArray<N> },
>(places: ReadonlyArray<N>): ReadonlyMap<string, N> {
  const nodes = new Map<string, N>()
  const walk = (ring: ReadonlyArray<N>, prefix: string): void => {
    for (const n of ring) {
      const path = `${prefix}${n.id}`
      nodes.set(path, n)
      if (n.cycle !== undefined) walk(n.cycle, `${path}/`)
    }
  }
  walk(places, "")
  return nodes
}

/** `body` read as a tree. Its paths are its own: a path no record of it names is never asked of it. */
export function treeOf(body: TreeBody): ModeTree {
  const nodes = byPath(body.places)
  const nodeOf = (mode: Mode): TreeNode => {
    const node = nodes.get(mode)
    if (node === undefined) throw new Error(`no mode ${mode}`)
    return node
  }
  // A path this tree holds is one of its modes: where a plain string
  // becomes a `Mode` (and `isAbove`, for a mode's own parents).
  const isMode = (v: unknown): v is Mode =>
    typeof v === "string" && nodes.has(v)
  const isTask = (v: unknown): v is Task =>
    isMode(v) && nodes.get(v)?.cycle === undefined
  const isRoutine = (mode: Mode): boolean => nodeOf(mode).routine === true
  const visible = (
    ring: ReadonlyArray<TreeNode>,
    prefix: string
  ): Array<Mode> =>
    ring.flatMap((n) => {
      const path = `${prefix}${n.id}`
      return n.hidden === true || !isMode(path) ? [] : [path]
    })
  const cycleOf = (mode: Mode | null): ReadonlyArray<Mode> =>
    (mode === null ? body.places : (nodeOf(mode).cycle ?? []))
      .map((n) => (mode === null ? n.id : `${mode}/${n.id}`))
      .filter(isMode)
  const onDial = (path: Mode): boolean =>
    path.split("/").every((_, i, parts) => {
      const node = nodes.get(parts.slice(0, i + 1).join("/"))
      return node !== undefined && node.hidden !== true
    })
  return {
    body,
    nodes,
    ringOf: (mode): ReadonlyArray<Mode> =>
      mode === null
        ? visible(body.places, "")
        : visible(nodeOf(mode).cycle ?? [], `${mode}/`),
    isMode,
    onDial,
    isTask,
    isRoutine,
    cycleOf,
    stepsOf: (routine): ReadonlyArray<Task> => cycleOf(routine).filter(isTask),
    routineOf: (task): Mode | null => {
      const up = parentOf(task)
      return up !== null && isRoutine(up) ? up : null
    },
    kindOf: (task): Kind => {
      const kind = nodeOf(task).kind
      if (kind === undefined) throw new Error(`no kind for ${task}`)
      return kind
    },
    glyphOf: (mode) => nodeOf(mode).glyph,
    hueOf: (mode) => nodeOf(mode).hue,
    nameOf: (mode) => nodeOf(mode).name,
    tasks: [...nodes.keys()].filter(isTask).filter(onDial),
    taskOfPath: (path): Task | null => {
      if (isTask(path)) return path
      const was = body.was[path]
      return was !== undefined && isTask(was) ? was : null
    },
  }
}

/** The seed, read. */
export const SEED_TREE: ModeTree = treeOf(SEED)

/**
 * Whether `part`, the start of a mode's path up to a `/`, is a node of the
 * mode's tree: always, and so not checked. A `Mode` is only a seed path or
 * one a tree minted (`treeOf`'s `isMode`); a tree holds each node's parents,
 * since `treeOf` walks each ring under its node; and every later version
 * keeps every earlier path (#3965's schema), so the seed's paths and their
 * parents are in every tree. The one other place a string becomes a `Mode`:
 * a string that is not a mode's path start is never handed here.
 */
const isAbove = (part: string): part is Mode => part !== ""

/** Whether `part`, the first part of a mode's path, is its place: always, as `isAbove`. */
const isRoot = (part: string): part is Place => isAbove(part)

/** The place a mode is under: the first part of its path. */
export function placeOf(mode: Mode): Place {
  const cut = mode.indexOf("/")
  const root = cut < 0 ? mode : mode.slice(0, cut)
  if (!isRoot(root)) throw new Error(`no place for ${mode}`)
  return root
}

/** The parent of `mode`, or null for a place: its path less its last part. */
export function parentOf(mode: Mode): Mode | null {
  const cut = mode.lastIndexOf("/")
  if (cut < 0) return null
  const up = mode.slice(0, cut)
  return isAbove(up) ? up : null
}

/** The item `by` steps clockwise from `at` on `ring`, wrapping: the usual next is one step. */
export function around<T>(ring: ReadonlyArray<T>, at: T, by: number): T {
  const n = ring.length
  const i = Math.max(0, ring.indexOf(at))
  const out = ring.at((((i + by) % n) + n) % n)
  if (out === undefined) throw new Error("an empty ring")
  return out
}

/**
 * Each practice's task: where the dial keeps it. A practice is the basket's
 * (`PRACTICES`), so its task is a seed path every tree keeps.
 */
const TASK_OF_PRACTICE = {
  topik: "home/study/topik",
  "rust-rounds": "home/study/rust-rounds",
  interview: "home/study/interview",
} as const satisfies Readonly<Record<PracticeId, Task>>

/**
 * The seed paths code names, which every tree keeps on the dial, each with
 * its kind, under places and modes that are on it too (#3965, C2398): the
 * plan's blocks (`blocks.ts`), the stops an offer is said at
 * (`policy.offer.stops`), the places sensed (`sensors.ts`, `deck.ts`), the
 * place Now starts from (`now-say.ts`, `deck-card.ts`) and each practice's
 * task. A path named in code joins this list in the same change, with a
 * seed step that puts it in every tree saved before (`SeedStep`).
 */
export const ANCHORS = [
  "home",
  "car",
  "home/leisure",
  "home/wind-down",
  "home/eat",
  "home/wake/in-bed",
  "home/sleep/asleep",
  "work/working",
  "work/break",
  "out/appointment",
  ...Object.values(TASK_OF_PRACTICE),
] as const satisfies ReadonlyArray<Mode>

/** The task a practice is kept as. */
export const taskOfPractice = (practice: PracticeId): Task =>
  TASK_OF_PRACTICE[practice]

/** The practice a task is, if it is one. */
export const practiceOf = (task: Task): PracticeId | null =>
  PRACTICES.find((p) => TASK_OF_PRACTICE[p] === task) ?? null
