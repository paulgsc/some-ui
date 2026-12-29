/**
 * The Monday routine's finish step (RR18, paulgsc/some-ui#2693): the bundle
 * and the model's values become the files the routine puts, each checked by
 * the app's own parser before it can leave: an essay (`some-ui.rust-essay/1`,
 * `parseEssay`) for each week the bundle owes one, and next week
 * (`some-ui.rust-week/2`, `readWeek`; C730), every program and every
 * academy starter run with its language's own compiler and matching its
 * `expect`.
 *
 * What code writes, never the model:
 *
 * - every restated field (the week, its story, SLA, tickets,
 *   forks, options, programs, the owner's transcripts and the silences'
 *   counts), and next week's id, dates, references, rubric and family;
 * - **the chart and the role line**, both the decay record's (RR19, #2695,
 *   `@some-ui/video-render/decay`), read over every week the mailbox holds an
 *   essay for and this one; the essay pins its template's voices version,
 *   which draws everything the versions before it do (C841);
 * - a seed ticket's source, as a sentence at the end of its spec (#2685);
 * - **the opening**, the standing set copied as it stands
 *   (`@rust-rounds/lib/opening`, C737): a week whose opening isn't the set
 *   is refused;
 * - **real code's commit and lines** (RR32, #4054): the model names a
 *   repository, a path and lines; code pins the commit the bundle's
 *   `next.code` gives (or an earlier one the model names, to read code as
 *   it stood before a fix) and copies the lines in from that commit (`read`),
 *   refusing a file or lines that aren't there. From `REAL_CODE_FROM`, at
 *   least one ticket reads each repository the bundle gives a commit for;
 * - **what a TypeScript ticket's program did** (RR41, #4475), as proved
 *   (`ran`), and the sentence of its spec that names its language. From
 *   `TYPESCRIPT_FROM`, once home takes them (`next.typescript`), every week holds one, on some-ui's real TypeScript;
 * - **a reading's passage and its minutes** (RR39, #4153): the model names
 *   the passage and says it plainly, and `@rust-rounds/lib/monday/reader`
 *   copies it from the source's page into the week's published readings.
 *
 * What it holds beyond the parsers: each deep dive said in 2 to 5 minutes
 * (C103), every question, best, beside and deep dive scene within the
 * essay's frame (EF1, `essayFit`), and next week's question scenes
 * (`questionFit`) while the routine can still shorten their words, every topic and seed covered by a ticket, and each
 * topic's concept named as the area table names it.
 */
import type { ReadingsFile } from "@rust-rounds/lib/formats/chapter"
import { readingsFile } from "@rust-rounds/lib/formats/chapter"
import {
  languageOf,
  MONDAY_TICKETS_MOST,
  WEEK_SCHEMA,
  WeekV2Schema,
  WHAT_IF_TAIL_BYTES,
  WHAT_IF_TAIL_LINES,
} from "@rust-rounds/lib/formats/week"
import type {
  AcademyItem,
  Reference,
  Week,
  WeekV2,
} from "@rust-rounds/lib/formats/week"
import {
  ACADEMY_ON_CODE_FROM,
  REAL_CODE_FROM,
} from "@rust-rounds/lib/formats/week-id"
import type {
  Bundle,
  CodeHeads,
  EndedTicket,
  EndedWeek,
  History,
} from "@rust-rounds/lib/monday/bundle"
import { judgedOf, judgedWeek } from "@rust-rounds/lib/monday/bundle"
import type { MayHold } from "@rust-rounds/lib/monday/home-takes"
import type { Pages, Reader } from "@rust-rounds/lib/monday/reader"
import { NO_PAGES, readingsOf } from "@rust-rounds/lib/monday/reader"
import { AREAS, referencesOf } from "@rust-rounds/lib/monday/topics"
import type {
  AcademyItemValues,
  EssayTicketValues,
  EssayValues,
  ForkValues,
  PointValues,
  Values,
  WeekTicketValues,
} from "@rust-rounds/lib/monday/values"
import { ValuesSchema } from "@rust-rounds/lib/monday/values"
import { openingOfWeek } from "@rust-rounds/lib/opening"
import {
  describeWeekProblem,
  oversizeWeek,
  readWeek,
} from "@rust-rounds/lib/week-check"
import type { CodeRepo, ReadFile } from "@some-ui/core-utils"
import {
  assertNever,
  CODE_REPO_NAMES,
  CODE_REPOS,
  codeRefName,
  excerptAt,
  pacificDay,
} from "@some-ui/core-utils"
import type {
  Language,
  ProgramExpect,
  ProgramRun,
  TypeScriptRun,
} from "@some-ui/program-proof"
import { expectMatches, LANGUAGE_FACTS } from "@some-ui/program-proof"
import type { Essay, EssayFork, EssayPointAnswer } from "@some-ui/video-render"
import {
  ESSAY_CHART_ROWS,
  ESSAY_ID,
  ESSAY_SCHEMA,
  ESSAY_FOLD_VERSION,
  ESSAY_WEEKS_MOST,
  essayFit,
  parseEssay,
  pointsFit,
  questionFit,
} from "@some-ui/video-render"
import type { Judged } from "@some-ui/video-render/decay"
import { chartOf, recordOf, roleAt } from "@some-ui/video-render/decay"

