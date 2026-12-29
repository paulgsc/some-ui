/**
 * The Monday routine's prepare step (RR18, paulgsc/some-ui#2693): from what
 * the mailbox holds, everything a model needn't decide, as one bundle.
 *
 * It decides which weeks are owed an essay (each week past its deadline with
 * no essay in the mailbox, oldest first, at most `ESSAYS_MOST` written a run), whether
 * each can be written yet (home's record final, every take heard), what each
 * ticket's answer was (a take and what home heard in it, or the silence and
 * how often the ticket was opened), and next week's frame: its id, when it
 * opens and is due, and its seeds and topics (`chooseTopics`), the decay
 * record's concepts due first (RR19, `@some-ui/video-render/decay`). The model then
 * writes only the values `values.ts` asks for; `finish.ts` builds and checks
 * the two files from the bundle and those values.
 */
import { REFERENCES } from "@rust-rounds/lib/formats/week"
import type { Reference, Ticket, Week } from "@rust-rounds/lib/formats/week"
import { REAL_CODE_FROM } from "@rust-rounds/lib/formats/week-id"
import type { MayHold } from "@rust-rounds/lib/monday/home-takes"
import { weekMayHold } from "@rust-rounds/lib/monday/home-takes"
import {
  heardByNote,
  noWordsFor,
  readFinalRecord,
} from "@rust-rounds/lib/monday/record"
import type { Heard, WeekRecord } from "@rust-rounds/lib/monday/record"
import { chooseTopics, referencesOf } from "@rust-rounds/lib/monday/topics"
import type {
  Focus,
  Seed,
  Topic,
  TopicChoice,
} from "@rust-rounds/lib/monday/topics"
import { readWeek } from "@rust-rounds/lib/week-check"
import { lineOf } from "@rust-rounds/lib/week-play/take-of"
import type { CodeRepo } from "@some-ui/core-utils"
import { pacificDay, weekAround } from "@some-ui/core-utils"
import type { Essay, Worked } from "@some-ui/video-render"
import { parseEssay, WORK_MODELS } from "@some-ui/video-render"
import type { DueConcept, Judged } from "@some-ui/video-render/decay"
import { dueAt, recordOf, weeksBetween } from "@some-ui/video-render/decay"
import { z } from "zod"

const BUNDLE_SCHEMA = "some-ui.rust-monday/1"

/** The most essays one run writes, so a run after a gap catches up over a few Mondays. */
export const ESSAYS_MOST = 2

/**
 * How many weeks home's index holds, the newest (paulgsc/server
 * `mailbox/index/rust.rs`, `NEWEST_WEEKS`): with as many after it, a week's
 * final record comes here no more, though home keeps it.
 */
const INDEX_WEEKS = 4

/**
 * How many weeks before next week an ended week still waiting on home keeps
 * its concepts off the due list; a week this run writes always does.
 */
const PENDING_WEEKS = 2

/** A file from the mailbox: its name and its body, parsed. */
export type MailboxFile = { readonly name: string; readonly body: unknown }

/** A week in `brief`: the routine's, or a revision of it (`-r2` on, C2564). */
const WEEK_NAME = /^rust-week-(\d{4}-w\d{2})(?:-r(\d+))?\.json$/
const ESSAY_NAME = /^rust-essay-(\d{4}-w\d{2})(?:-r(\d+))?\.json$/

/** What home heard in a take of one speak-to point (RR24): its words, nothing said, or nothing made out. */
type EndedPoint = {
  /** The point, by its place in `forks`, from 1. */
  readonly point: number
  readonly answer:
    | { readonly kind: "take"; readonly transcript: string }
    | {
        readonly kind: "silence" | "unheard"
        /** How often its ticket was opened. */
        readonly opened: number
      }
}

/**
 * How a ticket was worked (RR35, C2553), from home's record of its
 * hand-offs: with each model the owner named on return; copied and worked
 * alone, when every word on return was "not this time"; or copied with no
 * word on how it went. Null when none is on record, which says nothing: an
 * older home or phone never asked.
 */
export function workedOf(
  handOffs: WeekRecord["tickets"][number]["handOffs"]
): Worked | null {
  if (handOffs === undefined || handOffs.length === 0) return null
  const named = handOffs.flatMap(({ cameBack }) =>
    cameBack === undefined || cameBack.with === "none"
      ? []
      : // A model this build doesn't know by name is another model.
        [WORK_MODELS.find((model) => model === cameBack.with) ?? "other"]
  )
  const models = WORK_MODELS.filter((model) => named.includes(model))
  if (models.length > 0) return { kind: "with", models }
  return handOffs.every(({ cameBack }) => cameBack?.with === "none")
    ? { kind: "alone" }
    : { kind: "unsaid" }
}

