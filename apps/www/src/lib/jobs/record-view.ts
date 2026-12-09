/**
 * Jobs › Record's applications as a list I can sort, filter and pivot. All of
 * it is a view: nothing here records anything, and every application stays in
 * the record whatever the list shows.
 *
 * Each application stands as one of `STANDS`, read from its course
 * (`courseOf`). The filter's chips, the chart's colours and the pivot's columns
 * all go by that one word, in that order.
 */
import { assertNever, weekOf } from "@some-ui/core-utils"

import type { Application, Course } from "./course"
import { waitsOnYou } from "./course"
import type { Outcome } from "./model"

/** How an application stands, in the order the chart stacks them. */
export const STANDS = [
  "waiting",
  "heard",
  "offer",
  "rejected",
  "silent",
  "applying",
  "unsent",
] as const

export type Stand = (typeof STANDS)[number]

/**
 * How much of the record the list shows. `ahead`, the default, leaves out
 * every rejected application, its chip, its bar and its count: a rejection
 * is kept, never put in front of me (the owner, 2026-12-08: "I don't want to
 * read rejection emails or know about them. It's a mechanical thing that
 * just automatically gets updated"; `docs/calls/C1896.json`). `every` shows
 * all of it, only when I ask.
 */
export type Outlook = "ahead" | "every"

/** The stands `outlook` shows, in `STANDS`' order. */
export function standsIn(outlook: Outlook): ReadonlyArray<Stand> {
  return outlook === "every" ? STANDS : STANDS.filter((s) => s !== "rejected")
}

/**
 * The outcomes `outlook` lets a card list or offer: in `ahead`, never a
 * rejection, so a card shown there names none (one recorded before a later
 * reply, say) and offers none to tap, which would take the card out of
 * sight under the thumb. A rejection is recorded by hand in `every`.
 */
export function outcomesIn<T extends Outcome | { event: Outcome }>(
  outcomes: ReadonlyArray<T>,
  outlook: Outlook
): ReadonlyArray<T> {
  if (outlook === "every") return outcomes
  return outcomes.filter(
    (o) => (typeof o === "string" ? o : o.event) !== "rejected"
  )
}

/** The rows `outlook` shows. */
export function rowsIn(
  rows: ReadonlyArray<Row>,
  outlook: Outlook
): ReadonlyArray<Row> {
  const stands = standsIn(outlook)
  return rows.filter((r) => stands.includes(r.stand))
}

/** An application on the list, with where it stands. */
export type Row = {
  application: Application
  course: Course
  stand: Stand
  /** The day it was sent, or picked when it never was. */
  on: string
}

export function standOf(course: Course): Stand {
  switch (course.kind) {
    case "applying": {
      return "applying"
    }
    case "unsent": {
      return "unsent"
    }
    case "waiting": {
      return course.reached === null || course.reached === "viewed"
        ? "waiting"
        : "heard"
    }
    case "ended": {
      switch (course.by) {
        case "offer": {
          return "offer"
        }
        case "rejected": {
          return "rejected"
        }
        case "no-reply-30d": {
          return "silent"
        }
        default: {
          return assertNever(course.by)
        }
      }
    }
    default: {
      return assertNever(course)
    }
  }
}

export function rowOf(application: Application, course: Course): Row {
  const on =
    course.kind === "waiting" || course.kind === "ended"
      ? course.since
      : application.day
  return { application, course, stand: standOf(course), on }
}

export const SORTS = ["newest", "oldest", "waiting", "company"] as const

export type Sort = (typeof SORTS)[number]

const open = (r: Row): boolean => r.stand === "waiting" || r.stand === "heard"

const newestFirst = (a: Row, b: Row): number =>
  b.on.localeCompare(a.on) || b.application.day.localeCompare(a.application.day)

/**
 * The rows in `sort`'s order: newest or oldest sent; the ones still open,
 * longest waiting first, then the rest newest first; or by company, A to Z.
 */