/**
 * A deep dive is said in 2 to 5 minutes (owner, 2026-11-07), held as words at
 * 150 a minute (C103): an estimate until a rendered essay measures Kokoro's
 * own pace.
 */
const WORDS_A_MINUTE = 150
export const DIVE_WORDS_LEAST = 2 * WORDS_A_MINUTE
export const DIVE_WORDS_MOST = 5 * WORDS_A_MINUTE

/** Who writes the weeks the routine puts. */
const ROUTINE_BY = "claude-routine"

/**
 * Every program of a week's tickets that is run, by the key `finish` reads
 * its run by: a ticket's program by its id, and exercise n (from 1) of its
 * academy's starter by `TB-101/academy/n`, as home keys them.
 */
export function programsOf(
  tickets: ReadonlyArray<{
    readonly id: string
    readonly language?: Language | undefined
    readonly program: string
    readonly expect: ProgramExpect
    readonly academy: ReadonlyArray<
      | { readonly kind: "tour" | "whatIf" }
      | {
          readonly kind?: "starter" | undefined
          readonly language?: Language | undefined
          readonly title: string
          readonly starter: string
          readonly expect: ProgramExpect
        }
    >
  }>
): Array<{
  key: string
  what: string
  language: Language
  program: string
  expect: ProgramExpect
}> {
  return tickets.flatMap((ticket) => [
    {
      key: ticket.id,
      what: `${ticket.id}'s program`,
      language: languageOf(ticket),
      program: ticket.program,
      expect: ticket.expect,
    },
    // A starter keeps its place in the whole academy, as home keys it.
    ...ticket.academy.flatMap((item, i) =>
      !("starter" in item)
        ? []
        : [
            {
              key: `${ticket.id}/academy/${i + 1}`,
              what: `${ticket.id}'s exercise ${i + 1} ("${item.title}")`,
              language: languageOf(item),
              program: item.starter,
              expect: item.expect,
            },
          ]
    ),
  ])
}

/**
 * Every what-if of a week's tickets the routine runs (RR38), by the key
 * `finish` reads its run by, `TB-101/academy/n`, with what it runs: the
 * patch at its base, in its repository's clone, then its command.
 */
export function whatIfsOf(
  tickets: ReadonlyArray<{
    readonly id: string
    readonly academy: ReadonlyArray<AcademyItemValues>
  }>,
  heads: CodeHeads
): Array<{
  key: string
  repo: CodeRepo
  base: string
  patch: string
  run: string
}> {
  return tickets.flatMap((ticket) =>
    ticket.academy.flatMap((item, i) => {
      if (item.kind !== "whatIf") return []
      const base = item.base ?? heads[item.repo]
      if (base === undefined) return []
      return [
        {
          key: `${ticket.id}/academy/${i + 1}`,
          repo: item.repo,
          base,
          patch: item.patch,
          run: item.run,
        },
      ]
    })
  )
}

/**
 * What a what-if's run did, as the routine ran it: whether its patch
 * applied at its base, and if so the command's exit status and its last
 * lines (`WHAT_IF_TAIL_LINES`).
 */
export type WhatIfRun =
  | { readonly kind: "notApplied"; readonly why: string }
  /** Its `base` isn't the bundle's commit for its repository or an earlier one. */
  | { readonly kind: "foreignBase"; readonly head: string }
  /** The command couldn't be run at all (no clone or files at its base, or more output than is kept). */
  | { readonly kind: "notRun"; readonly why: string }
  | { readonly kind: "ran"; readonly status: number; readonly tail: string }

/** A file to put in the mailbox's `brief` folder. */
type BriefFile = { readonly name: string; readonly body: unknown }

export type Finished =
  | {
      readonly ok: true
      readonly files: ReadonlyArray<BriefFile>
      /** The week's readings to publish (RR40), or null when it points at none. */
      readonly readings: ReadingsFile | null
      /** The readings the week goes without, their pages out of reach or past reading. */
      readonly leftOut: ReadonlyArray<string>
    }
  | { readonly ok: false; readonly problems: ReadonlyArray<string> }

const wordCount = (text: string): number =>
  text.trim().split(/\s+/).filter(Boolean).length

/** The sentence a seed ticket's spec ends with: where it came from. */
export function seedLine(at: string): string {
  return `It comes from an error you pasted on ${pacificDay(new Date(at))}.`
}

/**
 * Each point of `ticket` answered by a take of its own (RR24), by its place
 * from 1, from what home heard (the bundle) and the model's reading of it:
 * a take takes a mark and a SOLO level, and one home couldn't make out
 * nothing. A take with nothing said answers nothing (C2553): the point is
 * left as if no take were sent, and nothing is said of it.
 */