/**
 * One ticket of a week that ended, as the essay restates it, with its
 * answer: a take of the whole ticket, a silence, a take home couldn't make
 * out, or `by-points`, no take of the whole ticket and some of its points
 * answered by takes of their own (RR24). `points` lists those, in order.
 */
export type EndedTicket = Ticket & {
  readonly answer:
    | { readonly kind: "take"; readonly transcript: string }
    | {
        readonly kind: "silence" | "unheard" | "by-points"
        readonly opened: number
      }
  readonly points: ReadonlyArray<EndedPoint>
  /** How it was worked (RR35), code's; null when no hand-off is on record. */
  readonly worked: Worked | null
}

/** A week owed its essay, ready to write. */
export type EndedWeek = {
  readonly week: string
  readonly from: string
  readonly to: string
  /** History only (C2543): a week set in an invented company restates it, so its essay reads on a render image from before. */
  readonly company?: Week["company"]
  readonly story: string
  readonly sla: Week["sla"]
  readonly references: ReadonlyArray<string>
  /**
   * The opening conversation (#3269, C738): each of the week's opening
   * questions whose answer has a take home resolved (C736) and heard
   * something in, with what it heard and that take's id, in order. Absent
   * when none has, and the essay opens as before.
   */
  readonly opening?: {
    readonly exchanges: ReadonlyArray<{
      readonly n: number
      readonly ask: string
      readonly transcript: string
      readonly take: string
    }>
  }
  readonly tickets: ReadonlyArray<EndedTicket>
}

/** Each repository's commit a week's real code is read at, by the clones `prepare` was given. */
export type CodeHeads = Readonly<Partial<Record<CodeRepo, string>>>

/** What was in the way at a step, said (RR33), as the routine reads it. */
type InTheWay = {
  readonly week: string
  readonly ticket: string
  readonly step: WeekRecord["friction"][number]["step"]
  /** What home heard in it. */
  readonly said: string
}

/** What the owner said about an error pasted in a week whose essay is already written, as the routine reads it. */
type PasteSaid = Seed & { readonly said: string }

/** What the owner said as they read one of a ticket's readings (RR40), as the routine reads it. */
type Reflection = {
  readonly week: string
  readonly ticket: string
  /** What was read: the reading's title and its link; null when the week holds no such reading. */
  readonly reading: { readonly what: string; readonly url: string } | null
  readonly said: string
}

/** Next week's frame: what code decides before the model writes it. */
type NextFrame = {
  readonly id: string
  readonly opens: string
  readonly due: string
  /**
   * What the owner asked the routine to focus on in a week that ended, not
   * yet folded into any week (RR34, C2567), with what home heard: each gets
   * a ticket of its own, which names it in `focus`.
   */
  readonly focus: ReadonlyArray<Focus>
  readonly notFolded: ReadonlyArray<Focus>
  /** Foci home heard nothing it could make out in: none is folded. */
  readonly unheardFocus: ReadonlyArray<Omit<Focus, "said">>
  readonly seeds: ReadonlyArray<Seed>
  readonly notSeeded: ReadonlyArray<Seed>
  /** What was said about each error pasted in a newest week whose essay is written: home may have heard it after that Monday. */
  readonly pastesSaid: ReadonlyArray<PasteSaid>
  readonly topics: ReadonlyArray<Topic>
  /**
   * What the owner said was in the way at a step of one of the newest
   * weeks' tickets (RR33), with what home heard in it: never judged, never
   * in an essay.
   */
  readonly inTheWay: ReadonlyArray<InTheWay>
  readonly reflections: ReadonlyArray<Reflection>
  /**
   * Real code (RR32): the commit of each repository its tickets read, as the
   * clones stood at `prepare`; at least one ticket reads each. `null` before
   * `REAL_CODE_FROM`, when no ticket may.
   */
  readonly code: CodeHeads | null
  /** Whether it holds TypeScript (RR41), and so must: a ticket at least. */
  readonly typescript: boolean
  /** Why it holds none, when it holds none. */
  readonly noTypeScript: string | null
}

