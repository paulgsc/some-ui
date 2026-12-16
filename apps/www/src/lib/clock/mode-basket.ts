/**
 * The basket Clock's modes are built from (#3965, C2398): the glyphs drawn
 * in code, the seven hues, and the most a ring holds, with the shape one
 * version of a tree keeps (`TreeBody`). A new glyph or hue is a pull
 * request: it is drawn by code, and home learns nothing of it (C1753).
 */
import type { Kind } from "@/lib/clock/types"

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
 * basket's (`taskOfPractice` in `./modes`), not a node's.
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

/** The most a ring holds: twelve, a clock's face. */
export const RING_MAX = 12
