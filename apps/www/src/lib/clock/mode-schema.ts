import type { Stamp } from "@/lib/clock/day"
/**
 * Whether a version of the owner's tree of modes may follow the one before
 * it (#3965, C2398), as one closed family of refusals, each a rule the tree
 * has held since it was code (`modes.test.ts`, MD1) or one that keeps the
 * record (CLAUDE.md, "Never lose the record"):
 *
 * - every glyph, hue and kind comes from the basket (`newer`: a
 *   version saved by a phone whose basket has more);
 * - every name says something (`no-name`);
 * - on a ring, neighbours differ in hue, wrapping (`same-hue`), and a ring
 *   holds at most `RING_MAX` (`full`), hidden ones not counted;
 * - a task is practice exactly where a practice's task is (`practice`,
 *   `taskOfPractice`);
 * - every mode on the dial has a task on the dial under it (`empty`), so
 *   the dial never opens an empty ring;
 * - every earlier path is still there, hidden rather than gone, never moved
 *   (`kept`), with its kind (`kind`), and every old path still reads as the
 *   task it did (`was`), so the newest version alone reads every record;
 * - the paths code names stay on the dial (`anchor`).
 *
 * A task's kind never changing is policy, not a guard on the record: past
 * records read their kind from the version they were folded by, so a later
 * story may let it change (C2398). Pure.
 */
import type { Hue, TreeBody, TreeNode } from "@/lib/clock/mode-basket"
import { GLYPHS, HUES, RING_MAX } from "@/lib/clock/mode-basket"
import type { Mode } from "@/lib/clock/modes"
import { ANCHORS, parentOf, practiceOf, treeOf } from "@/lib/clock/modes"
import type { ClockRecord, ModesBody } from "@/lib/clock/record"
import type { Kind } from "@/lib/clock/types"
import { dayOf, KINDS } from "@/lib/clock/types"

/** Why a version can't follow the one before it, by the names the owner gave. */
export type Refusal =
  | { readonly k: "newer" }
  | { readonly k: "no-name" }
  | {
      readonly k: "same-hue"
      readonly hue: Hue
      readonly names: readonly [string, string]
    }
  /** `under`: the ring's mode by name, or null for the places. */
  | { readonly k: "full"; readonly under: string | null }
  | { readonly k: "practice"; readonly name: string }
  /** A mode on the dial with no task on the dial under it. */
  | { readonly k: "empty"; readonly name: string }
  | { readonly k: "kept"; readonly name: string }
  | { readonly k: "kind"; readonly name: string; readonly was: Kind }
  | { readonly k: "was" }
  | { readonly k: "anchor"; readonly name: string }

const oneOf =
  <T extends string>(values: ReadonlyArray<T>) =>
  (v: string | undefined): v is T =>
    values.some((x) => x === v)

const isGlyph = oneOf(GLYPHS)
const isHue = oneOf(HUES)
const isKind = oneOf(KINDS)

type KeptNode = ModesBody["places"][number]

/** `node` with its words read as the basket's, or null when one isn't. */
function nodeOf(node: KeptNode): TreeNode | null {
  // A kept `practice` is not read: which task is one is the basket's.
  const { glyph, hue, kind, cycle } = node
  if (!isGlyph(glyph) || !isHue(hue)) return null
  if (kind !== undefined && !isKind(kind)) return null
  const ring = cycle?.map(nodeOf)
  if (ring?.some((n) => n === null) === true) return null
  return {
    id: node.id,
    name: node.name,
    glyph,
    hue,
    ...(kind === undefined ? {} : { kind }),
    ...(node.routine === undefined ? {} : { routine: true }),
    ...(node.hidden === undefined ? {} : { hidden: true }),
    ...(ring === undefined ? {} : { cycle: ring.filter((n) => n !== null) }),
  }
}

/** A kept version read as a tree's body, or null when it holds a word this phone's basket lacks. */
export function treeBodyOf(body: ModesBody): TreeBody | null {
  const places = body.places.map(nodeOf)
  return places.some((n) => n === null)
    ? null
    : {
        v: 1,
        places: places.filter((n) => n !== null),
        was: body.was,
      }
}

/** Every node of `body` by its path, depth first, each ring in its order. */
function nodesOf(body: TreeBody): ReadonlyMap<string, TreeNode> {
  const out = new Map<string, TreeNode>()
  const walk = (ring: ReadonlyArray<TreeNode>, prefix: string): void => {
    for (const n of ring) {
      out.set(`${prefix}${n.id}`, n)
      if (n.cycle !== undefined) walk(n.cycle, `${prefix}${n.id}/`)
    }
  }
  walk(body.places, "")
  return out
}

