/** A sample week: shifts 09:00–17:00 on weekdays, the weekend off, a Niners game on Sunday at 13:25. */
import type { TreeBody, TreeNode } from "@/lib/clock/mode-basket"
import { SEED } from "@/lib/clock/mode-seed"
import type { ModeTree } from "@/lib/clock/modes"
import { treeOf } from "@/lib/clock/modes"
import type { World } from "@/lib/clock/observed"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type {
  CheckIn,
  Day,
  Facts,
  Happened,
  Minute,
  Shift,
} from "@/lib/clock/types"
import { DAY, weekday } from "@/lib/clock/types"

/** Minute `hh:mm` of `day`. */
export const at = (day: Day, hh: number, mm = 0): Minute =>
  day * DAY + hh * 60 + mm

export const SUNDAY: Day = 6

export function facts(over: Partial<Facts> = {}): Facts {
  return {
    alarmOn: () => null,
    shiftOn: (day: Day): Shift | null => {
      return weekday(day) < 5
        ? { from: at(day, 9), until: at(day, 17), source: "timesheet" }
        : null
    },
    events: [],
    games: [
      {
        id: "g1",
        label: "Niners game",
        kickoff: at(SUNDAY, 13, 25),
        minutes: 210,
      },
    ],
    ...over,
  }
}

const NOTHING: Happened = {
  recorded: [],
  checkIns: [],
  skips: [],
  dropped: [],
  sensed: { car: [], home: [] },
  marks: [],
  phoneUse: [],
}

export function world(
  now: Minute,
  happened: Partial<Happened> = {},
  over: Partial<Facts> = {}
): World {
  return {
    facts: facts(over),
    happened: { ...NOTHING, ...happened },
    policy: CLOCK_POLICY,
    now,
  }
}

let seq = 0
/** A check-in, given a fresh `seq` unless one is passed. */
export function said(
  c: Omit<CheckIn, "seq" | "via" | "recordedAt"> & Partial<CheckIn>
): CheckIn {
  return { via: "tap", recordedAt: c.from, seq: ++seq, ...c }
}

/** Every ordering of `xs`. */
export function orderings<T>(xs: ReadonlyArray<T>): Array<Array<T>> {
  if (xs.length <= 1) return [[...xs]]
  return xs.flatMap((x, i) =>
    orderings([...xs.slice(0, i), ...xs.slice(i + 1)]).map((rest) => [
      x,
      ...rest,
    ])
  )
}

/** `body` with the node at `path` changed by `edit` (null: taken away); a path the tree lacks throws. */
export function edited(
  body: TreeBody,
  path: string,
  edit: (n: TreeNode) => TreeNode | null
): TreeBody {
  const hit = { found: false }
  const [head, ...rest] = path.split("/")
  const walk = (
    ring: ReadonlyArray<TreeNode>,
    id: string | undefined,
    below: ReadonlyArray<string>
  ): ReadonlyArray<TreeNode> =>
    ring.flatMap((n) => {
      if (n.id !== id) return [n]
      if (below.length === 0) {
        hit.found = true
        const out = edit(n)
        return out === null ? [] : [out]
      }
      const [next, ...more] = below
      return n.cycle === undefined
        ? [n]
        : [{ ...n, cycle: walk(n.cycle, next, more) }]
    })
  const places = walk(body.places, head, rest)
  if (!hit.found) throw new Error(`no node at ${path}`)
  return { ...body, places }
}

/** The seed, read, with the node at each of `paths` hidden. */
export const hide = (...paths: ReadonlyArray<string>): ModeTree =>
  treeOf(
    paths.reduce(
      (body, path) => edited(body, path, (n) => ({ ...n, hidden: true })),
      SEED
    )
  )

/** A small random number source, the same each run. */
export function random(seed: number): () => number {
  let s = seed
  return () => {
    s = (s * 1_103_515_245 + 12_345) % 2_147_483_648
    return s / 2_147_483_648
  }
}

/** One of `xs`, by `next`. */
export const pickWith =
  (next: () => number) =>
  <T>(xs: ReadonlyArray<T>): T => {
    const x = xs[Math.floor(next() * xs.length)]
    if (x === undefined) throw new Error("nothing to pick from")
    return x
  }
