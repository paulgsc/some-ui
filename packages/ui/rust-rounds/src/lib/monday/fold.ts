/**
 * `monday fold` (RR34 #4056, C2565): a focus the owner said, folded into
 * the open week as a revision of it, with the answer that tells home the
 * ask is answered (C2564).
 *
 * The revision is `rust-week-<id>-r<N>.json`, `N` one past the newest
 * revision `brief` names of the week (the routine's own week is 1): the week
 * as home serves it now, its newest revision read, with the values' SLA rows
 * and tickets added after its own. Every ticket it held stays as it was, in
 * its place (`revisionProblems`), since the routine can't see which ones
 * the owner has started. Each ticket it adds names the focus (`focus`, the
 * take's line). A week holds up to `TICKETS_MAX` tickets; a focus that
 * would pass that, or whose revision would be too big for home even at
 * its least, is refused, and Monday's week takes it (C2567).
 *
 * The answer is `rust-answer-<the stamp's digits>.json`, `folded`, put
 * after the revision so home never reads the ask answered before the week
 * is there. A focus is folded once: when any week in `brief` already holds
 * a ticket for it (a run put the revision and ended before its answer),
 * `fold` gives the answer alone.
 */
import type { RustcRun } from "@rust-rounds/lib/formats"
import type { ReadingsFile } from "@rust-rounds/lib/formats/chapter"
import { readingsFile } from "@rust-rounds/lib/formats/chapter"
import type { Week } from "@rust-rounds/lib/formats/week"
import {
  ACADEMY_MIN,
  TICKETS_MAX,
  WeekV2Schema,
} from "@rust-rounds/lib/formats/week"
import type { CodeHeads, MailboxFile } from "@rust-rounds/lib/monday/bundle"
import { briefWeeks, newerRevisions } from "@rust-rounds/lib/monday/bundle"
import type { Finished, WhatIfRun } from "@rust-rounds/lib/monday/finish"
import { checkBuilt, ticketOf } from "@rust-rounds/lib/monday/finish"
import type { Pages, Reader } from "@rust-rounds/lib/monday/reader"
import { NO_PAGES } from "@rust-rounds/lib/monday/reader"
import type { FoldValues } from "@rust-rounds/lib/monday/values"
import { FoldValuesSchema } from "@rust-rounds/lib/monday/values"
import {
  describeWeekProblem,
  oversizeWeek,
  readWeek,
  revisionProblems,
} from "@rust-rounds/lib/week-check"
import { takeOf } from "@rust-rounds/lib/week-play/take-of"
import type { ReadFile } from "@some-ui/core-utils"

/** The answer's schema, as the Jobs mailbox holds it (`apps/mailbox`, C2564). */
const ANSWER_SCHEMA = "some-ui.rust-answer/1"

/** What `fold` says of a week with no room for the focus (C2565). */
const FULL =
  "the week is full: answer the ask refused, with the note 'the week is full; Monday's week takes it'"

/** The name of the answer to the ask stamped `stamp`. */
export const answerName = (stamp: string): string =>
  `rust-answer-${stamp.replace(/^rust-/, "")}.json`

/** The files to put, the revision then the answer, or every problem at once. */
/**
 * An academy at its least (`ACADEMY_MIN` items), its smallest kept: a tour
 * or a what-if's tail can outweigh a starter after it.
 */
const leastAcademy = <T>(academy: ReadonlyArray<T>): Array<T> =>
  [...academy]
    .sort((a, b) => JSON.stringify(a).length - JSON.stringify(b).length)
    .slice(0, ACADEMY_MIN)

/** What `fold` decides before anything is built or run, or what it builds on. */
type Gate =
  | { readonly done: Finished }
  | {
      readonly values: FoldValues
      readonly before: { readonly rev: number; readonly week: Week }
      readonly newest: number
      readonly answer: { readonly name: string; readonly body: unknown }
    }

const refuse = (problems: Array<string>): Gate => ({
  done: { ok: false, problems },
})

/**
 * Everything `fold` settles before it builds: values that don't parse, an
 * ask answered already, a revision this build can't read, a focus a week
 * already holds (the answer alone), a week not open, a week full.
 */
function gate(
  brief: ReadonlyArray<MailboxFile>,
  now: Date,
  input: unknown
): Gate {
  const parsed = FoldValuesSchema.safeParse(input)
  if (!parsed.success)
    return refuse(
      parsed.error.issues.map(
        (issue) => `fold.${issue.path.join(".")}: ${issue.message}`
      )
    )
  const values = parsed.data
  if (takeOf(values.focus)?.kind !== "focus")
    return refuse([
      `fold.focus: ${values.focus} isn't a focus take's line, <week>:FOCUS:<at>; copy the ask's ref`,
    ])
  if (brief.some((file) => file.name === answerName(values.ask)))
    return refuse([
      `ask: ${values.ask} is answered already (${answerName(values.ask)}); fold nothing for it`,
    ])
  const held = briefWeeks(brief)
  const before = held.weeks.get(values.week)
  if (before === undefined)
    return refuse([`week: brief holds no week ${values.week} this build reads`])
  // A revision this build can't read may hold tickets, a focus's included:
  // building past it would drop them, and missing it fold a focus twice.
  const skipped = newerRevisions(held)
  if (skipped.length > 0)
    return refuse(
      skipped.map(
        ({ week, rev }) =>
          `week: brief's newest revision of ${week} is r${rev}, which this build doesn't read; pull main and run again, so nothing it added is dropped`
      )
    )
  const newest = held.named.get(values.week) ?? before.rev
  const answer = {
    name: answerName(values.ask),
    body: {
      schema: ANSWER_SCHEMA,
      prompt: values.ask,
      at: now.toISOString(),
      outcome: "folded",
    },
  }
  // Any week: a run may have folded it into last week before Monday's opened.
  if (
    [...held.weeks.values()].some(({ week }) =>
      week.tickets.some((ticket) => ticket.focus === values.focus)
    )
  )
    return { done: { ok: true, files: [answer], readings: null } }
  const opens = Date.parse(before.week.opens)
  const due = Date.parse(before.week.due)
  if (now.getTime() < opens || now.getTime() > due)
    return refuse([
      `week: ${values.week} isn't open now (${now.toISOString()}); a focus folds into the week open when it is answered`,
    ])
  const count = before.week.tickets.length + values.tickets.length
  if (count > TICKETS_MAX)
    return refuse([
      `week: ${values.week} would hold ${count} tickets, and a week holds at most ${TICKETS_MAX}; ${FULL}`,
    ])
  return { values, before, newest, answer }
}