/** Every ring of `body`: under whose path (null for the places), and what is on it. */
function ringsOf(body: TreeBody): ReadonlyArray<{
  readonly under: string | null
  readonly ring: ReadonlyArray<TreeNode>
}> {
  const out: Array<{ under: string | null; ring: ReadonlyArray<TreeNode> }> = [
    { under: null, ring: body.places },
  ]
  for (const [path, n] of nodesOf(body))
    if (n.cycle !== undefined) out.push({ under: path, ring: n.cycle })
  return out
}

/** Whether `path`, and every mode above it, is on the dial in `nodes`. */
const onDial = (nodes: ReadonlyMap<string, TreeNode>, path: Mode): boolean => {
  for (let m: Mode | null = path; m !== null; m = parentOf(m))
    if (nodes.get(m)?.hidden === true) return false
  return true
}

/** Whether `n` is a task, or has one on the dial under it. */
const reachesTask = (n: TreeNode): boolean =>
  n.cycle === undefined ||
  n.cycle.some((c) => c.hidden !== true && reachesTask(c))

/** The rules `next` breaks within itself: names, hues, rings and practices. */
function within(next: TreeBody): ReadonlyArray<Refusal> {
  const out: Array<Refusal> = []
  const nodes = nodesOf(next)
  const nameAt = (path: string): string => nodes.get(path)?.name ?? path
  if ([...nodes.values()].some((n) => n.name.trim() === ""))
    out.push({ k: "no-name" })
  for (const { under, ring } of ringsOf(next)) {
    const shown = ring.filter((n) => n.hidden !== true)
    if (shown.length > RING_MAX)
      out.push({ k: "full", under: under === null ? null : nameAt(under) })
    if (shown.length > 1)
      shown.forEach((n, i) => {
        const after = shown[(i + 1) % shown.length]
        if (after !== n && after.hue === n.hue)
          out.push({ k: "same-hue", hue: n.hue, names: [n.name, after.name] })
      })
  }
  const tree = treeOf(next)
  for (const [path, n] of nodes) {
    const practice = tree.isTask(path) ? practiceOf(path) : null
    if ((n.kind === "practice") !== (practice !== null))
      out.push({ k: "practice", name: n.name })
    if (tree.isMode(path) && onDial(nodes, path) && !reachesTask(n))
      out.push({ k: "empty", name: n.name })
  }
  return out
}

/**
 * The rules `next` breaks, as a version after `prev`: its own (`within`),
 * and the record's (every earlier path kept with its kind, `was` only
 * grown, the anchors on the dial). None: it may be kept, and it holds.
 */
export function refusalsOf(
  prev: TreeBody,
  next: TreeBody
): ReadonlyArray<Refusal> {
  const out: Array<Refusal> = [...within(next)]
  const before = nodesOf(prev)
  const after = nodesOf(next)
  for (const [path, was] of before) {
    const now = after.get(path)
    if (now === undefined) out.push({ k: "kept", name: was.name })
    else if (was.kind !== now.kind && was.kind !== undefined)
      out.push({ k: "kind", name: now.name, was: was.kind })
  }
  if (
    Object.entries(prev.was).some(
      ([from, to]) => to !== undefined && next.was[from] !== to
    )
  )
    out.push({ k: "was" })
  for (const path of ANCHORS)
    if (!after.has(path) || !onDial(after, path))
      out.push({ k: "anchor", name: after.get(path)?.name ?? path })
  return out
}

/**
 * The record that keeps `next` as the version after `prev`, on the day it is
 * saved, under the stamp's id; or why it can't be (nothing kept).
 */
export function versionRecord(
  prev: TreeBody,
  next: TreeBody,
  stamp: Stamp
):
  | { readonly k: "record"; readonly record: ClockRecord }
  | { readonly k: "refused"; readonly refusals: ReadonlyArray<Refusal> } {
  const refusals = refusalsOf(prev, next)
  return refusals.length > 0
    ? { k: "refused", refusals }
    : {
        k: "record",
        record: {
          id: stamp.id,
          kind: "modes",
          day: dayOf(stamp.now),
          recordedAt: stamp.at,
          body: next,
        },
      }
}
