/**
 * The ribbon's order (#3845, C2136): every task, practice first in Clock's
 * own order (the phone's things, as the owner put it), then the rest by how
 * often each was dialled in the last four weeks, a tie (and a task never
 * dialled) in the tree's order. Pure.
 */
import type { Task } from "@/lib/clock/modes"
import { practiceOf, TASKS } from "@/lib/clock/modes"
import type { CheckIn, Minute } from "@/lib/clock/types"
import { DAY } from "@/lib/clock/types"

/** How far back "how often" looks. */
const RIBBON_WEEKS = 4

export function ribbonOrder(
  checkIns: ReadonlyArray<CheckIn>,
  now: Minute
): ReadonlyArray<Task> {
  const since = now - RIBBON_WEEKS * 7 * DAY
  const count = new Map<Task, number>()
  for (const c of checkIns)
    if (c.mode !== undefined && c.from >= since && c.from <= now)
      count.set(c.mode, (count.get(c.mode) ?? 0) + 1)
  const practice = TASKS.filter((t) => practiceOf(t) !== null)
  const rest = TASKS.filter((t) => practiceOf(t) === null)
    .map((task, i) => ({ task, i, n: count.get(task) ?? 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map(({ task }) => task)
  return [...practice, ...rest]
}