/**
 * What `fold` says before anything is run, or null when it must build: so
 * `monday fold` runs no program or what-if for an ask it answers at once.
 */
export function foldsAtOnce(
  brief: ReadonlyArray<MailboxFile>,
  now: Date,
  values: unknown
): Finished | null {
  const gated = gate(brief, now, values)
  return "done" in gated ? gated.done : null
}

export function fold({
  brief,
  now,
  values: input,
  runs,
  tried = {},
  heads,
  read,
  page = NO_PAGES,
  published = null,
}: {
  /** The mailbox's `brief` folder's weeks, as `monday pull` writes them. */
  readonly brief: ReadonlyArray<MailboxFile>
  readonly now: Date
  readonly values: unknown
  /** The new tickets' programs and starters, run with rustc, by `programsOf`'s keys. */
  readonly runs: Readonly<Record<string, RustcRun>>
  /** The new tickets' what-ifs (RR38), run at their bases, by `whatIfsOf`'s keys. */
  readonly tried?: Readonly<Record<string, WhatIfRun>>
  /** Each repository's commit, from the clones given (RR32); none given, none read. */
  readonly heads: CodeHeads
  readonly read: ReadFile
  /** The pages the new tickets' readings are copied from (RR39). */
  readonly page?: Pages
  /** The open week's readings as published, which the new tickets' join (RR40). */
  readonly published?: ReadingsFile | null
}): Finished {
  const gated = gate(brief, now, input)
  if ("done" in gated) return gated.done
  const { values, before, newest, answer } = gated

  const problems: Array<string> = []
  const reader: Reader = { page, chapters: [] }
  const built = values.tickets.map((ticket) =>
    ticketOf(ticket, values.week, heads, tried, read, reader, problems)
  )
  // An academy item refused leaves the ticket short: fold stops there.
  if (built.some(({ refused }) => refused)) return { ok: false, problems }
  const added = built.map(({ ticket }) => ({ ...ticket, focus: values.focus }))
  const reading = readWeek({
    ...before.week,
    sla: [...before.week.sla, ...values.sla],
    tickets: [...before.week.tickets, ...added],
  })
  if (!reading.ok)
    return {
      ok: false,
      problems: [
        ...problems,
        ...reading.problems.map((p) => `week: ${describeWeekProblem(p)}`),
      ],
    }
  for (const problem of revisionProblems(before.week, reading.week))
    problems.push(`week: ${describeWeekProblem(problem)}`)
  checkBuilt(
    reading.week.tickets.slice(before.week.tickets.length),
    runs,
    problems
  )
  const file = WeekV2Schema.safeParse(reading.week)
  if (!file.success)
    problems.push(
      `week: ${values.week} is a /1 week, and only a /2 week is revised`
    )
  else {
    const oversize = oversizeWeek(file.data)
    // The week is full when even the least the new tickets can be, their
    // academies at ACADEMY_MIN, doesn't fit home's size: then the focus
    // can't be folded, as when it would make a seventh ticket. Conservative
    // on purpose: shorter prose might still fit, and Monday's week takes
    // the focus anyway (C2567).
    const least = {
      ...file.data,
      tickets: file.data.tickets.map((ticket, i) =>
        i < before.week.tickets.length
          ? ticket
          : { ...ticket, academy: leastAcademy(ticket.academy) }
      ),
    }
    if (oversize !== null && oversizeWeek(least) !== null)
      return {
        ok: false,
        problems: [
          `week: ${values.week} is too big for home even with your ticket's academy at its least (${ACADEMY_MIN} exercise); ${FULL}`,
        ],
      }
    if (oversize !== null)
      problems.push(
        `week: ${describeWeekProblem(oversize)}: shorten your ticket, never the week's own`
      )
  }
  if (problems.length > 0 || !file.success) return { ok: false, problems }

  const rev = newest + 1
  return {
    ok: true,
    readings:
      reader.chapters.length === 0
        ? null
        : readingsFile(values.week, [
            // A run that published and ended before its put publishes again.
            ...(published?.chapters ?? []).filter(
              ({ id }) => !reader.chapters.some((made) => made.id === id)
            ),
            ...reader.chapters,
          ]),
    files: [
      { name: `rust-week-${values.week}-r${rev}.json`, body: file.data },
      answer,
    ],
  }
}