export type Bundle = {
  readonly schema: typeof BUNDLE_SCHEMA
  readonly now: string
  /** The decay record's concepts due next week (RR19), which come first among its topics. */
  readonly due: ReadonlyArray<DueConcept>
  readonly essays: ReadonlyArray<EndedWeek>
  /**
   * Weeks owed an essay that never will be written: home's index no longer
   * lists them. Said each run until the week's file leaves the mailbox.
   */
  readonly gone: ReadonlyArray<string>
  /**
   * Weeks owed an essay that can't be written this run, and why, in the
   * owner's terms, with every take of the week the mailbox has no words for.
   */
  readonly waiting: ReadonlyArray<{
    readonly week: string
    readonly why: string
    readonly takes: ReadonlyArray<string>
  }>
  /** Next week's frame, or null when the mailbox already holds it. */
  readonly next: NextFrame | null
  /** Mailbox files this run couldn't read, and why. */
  readonly unread: ReadonlyArray<{
    readonly name: string
    readonly why: string
  }>
  /**
   * Each week whose newest revision in `brief` this build doesn't read: it
   * may hold a focus's ticket, so `finish` puts nothing until main is pulled.
   */
  readonly newer: ReadonlyArray<{ readonly week: string; readonly rev: number }>
}

/** Everything `finish` needs beyond the bundle: earlier weeks and essays, for the chart. */
export type History = {
  readonly weeks: ReadonlyArray<Week>
  readonly essays: ReadonlyArray<Essay>
}

export type Prepared = { readonly bundle: Bundle; readonly history: History }

/**
 * A week as the decay record reads it: each ticket's concepts and its SOLO
 * level in `answers` (an essay's tickets), or null for a silence. A take
 * home couldn't make out (HEARD2, #3072) is no check at all: it shows
 * nothing, isn't a silence and can't decay, so its ticket is left out (C431).
 * A ticket with no take of the whole ticket and points answered by takes of
 * their own (RR24) is at the lowest of their levels (C685): a concept is
 * shown as far as every point said of it shows it. A ticket whose every
 * point is answered only by takes home couldn't make out is left out too.
 */
export function judgedWeek(
  week: string,
  tickets: ReadonlyArray<Pick<Ticket, "id" | "concepts">>,
  answers: ReadonlyArray<
    Pick<Essay["tickets"][number], "id" | "answer" | "points">
  >
): Judged {
  return {
    week,
    tickets: tickets.flatMap((ticket) => {
      const held = answers.find((t) => t.id === ticket.id)
      const answer = held?.answer
      const own = (held?.points ?? []).flatMap((point) =>
        point.answer?.kind === "take" ? [point.answer.solo.level] : []
      )
      const level =
        answer?.kind === "take"
          ? answer.solo.level
          : own.length > 0
            ? Math.min(...own)
            : null
      // No check at all when every point's answer is a take home couldn't
      // make out, the ticket's or a point's own (C431).
      const unheard = (a: { readonly kind: string } | undefined): boolean =>
        a?.kind === "silence" && "unheard" in a && a.unheard === true
      if (
        level === null &&
        held?.points.every((point) => unheard(point.answer ?? held.answer)) ===
          true
      )
        return []
      return [{ concepts: ticket.concepts, level }]
    }),
  }
}

/** The weeks the mailbox holds an essay for, as the decay record reads them. */
export function judgedOf(history: History): Array<Judged> {
  return history.weeks.flatMap((week) => {
    const essay = history.essays.find((e) => e.week.id === week.id)
    return essay === undefined
      ? []
      : [judgedWeek(week.id, week.tickets, essay.tickets)]
  })
}

/** `brief`'s weeks, each as its newest revision read. */
export type BriefWeeks = {
  /** Each week's newest revision this build reads, by id, with its number (the first is 1). */
  readonly weeks: ReadonlyMap<
    string,
    { readonly rev: number; readonly week: Week }
  >
  /** Each week's newest revision named, read or not, by id: the next is one more. */
  readonly named: ReadonlyMap<string, number>
  readonly unread: ReadonlyArray<{ name: string; why: string }>
}

/**
 * `brief`'s weeks, each as home serves it (paulgsc/server#1594): the newest
 * revision it reads (C2564, C2565); one it doesn't read leaves the one
 * before it standing.
 */
