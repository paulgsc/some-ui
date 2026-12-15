/**
 * The owner's edits to their tree of modes, in Settings (#3965, C2398): a
 * pure `step` from the tree as it stands and one edit to the tree after it.
 * The editor holds the result as its draft and keeps it with
 * `keepModes` (`keeping.ts`), which refuses a version that breaks a rule
 * (`mode-schema.ts`). Only these edits exist: rename, a new icon or colour,
 * a move along its ring, hide and show, and an add. A mode is added with its
 * first task under it, so no edit makes a ring with nothing on it, which
 * home refuses (paulgsc/server#1520). Nothing is taken away: Clock keeps
 * every mode it has had, so hiding is how one goes.
 */
import { assertNever } from "@some-ui/core-utils"

import type { Glyph, Hue, TreeBody, TreeNode } from "@/lib/clock/mode-basket"
import { OWNERS_MARK } from "@/lib/clock/mode-schema"
import type { Kind } from "@/lib/clock/types"

/**
 * The kinds a task the owner adds may count as: practice is the basket's
 * (`taskOfPractice`), an appointment is a fact of a day, and "unknown" is
 * what Clock says when it can't tell. A policy, moved when the story moves.
 */
export const ADDED_KINDS = [
  "work",
  "leisure",
  "rest",
  "sleep",
  "drive",
  "other",
] as const satisfies ReadonlyArray<
  Exclude<Kind, "practice" | "unknown" | "appointment">
>

export type AddedKind = (typeof ADDED_KINDS)[number]

/** How a mode is drawn and named. */
type Look = {
  readonly name: string
  readonly glyph: Glyph
  readonly hue: Hue
}

/** A node's place in the tree: the ids from its place down to it. */
export type At = ReadonlyArray<string>

export type Edit =
  | { readonly k: "rename"; readonly at: At; readonly name: string }
  | { readonly k: "glyph"; readonly at: At; readonly glyph: Glyph }
  | { readonly k: "hue"; readonly at: At; readonly hue: Hue }
  /**
   * To place `to` on its ring (0 first), the others keeping their order; a
   * place the ring lacks changes nothing. A place, not a step, so an edit
   * taken again over a newer version moves it where the owner saw it go.
   */
  | { readonly k: "move"; readonly at: At; readonly to: number }
  | { readonly k: "hide"; readonly at: At; readonly hidden: boolean }
  /** A task at the end of the ring under `under` (the places when empty). */
  | {
      readonly k: "add-task"
      readonly under: At
      readonly id: string
      readonly look: Look
      readonly kind: AddedKind
    }
  /** A mode at the end of the ring under `under`, holding its first task. */
  | {
      readonly k: "add-mode"
      readonly under: At
      readonly id: string
      readonly look: Look
      readonly first: {
        readonly id: string
        readonly name: string
        readonly kind: AddedKind
      }
    }

/**
 * A new id for a mode the owner adds: `random` (some letters and digits)
 * with the owner's mark, so it never meets a path a later seed adds.
 */
export const ownedId = (random: string): string =>
  `${random.slice(0, 6)}${OWNERS_MARK}`

/** `ring` with the node at `at` changed by `change`, below as well. */
function changed(
  ring: ReadonlyArray<TreeNode>,
  at: At,
  change: (ring: ReadonlyArray<TreeNode>, i: number) => ReadonlyArray<TreeNode>
): ReadonlyArray<TreeNode> {
  const [id, ...below] = at
  const i = ring.findIndex((n) => n.id === id)
  if (i === -1) return ring
  if (below.length === 0) return change(ring, i)
  return ring.map((n, j) =>
    j === i && n.cycle !== undefined
      ? { ...n, cycle: changed(n.cycle, below, change) }
      : n
  )
}

/** `ring` with the node at `i` made `node`. */
const put = (
  ring: ReadonlyArray<TreeNode>,
  i: number,
  node: (n: TreeNode) => TreeNode
): ReadonlyArray<TreeNode> => ring.map((n, j) => (j === i ? node(n) : n))

/** `ring` with `node` at its end, under `under`; the places when it is empty. */
function added(
  ring: ReadonlyArray<TreeNode>,
  under: At,
  node: TreeNode
): ReadonlyArray<TreeNode> {
  if (under.length === 0) return [...ring, node]
  return changed(ring, under, (r, i) =>
    put(r, i, (n) =>
      n.cycle === undefined ? n : { ...n, cycle: [...n.cycle, node] }
    )
  )
}

/** The tree after `edit`, from `body`; an edit at a path the tree lacks changes nothing. */
export function step(body: TreeBody, edit: Edit): TreeBody {
  const at = (
    path: At,
    change: (
      ring: ReadonlyArray<TreeNode>,
      i: number
    ) => ReadonlyArray<TreeNode>
  ): TreeBody => ({ ...body, places: changed(body.places, path, change) })
  switch (edit.k) {
    case "rename": {
      return at(edit.at, (r, i) =>
        put(r, i, (n) => ({ ...n, name: edit.name }))
      )
    }
    case "glyph": {
      return at(edit.at, (r, i) =>
        put(r, i, (n) => ({ ...n, glyph: edit.glyph }))
      )
    }
    case "hue": {
      return at(edit.at, (r, i) => put(r, i, (n) => ({ ...n, hue: edit.hue })))
    }
    case "move": {
      return at(edit.at, (r, i) => {
        const moved = r[i]
        if (!Number.isInteger(edit.to) || edit.to < 0 || edit.to >= r.length)
          return r
        const rest = r.filter((_, k) => k !== i)
        return [...rest.slice(0, edit.to), moved, ...rest.slice(edit.to)]
      })
    }
    case "hide": {
      return at(edit.at, (r, i) =>
        put(r, i, (n) => {
          const { hidden: _, ...shown } = n
          return edit.hidden ? { ...shown, hidden: true } : shown
        })
      )
    }
    case "add-task": {
      const node: TreeNode = { id: edit.id, ...edit.look, kind: edit.kind }
      return { ...body, places: added(body.places, edit.under, node) }
    }
    case "add-mode": {
      const { glyph, hue } = edit.look
      const node: TreeNode = {
        id: edit.id,
        ...edit.look,
        cycle: [
          {
            id: edit.first.id,
            name: edit.first.name,
            glyph,
            hue,
            kind: edit.first.kind,
          },
        ],
      }
      return { ...body, places: added(body.places, edit.under, node) }
    }
    default: {
      return assertNever(edit)
    }
  }
}

/**
 * The deepest ring `under` still reaches in `body`: `under` itself, or the
 * nearest mode above it the tree still has with a ring, or the places. So a
 * screen open on a mode an undone edit added falls back to where it was.
 */
export function reached(body: TreeBody, under: At): At {
  for (let n = under.length; n > 0; n--)
    if (ringAt(body, under.slice(0, n)) !== null) return under.slice(0, n)
  return []
}

/** The ring under `under` in `body` (the places when it is empty), or null when it has none. */
export function ringAt(
  body: TreeBody,
  under: At
): ReadonlyArray<TreeNode> | null {
  let ring: ReadonlyArray<TreeNode> | undefined = body.places
  for (const id of under) ring = ring?.find((n) => n.id === id)?.cycle
  return ring ?? null
}