export function sortRows(
  rows: ReadonlyArray<Row>,
  sort: Sort
): ReadonlyArray<Row> {
  const sorted = [...rows]
  switch (sort) {
    case "newest": {
      return sorted.sort(newestFirst)
    }
    case "oldest": {
      return sorted.sort((a, b) => newestFirst(b, a))
    }
    case "waiting": {
      return sorted.sort(
        (a, b) =>
          Number(open(b)) - Number(open(a)) ||
          (open(a) ? a.on.localeCompare(b.on) : newestFirst(a, b))
      )
    }
    case "company": {
      return sorted.sort(
        (a, b) =>
          a.application.company.localeCompare(b.application.company, "en", {
            sensitivity: "base",
          }) || newestFirst(a, b)
      )
    }
    default: {
      return assertNever(sort)
    }
  }
}

/**
 * The rows whose next step is mine (`waitsOnYou`), longest waiting first:
 * while any is left, Jobs › Today opens on them, and today's picks sit one
 * step behind (JOBMAIL-FIRST, #3789). A rejection never waits on me, so
 * none shows here (C1896).
 */
export function waitingOnYou(rows: ReadonlyArray<Row>): ReadonlyArray<Row> {
  return rows
    .filter((r) => waitsOnYou(r.course) !== null)
    .sort((a, b) => a.on.localeCompare(b.on) || newestFirst(b, a))
}

/** The rows whose company or title holds `text`, any case; all when blank. */
export function matching(
  rows: ReadonlyArray<Row>,
  text: string
): ReadonlyArray<Row> {
  const needle = text.trim().toLocaleLowerCase()
  if (needle === "") return rows
  return rows.filter(({ application: { company, title } }) =>
    `${company} ${title}`.toLocaleLowerCase().includes(needle)
  )
}

export function countStands(
  rows: ReadonlyArray<Row>
): Readonly<Record<Stand, number>> {
  const counts: Record<Stand, number> = {
    waiting: 0,
    heard: 0,
    offer: 0,
    rejected: 0,
    silent: 0,
    applying: 0,
    unsent: 0,
  }
  for (const r of rows) counts[r.stand] += 1
  return counts
}

export const PIVOTS = ["week", "month", "company"] as const

export type Pivot = (typeof PIVOTS)[number]

/** The most groups the chart shows; the rest fold into one. */
export const PIVOT_ROWS = 8

/** One group of the pivot: its key, and how its rows stand. */
export type PivotGroup = {
  /** The Monday of a week, a `YYYY-MM` month, or a company; null for the fold. */
  key: string | null
  counts: Readonly<Record<Stand, number>>
  total: number
}

function keyOf(row: Row, pivot: Pivot): string {
  switch (pivot) {
    case "week": {
      return weekOf(row.on)
    }
    case "month": {
      return row.on.slice(0, 7)
    }
    case "company": {
      return row.application.company
    }
    default: {
      return assertNever(pivot)
    }
  }
}

/**
 * The rows grouped by `pivot` and counted by how they stand: weeks and months
 * newest first, companies most applied to first (then A to Z). Past
 * `PIVOT_ROWS` groups, the oldest or smallest fold into one, keyed null.
 */
export function pivotRows(
  rows: ReadonlyArray<Row>,
  pivot: Pivot
): ReadonlyArray<PivotGroup> {
  const byKey = new Map<string, Array<Row>>()
  for (const r of rows) {
    const key = keyOf(r, pivot)
    byKey.set(key, [...(byKey.get(key) ?? []), r])
  }
  const groups = [...byKey].map(([key, members]) => ({
    key,
    members,
  }))
  groups.sort((a, b) =>
    pivot === "company"
      ? b.members.length - a.members.length ||
        a.key.localeCompare(b.key, "en", { sensitivity: "base" })
      : b.key.localeCompare(a.key)
  )
  const shown =
    groups.length > PIVOT_ROWS ? groups.slice(0, PIVOT_ROWS - 1) : groups
  const folded = groups.slice(shown.length).flatMap((g) => g.members)
  const group = (
    key: string | null,
    members: ReadonlyArray<Row>
  ): PivotGroup => ({
    key,
    counts: countStands(members),
    total: members.length,
  })
  return [
    ...shown.map((g) => group(g.key, g.members)),
    ...(folded.length > 0 ? [group(null, folded)] : []),
  ]
}