export function briefWeeks(brief: ReadonlyArray<MailboxFile>): BriefWeeks {
  const weeks = new Map<string, { rev: number; week: Week }>()
  const named = new Map<string, number>()
  const unread: Array<{ name: string; why: string }> = []
  for (const file of brief) {
    const [, id, given] = WEEK_NAME.exec(file.name) ?? []
    if (id === undefined) continue
    const rev = given === undefined ? 1 : Number(given)
    named.set(id, Math.max(named.get(id) ?? 0, rev))
    const read = readWeek(file.body)
    if (!read.ok || read.week.id !== id)
      unread.push({ name: file.name, why: "not a week this build reads" })
    else if ((weeks.get(id)?.rev ?? 0) < rev)
      weeks.set(id, { rev, week: read.week })
  }
  return { weeks, named, unread }
}

/**
 * Each week whose newest revision `brief` names is one this build doesn't
 * read (a newer checkout put it). Building on the one before would drop
 * its tickets, and missing a focus it names would fold that focus twice.
 */
export function newerRevisions(
  held: BriefWeeks
): Array<{ week: string; rev: number }> {
  return [...held.named].flatMap(([week, rev]) =>
    rev > 1 && rev !== held.weeks.get(week)?.rev ? [{ week, rev }] : []
  )
}

function readBrief(brief: ReadonlyArray<MailboxFile>): {
  weeks: Array<Week>
  essays: Map<string, { rev: number; essay: Essay }>
  essayNames: Set<string>
  unread: Array<{ name: string; why: string }>
  newer: Array<{ week: string; rev: number }>
} {
  const held = briefWeeks(brief)
  const weeks = [...held.weeks.values()].map(({ week }) => week)
  const essays = new Map<string, { rev: number; essay: Essay }>()
  const essayNames = new Set<string>()
  const unread = [...held.unread]
  for (const file of brief) {
    const [, id, rev] = ESSAY_NAME.exec(file.name) ?? []
    if (id === undefined) continue
    essayNames.add(id)
    const read = parseEssay(file.body)
    const n = rev === undefined ? 1 : Number(rev)
    if (!read.ok) {
      unread.push({ name: file.name, why: "not an essay this build reads" })
    } else if ((essays.get(id)?.rev ?? 0) < n) {
      essays.set(id, { rev: n, essay: read.value })
    }
  }
  weeks.sort((a, b) => (a.id < b.id ? -1 : 1))
  return { weeks, essays, essayNames, unread, newer: newerRevisions(held) }
}

/**
 * A take's answer from what home heard in it: its words, a silence when
 * nothing was said, `unheard` when nothing was made out; null while home
 * hasn't heard it yet.
 */
function answerHeard(
  hearing: Heard | undefined,
  opened: number
):
  | { readonly kind: "take"; readonly transcript: string }
  | { readonly kind: "silence" | "unheard"; readonly opened: number }
  | null {
  if (hearing?.hearing === "silent" || hearing?.hearing === "unheard")
    return {
      kind: hearing.hearing === "silent" ? "silence" : "unheard",
      opened,
    }
  if (hearing === undefined) return null
  return { kind: "take", transcript: hearing.text }
}

/**
 * The week's opening conversation as the essay plays it (#3269): for each
 * of the week's opening questions, the take home resolved for its answer
 * (C736) when it is of the week's opening version, and what home heard in
 * it. A question with no take, or one home heard nothing in or couldn't make
 * out, is left out; one whose take home hasn't heard yet holds the essay.
 */
export function openingOf(
  week: Week,
  record: WeekRecord,
  heard: ReadonlyMap<string, Heard>
):
  | {
      readonly ok: true
      readonly exchanges: NonNullable<EndedWeek["opening"]>["exchanges"]
    }
  | { readonly ok: false; readonly why: string } {
  const exchanges: Array<
    NonNullable<EndedWeek["opening"]>["exchanges"][number]
  > = []
  for (const [i, { ask }] of (week.opening?.exchanges ?? []).entries()) {
    const n = i + 1
    const take = record.opening.find(
      (t) => t.n === n && t.version === week.opening?.version
    )
    if (take === undefined) continue
    const read = answerHeard(heard.get(take.take), 0)
    if (read === null)
      return {
        ok: false,
        why: noWordsFor(`the take on the opening's question ${n}`),
      }
    if (read.kind === "take")
      exchanges.push({ n, ask, transcript: read.transcript, take: take.take })
  }
  return { ok: true, exchanges }
}