function pointAnswers(
  ticket: EndedTicket,
  values: ReadonlyArray<PointValues>,
  problems: Array<string>
): Map<number, EssayPointAnswer> {
  const answers = new Map<number, EssayPointAnswer>()
  for (const read of values)
    if (!ticket.points.some((p) => p.point === read.point))
      problems.push(
        `${ticket.id}: point ${read.point} wasn't answered by a take of its own, so leave it out of points`
      )
  for (const { point, answer } of ticket.points) {
    const at = `${ticket.id} point ${point}`
    const read = values.filter((v) => v.point === point)
    const [only] = read
    if (read.length > 1) {
      problems.push(`${at}: read ${read.length} times; read it once`)
      continue
    }
    switch (answer.kind) {
      case "take": {
        if (only === undefined)
          problems.push(
            `${at}: answered by its own take, so it takes a mark and a SOLO level`
          )
        else
          answers.set(point, {
            kind: "take",
            transcript: answer.transcript,
            mark: {
              mark: only.mark,
              ...(only.note === undefined ? {} : { note: only.note }),
            },
            solo: only.solo,
          })
        break
      }
      case "silence": {
        if (only !== undefined)
          problems.push(
            `${at}: its own take said nothing, so leave it out of points: nothing is said of what wasn't done`
          )
        break
      }
      case "unheard": {
        if (only === undefined)
          answers.set(point, {
            kind: "silence",
            opened: answer.opened,
            unheard: true,
          })
        else
          problems.push(
            `${at}: home couldn't make out its own take, so leave it out of points`
          )
        break
      }
      default: {
        assertNever(answer)
      }
    }
  }
  return answers
}

/**
 * Each fork of `ticket` that lists options (`/2`, RR29), by its place from
 * 1, built from the week's options and the after-deadline best fit the
 * model wrote of it (`values`): one best fit per such fork, each listed
 * option set against the stated constraints once. Whether an id is stated
 * and a hidden best's advantage is stated, `parseEssay` holds
 * (`forkProblems`).
 */
function forksOf(
  ticket: EndedTicket,
  values: ReadonlyArray<ForkValues>,
  problems: Array<string>
): Map<number, EssayFork> {
  const forks = new Map<number, EssayFork>()
  for (const read of values)
    if ((ticket.forks[read.fork - 1]?.options.length ?? 0) === 0)
      problems.push(
        `${ticket.id}: fork ${read.fork} lists no options, so leave it out of forks`
      )
  for (const [i, { options }] of ticket.forks.entries()) {
    if (options.length === 0) continue
    const at = `${ticket.id} fork ${i + 1}`
    const read = values.filter((v) => v.fork === i + 1)
    const [only] = read
    if (only === undefined || read.length > 1) {
      problems.push(
        only === undefined
          ? `${at}: it lists options, so it takes a best fit: the best decision and each option's trade`
          : `${at}: its best fit is written ${read.length} times; write it once`
      )
      continue
    }
    const traded = only.options.map((option) => option.id)
    for (const id of traded)
      if (!options.some((option) => option.id === id))
        problems.push(`${at}: ${id} isn't one of its options`)
    const built = options.flatMap((option) => {
      const trade = only.options.filter((each) => each.id === option.id)
      const [one] = trade
      if (one === undefined || trade.length > 1) {
        problems.push(
          `${at}: ${option.id} is set against the stated constraints ${trade.length} times; once`
        )
        return []
      }
      return [
        {
          id: option.id,
          recommended: option.recommended,
          decision: option.decision,
          model: option.model,
          meets: one.meets,
          breaks: one.breaks,
          ...(one.because === undefined ? {} : { because: one.because }),
          ...(one.refused === undefined ? {} : { refused: one.refused }),
        },
      ]
    })
    if (built.length !== options.length) continue
    forks.set(i + 1, {
      options: built,
      best:
        "option" in only.best
          ? { kind: "option", option: only.best.option }
          : { kind: "hidden", ...only.best.hidden },
      said: only.said,
    })
  }
  return forks
}

function essayTicket(
  ticket: EndedTicket,
  sla: EndedWeek["sla"],
  values: EssayTicketValues,
  problems: Array<string>
): Essay["tickets"][number] | null {
  const at = `${ticket.id}`
  if (values.bests.length !== ticket.forks.length) {
    problems.push(
      `${at}: ${values.bests.length} best fits for ${ticket.forks.length} speak-to points`
    )
  }
  const reading = values.answer
  let answer: Essay["tickets"][number]["answer"] | null = null
  switch (ticket.answer.kind) {
    case "take": {
      if (reading === undefined) {
        problems.push(`${at}: answered, so it takes marks and a SOLO level`)
      } else {
        answer = {
          kind: "take",
          transcript: ticket.answer.transcript,
          ...reading,
        }
      }
      break
    }
    case "silence": {
      // Left unanswered: nothing is said of it (C2553).
      if (reading === undefined) {
        answer = { kind: "silence", opened: ticket.answer.opened }
      } else {
        problems.push(
          `${at}: left unanswered, so leave answer out: nothing is said of what wasn't done`
        )
      }
      break
    }
    case "unheard": {
      if (reading === undefined) {
        answer = {
          kind: "silence",
          opened: ticket.answer.opened,
          unheard: true,
        }
      } else {
        problems.push(
          `${at}: home couldn't make out the take, so leave answer out`
        )
      }
      break
    }
    case "by-points": {
      // Each point said is read on its own; one left is left (C2553).
      if (reading === undefined) {
        answer = { kind: "silence", opened: ticket.answer.opened }
      } else {
        problems.push(
          `${at}: answered only point by point, so leave answer out and read each point in points`
        )
      }
      break
    }
    default: {
      assertNever(ticket.answer)
    }
  }
  values.dives.forEach((dive, k) => {
    const n = wordCount(dive.said)
    if (n < DIVE_WORDS_LEAST || n > DIVE_WORDS_MOST) {
      problems.push(
        `${at}: deep dive ${k + 1} is ${n} words; a deep dive is ${DIVE_WORDS_LEAST} to ${DIVE_WORDS_MOST} (2 to 5 minutes)`
      )
    }
  })
  const own = pointAnswers(ticket, values.points ?? [], problems)
  const forks = forksOf(ticket, values.forks ?? [], problems)
  if (answer === null) return null
  return {
    id: ticket.id,
    title: ticket.title,
    spec: ticket.spec,
    figures: ticket.figures.map((figure) => figure.text),
    program: ticket.program,
    points: ticket.forks.map(({ question: to }, i) => {
      const answered = own.get(i + 1)
      const fork = forks.get(i + 1)
      return {
        to,
        best: values.bests[i] ?? "",
        ...(answered === undefined ? {} : { answer: answered }),
        ...(fork === undefined ? {} : { fork }),
      }
    }),
    ...(forks.size === 0
      ? {}
      : {
          stated: [
            ...sla.map((row) => ({
              id: row.id,
              says: `${row.what}: ${row.target}`,
            })),
            ...ticket.figures.map((figure) => ({
              id: figure.id,
              says: figure.text,
            })),
          ],
        }),
    answer,
    question: { said: values.question },
    best: { said: values.best },
    ...(values.beside === undefined ? {} : { beside: { said: values.beside } }),
    // How it was worked is code's, from home's record, never the model's,
    // and shown on the comparison: a ticket with none carries none (C2553).
    ...(ticket.worked === null || values.beside === undefined
      ? {}
      : { worked: ticket.worked }),
    dives: values.dives,
  }
}

