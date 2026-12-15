/**
 * Sittings (CLK15): the stretches the owner spent on an affordance, from its
 * `left`s, as Clock counts practice. Pure over the rows home serves.
 *
 * Per pipeline, affordance and surface, in `at` order, a sitting runs from
 * the first `left`'s `startedAt` to the last one's `at`:
 *
 * - a `left` whose `next` stays in the affordance (`nextStep`: `within` or
 *   `again`) carries the sitting on;
 * - one whose `next` leaves it (`out`) ends it;
 * - one with no `next` (the app put away) pauses it: the affordance's next
 *   `left`, if its place came on within `rejoinMs` of that `at`, carries
 *   the same sitting on, and otherwise the sitting ended there.
 *
 * A `left` under a different way in (`entry`, RD3b) than its sitting's
 * begins a sitting of its own: practice reached again another way is its own
 * sitting, never credited to the way in before it. One that names none
 * carries on whichever is open, since home holds no way in for it.
 *
 * A carried-on sitting whose next `left` began more than `rejoinMs` after
 * the last ended too: rows between them were lost, so what happened in the
 * gap is not known. A sitting's `ending` is the furthest any of its places
 * reached under the flow (`flowEnding`), null for an affordance that is no
 * flow. Rows of an
 * affordance the registry doesn't list, or has retired, and rows whose
 * times don't read, are left out.
 *
 * Promise CLS1: held by `__tests__/sittings.test.ts`.
 */
import type { EngagementEvent, Surface } from "@engagement/lib/events"
import type { FlowEnding } from "@engagement/lib/flow"
import { flowEnding, nextStep } from "@engagement/lib/flow"
import type { Affordance, Pipeline } from "@engagement/lib/registry"
import { findAffordance } from "@engagement/lib/registry"

/** A `left` as home serves it: the event, without its kind. */
export type SittingLeft = Omit<
  Extract<EngagementEvent, { kind: "left" }>,
  "kind"
>

/** A stretch on one affordance, from its first place on screen to its last left. */
export type Sitting = {
  readonly pipeline: string
  readonly affordance: string
  readonly surface: Surface
  /** The first `left`'s `startedAt` (ISO 8601). */
  readonly from: string
  /** The last `left`'s `at` (ISO 8601). */
  readonly until: string
  /** The place its last `left` named. */
  readonly place: string
  /**
   * The furthest any of its places reached under the flow (finished, then
   * exercised, then part-way): a card said and then left by Next, or a set
   * whose summary led to the next set, got as far as that, wherever the
   * sitting was last left. Null when the affordance has no flow.
   */
  readonly ending: FlowEnding | null
  /**
   * The way in it began under (`entered`'s `entry`): the first of its
   * `left`s to name one. Absent when none did, which says the way in is not
   * known, never that it was direct.
   */
  readonly entry?: string
}

type Row = {
  readonly left: SittingLeft
  readonly startedMs: number
  readonly atMs: number
}

/** A sitting being read: going on, or paused when the app was put away. */
type Open = {
  readonly first: Row
  readonly last: Row
  readonly ending: FlowEnding | null
  readonly entry: string | undefined
}

const RANK: Record<FlowEnding, number> = {
  "part-way": 0,
  exercised: 1,
  finished: 2,
}

/** The further of two endings. */
const further = (
  a: FlowEnding | null,
  b: FlowEnding | null
): FlowEnding | null =>
  a === null ? b : b === null ? a : RANK[b] > RANK[a] ? b : a

/** The sittings `lefts` hold, under `pipelines`, earliest first. */
export function sittingsOf(
  lefts: ReadonlyArray<SittingLeft>,
  pipelines: ReadonlyArray<Pipeline>,
  rejoinMs: number
): ReadonlyArray<Sitting> {
  const groups = new Map<string, { affordance: Affordance; rows: Array<Row> }>()
  for (const left of lefts) {
    const affordance = findAffordance(
      pipelines,
      left.pipeline,
      left.affordance,
      left.surface
    )
    const startedMs = Date.parse(left.startedAt)
    const atMs = Date.parse(left.at)
    if (
      affordance === undefined ||
      affordance.retired === true ||
      Number.isNaN(startedMs) ||
      Number.isNaN(atMs)
    )
      continue
    const key = `${left.pipeline}\n${left.affordance}\n${left.surface}`
    const group = groups.get(key) ?? { affordance, rows: [] }
    group.rows.push({ left, startedMs, atMs })
    groups.set(key, group)
  }
  const sittings: Array<Sitting> = []
  for (const { affordance, rows } of groups.values()) {
    const close = ({ first, last, ending, entry }: Open): void => {
      sittings.push({
        pipeline: first.left.pipeline,
        affordance: first.left.affordance,
        surface: first.left.surface,
        from: first.left.startedAt,
        until: last.left.at,
        place: last.left.place,
        ending,
        ...(entry === undefined ? {} : { entry }),
      })
    }
    let open: Open | null = null
    for (const row of [...rows].sort(
      (a, b) => a.atMs - b.atMs || a.startedMs - b.startedMs
    )) {
      const was: Open | null = open
      const { entry } = row.left
      const rejoins =
        was !== null &&
        row.startedMs - was.last.atMs <= rejoinMs &&
        (entry === undefined || was.entry === undefined || entry === was.entry)
      if (was !== null && !rejoins) close(was)
      const here = flowEnding(affordance, row.left.place)
      const now: Open = {
        first: rejoins ? was.first : row,
        last: row,
        ending: rejoins ? further(was.ending, here) : here,
        entry: rejoins ? (was.entry ?? entry) : entry,
      }
      const { next } = row.left
      const leaves = next !== undefined && nextStep(affordance, next) === "out"
      if (leaves) close(now)
      open = leaves ? null : now
    }
    if (open !== null) close(open)
  }
  return sittings.sort(
    (a, b) =>
      Date.parse(a.from) - Date.parse(b.from) ||
      Date.parse(a.until) - Date.parse(b.until)
  )
}