/** A week's tickets with their answers, or why the essay can't be written yet. */
function answersOf(
  week: Week,
  record: WeekRecord,
  heard: ReadonlyMap<string, Heard>
): { ok: true; tickets: Array<EndedTicket> } | { ok: false; why: string } {
  const tickets: Array<EndedTicket> = []
  for (const ticket of week.tickets) {
    const held = record.tickets.find((t) => t.ticket === ticket.id)
    if (held === undefined) {
      return { ok: false, why: `home's record has no ${ticket.id}` }
    }
    const points: Array<EndedPoint> = []
    for (const own of held.points) {
      if (own.point > ticket.forks.length) {
        return {
          ok: false,
          why: `home's record answers point ${own.point} of ${ticket.id}, which has ${ticket.forks.length}`,
        }
      }
      const read = answerHeard(heard.get(own.take), held.opens)
      if (read === null) {
        return {
          ok: false,
          why: noWordsFor(`the take on point ${own.point} of ${ticket.id}`),
        }
      }
      points.push({ point: own.point, answer: read })
    }
    const worked = workedOf(held.handOffs)
    if (held.take === null && points.length > 0) {
      tickets.push({
        ...ticket,
        answer: { kind: "by-points", opened: held.opens },
        points,
        worked,
      })
      continue
    }
    const read = answerHeard(
      held.take === null ? { hearing: "silent" } : heard.get(held.take),
      held.opens
    )
    if (read === null) {
      return {
        ok: false,
        why: noWordsFor(`the take on ${ticket.id}`),
      }
    }
    tickets.push({ ...ticket, answer: read, points, worked })
  }
  return { ok: true, tickets }
}

/**
 * Every take the week's essay or its seeds read that the live transcripts hold
 * no words for. An opening answer may be an earlier week's take (C736).
 */
export const wordless = (
  week: Week,
  record: WeekRecord,
  heard: ReadonlyMap<string, Heard>
): ReadonlyArray<string> =>
  [
    ...record.tickets.flatMap((t) => [
      ...(t.take === null ? [] : [t.take]),
      ...t.points.map((point) => point.take),
    ]),
    ...record.opening
      .filter((t) => t.version === week.opening?.version)
      .map((t) => t.take),
    ...record.pastes.flatMap(({ note }) => (note === null ? [] : [note])),
  ].filter((take) => !heard.has(take))

/** What the owner said in a take, when home made it out. */
const saidOf = (hearing: Heard | undefined): string | null =>
  hearing?.hearing === "heard" ? hearing.text : null

/*
 * HRL1: what the owner said for the routine to read, and no essay carries,
 * is given to every Monday whose records hold its week, once home has made it
 * out: what's in the way at a step, what was said about a pasted error, and
 * a thought on a reading. The records are every final week home's index
 * holds (those of the newest four past their deadline), whether or not its
 * essay is owed, so one home heard after its own Monday is read the next.
 * One home hasn't heard, or made nothing out in, is left out of these lists,
 * never given as null. A pasted error seeds at most one ticket, the Monday
 * its week's essay is written, with what was said about it, null when home
 * hasn't made it out: then the words follow in `pastesSaid`. Until that
 * Monday, neither the error nor what was said about it is given. A run that
 * finds next week already in the mailbox shapes nothing, so gives nothing. A
 * focus is given until a ticket names it (`fociToFold`). One exception: words
 * leave the mailbox after 30 days (server#850), so after a missed Monday the
 * oldest week's can be gone, and are left out as if not heard. Held by
 * heard-late.test.ts, over what was said, when home heard it and whether the
 * week's essay is written.
 */

/** What was in the way at a step of any final week (RR33), each naming its week (HRL1). */
const inTheWayIn = (
  weeks: ReadonlyArray<Week>,
  finals: ReadonlyMap<string, WeekRecord>,
  heard: ReadonlyMap<string, Heard>
): ReadonlyArray<InTheWay> =>
  weeks.flatMap((week) =>
    (finals.get(week.id)?.friction ?? []).flatMap(({ ticket, step, take }) => {
      const said = saidOf(heard.get(take))
      return said === null ? [] : [{ week: week.id, ticket, step, said }]
    })
  )

/**
 * What was said about each error pasted in any final week whose essay is
 * `written` (HRL1). Until then its errors seed no ticket, and the Monday
 * they do, each seed carries what was said about it.
 */
