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
 * from `policy.modes`. The basket it is built from stays here, at compile
 * time: the glyphs drawn in code, the seven hues, the `Kind`s and the
 * practices. `SEED` is the tree an owner who never edits reads. A path is
 * either a seed path, a string literal the seed's own type derives
 * (`"home/study/topik"`), or one the owner made, which only a tree mints
 * (`Owned`), so no code branches on a path it was handed as a plain string.
 * Pure.
 */
import type { Kind, PracticeId } from "@/lib/clock/types"
import { PRACTICES } from "@/lib/clock/types"

/** What a mode is drawn with: a glyph id, drawn in code (`components/clock/glyphs`). */
export const GLYPHS = [
  "house",
  "car",
  "briefcase",
  "pin",
  "sunrise",
  "meal",
  "book",
  "hangul",
  "code",
  "talk",
  "repo",
  "screen",
  "broom",
  "sunset",
  "bed",
  "tools",
  "cup",
  "calendar",
  "bag",
  "ticket",
  "alarm",
  "drops",
  "shirt",
  "moon",
  "smile",
  "bath",
  "bed-made",
] as const

export type Glyph = (typeof GLYPHS)[number]

/** A mode's colour: one of a rainbow of seven, a theme token each (`--mode-<hue>`, C2138). */
export const HUES = [
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "violet",
] as const

export type Hue = (typeof HUES)[number]

/**
 * One node of a version of the tree, as a `modes` record keeps it: a leaf
 * with its `kind`, or a ring under it. Which task is a practice is the
 * basket's (`taskOfPractice`), not a node's.
 */
export type TreeNode = {
  readonly id: string
  /** What the owner calls it, in their words. */
  readonly name: string
  readonly glyph: Glyph
  readonly hue: Hue
  readonly kind?: Kind
  /**
   * A routine (#3845): its ring is its steps in the order they are done,
   * each a task with a target the owner sets (`policy.targets`), ticked on
   * the Now face as they are done.
   */
  readonly routine?: true
  /** Off the dial, and still read wherever a record names it (#3965). */
  readonly hidden?: true
  /** The ring under it; never empty (home refuses an empty one, paulgsc/server#1520). */
  readonly cycle?: ReadonlyArray<TreeNode>
}

/**
 * One version of the tree: its places, and `was`, the paths a kept record
 * may hold that the tree has since turned into a parent, each read as the
 * task it meant (owner's ruling 6, #3845, 2026-12-12: the mapping only
 * adds; C2184), so a record is never rewritten.
 */
export type TreeBody = {
  readonly v: 1
  /** Never empty, as a ring is not. */
  readonly places: ReadonlyArray<TreeNode>
  readonly was: Readonly<Partial<Record<string, string>>>
}

