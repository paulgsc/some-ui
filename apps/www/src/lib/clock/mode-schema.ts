/**
 * Whether a version of the owner's tree of modes may follow the one before
 * it (#3965, C2398), as one closed family of refusals. Some are rules the
 * tree has held since it was code (`modes.test.ts`, MD1), held when a
 * version is saved:
 *
 * - every name says something (`no-name`) and fits (`long-name`);
 * - on a ring, neighbours differ in hue, wrapping (`same-hue`), and a ring
 *   holds at most `RING_MAX` (`full`), hidden ones not counted;
 * - each mode the owner adds has an id with their mark (`OWNERS_MARK`), one
 *   no seed id has (`shape`), so a mode of theirs never shares a path with
 *   one a later seed adds, on any phone or Clock (C2400).
 *
 * The rest keep the record (CLAUDE.md, "Never lose the record") and keep
 * every reader safe, held when a version is saved and again when it is read
 * (`keepsAfter` between the versions as saved, `readable` of what a reader
 * gets), whatever the code that reads it:
 *
 * - its shape is one home keeps (`shape`, `isModesBody`);
 * - a routine's steps are tasks (`routine`), as its checklist, its targets
 *   and its reminders read them;
 * - a task is practice exactly where a practice's task is (`practice`,
 *   `taskOfPractice`);
 * - every mode on the dial has a task on the dial under it (`empty`), so
 *   the dial never opens an empty ring;
 * - every earlier path is still there, hidden rather than gone, never moved
 *   (`kept`), a task with its kind and never made a mode with modes under it
 *   (`kind`), and every old path still reads as the task it did (`was`), so
 *   the newest version alone reads every record;
 * - the paths code names stay on the dial (`anchor`).
 *
 * Which glyphs, hues and kinds a kept version uses is read against the
 * basket by `treeBodyOf`: a version that uses one this phone lacks is not
 * read. A task's kind never changing is policy, not a guard on the record:
 * past records read their kind from the version they were folded by, so a
 * later story may let it change (C2398). Pure.
 */
import type { Stamp } from "@/lib/clock/day"
import type { Hue, TreeBody, TreeNode } from "@/lib/clock/mode-basket"
import { GLYPHS, HUES, RING_MAX } from "@/lib/clock/mode-basket"
import { SEED } from "@/lib/clock/mode-seed"
import type { Mode } from "@/lib/clock/modes"
import { ANCHORS, parentOf, practiceOf, treeOf } from "@/lib/clock/modes"
import type { ClockRecord, ModesBody } from "@/lib/clock/record"
import { isModesBody } from "@/lib/clock/record"
import type { Kind } from "@/lib/clock/types"
import { dayOf, KINDS } from "@/lib/clock/types"

/** Why a version can't follow the one before it, by the names the owner gave. */
export type Refusal =
  | { readonly k: "no-name" }
  | { readonly k: "long-name"; readonly name: string }
  | {
      readonly k: "same-hue"
      readonly hue: Hue
      readonly names: readonly [string, string]
    }
  /** `under`: the ring's mode by name, or null for the places. */
  | { readonly k: "full"; readonly under: string | null }
  /** A routine holding a mode with modes under it, where its steps are tasks. */
  | { readonly k: "routine"; readonly name: string }
  /** A shape home would not keep, which no edit in Settings makes. */
  | { readonly k: "shape" }
  | { readonly k: "practice"; readonly name: string }
  /** A mode on the dial with no task on the dial under it. */
  | { readonly k: "empty"; readonly name: string }
  | { readonly k: "kept"; readonly name: string }
  /** A task whose kind changed (`was`), or (`ring`) that was made a mode with modes under it. */
  | {
      readonly k: "kind"
      readonly name: string
      readonly was: Kind
      readonly ring: boolean
    }
  | { readonly k: "was" }
  | { readonly k: "anchor"; readonly name: string }

/** What a version as saved must keep of the one before it, read again whatever the code. */
const KEPT_ON_READ: ReadonlySet<Refusal["k"]> = new Set(["kept", "kind", "was"])

/** What the tree a reader gets must hold, read again whatever the code. */
const SAFE_ON_READ: ReadonlySet<Refusal["k"]> = new Set([
  "shape",
  "routine",
  "practice",
  "empty",
  "anchor",
])

/**
 * What an id the owner adds holds, and no seed id does (`modes.test.ts`):
 * the editor makes each as a word from the name, this mark, and a few
 * letters of its own.
 */
export const OWNERS_MARK = "."

/** The longest name a mode keeps, in UTF-16 units: home's word (paulgsc/server#1520). */
const NAME_MAX = 64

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

/**
 * `have` with each node `want` holds that it lacks added at the end of its
 * ring, below as well. A routine the seed grew a mode with modes under is read
 * as a mode, since its steps are no longer all tasks (`routine`); the version
 * stays read.
 */
function grafted(
  have: ReadonlyArray<TreeNode>,
  want: ReadonlyArray<TreeNode>
): ReadonlyArray<TreeNode> {
  const kept = have.map((h) => {
    const w = want.find((x) => x.id === h.id)
    if (w?.cycle === undefined || h.cycle === undefined) return h
    const cycle = grafted(h.cycle, w.cycle)
    const grew = cycle.some(
      (n) => n.cycle !== undefined && !h.cycle?.some((x) => x.id === n.id)
    )
    if (h.routine !== true || !grew) return { ...h, cycle }
    const { routine: _, ...mode } = h
    return { ...mode, cycle }
  })
  return [...kept, ...want.filter((w) => !have.some((h) => h.id === w.id))]
}