function buildEssay(
  ended: EndedWeek,
  values: EssayValues,
  history: History,
  /** The week after it; undefined when there is none, null when its own problems say why. */
  following: Week | undefined | null,
  problems: Array<string>
): Essay | null {
  const before = problems.length
  const byId = new Map(values.tickets.map((t) => [t.id, t]))
  for (const id of byId.keys())
    if (!ended.tickets.some((t) => t.id === id))
      problems.push(`${ended.week}: ${id} isn't one of the week's tickets`)
  const tickets = ended.tickets.flatMap((ticket) => {
    const held = byId.get(ticket.id)
    if (held === undefined) {
      problems.push(`${ended.week}: ${ticket.id} has no values`)
      return []
    }
    const built = essayTicket(ticket, ended.sla, held, problems)
    return built === null ? [] : [built]
  })
  if (following === undefined) {
    problems.push(
      `${ended.week}: the mailbox holds no week after it to say is next`
    )
  }
  if (problems.length > before || !following) return null
  const judged: Array<Judged> = [
    ...judgedOf(history).filter((j) => j.week < ended.week),
    judgedWeek(ended.week, ended.tickets, tickets),
  ]
  const record = recordOf(judged)
  const chart = chartOf(
    record,
    judged.map((j) => j.week),
    ended.tickets.flatMap((t) => t.concepts),
    { weeks: ESSAY_WEEKS_MOST, concepts: ESSAY_CHART_ROWS }
  )
  // Every essay takes the newest version, which draws everything the
  // versions before it do (C841), speaks only to what was done (C2553), and
  // takes a week a focus grew past four tickets (C2565).
  const version = ESSAY_FOLD_VERSION
  const topics = [
    ...new Set(following.tickets.flatMap((t) => t.concepts.map((c) => c.name))),
  ]
  const essay = {
    schema: ESSAY_SCHEMA,
    template: { id: ESSAY_ID, version },
    week: { id: ended.week, from: ended.from, to: ended.to },
    ...(ended.company === undefined ? {} : { company: ended.company }),
    story: ended.story,
    sla: ended.sla.map(({ what, target }) => ({ what, target })),
    references: ended.references,
    ...(ended.opening === undefined ? {} : { opening: ended.opening }),
    open: { said: values.open },
    tickets,
    weeks: {
      said: values.weeks,
      ...chart,
      role: roleAt(record, chart.weeks),
    },
    next: { said: values.next, week: following.id, topics },
  }
  const parsed = parseEssay(essay)
  const unfit = parsed.ok ? essayFit(parsed.value).problems : []
  if (!parsed.ok || unfit.length > 0) {
    problems.push(
      ...(parsed.ok ? unfit : parsed.problems).map(
        (p) => `${ended.week} essay: ${p}`
      )
    )
    return null
  }
  return parsed.value
}

/**
 * A ticket's real code (RR32) as the week holds it: each reference pinned at
 * the commit `heads` gives its repository, with its lines read there; or
 * `undefined` and a problem for each that can't be.
 */
function codeOf(
  ticket: WeekTicketValues,
  heads: CodeHeads | null,
  read: ReadFile,
  problems: Array<string>
): WeekV2["tickets"][number]["code"] {
  if (ticket.code === undefined) return undefined
  if (heads === null) {
    problems.push(
      `week: ${ticket.id} reads real code, which weeks from ${REAL_CODE_FROM} do; leave its code out`
    )
    return undefined
  }
  const code = []
  for (const at of ticket.code) {
    const head = heads[at.repo]
    if (head === undefined) {
      problems.push(
        `week: ${ticket.id}: ${codeRefName(at)}: ${noClone(at.repo, heads)}`
      )
      continue
    }
    const ref = { ...at, commit: at.commit ?? head }
    const excerpt = excerptAt(ref, read)
    if (excerpt.ok) code.push({ ...ref, text: excerpt.text })
    else problems.push(`week: ${ticket.id}: ${codeRefName(at)}: ${excerpt.why}`)
  }
  // Each one left out already says why.
  return code.length > 0 ? code : undefined
}