/** The tree an owner who never edits reads. Every ring at most `RING_MAX` long; neighbours differ in hue, the ring wrapping. */
const SEED_PLACES = [
  {
    id: "home",
    name: "Home",
    glyph: "house",
    hue: "orange",
    cycle: [
      {
        id: "wake",
        name: "Getting up",
        glyph: "sunrise",
        hue: "yellow",
        routine: true,
        cycle: [
          {
            id: "in-bed",
            name: "Awake in bed",
            glyph: "alarm",
            hue: "violet",
            kind: "other",
          },
          {
            id: "wash",
            name: "Washing up",
            glyph: "drops",
            hue: "teal",
            kind: "other",
          },
          {
            id: "dress",
            name: "Getting dressed",
            glyph: "shirt",
            hue: "orange",
            kind: "other",
          },
        ],
      },
      {
        id: "eat",
        name: "Eating",
        glyph: "meal",
        hue: "orange",
        kind: "other",
      },
      {
        id: "study",
        name: "Studying",
        glyph: "book",
        hue: "blue",
        cycle: [
          {
            id: "topik",
            name: "TOPIK",
            glyph: "hangul",
            hue: "red",
            kind: "practice",
          },
          {
            id: "rust-rounds",
            name: "Rust Rounds",
            glyph: "code",
            hue: "orange",
            kind: "practice",
          },
          {
            id: "interview",
            name: "Interview prep",
            glyph: "talk",
            hue: "teal",
            kind: "practice",
          },
        ],
      },
      {
        id: "projects",
        name: "My projects",
        glyph: "repo",
        hue: "yellow",
        kind: "work",
      },
      {
        id: "leisure",
        name: "Leisure",
        glyph: "screen",
        hue: "violet",
        kind: "leisure",
      },
      {
        id: "clean",
        name: "Cleaning",
        glyph: "broom",
        hue: "teal",
        kind: "other",
      },
      {
        id: "wind-down",
        name: "Winding down",
        glyph: "sunset",
        hue: "green",
        kind: "leisure",
      },
      {
        id: "sleep",
        name: "Sleep",
        glyph: "bed",
        hue: "red",
        cycle: [
          {
            id: "prepare",
            name: "Getting ready for bed",
            glyph: "moon",
            hue: "blue",
            routine: true,
            cycle: [
              {
                id: "teeth",
                name: "Brushing teeth",
                glyph: "smile",
                hue: "teal",
                kind: "other",
              },
              {
                id: "bathe",
                name: "Bathing",
                glyph: "bath",
                hue: "blue",
                kind: "other",
              },
              {
                id: "clothes",
                name: "Setting out clothes",
                glyph: "shirt",
                hue: "orange",
                kind: "other",
              },
              {
                id: "bed",
                name: "Making the bed",
                glyph: "bed-made",
                hue: "violet",
                kind: "other",
              },
            ],
          },
          {
            id: "asleep",
            name: "Asleep",
            glyph: "bed",
            hue: "red",
            kind: "sleep",
          },
        ],
      },
    ],
  },
  { id: "car", name: "Driving", glyph: "car", hue: "red", kind: "drive" },
  {
    id: "work",
    name: "Work",
    glyph: "briefcase",
    hue: "blue",
    cycle: [
      {
        id: "working",
        name: "Working",
        glyph: "tools",
        hue: "blue",
        kind: "work",
      },
      {
        id: "break",
        name: "A break",
        glyph: "cup",
        hue: "yellow",
        kind: "rest",
      },
    ],
  },
  {
    id: "out",
    name: "Out",
    glyph: "pin",
    hue: "green",
    cycle: [
      {
        id: "appointment",
        name: "An appointment",
        glyph: "calendar",
        hue: "teal",
        kind: "appointment",
      },
      {
        id: "errand",
        name: "An errand",
        glyph: "bag",
        hue: "green",
        kind: "other",
      },
      {
        id: "leisure",
        name: "Out for fun",
        glyph: "ticket",
        hue: "violet",
        kind: "leisure",
      },
    ],
  },
] as const satisfies readonly [TreeNode, ...Array<TreeNode>]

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

type Root = (typeof SEED_PLACES)[number]

/** The seed's leaves with no `kind`: none, or `SEED_KINDS` below fails to compile. */
type Kindless<N> = N extends {
  readonly cycle: infer C extends ReadonlyArray<unknown>
}
  ? Kindless<C[number]>
  : N extends { readonly kind: Kind }
    ? never
    : N

/**
 * Every seed leaf has its kind, held at compile time as `KIND_OF` held it:
 * a task with none would leave `kindOf` nothing to read. Read by nothing.
 */
export const SEED_KINDS: [Kindless<Root>] extends [never] ? true : never = true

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

/** The seed's paths a kept record may hold that the seed turned into a parent. */
const SEED_WAS = {
  "home/wake": "home/wake/in-bed",
  "home/sleep": "home/sleep/asleep",
} as const satisfies Readonly<Record<string, Task>>

/** The seed as one version of the tree. */
export const SEED: TreeBody = { v: 1, places: SEED_PLACES, was: SEED_WAS }

/** One version of the tree, read: every question a reader asks of it. */
export type ModeTree = {
  /** The version read: what an edit starts from, and what the next one is checked against. */
  readonly body: TreeBody
  /** The ring under `mode` (null: the places), in its cycle's order, hidden ones left out; empty under a task. */
  readonly ringOf: (mode: Mode | null) => ReadonlyArray<Mode>
  readonly isTask: (v: unknown) => v is Task
  /** Whether `mode` is a routine: its children are steps done in order. */
  readonly isRoutine: (mode: Mode) => boolean
  /** The routine a task is a step of, or null. */
  readonly routineOf: (task: Task) => Mode | null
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

/** `body` read as a tree. Its paths are its own: a path no record of it names is never asked of it. */
export function treeOf(body: TreeBody): ModeTree {
  const nodes = new Map<string, TreeNode>()
  const walk = (ring: ReadonlyArray<TreeNode>, prefix: string): void => {
    for (const n of ring) {
      const path = `${prefix}${n.id}`
      nodes.set(path, n)
      if (n.cycle !== undefined) walk(n.cycle, `${path}/`)
    }
  }
  walk(body.places, "")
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
  const onDial = (path: Mode): boolean =>
    path.split("/").every((_, i, parts) => {
      const node = nodes.get(parts.slice(0, i + 1).join("/"))
      return node !== undefined && node.hidden !== true
    })
  return {
    body,
    ringOf: (mode): ReadonlyArray<Mode> =>
      mode === null
        ? visible(body.places, "")
        : visible(nodeOf(mode).cycle ?? [], `${mode}/`),
    isTask,
    isRoutine,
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
 * task. A path named in code joins this list in the same change.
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
