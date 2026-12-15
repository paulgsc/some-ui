/**
 * Where Today shows each report (#3946, RDB1): its reading of a span, line
 * by line, read once on the day's own cut points (`cutsIn`), between which
 * nothing it reads changes. An edit's preview compares two such readings,
 * before the save and after it, so whatever moves is named, by the same
 * reading Today draws.
 */
import type { World } from "@/lib/clock/observed"
import { observed } from "@/lib/clock/observed"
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

/**
 * Where Today shows each report in `spans` of `world`, up to now: the spans
 * in order, a run that crosses from one into the next kept whole. With
 * `cut: false`, as it would show them without cutting a report at its
 * expected end (C2262): each report's own run, where nothing else is shown
 * over it. Each world's reading of the same spans is read once.
 */
export function readingOf(
  spans: ReadonlyArray<Span>,
  world: World,
  cut = true
): Reading {
  const key = `${String(cut)}|${spans.map((s) => `${String(s.from)}-${String(s.until)}`).join()}`
  const cached = readings.get(world)?.get(key)
  if (cached !== undefined) return cached
  const out = new Map<string, { report: CheckIn; runs: Array<Span> }>()
  const evidence = reviewEvidence(world)
  const at = cut
    ? evidence.at
    : (m: Minute): ReturnType<typeof observed> => observed(m, world)
  const cutoff = cut ? evidence.cutoff : (): null => null
  for (const span of merged(spans)) {
    const until = Math.min(span.until, world.now)
    if (until <= span.from) continue
    // What was said changes only at these cuts, never on the plan's grid.
    const points = cutsIn({ from: span.from, until }, world, cutoff, false)
    points.forEach((m, j) => {
      const o = at(m)
      if (o?.src !== "said") return
      const next = points[j + 1] ?? until
      const line = lineOf(o.checkIn)
      const entry = out.get(line) ?? { report: o.checkIn, runs: [] }
      out.set(line, entry)
      const last = entry.runs.at(-1)
      if (last?.until === m)
        entry.runs[entry.runs.length - 1] = { ...last, until: next }
      else entry.runs.push({ from: m, until: next })
    })
  }
  const byKey = readings.get(world) ?? new Map<string, Reading>()
  readings.set(world, byKey.set(key, out))
  return out
}

const readings = new WeakMap<World, Map<string, Reading>>()

/** `spans` in order, each overlapping or touching pair made one. */
function merged(spans: ReadonlyArray<Span>): ReadonlyArray<Span> {
  const out: Array<Span> = []
  for (const s of [...spans].sort((a, b) => a.from - b.from)) {
    const last = out.at(-1)
    if (last !== undefined && s.from <= last.until)
      out[out.length - 1] = {
        from: last.from,
        until: Math.max(last.until, s.until),
      }
    else out.push(s)
  }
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
