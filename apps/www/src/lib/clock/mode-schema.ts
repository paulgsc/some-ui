/**
 * Whether a version of the owner's tree of modes may follow the one before
 * it (#3965, C2398), as one closed family of refusals. Some are rules of an
 * edit, held when a version is saved (`versionRecord`):
 *
 * - every name says something (`no-name`) and fits (`long-name`);
 * - on a ring, neighbours differ in hue, wrapping (`same-hue`), and a ring
 *   holds at most `RING_MAX` (`full`), hidden ones not counted;
 * - the version fits in one record home keeps (`size`);
 * - each mode or task the owner adds has an id with their mark (`OWNERS_MARK`), one
 *   no seed id has (`shape`), so a mode of theirs never shares a path with
 *   one a later seed adds (C2400); never held on read, where a version may
 *   hold a newer seed's mode, which has none.
 *
 * The rest keep the record (CLAUDE.md, "Never lose the record") and keep
 * every reader safe: held when a version is saved, and again when it is
 * read (`ON_READ`), whatever the code reading it:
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
 * A task's kind is a guard on the record, not only policy: readers name and
 * count a past record by the tree as it is now (C2399), so a kind changed
 * would re-read history. Which glyphs, hues and kinds a kept version uses is
 * read against the basket by `treeBodyOf`: a version that uses one this
 * phone lacks is a newer phone's (`basket`), kept and left unread. A saved
 * version is read as it was saved, through the seed's steps alone
 * (`seedStepped`, C2400). Pure.
 */
import type { Stamp } from "@/lib/clock/day"
import type { Hue, TreeBody, TreeNode } from "@/lib/clock/mode-basket"
import { GLYPHS, HUES, RING_MAX } from "@/lib/clock/mode-basket"
import { ANCHORS, practiceOf, treeOf } from "@/lib/clock/modes"
import type { ClockRecord, ModesBody } from "@/lib/clock/record"
import {
  bytesOf,
  HOME_RECORD_BYTES,
  isKind,
  isModesBody,
  oneOf,
  WORD_MAX,
} from "@/lib/clock/record"
import type { Kind } from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"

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
  /** More than home keeps in one record. */
  | { readonly k: "size" }
  /** Saved by a phone whose basket has an icon, colour or kind this one lacks. */
  | { readonly k: "basket" }

/** The rules a kept version is read by again, whatever the code reading it. */
const ON_READ: ReadonlySet<Refusal["k"]> = new Set([
  "kept",
  "kind",
  "was",
  "shape",
  "routine",
  "practice",
  "empty",
  "anchor",
])

/**
 * What an id the owner adds holds, and no seed id does (`modes.test.ts`):
 * the editor makes each from a few letters of its own and this mark.
 */
export const OWNERS_MARK = "."

const isGlyph = oneOf(GLYPHS)
const isHue = oneOf(HUES)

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

/** Every ring of `body`: under whose path (null for the places), and what is on it. */
function ringsOf(body: TreeBody): ReadonlyArray<{
  readonly under: string | null
  readonly ring: ReadonlyArray<TreeNode>
}> {
  const out: Array<{ under: string | null; ring: ReadonlyArray<TreeNode> }> = [
    { under: null, ring: body.places },
  ]
  for (const [path, n] of treeOf(body).nodes)
    if (n.cycle !== undefined) out.push({ under: path, ring: n.cycle })
  return out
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
  const tree = treeOf(next)
  const nameAt = (path: string): string => tree.nodes.get(path)?.name ?? path
  if ([...tree.nodes.values()].some((n) => n.name.trim() === ""))
    out.push({ k: "no-name" })
  for (const n of tree.nodes.values())
    if (n.name.length > WORD_MAX) out.push({ k: "long-name", name: n.name })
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
  for (const [path, n] of tree.nodes) {
    const practice = tree.isTask(path) ? practiceOf(path) : null
    if (!kindMoved.has(path) && (n.kind === "practice") !== (practice !== null))
      out.push({ k: "practice", name: n.name })
    if (tree.isMode(path) && tree.onDial(path) && !reachesTask(n))
      out.push({ k: "empty", name: n.name })
    if (n.routine === true && n.cycle?.some((c) => c.cycle !== undefined))
      out.push({ k: "routine", name: n.name })
  }
  return out
}

