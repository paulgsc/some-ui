/**
 * Where Today shows each report (#3946, RDB1): its reading of a span, line
 * by line, read once on the day's own cut points (`cutsIn`), between which
 * nothing it reads changes. An edit's preview compares two such readings,
 * before the save and after it, so whatever moves is named, by the same
 * reading Today draws.
 */
import type { World } from "@/lib/clock/observed"
import { cutsIn } from "@/lib/clock/reckon"
import { reviewEvidence } from "@/lib/clock/reporting"
import type { CheckIn, Minute, Span } from "@/lib/clock/types"

/** Stretches of a report Today shows, in order, apart. */
export type Runs = ReadonlyArray<Span>

/** One report's reading: its version in that world, and where Today shows it. */
type Shown = { readonly report: CheckIn; readonly runs: Runs }

/** Today's reading of a span: each report it shows there, by its line (`lineOf`). */
export type Reading = ReadonlyMap<string, Shown>

/**
 * A report's line of corrections (CLE1), as a key: every version of one
 * entry has the same one, matched by where its first saying was said.
 */
export function lineOf(c: CheckIn): string {
  const first = c.line ?? c
  return `${String(first.recordedAt)}:${String(first.seq)}`
}

/** Where Today shows each report in `span` of `world`, up to now. */
export function readingOf(span: Span, world: World): Reading {
  const out = new Map<string, { report: CheckIn; runs: Array<Span> }>()
  const until = Math.min(span.until, world.now)
  if (until <= span.from) return out
  const evidence = reviewEvidence(world)
  const points = cutsIn({ from: span.from, until }, world, evidence.cutoff)
  points.forEach((m, j) => {
    const o = evidence.at(m)
    if (o?.src !== "said") return
    const next = points[j + 1] ?? until
    const key = lineOf(o.checkIn)
    const entry = out.get(key) ?? { report: o.checkIn, runs: [] }
    out.set(key, entry)
    const last = entry.runs.at(-1)
    if (last?.until === m)
      entry.runs[entry.runs.length - 1] = { ...last, until: next }
    else entry.runs.push({ from: m, until: next })
  })
  return out
}

/** The minute after the last one `runs` shows, or null when they show none. */
export const endOf = (runs: Runs): Minute | null => runs.at(-1)?.until ?? null

/** Whether two readings of one report show the same minutes. */
export const sameRuns = (a: Runs, b: Runs): boolean =>
  a.length === b.length &&
  a.every((r, i) => r.from === b[i]?.from && r.until === b[i]?.until)

/** The minutes of `a` that `b` doesn't show, before `limit`, as runs. */
export function minus(a: Runs, b: Runs, limit: Minute): Runs {
  const out: Array<Span> = []
  for (const r of a) {
    let from = r.from
    const until = Math.min(r.until, limit)
    for (const s of b) {
      if (s.until <= from || s.from >= until) continue
      if (s.from > from) out.push({ from, until: s.from })
      from = Math.max(from, s.until)
    }
    if (from < until) out.push({ from, until })
  }
  return out
}