const pastesSaidIn = (
  weeks: ReadonlyArray<Week>,
  finals: ReadonlyMap<string, WeekRecord>,
  heard: ReadonlyMap<string, Heard>,
  written: { has: (week: string) => boolean }
): ReadonlyArray<PasteSaid> =>
  weeks.flatMap((week) =>
    (written.has(week.id) ? (finals.get(week.id)?.pastes ?? []) : []).flatMap(
      ({ at, text, note }) => {
        const said = note === null ? null : saidOf(heard.get(note))
        return said === null ? [] : [{ week: week.id, at, text, said }]
      }
    )
  )

/** What the owner said on the readings of any final week (RR40), each naming its week and what was read (HRL1). */
export const reflectionsIn = (
  weeks: ReadonlyArray<Week>,
  finals: ReadonlyMap<string, WeekRecord>,
  heard: ReadonlyMap<string, Heard>
): ReadonlyArray<Reflection> =>
  weeks.flatMap((week) =>
    (finals.get(week.id)?.reflections ?? []).flatMap(
      ({ ticket, reading, take }) => {
        const said = saidOf(heard.get(take))
        if (said === null) return []
        const read = week.tickets.find(({ id }) => id === ticket)?.readings?.[
          reading - 1
        ]
        return [
          {
            week: week.id,
            ticket,
            reading:
              read === undefined ? null : { what: read.what, url: read.url },
            said,
          },
        ]
      }
    )
  )

const fullNames = (references: ReadonlyArray<Reference>): Array<string> =>
  references.map((reference) => REFERENCES[reference])

/**
 * The foci next week folds in (RR34, C2567): each said in a week home made
 * final, from every final record `monday pull` brings (home's index holds
 * the newest four weeks past their deadline), not only the weeks owed an
 * essay, so a focus past `FOCUS_MOST` is offered again each Monday while
 * its week is there. A focus a ticket of any week already names was folded
 * in, on call or a Monday before (C2565). One home hasn't heard yet waits;
 * one home heard nothing it could make out in is said only the Monday its
 * week's essay is written (`ending`), and never folded.
 */
export function fociToFold({
  weeks,
  finals,
  heard,
  ending,
}: {
  readonly weeks: ReadonlyArray<Week>
  readonly finals: ReadonlyArray<WeekRecord>
  readonly heard: ReadonlyMap<string, Heard>
  readonly ending: ReadonlySet<string>
}): {
  foci: Array<Focus>
  unheardFocus: Array<Omit<Focus, "said">>
} {
  const folded = new Set(
    weeks.flatMap((week) =>
      week.tickets.flatMap((t) => (t.focus === undefined ? [] : [t.focus]))
    )
  )
  const foci: Array<Focus> = []
  const unheardFocus: Array<Omit<Focus, "said">> = []
  for (const record of finals) {
    for (const { at, take } of record.focus) {
      const line = lineOf({ kind: "focus", week: record.week, at })
      if (folded.has(line)) continue
      const hearing = heard.get(take)
      // Not heard yet: it waits for a later Monday, said nowhere.
      if (hearing === undefined) continue
      const said = saidOf(hearing)
      if (said !== null) foci.push({ week: record.week, at, line, said })
      else if (ending.has(record.week))
        unheardFocus.push({ week: record.week, at, line })
    }
  }
  return { foci, unheardFocus }
}

