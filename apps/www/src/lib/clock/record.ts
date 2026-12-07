/**
 * What Clock keeps (#3705, CLK2): one record per thing said or made, never
 * edited (CLAUDE.md, "Never lose the record"). A correction is a new record
 * and a re-plan a new version; what holds at a moment is read from them all.
 * Home keeps each as the phone does (paulgsc/server `clock_record`), so the
 * wire is the record.
 */
import { canonicalJson, isRecord } from "@some-ui/core-utils"

import type {
  Cell,
  CheckIn,
  ClockEvent,
  Day,
  DayPlan,
  Kind,
  PracticeId,
  PredictorId,
  Shift,
  Skip,
  Span,
} from "@/lib/clock/types"
import { STEPS } from "@/lib/clock/types"

/** A run of equal cells: how a kept plan is written, about a dozen to a day. */
type Run = readonly [count: number, cell: Cell]

/** A plan as kept: the version, the policy it was made under, its cells in runs. */
type KeptPlan = {
  readonly v: number
  readonly madeAt: number
  readonly policy: number
  readonly cells: ReadonlyArray<Run>
}

/** Each kind of record and what it carries. */
type Bodies = {
  readonly "check-in": CheckIn
  readonly skip: Skip
  /** The day's shift as corrected, or `off` for a day with none. */
  readonly shift: Shift | { readonly off: true }
  readonly event: ClockEvent
  /** A guess a correction contradicted (`around`), and which predictor made it. */
  readonly dropped: Span & { readonly predictor: PredictorId }
  readonly plan: KeptPlan
}

type RecordKind = keyof Bodies

/** One record: its id, the day it is about, when it was said, and what. */
export type ClockRecord = {
  [K in RecordKind]: {
    readonly id: string
    readonly kind: K
    readonly day: Day
    /** When it was recorded, as an ISO 8601 instant. */
    readonly recordedAt: string
    readonly body: Bodies[K]
  }
}[RecordKind]

/** A day's cells as runs. */
export function runsOf(cells: DayPlan): Array<Run> {
  const runs: Array<[number, Cell]> = []
  for (const cell of cells) {
    const last = runs.at(-1)
    if (last !== undefined && sameCell(last[1], cell)) last[0] += 1
    else runs.push([1, cell])
  }
  return runs
}

/** Runs back to a day's cells, or null when they don't make one day. */
export function cellsOf(runs: ReadonlyArray<Run>): DayPlan | null {
  if (runs.reduce((n, [count]) => n + count, 0) !== STEPS) return null
  return runs.flatMap(([n, cell]) => Array.from({ length: n }, () => cell))
}

const sameCell = (a: Cell, b: Cell): boolean =>
  canonicalJson(a) === canonicalJson(b)

const KINDS: ReadonlySet<Kind> = new Set<Kind>([
  "sleep",
  "work",
  "drive",
  "leisure",
  "rest",
  "appointment",
  "practice",
  "other",
  "unknown",
])
const PRACTICES: ReadonlySet<PracticeId> = new Set<PracticeId>([
  "topik",
  "rust-rounds",
  "interview",
])
const PREDICTORS: ReadonlySet<PredictorId> = new Set<PredictorId>([
  "sleep",
  "windDown",
  "around",
  "shows",
])

const int = (v: unknown): v is number => Number.isSafeInteger(v)
const str = (v: unknown): v is string => typeof v === "string"
const has = <T>(set: ReadonlySet<T>, v: unknown): v is T =>
  [...set].some((x) => x === v)
const span = (v: Record<string, unknown>): boolean =>
  int(v.from) && int(v.until) && v.until > v.from

function isCell(v: unknown): v is Cell {
  if (v === null) return true
  if (!isRecord(v)) return false
  if (v.k === "planned") return has(PRACTICES, v.practice)
  if (!has(KINDS, v.kind) || !str(v.label)) return false
  if (v.k === "guess") return has(PREDICTORS, v.predictor)
  return (
    v.k === "fact" &&
    ["timesheet", "corrected", "shift", "schedule", "event"].includes(
      String(v.source)
    )
  )
}

const isRuns = (v: unknown): v is ReadonlyArray<Run> =>
  Array.isArray(v) &&
  v.every(
    (run: unknown) =>
      Array.isArray(run) &&
      run.length === 2 &&
      int(run[0]) &&
      run[0] > 0 &&
      isCell(run[1])
  )

/** Whether `body` is what a record of `kind` carries. */
const BODY: {
  readonly [K in RecordKind]: (v: Record<string, unknown>) => boolean
} = {
  "check-in": (v) =>
    int(v.from) &&
    (v.until === undefined || (int(v.until) && v.until > v.from)) &&
    has(KINDS, v.kind) &&
    (v.practice === undefined || has(PRACTICES, v.practice)) &&
    (v.note === undefined || str(v.note)) &&
    ["tap", "text", "voice"].includes(String(v.via)) &&
    int(v.recordedAt) &&
    int(v.seq),
  skip: (v) => int(v.hour) && has(PRACTICES, v.practice) && str(v.why),
  shift: (v) =>
    (v.off === true && Object.keys(v).length === 1) ||
    (span(v) && (v.source === "timesheet" || v.source === "corrected")),
  event: (v) =>
    span(v) &&
    str(v.id) &&
    (v.kind === "appointment" || v.kind === "errand") &&
    str(v.note),
  dropped: (v) => span(v) && has(PREDICTORS, v.predictor),
  plan: (v) =>
    int(v.v) &&
    int(v.madeAt) &&
    int(v.policy) &&
    isRuns(v.cells) &&
    cellsOf(v.cells) !== null,
}

/** An ISO 8601 instant as `Date.prototype.toISOString` writes one. */
const isInstant = (v: unknown): v is string =>
  str(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v

const isKind = (v: unknown): v is RecordKind =>
  typeof v === "string" && Object.hasOwn(BODY, v)

/** Whether `value` is a record Clock keeps, read back from storage or home. */
export function isClockRecord(value: unknown): value is ClockRecord {
  return (
    isRecord(value) &&
    str(value.id) &&
    value.id.length > 0 &&
    value.id.length <= 64 &&
    isKind(value.kind) &&
    int(value.day) &&
    isInstant(value.recordedAt) &&
    isRecord(value.body) &&
    BODY[value.kind](value.body)
  )
}