/**
 * A ticket's academy (RR38) as the week holds it: a starter as written; a
 * tour with each stop's code pinned and read as a ticket's `code` is; a
 * what-if at its base (the bundle's commit for its repository, unless it
 * names an earlier one), with what its run did, held to what the model
 * said it would do. Tours and what-ifs are refused before
 * `ACADEMY_ON_CODE_FROM`, and in a week that reads no real code.
 *
 * An item refused keeps its place, with what couldn't be read or run stood
 * in for, so every starter after it keeps its key and the week's other
 * problems are said in the same round. Its problem keeps the week from
 * being put.
 */
function academyOf(
  ticket: WeekTicketValues,
  week: string,
  heads: CodeHeads | null,
  tried: Readonly<Record<string, WhatIfRun>>,
  read: ReadFile,
  problems: Array<string>
): Array<AcademyItem> {
  return ticket.academy.map((item, i): AcademyItem => {
    const at = `week: ${ticket.id}'s academy item ${i + 1} ("${item.title}")`
    switch (item.kind) {
      case undefined:
      case "starter": {
        return item
      }
      case "tour": {
        const given = codeFor(at, week, heads, problems)
        const stops = item.stops.map((stop) => {
          const ref = {
            ...stop.code,
            commit: stop.code.commit ?? given?.[stop.code.repo] ?? NO_COMMIT,
          }
          const [first, last] = ref.lines
          const excerpt =
            given === null
              ? null
              : given[ref.repo] === undefined
                ? { ok: false as const, why: noClone(ref.repo, given) }
                : excerptAt(ref, read)
          if (excerpt?.ok === false)
            problems.push(`${at}: ${codeRefName(stop.code)}: ${excerpt.why}`)
          // As many lines as it names, which `readWeek` checks.
          const text = excerpt?.ok
            ? excerpt.text
            : Array(last - first + 1)
                .fill("…")
                .join("\n")
          return { says: stop.says, code: { ...ref, text } }
        })
        return { ...item, stops }
      }
      case "whatIf": {
        const { expect, base: named, ...rest } = item
        const given = codeFor(at, week, heads, problems)
        const base = named ?? given?.[item.repo]
        if (given !== null && base === undefined)
          problems.push(`${at}: ${noClone(item.repo, given)}`)
        const ran =
          given === null || base === undefined
            ? null
            : ranAsSaid(
                at,
                item.repo,
                base,
                expect,
                tried[`${ticket.id}/academy/${i + 1}`],
                problems
              )
        return {
          ...rest,
          base: base ?? NO_COMMIT,
          ran: ran ?? { status: 0, tail: "" },
        }
      }
      default: {
        return assertNever(item)
      }
    }
  })
}

/** Stands for the commit of code that couldn't be read, in a week that isn't put. */
const NO_COMMIT = "0".repeat(40)

/** The commits a tour or a what-if reads at, or null and a problem when its week takes neither. */
function codeFor(
  at: string,
  week: string,
  heads: CodeHeads | null,
  problems: Array<string>
): CodeHeads | null {
  if (week < ACADEMY_ON_CODE_FROM) {
    problems.push(
      `${at}: tours and what-ifs start with ${ACADEMY_ON_CODE_FROM}; make it a starter`
    )
    return null
  }
  if (heads === null)
    problems.push(
      `${at}: a week that reads no real code has no tours or what-ifs`
    )
  return heads
}

/**
 * What a what-if's run did, as the week keeps it, or null when it didn't
 * run; with a problem unless it did what the model said it does.
 */
function ranAsSaid(
  at: string,
  repo: CodeRepo,
  base: string,
  expect: "passes" | "fails",
  run: WhatIfRun | undefined,
  problems: Array<string>
): { status: number; tail: string } | null {
  if (run === undefined) {
    problems.push(`${at}: it wasn't run; run finish again`)
    return null
  }
  switch (run.kind) {
    case "foreignBase": {
      problems.push(
        `${at}: its base ${base} isn't ${repo}'s commit ${run.head} or one before it; a named base is only to apply it earlier`
      )
      return null
    }
    case "notRun": {
      problems.push(`${at}: its command couldn't be run: ${run.why}`)
      return null
    }
    case "notApplied": {
      problems.push(`${at}: its patch doesn't apply at ${base}: ${run.why}`)
      return null
    }
    case "ran": {
      const passed = run.status === 0
      if (passed !== (expect === "passes"))
        problems.push(
          `${at}: you said its run ${expect}, and it ${passed ? "passed" : `failed (exit ${run.status})`}; fix its question, patch, run or expect`
        )
      const lines = run.tail.split("\n").slice(-WHAT_IF_TAIL_LINES).join("\n")
      // Its last bytes too, so long lines can't swell the week.
      // A cut through a character leaves a replacement mark: drop it.
      const tail = new TextDecoder()
        .decode(new TextEncoder().encode(lines).slice(-WHAT_IF_TAIL_BYTES))
        .replace(/^\uFFFD+/, "")
      return { status: run.status, tail }
    }
    default: {
      return assertNever(run)
    }
  }
}