/** The bundle for a run at `now`, and the history `finish` draws the chart from. */
export function prepare({
  now,
  brief,
  records,
  transcripts,
  code = {},
  typescript: here = { may: false, why: "nothing says home takes it" },
}: {
  readonly now: Date
  /** The mailbox's `brief` folder's weeks and essays. */
  readonly brief: ReadonlyArray<MailboxFile>
  /** Every final record `monday pull` brought, as home gave them. */
  readonly records: ReadonlyArray<unknown>
  /** The mailbox's `transcript` folder's files. */
  readonly transcripts: ReadonlyArray<MailboxFile>
  /** Each repository's commit, from the clones given (RR32); none given, none read. */
  readonly code?: CodeHeads
  /** Whether home takes a TypeScript program and it's proved here (`./home-takes`). */
  readonly typescript?: MayHold
}): Prepared {
  const { weeks, essays, essayNames, unread, newer } = readBrief(brief)
  const heard = heardByNote(transcripts)
  const finals = new Map<string, WeekRecord>()
  const refused = new Map<string, string>()
  for (const input of records) {
    const read = readFinalRecord(input)
    if (read.ok) finals.set(read.record.week, read.record)
    else {
      const named = z.object({ week: z.string() }).safeParse(input)
      if (named.success)
        refused.set(named.data.week, `home's record of it: ${read.why}`)
    }
  }

  const owed = weeks
    .filter((week) => Date.parse(week.due) < now.getTime())
    .filter((week) => !essayNames.has(week.id))
  // EO1: a week that can't be written takes no place from a later one that
  // can: the limit counts what is written, never what is tried. Held by
  // monday.test.ts, over where such weeks stand, how each is held up (no
  // record, one refused, no words) and which are written already: a test for
  // each state of the first, so each has VP1's minute on a slow CI runner.
  const weeksAfter = (id: string): number =>
    weeks.filter((week) => week.id > id).length
  const ended: Array<EndedWeek> = []
  const gone: Array<string> = []
  const waiting: Array<Bundle["waiting"][number]> = []
  const seeds: Array<Seed> = []
  for (const week of owed) {
    const record = finals.get(week.id)
    if (
      record === undefined &&
      !refused.has(week.id) &&
      weeksAfter(week.id) >= INDEX_WEEKS
    ) {
      gone.push(week.id)
      continue
    }
    if (record === undefined) {
      waiting.push({
        week: week.id,
        why: refused.get(week.id) ?? "home's final record of it isn't here",
        takes: [],
      })
      continue
    }
    const answers = answersOf(week, record, heard)
    if (!answers.ok) {
      waiting.push({
        week: week.id,
        why: answers.why,
        takes: wordless(week, record, heard),
      })
      continue
    }
    const opening = openingOf(week, record, heard)
    if (!opening.ok) {
      waiting.push({
        week: week.id,
        why: opening.why,
        takes: wordless(week, record, heard),
      })
      continue
    }
    // Ready, and left for the next run.
    if (ended.length === ESSAYS_MOST) continue
    ended.push({
      week: week.id,
      from: pacificDay(new Date(week.opens)),
      to: pacificDay(new Date(week.due)),
      ...(week.company === undefined ? {} : { company: week.company }),
      story: week.story,
      sla: week.sla,
      // A TypeScript focus folded into a week of Rust adds no reference to
      // it, since a revision changes nothing else (C2565).
      references: fullNames(referencesOf(week.references, week.tickets)),
      ...(opening.exchanges.length > 0
        ? { opening: { exchanges: opening.exchanges } }
        : {}),
      tickets: answers.tickets,
    })
    for (const paste of record.pastes) {
      seeds.push({
        week: week.id,
        at: paste.at,
        text: paste.text,
        said: paste.note === null ? null : saidOf(heard.get(paste.note)),
      })
    }
  }

  const writing = new Set(ended.map((week) => week.week))
  const { foci, unheardFocus } = fociToFold({
    weeks,
    finals: [...finals.values()],
    heard,
    ending: writing,
  })

  const around = weekAround(now)
  const nextId = around.id
  const history: History = {
    weeks,
    essays: [...essays.values()].map(({ essay }) => essay),
  }
  const pending = new Set(
    weeks
      .filter((week) => Date.parse(week.due) < now.getTime())
      .filter((week) => !essayNames.has(week.id))
      .filter(
        (week) =>
          writing.has(week.id) || weeksBetween(week.id, nextId) <= PENDING_WEEKS
      )
      .flatMap((week) =>
        week.tickets.flatMap((t) => t.concepts.map((c) => c.id))
      )
  )
  const due = dueAt(recordOf(judgedOf(history)), nextId, pending)
  let next: NextFrame | null = null
  if (!weeks.some((week) => week.id === nextId)) {
    const held = weekMayHold(nextId, here)
    const typescript = held.may
    const choice: TopicChoice = chooseTopics({
      typescript,
      weeks,
      focus: foci,
      seeds,
      due,
    })
    next = {
      id: nextId,
      opens: around.opens,
      due: around.due,
      ...choice,
      typescript,
      noTypeScript: held.may ? null : held.why,
      unheardFocus,
      pastesSaid: pastesSaidIn(weeks, finals, heard, essayNames),
      inTheWay: inTheWayIn(weeks, finals, heard),
      reflections: reflectionsIn(weeks, finals, heard),
      code: nextId >= REAL_CODE_FROM ? code : null,
    }
  }

  return {
    bundle: {
      schema: BUNDLE_SCHEMA,
      now: now.toISOString(),
      due,
      essays: ended,
      gone,
      waiting,
      next,
      unread,
      newer,
    },
    history,
  }
}