/** `ring` with the node at `path` (its ids) and every node above it on the dial. */
function shown(
  ring: ReadonlyArray<TreeNode>,
  path: ReadonlyArray<string>
): ReadonlyArray<TreeNode> {
  const [id, ...below] = path
  return ring.map((n) => {
    if (n.id !== id) return n
    const { hidden: _, ...on } = n
    return n.cycle === undefined || below.length === 0
      ? on
      : { ...on, cycle: shown(n.cycle, below) }
  })
}

/**
 * `body` as the code reading it needs it: each path the seed holds that it
 * lacks, added at the end of its ring (a mode the seed grew since it was
 * saved, as My projects was, #3963), each path code names back on the dial,
 * and the seed's old paths read as the seed reads them. So a version saved
 * by an older Clock is read by a newer one, never dropped for what the seed
 * learned after it.
 */
export function withSeed(body: TreeBody, seed: TreeBody = SEED): TreeBody {
  let places = grafted(body.places, seed.places)
  for (const path of ANCHORS) places = shown(places, path.split("/"))
  return { v: 1, places, was: { ...seed.was, ...body.was } }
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

/** The rules `next` breaks within itself; `kindMoved`: paths whose kind refusal already says it. */
function within(
  next: TreeBody,
  kindMoved: ReadonlySet<string>
): ReadonlyArray<Refusal> {
  const out: Array<Refusal> = []
  const nodes = nodesOf(next)
  const nameAt = (path: string): string => nodes.get(path)?.name ?? path
  if ([...nodes.values()].some((n) => n.name.trim() === ""))
    out.push({ k: "no-name" })
  for (const n of nodes.values())
    if (n.name.length > NAME_MAX) out.push({ k: "long-name", name: n.name })
  for (const { under, ring } of ringsOf(next)) {
    const on = ring.filter((n) => n.hidden !== true)
    if (on.length > RING_MAX)
      out.push({ k: "full", under: under === null ? null : nameAt(under) })
    // Two on a ring are neighbours once, not once each way round.
    const pairs = on.length === 2 ? 1 : on.length > 2 ? on.length : 0
    for (let i = 0; i < pairs; i++) {
      const n = on[i]
      const after = on[(i + 1) % on.length]
      if (after.hue === n.hue)
        out.push({ k: "same-hue", hue: n.hue, names: [n.name, after.name] })
    }
  }
  const tree = treeOf(next)
  for (const [path, n] of nodes) {
    const practice = tree.isTask(path) ? practiceOf(path) : null
    if (!kindMoved.has(path) && (n.kind === "practice") !== (practice !== null))
      out.push({ k: "practice", name: n.name })
    if (tree.isMode(path) && onDial(nodes, path) && !reachesTask(n))
      out.push({ k: "empty", name: n.name })
    if (n.routine === true && n.cycle?.some((c) => c.cycle !== undefined))
      out.push({ k: "routine", name: n.name })
  }
  return out
}

/**
 * The rules `next` breaks, as a version after `prev`: its own (`within`),
 * and the record's (every earlier path kept, a task with its kind, `was`
 * only grown, the anchors on the dial). None: it may be kept, and it holds.
 */
export function refusalsOf(
  prev: TreeBody,
  next: TreeBody
): ReadonlyArray<Refusal> {
  const out: Array<Refusal> = []
  const before = nodesOf(prev)
  const after = nodesOf(next)
  const kindMoved = new Set<string>()
  for (const [path, was] of before) {
    const now = after.get(path)
    if (now === undefined) out.push({ k: "kept", name: was.name })
    else if (was.kind !== undefined && was.kind !== now.kind) {
      kindMoved.add(path)
      out.push({
        k: "kind",
        name: now.name,
        was: was.kind,
        ring: now.cycle !== undefined,
      })
    }
  }
  out.push(...within(next, kindMoved))
  if (
    Object.entries(prev.was).some(
      ([from, to]) => to !== undefined && next.was[from] !== to
    )
  )
    out.push({ k: "was" })
  for (const path of ANCHORS)
    if (!after.has(path) || !onDial(after, path))
      out.push({ k: "anchor", name: after.get(path)?.name ?? path })
  // A mode added without the owner's mark could share a path with one a
  // later seed adds; one home refuses: each said once, as a shape, and only
  // when no rule above says why.
  const unmarked = [...after.keys()].some(
    (path) =>
      !before.has(path) && !(path.split("/").at(-1) ?? "").includes(OWNERS_MARK)
  )
  if ((unmarked || !isModesBody(next)) && !out.some((r) => r.k === "long-name"))
    out.push({ k: "shape" })
  return out
}

/**
 * Whether `next` keeps the record of `prev`, both as saved: every path kept,
 * a task with its kind, old paths read as they were. Never the rules of an
 * edit (hues, ring sizes, names), which held when it was saved and a later
 * Clock may have moved, nor what today's seed adds (`withSeed`), which no
 * saved version could have known.
 */
export const keepsAfter = (prev: TreeBody, next: TreeBody): boolean =>
  refusalsOf(prev, next).every((r) => !KEPT_ON_READ.has(r.k))

/** Whether `view`, the tree a reader gets, is safe to read: its shape, routines, practice, rings and anchors. */
export const readable = (view: TreeBody): boolean =>
  refusalsOf(view, view).every((r) => !SAFE_ON_READ.has(r.k))

/**
 * The record that keeps `next` as the version after `prev`, the tree the
 * owner sees (`policy.modes.body`: the held version through today's seed,
 * so every seed path is in it, and only a mode the owner adds is new), on
 * the day it is saved, under the stamp's id; or why it can't be (nothing kept). A record
 * it makes is one `isClockRecord` reads and home keeps.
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