/** Why code of `repo` can't be read, when `prepare` was given no clone of it. */
const noClone = (repo: CodeRepo, heads: CodeHeads): string =>
  `no clone of ${CODE_REPOS[repo]} was given to prepare, so read only ${listed(heads)}`

/** The repositories `heads` gives a commit for, as a problem names them. */
const listed = (heads: CodeHeads): string =>
  CODE_REPO_NAMES.filter((r) => heads[r] !== undefined).join(" and ") || "none"

/**
 * The sentence a TypeScript ticket's spec says its language with, wherever
 * the spec is read: the phone, the essay and a copy for a chat.
 */
export const TYPESCRIPT_LINE = `Its program is ${LANGUAGE_FACTS.typescript.name}.`

/** What a program tells tsc to keep an error to itself with. */
const TSC_HUSHED = /@ts-(?:nocheck|ignore|expect-error)\b/

/** Stands for the run of a TypeScript program that wasn't proved, in a week that isn't put. */
const NOT_PROVED: TypeScriptRun = {
  language: "typescript",
  outcome: "stopped",
  toolchain: "none",
  node: "none",
  why: "exit",
  stdout: "",
  stderr: "",
}

/** Whether next week holds TypeScript, as `prepare` settled it. */
export const heldBy = (next: Bundle["next"]): MayHold =>
  next === null || next.typescript
    ? { may: true }
    : { may: false, why: next.noTypeScript ?? "prepare says why" }

/** Whether any of `tickets`' programs, a starter's too, is TypeScript. */
export const anyTypeScript = (
  tickets: Parameters<typeof programsOf>[0]
): boolean =>
  programsOf(tickets).some(({ language }) => language === "typescript")

/**
 * Each ticket in TypeScript, a starter's too, that a week may not hold, and
 * why. Asked before any program is run: a machine that can't prove one would
 * only say that nothing was run.
 */
export const typeScriptTooEarly = (
  tickets: Parameters<typeof programsOf>[0],
  held: MayHold
): Array<string> =>
  held.may
    ? []
    : tickets
        .filter((ticket) => anyTypeScript([ticket]))
        .map(
          ({ id }) =>
            `week: ${id}: this week can't hold TypeScript (${held.why}); write it in Rust`
        )

/**
 * A ticket as the week holds it, from its values (RR32, RR38): its real
 * code read at the commits given, its academy built (`academyOf`), its
 * readings checked (`readingsOf`), the lines naming its language and its
 * seed added to its spec, and, for a TypeScript one, what its program did.
 */
export function ticketOf(
  values: WeekTicketValues,
  week: string,
  heads: CodeHeads | null,
  /** Whether the week holds TypeScript (`weekMayHold`). */
  typescript: MayHold,
  tried: Readonly<Record<string, WhatIfRun>>,
  runs: Readonly<Record<string, ProgramRun>>,
  read: ReadFile,
  reader: Reader,
  problems: Array<string>
): WeekV2["tickets"][number] {
  const {
    seed,
    code: _named,
    academy: _items,
    readings: _given,
    ...rest
  } = values
  const readings = readingsOf(values, week, reader, problems)
  const code = codeOf(values, heads, read, problems)
  const academy = academyOf(values, week, heads, tried, read, problems)
  problems.push(...typeScriptTooEarly([values], typescript))
  const built = {
    academy,
    ...(code === undefined ? {} : { code }),
    ...(readings === undefined ? {} : { readings }),
    spec: [
      values.spec,
      ...(rest.language === "typescript" ? [TYPESCRIPT_LINE] : []),
      ...(seed === undefined ? [] : [seedLine(seed)]),
    ].join(" "),
  }
  if (rest.language !== "typescript") return { ...rest, ...built }
  const run = runs[values.id]
  const ran = run !== undefined && "language" in run ? run : NOT_PROVED
  return { ...rest, ...built, ran }
}

/**
 * What their compilers and the essay make of tickets as read: each program and
 * starter run as its `expect` says, and its questions in the room the essay
 * gives them, since its essay restates each fork's question, and its
 * question scene the whole ticket, as written.
 */
export function checkBuilt(
  tickets: Week["tickets"],
  runs: Readonly<Record<string, ProgramRun>>,
  problems: Array<string>
): void {
  // Two tickets of one id share their runs' keys: `readWeek` says so instead.
  const once = tickets.filter(
    ({ id }) => tickets.filter((ticket) => ticket.id === id).length === 1
  )
  for (const { key, program, ...said } of programsOf(once)) {
    checkRun(said, runs[key], problems)
    const hush = TSC_HUSHED.exec(program)
    if (said.language === "typescript" && hush !== null)
      problems.push(
        `week: ${said.what} says ${hush[0]}, which keeps tsc from saying what it makes of it; leave it out`
      )
  }
  for (const ticket of tickets) {
    const points = ticket.forks.map((fork) => fork.question)
    for (const unfit of [
      ...pointsFit(ticket.id, points),
      ...questionFit({
        ...ticket,
        figures: ticket.figures.map((figure) => figure.text),
        points,
      }),
    ])
      problems.push(`week: ${unfit}`)
  }
}

/**
 * Next week as its values make it, or null when it can't be read as a week.
 * With any problem said it isn't put, though the essays are still checked
 * against it, so theirs are said in the same round.
 */