/**
 * The rules `next` breaks as an edit of `prev`, the tree the owner sees: its
 * own (`within`), the record's (every earlier path kept, a task with its
 * kind, `was` only grown, the anchors on the dial), and the owner's mark on
 * each mode added. None: it may be kept, and it holds.
 */
export const refusalsOf = (
  prev: TreeBody,
  next: TreeBody
): ReadonlyArray<Refusal> => rulesOf(prev, next, new Map(), true)

/**
 * The rules `next` breaks after `prev`. `ever`: each path any version saved
 * before held, with its name, each still there (hidden or not), so a version
 * left unread still binds every one after it. `marked`: whether a mode added
 * must carry the owner's mark, an edit's rule; a version read may hold a
 * newer seed's mode, which has none.
 */
function rulesOf(
  prev: TreeBody,
  next: TreeBody,
  ever: ReadonlyMap<string, string>,
  marked: boolean
): ReadonlyArray<Refusal> {
  const out: Array<Refusal> = []
  const before = treeOf(prev).nodes
  const tree = treeOf(next)
  const after = tree.nodes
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
  for (const [path, name] of ever)
    if (!before.has(path) && !after.has(path)) out.push({ k: "kept", name })
  out.push(...within(next, kindMoved))
  if (
    Object.entries(prev.was).some(
      ([from, to]) => to !== undefined && next.was[from] !== to
    )
  )
    out.push({ k: "was" })
  for (const path of ANCHORS)
    if (!tree.isMode(path) || !tree.onDial(path))
      out.push({ k: "anchor", name: after.get(path)?.name ?? path })
  // A mode added without the owner's mark could share a path with one a
  // later seed adds; one home refuses: each said once, as a shape, and only
  // when no rule above says why.
  const unmarked =
    marked &&
    [...after.keys()].some(
      (path) =>
        !before.has(path) &&
        !(path.split("/").at(-1) ?? "").includes(OWNERS_MARK)
    )
  if ((unmarked || !isModesBody(next)) && !out.some((r) => r.k === "long-name"))
    out.push({ k: "shape" })
  return out
}

/** Each path `body` holds, with its name, as kept (whatever its basket). */
export function pathsOf(body: ModesBody): ReadonlyMap<string, string> {
  const out = new Map<string, string>()
  const walk = (ring: ReadonlyArray<KeptNode>, prefix: string): void => {
    for (const n of ring) {
      out.set(`${prefix}${n.id}`, n.name)
      if (n.cycle !== undefined) walk(n.cycle, `${prefix}${n.id}/`)
    }
  }
  walk(body.places, "")
  return out
}

/**
 * Why a kept version can't be read after `held`, the version read before it
 * (the seed for the first), with every path any version before it held
 * (`ever`): the rules that keep the record and every reader safe (`ON_READ`),
 * never an edit's (hues, ring sizes, names), which held when it was saved
 * and a later Clock may have moved. None: it is read.
 */
export const unreadBy = (
  held: TreeBody,
  next: TreeBody,
  ever: ReadonlyMap<string, string>
): ReadonlyArray<Refusal> =>
  rulesOf(held, next, ever, false).filter((r) => ON_READ.has(r.k))

/**
 * The record that keeps `next` as the version after `prev`, the tree the
 * owner sees (`policy.modes.body`), on the day it is saved, under the
 * stamp's id; or why it can't be (nothing kept). A record it makes is one
 * `isClockRecord` reads and home keeps, never past home's cap (`size`).
 */
export function versionRecord(
  prev: TreeBody,
  next: TreeBody,
  stamp: Stamp
):
  | { readonly k: "record"; readonly record: ClockRecord }
  | { readonly k: "refused"; readonly refusals: ReadonlyArray<Refusal> } {
  const record: ClockRecord = {
    id: stamp.id,
    kind: "modes",
    day: dayOf(stamp.now),
    recordedAt: stamp.at,
    body: next,
  }
  const refusals = [
    ...refusalsOf(prev, next),
    ...(bytesOf(record) > HOME_RECORD_BYTES ? [{ k: "size" } as const] : []),
  ]
  return refusals.length > 0
    ? { k: "refused", refusals }
    : { k: "record", record }
}