function buildWeek(
  bundle: Bundle,
  values: Values,
  runs: Readonly<Record<string, ProgramRun>>,
  tried: Readonly<Record<string, WhatIfRun>>,
  read: ReadFile,
  reader: Reader,
  problems: Array<string>
): { file: WeekV2; held: Week } | null {
  const next = bundle.next
  if (next === null) {
    if (values.week !== null)
      problems.push("week: the mailbox already holds next week; leave it null")
    return null
  }
  if (values.week === null) {
    problems.push(`week: ${next.id} is owed and its values are null`)
    return null
  }
  const given = values.week
  // A phone from before C2543 reads a company as required, so a week it may
  // still open names one; from REAL_CODE_FROM, the week is the owner's code.
  if (next.code === null && given.company === undefined)
    problems.push(
      `week: ${next.id} still names a company, for phones from before ${REAL_CODE_FROM}`
    )
  if (next.code !== null && given.company !== undefined)
    problems.push(
      `week: ${next.id} is the owner's own code; leave its company out`
    )
  // A week may hold more, which revisions fold in (C2565); Monday leaves them room.
  if (given.tickets.length > MONDAY_TICKETS_MOST)
    problems.push(
      `week: Monday's week holds 2 to ${MONDAY_TICKETS_MOST} tickets, and this one holds ${given.tickets.length}; the rest is room for what a focus folds in`
    )
  const seeded = new Map<string, number>()
  for (const ticket of given.tickets) {
    if (ticket.seed === undefined) continue
    if (!next.seeds.some((s) => s.at === ticket.seed))
      problems.push(
        `week: ${ticket.id}'s seed ${ticket.seed} isn't a pasted error the bundle names`
      )
    seeded.set(ticket.seed, (seeded.get(ticket.seed) ?? 0) + 1)
  }
  for (const seed of next.seeds)
    if (seeded.get(seed.at) !== 1)
      problems.push(
        `week: the error pasted at ${seed.at} seeds ${seeded.get(seed.at) ?? 0} tickets; it seeds one`
      )
  const focused = new Map<string, number>()
  for (const ticket of given.tickets) {
    if (ticket.focus === undefined) continue
    if (!next.focus.some((f) => f.line === ticket.focus))
      problems.push(
        `week: ${ticket.id}'s focus ${ticket.focus} isn't one the bundle lists`
      )
    focused.set(ticket.focus, (focused.get(ticket.focus) ?? 0) + 1)
  }
  for (const focus of next.focus)
    if (focused.get(focus.line) !== 1)
      problems.push(
        `week: the focus said at ${focus.at} is folded into ${focused.get(focus.line) ?? 0} tickets; it gets one, which names it in its focus`
      )
  for (const topic of next.topics) {
    const named = given.tickets
      .flatMap((t) => t.concepts)
      .filter((c) => c.id === topic.id)
    if (named.length === 0)
      problems.push(
        `week: no ticket names the topic ${topic.id} in its concepts`
      )
    else if (
      topic.language !== null &&
      !given.tickets.some(
        (t) =>
          languageOf(t) === topic.language &&
          t.concepts.some((c) => c.id === topic.id)
      )
    )
      problems.push(
        `week: the topic ${topic.id} is ${LANGUAGE_FACTS[topic.language].name}'s; write a ticket that names it in ${LANGUAGE_FACTS[topic.language].name}`
      )
    else if (named.some((c) => c.name !== topic.name))
      problems.push(
        `week: name the topic ${topic.id} "${topic.name}", as the bundle does`
      )
  }
  // The references the week is judged against: each topic's, and each
  // area's a ticket names, in the table's order.
  const named = new Set<Reference>()
  for (const topic of next.topics)
    if (topic.reference !== null) named.add(topic.reference)
  for (const ticket of given.tickets)
    for (const concept of ticket.concepts) {
      const area = AREAS.find((a) => a.id === concept.id)
      if (area !== undefined) named.add(area.reference)
    }
  const references = referencesOf(named, given.tickets)
  // At least one ticket reads each repository the routine has a clone of
  // (RR32): the owner's own code, from both sides, every week.
  if (next.code !== null)
    for (const repo of CODE_REPO_NAMES.filter((r) => next.code?.[r]))
      if (!given.tickets.some((t) => t.code?.some((c) => c.repo === repo)))
        problems.push(
          `week: no ticket reads real code from ${repo}; at least one does each week`
        )
  // The owner's TypeScript every week (RR41), on some-ui's own.
  if (
    next.typescript &&
    !given.tickets.some(
      (t) =>
        t.language === "typescript" &&
        t.code?.some((c) => c.repo === "some-ui" && /\.tsx?$/.test(c.path))
    )
  )
    problems.push(
      "week: no TypeScript ticket reads some-ui's own TypeScript; at least one does each week"
    )
  const week = {
    schema: WEEK_SCHEMA,
    id: next.id,
    by: ROUTINE_BY,
    family: "performance-task",
    opens: next.opens,
    due: next.due,
    ...(given.company === undefined ? {} : { company: given.company }),
    role: given.role,
    audience: given.audience,
    story: given.story,
    opening: openingOfWeek(next.id),
    sla: given.sla,
    tickets: given.tickets.map((values) =>
      ticketOf(
        values,
        next.id,
        next.code,
        heldBy(next),
        tried,
        runs,
        read,
        reader,
        problems
      )
    ),
    references,
    rubric: "solo",
  }
  checkBuilt(week.tickets, runs, problems)
  const reading = readWeek(week)
  if (!reading.ok) {
    problems.push(
      ...reading.problems.map((p) => `week: ${describeWeekProblem(p)}`)
    )
    return null
  }
  const file = WeekV2Schema.parse(week)
  // The standing set reaches the week whole, or the week isn't put (C737).
  const standing = openingOfWeek(next.id)
  if (JSON.stringify(file.opening) !== JSON.stringify(standing))
    problems.push(
      `week: its opening isn't the standing set (version ${standing.version}) as it stands; the routine never writes the opening`
    )
  const oversize = oversizeWeek(file)
  if (oversize !== null) problems.push(`week: ${describeWeekProblem(oversize)}`)
  return { file, held: reading.week }
}

/** Whether a program did what its `expect` says, when its compiler had it. */
function checkRun(
  {
    what,
    language,
    expect,
  }: Omit<ReturnType<typeof programsOf>[number], "key" | "program">,
  run: ProgramRun | undefined,
  problems: Array<string>
): void {
  const { compiler } = LANGUAGE_FACTS[language]
  if (run === undefined) {
    problems.push(`week: ${what} hasn't been run with ${compiler}`)
  } else if (run.outcome === "stopped") {
    problems.push(
      `week: ${what} was stopped (${run.why}); a program finishes at once`
    )
  } else if (!expectMatches(expect, run)) {
    problems.push(
      `week: ${what} expects ${JSON.stringify(expect)}, and ${compiler} ${run.toolchain} gave ${describeRun(run)}`
    )
  }
}

function describeRun(run: ProgramRun): string {
  switch (run.outcome) {
    case "compile-error": {
      return `a compile error (${run.code ?? "no code"})`
    }
    case "prints": {
      return `a run printing ${JSON.stringify(run.stdout)}`
    }
    case "panics": {
      return "a panic"
    }
    case "throws": {
      return "an error nothing caught"
    }
    case "stopped": {
      return `a stop (${run.why})`
    }
    default: {
      return assertNever(run)
    }
  }
}

/** The files to put, or every problem, so the model fixes them in one pass. */
export function finish({
  bundle,
  history,
  values: input,
  runs,
  tried = {},
  read = (): ReturnType<ReadFile> => ({ kind: "no-clone" }),
  page = NO_PAGES,
}: {
  readonly bundle: Bundle
  readonly history: History
  readonly values: unknown
  /**
   * What each of next week's programs and academy starters did, by
   * `programsOf`'s keys.
   */
  readonly runs: Readonly<Record<string, ProgramRun>>
  /** Each of next week's what-ifs (RR38), run at its base, by `whatIfsOf`'s keys. */
  readonly tried?: Readonly<Record<string, WhatIfRun>>
  /**
   * A file at a commit, from the clones `prepare` was given (RR32), to read
   * next week's real code; none given, none read.
   */
  readonly read?: ReadFile
  /** The pages next week's readings are copied from (RR39). */
  readonly page?: Pages
}): Finished {
  const parsed = ValuesSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      problems: parsed.error.issues.map(
        (issue) => `values.${issue.path.join(".")}: ${issue.message}`
      ),
    }
  }
  const values = parsed.data
  const problems: Array<string> = bundle.newer.map(
    ({ week, rev }) =>
      `brief: the newest revision of ${week} is r${rev}, which this build doesn't read; pull main and run again`
  )
  const reader: Reader = { page, chapters: [], leftOut: [] }
  const built = buildWeek(bundle, values, runs, tried, read, reader, problems)
  const week = built?.held ?? null

  const owed = new Set(bundle.essays.map((e) => e.week))
  for (const given of values.essays)
    if (!owed.has(given.week))
      problems.push(`essays: ${given.week} isn't owed an essay this run`)
  const weeks = week === null ? history.weeks : [...history.weeks, week]
  let known: History = { weeks, essays: history.essays }
  const essays: Array<Essay> = []
  for (const ended of bundle.essays) {
    const given = values.essays.find((e) => e.week === ended.week)
    if (given === undefined) {
      problems.push(`essays: ${ended.week} is owed an essay and has no values`)
      continue
    }
    const following =
      weeks.find((w) => w.id > ended.week) ??
      (bundle.next !== null && week === null ? null : undefined)
    const essay = buildEssay(ended, given, known, following, problems)
    if (essay === null) continue
    essays.push(essay)
    known = { weeks, essays: [...known.essays, essay] }
  }
  if (bundle.next !== null && week === null && problems.length === 0) {
    problems.push(`week: ${bundle.next.id} couldn't be built`)
  }
  if (problems.length > 0) return { ok: false, problems }
  return {
    ok: true,
    readings:
      week === null || reader.chapters.length === 0
        ? null
        : readingsFile(week.id, reader.chapters),
    leftOut: reader.leftOut,
    files: [
      ...essays.map((essay) => ({
        name: `rust-essay-${essay.week.id}.json`,
        body: essay,
      })),
      ...(week === null
        ? []
        : [{ name: `rust-week-${week.id}.json`, body: built?.file }]),
    ],
  }
}
