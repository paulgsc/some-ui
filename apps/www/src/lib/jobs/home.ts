/**
 * One exchange with home for the Jobs record on a paired phone: every event home
 * does not hold yet sent, then what home holds that the phone lacks read
 * back. Over a `send`
 * port the app's home link hands in (`lib/home-link/jobs`), so this module
 * makes no request of its own. The routes are paulgsc/server's
 * `routes/jobs.rs`.
 *
 * Home's copy is a copy: the phone keeps its whole log either way, since its
 * shares count events by their place in it.
 *
 * JR1 (promise, Change-Kind: defect, #3830):
 * - Claim: a Jobs record that has not read home's whole copy since it began
 *   reads it in its next exchange, before it files a decisions or scouts
 *   file, whatever its log holds. Home's copy goes before the log, so a
 *   share the record made before the read no longer covers by place what it
 *   carried: it vouches for nothing (`home.unvouched`), and the next file
 *   restates what came back and what the record holds since home's own last
 *   share, or since the start where that read left something out, since
 *   that share's places are then off. Restating is never loss: a decisions file may repeat what an
 *   earlier one said, and the same event id is the same answer. Every
 *   later read of the whole copy, beside the exchange (`JOBS_BRINGS`, #4572)
 *   or in one that owes a file or where home refused an event, lays what the log lacks
 *   after it (TP1, #4048): another phone on the same home records there as
 *   well. A share a later read brings is that phone's, counted by place in
 *   its own log, so it vouches for nothing here, and none of what any
 *   read brings counts as sent by this record (`home.received`).
 *   A read that leaves out an event the record doesn't have, one home
 *   couldn't read (`unread`, beside the events) or this build can't, but for
 *   a kind home says is `quiet`, is not
 *   home's whole copy: until the first that is, the record files nothing
 *   and says it is incomplete (`home.recordLacks`).
 * - Family: the log at that exchange (empty; events recorded since the
 *   record began; a record set aside as unreadable and begun again; a
 *   record kept before JR1) × whether home's copy holds anything it lacks
 *   × who made what it lacks (this record before it began again; another
 *   phone, its shares and their arrivals included) × what the read left out
 *   (nothing; an event home couldn't read; one this build can't, of a kind
 *   home says is quiet or not) × whether
 *   the record has that one itself.
 * - Tolerance: an exchange whose step 2 fails files nothing either, and
 *   reads the whole copy next time. A share made before the read
 *   carried nothing the journey can place (JB2's "a restored log"): until
 *   the next file arrives, what came back and the record's own events since
 *   home's last share read as not yet sent. On a home two phones share,
 *   home's last share on that first read may be the other phone's, its
 *   places counted in its own log: what it covers of home's copy may be
 *   more or less than it carried. What this record holds itself comes
 *   after home's copy, so it is always owed; only events already on home
 *   can be passed over or restated, and one passed over reaches the
 *   mailbox once a phone whose shares don't vouch for it files again. Every
 *   read is of the whole record (TP1), so an event passed over is taken in
 *   at the first read that can read it. A record that had read the whole
 *   copy once files on while a later read leaves one out: it has all it
 *   recorded itself, and another phone's are that phone's to file. So does
 *   one an earlier build noted as read whole though it had passed an event
 *   over: which it was isn't known now, and its files went before too. A
 *   field of a known kind this build doesn't know is not kept in this log
 *   (home keeps it).
 * - Proof: `__tests__/home.test.ts`: an empty phone, a reset phone with an
 *   event of its own (home's copy first), a reset phone with a share filed
 *   (the next file owes home's events and its own), the note kept and read
 *   once on a record kept before; and "TP1: two phones on one home", in
 *   every order of the other phone's record and exchange, its share
 *   crossing over, and a reset phone; and
 *   "JR1: a read that leaves something out", over what was left out, by home
 *   or by this build, whether the record has it, and one partial read after
 *   another.
 *
 * In order:
 *
 * 1. each event in `homeOutbox`, once (`PUT /jobs/events/:id`, the event as
 *    the body). Home answers with the event it holds; a `409` (another event
 *    under that id) or a `422` (an event it won't take, with why) is a
 *    refusal, kept on the phone and not sent again until home changes (RFA1);
 * 2. for a record that hasn't read it since it began (`recordRead`, JR1
 *    above), home's whole record (`GET /jobs`), merged in by event id before
 *    the log, so a reinstalled or reset phone gets its record back; and
 *    again where a file is owed (2½), since it says what the other phone
 *    decided too, or home refused an event in this exchange, since it may
 *    hold one of that name it can't read. Each one taken in counts as held, never
 *    sent back;
 * 2½. the decisions and scouts files (`PUT /jobs/files/:name`, the file as
 *    the body), what a run missed taken back in (`deliveryView`): home hands
 *    them to the mailbox for the morning run. A file names its voice notes
 *    by id and carries no audio; each note goes home by the voice lane
 *    (LA13), and the run reads what home heard in it (paulgsc/server#596).
 *    A decisions file waits, a few seconds at most, for home's word on
 *    whether it keeps the days the file says with its share
 *    (`home-link/home-takes`, #4395).
 *    A `200` records the file shared and arrived; a `422` is a refusal,
 *    kept by what the file says, which isn't filed again until it says more
 *    or home changes (RFA1); a `409` is a name home holds another file
 *    under, another phone's (TP1), noted as taken, and the next exchange
 *    files under the day's next name;
 * 2¾. whether home should tell this phone of each kind of notice, the
 *    morning run in and a reply that waits on me (`PUT` or `DELETE
 *    /jobs/notice`, `./notice`'s `noticeFiling`): at most, for each kind,
 *    its token taken back and one filed (`./notice`'s `noticeAfter` reads
 *    each answer). A `200` records what home holds; a `422` to a `PUT`
 *    that names its kind is a home that doesn't offer that kind yet, asked
 *    again next time, and to a `DELETE` that names one, the `DELETE` sent
 *    again as every kind; to one that names none, a token home won't take,
 *    dropped so it is not sent again; a home from before the notice (a
 *    `404`) is asked again next time.
 *
 * What the screens bring is read beside that (`JOBS_BRINGS`, HERD9), none of
 * it sent:
 *
 * a. home's records of the morning runs (`GET /jobs/runs`), its newest
 *    few: what each run did, and what it couldn't, a stopped run included.
 *    A record the phone can't read is skipped, and a home that doesn't keep
 *    them (a `404`) tells none;
 * b. home's digests (`GET /jobs/digests`), the days after the newest one the
 *    phone holds (the newest few, on a phone holding none): the morning
 *    run's picks, which home takes from the mailbox. At most
 *    `DIGESTS_PER_RUN` are taken in (`fetched` decides which are kept), with
 *    the runs' records, so a look at home says both or neither. A digest the
 *    phone can't read is skipped and the rest are taken;
 * c. the next-step briefs home keeps for replies that wait on me
 *    (`GET /jobs/briefs?after=<name>`, JOBMAIL-STEP), in the order they
 *    arrived, a page of 20 at a time from the last name the phone holds,
 *    and from the first on a `422` (home holds no file by that name). A home
 *    that doesn't serve them yet (a `404`) tells none. One the phone can't
 *    read is skipped by name; which stands is `standingBriefs`'.
 *
 * d. home's whole record again (`GET /jobs`), what the log lacks merged in
 *    after it (TP1, #4048): what another phone recorded, and the outcomes
 *    the mail pass read from mail (#3789).
 *
 * What an exchange learned is handed over as it ends, however it ends: a
 * throw part way (a stop, no answer) keeps what home already confirmed.
 */
import type {
  HomeCall,
  HomeExchanged,
  ItemEnd,
  Step,
} from "@some-ui/core-utils"
import {
  eachInTurn,
  FORGOTTEN_HERE,
  inSteps,
  onceSynced,
  PASSED,
  readAs,
  refusalOf,
  turnsByOwner,
  unexpectedAnswer,
  unexpectedOf,
  WENT,
} from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import type { Digest, JobsRun } from "@some-ui/job-desk"
import { DigestSchema, JobBriefSchema, JobsRunSchema } from "@some-ui/job-desk"
import { z } from "zod"

import { newestDay } from "./digests"
import type { Outgoing, OutgoingFile } from "./files"
import { isFile, isRefusedFile } from "./files"
import type {
  HeldBrief,
  HomeRefusal,
  JobEvent,
  JobsState,
  ShareKind,
} from "./model"
import { DIGESTS_PER_RUN, SHARE_KINDS } from "./model"
import type { NoticeAction, NoticeFiling, NoticeKind } from "./notice"
import { NOTICE_KINDS, noticeAfter, noticeBody, noticeFiling } from "./notice"
import { homeOutbox } from "./sent"
import { EventSchema, unknownKindOf } from "./stored"

/** The record an exchange reads and the answers it hands back. */
export type JobsRecordPort = {
  state: () => JobsState
  answered: (
    held: ReadonlyArray<string>,
    refused: ReadonlyArray<HomeRefusal>
  ) => void
  /**
   * Events home holds, each one the log lacks taken in and counted held;
   * false if the record couldn't keep them.
   */
  merged: (
    events: ReadonlyArray<JobEvent>,
    whole: boolean,
    lacks: number
  ) => boolean
  /** The log has all home holds, as of the read just made. */
  recordWhole: () => void
  /**
   * Digests home holds, for the record to take in, and its runs' records
   * (none from a home that doesn't keep them); and whether home says an email
   * that asks something of me is still in my inbox (`./ask-left`).
   */
  fetched: (
    digests: ReadonlyArray<Digest>,
    runs?: ReadonlyArray<JobsRun>,
    asksLeft?: boolean
  ) => void
  /**
   * Briefs home served, as they arrived, and the name to
   * read after next time.
   */
  briefsFetched: (
    files: ReadonlyArray<HeldBrief>,
    after: string | null,
    unread: ReadonlyArray<string>
  ) => void
  /** The file of `kind` to file now, as the runtime builds it. */
  outgoing: (kind: ShareKind) => Outgoing
  /** Whether home keeps the days a file said, with its share, once it says (#4395). */
  takesUntouched: () => Promise<boolean>
  /**
   * Home holds `file`: recorded shared and arrived, its share saying its days
   * where home takes them (`saysDays`). False if not kept.
   */
  filed: (kind: ShareKind, file: OutgoingFile, saysDays?: boolean) => boolean
  /** Home refused this file. */
  fileRefused: (file: OutgoingFile) => void
  /** Home holds another file under this name: another phone's (TP1). */
  fileTaken: (name: string) => void
  /** What home answered of this phone's notices (`./notice`'s `noticeAfter`). */
  noticed: (action: NoticeAction) => void
}

const EventAnswer = z.object({ event: z.object({ id: z.string() }) })
/**
 * Each event's kind is read first (JOBMAIL-ACT, C2046): one of a kind a
 * newer home or phone records and this build doesn't know is passed over,
 * and reported unless home says it is `quiet`, never the whole record with it. Every read is of the whole
 * record (TP1), so a phone updated later takes them in.
 */
const HeldSchema = z.object({
  events: z.array(z.unknown()),
  /** The ids of those home holds and couldn't read; absent from a home that serves all or none. */
  unread: z.array(z.string()).default([]),
  /**
   * The kinds among them that home says hide no request and no day from me
   * when missing (#4720, C3181): one this build doesn't know is passed over
   * with no word. Absent from a home that marks none.
   */
  quiet: z.array(z.string()).default([]),
})
/** An event's id as home holds it, or empty when it has none. */
const idOf = (raw: unknown): string =>
  typeof raw === "object" &&
  raw !== null &&
  "id" in raw &&
  typeof raw.id === "string"
    ? raw.id
    : ""

/** The events home last held that this build couldn't read: reported once, not every exchange. */
let lastUnread = ""
/** Each digest is read by job-desk's own parser, not by this schema. */
const DigestsAnswer = z.object({
  digests: z.array(z.object({ day: z.iso.date(), digest: z.unknown() })),
})
/** Each record is read by job-desk's own schema, not by this one. */
const RunsAnswer = z.object({
  runs: z.array(z.object({ name: z.string(), run: z.unknown() })),
  // One yes of the mail check's, which an older home leaves out (`./ask-left`).
  // Anything else is no yes, and keeps no run back.
  asksLeft: z.literal(true).optional().catch(undefined),
})
/** Each file is read by job-desk's own schema, not by this one. */
const BriefsAnswer = z.object({
  briefs: z.array(z.object({ name: z.string(), body: z.unknown() })),
})
/** What home serves in one answer: fewer means there is no more. */
const BRIEFS_PER_ANSWER = 20
/** The most answers one exchange reads, so a long backlog comes over a few. */
const BRIEF_PAGES = 10
type Learned = { held: Array<string>; refused: Array<HomeRefusal> }

/** Whose turn it is among a record's events, and among its files. */
const eventTurns = turnsByOwner(Infinity)
const fileTurns = turnsByOwner(Infinity)

/**
 * What each event going home needs before it: an answer the outcome it
 * answers, which this version of home refuses it without, for as long as home
 * runs it (RFA1); an outcome taken back that outcome; an arrival its share; and
 * one recorded in the same moment as the one before it, that one, since home
 * serves a moment's events in the order they reached it.
 */
export function eventKeys(
  events: ReadonlyArray<JobEvent>
): ReadonlyMap<string, string> {
  const keys = new Map<string, string>()
  let before: JobEvent | null = null
  for (const event of events) {
    const needs =
      event.type === "answered" || event.type === "outcome-withdrawn"
        ? event.outcomeId
        : event.type === "arrived"
          ? event.shareId
          : null
    const needed = needs === null ? undefined : keys.get(needs)
    const beside = before?.at === event.at ? keys.get(before.id) : undefined
    const under = needed ?? beside ?? event.id
    // It needs both: what stood beside it waits under the one key too.
    if (beside !== undefined && beside !== under)
      for (const [id, key] of keys) if (key === beside) keys.set(id, under)
    keys.set(event.id, under)
    before = event
  }
  return keys
}

/** Step 1. One home fails at keeps waiting only what needs it, or shares a moment
 * with what does (ITEM1). */
const sendEvents = (
  keeping: JobsRecordPort,
  send: HomeCall,
  learned: Learned
): Promise<HomeExchanged> => {
  const going = homeOutbox(keeping.state())
  const keys = eventKeys(going)
  return eachInTurn(
    eventTurns(keeping),
    going,
    ({ id }) => keys.get(id) ?? id,
    async (event): Promise<ItemEnd> => {
      const answer = await send(
        "PUT",
        `/jobs/events/${encodeURIComponent(event.id)}`,
        JSON.stringify(event)
      )
      if (answer.status === 401) return FORGOTTEN_HERE
      if (answer.status === 409) {
        learned.refused.push({
          id: event.id,
          why: "home holds a different event under this id",
        })
        return PASSED
      }
      if (answer.status === 422) {
        learned.refused.push({ id: event.id, why: refusalOf(answer.body) })
        return PASSED
      }
      const held = readAs(EventAnswer, answer.body)?.event.id ?? null
      if (answer.status !== 200 || held !== event.id) {
        return unexpectedOf("an event", answer.status)
      }
      learned.held.push(held)
      return WENT
    }
  )
}

/**
 * What home holds that the log lacks, merged in by event id: step 2, before
 * anything is filed, and d. Home's whole copy every time (TP1, #4048): another
 * phone on the same home records there too, so what home holds did not all
 * come from this one. The first read since the record began (`recordRead`,
 * #3830) lays home's copy before the log; every later one adds what is new
 * after it. Null when the exchange goes on.
 */
async function readRecord(
  keeping: JobsRecordPort,
  send: HomeCall,
  learned: Learned
): Promise<HomeExchanged | null> {
  // Before the log until this record has read it once (#3830), not only
  // while the log is empty: a reset record may hold an event already.
  const whole = !keeping.state().home.recordRead
  const answer = await send("GET", "/jobs")
  if (answer.status === 401) return { kind: "forgotten" }
  const record = readAs(HeldSchema, answer.body)
  if (answer.status !== 200 || record === null) {
    return unexpectedAnswer("the record", answer.status)
  }
  // Home holds these, though it can't read them now: one of this phone's is
  // sent no more, and its refusal (a `409`, home unable to tell it is the
  // same) was none.
  learned.held.push(...record.unread)
  // The merge is by id, so an event the log gained while the read was out
  // is never taken twice, and home's whole copy goes before it.
  // Nothing the log lacks is a read that went well, not one that wasn't kept.
  // An event this build can't read, of a kind it doesn't know or one a newer
  // phone recorded with a value it doesn't, is passed over and the rest
  // taken (TP1): every read is whole, so a build that reads it takes it in
  // then, and one phone's newer build never stops the other's exchange.
  const events: Array<JobEvent> = []
  const passed: Array<string> = []
  for (const raw of record.events) {
    const unknown = unknownKindOf(raw)
    if (unknown !== null && record.quiet.includes(unknown)) continue
    const read = unknown === null ? EventSchema.safeParse(raw) : null
    if (read?.success === true) events.push(read.data)
    else passed.push(idOf(raw))
  }
  const unread = passed.join(" ")
  if (unread !== "" && unread !== lastUnread) {
    reportFailure({
      port: "home server (record)",
      error: {
        ...toIntentError(null),
        summary: `${String(passed.length)} of home's events couldn't be read on this phone.`,
      },
    })
  }
  lastUnread = unread
  const { log, home } = keeping.state()
  const inLog = new Set(log.map((e) => e.id))
  const lacking = events.some((e) => !inLog.has(e.id))
  const lacks = [...record.unread, ...passed].filter(
    (id) => !inLog.has(id)
  ).length
  // A whole read is merged even when nothing is lacking, so the record
  // notes it read home's copy (`recordRead`) and lays the next after the log.
  if (lacking || whole || lacks !== home.recordLacks) {
    const kept = keeping.merged(events, whole, lacks)
    if (lacking && !kept) {
      return { kind: "failed", why: "this phone couldn't keep home's record" }
    }
  }
  // Not while this build passed one over, even one the log has: home's copy
  // of it may say more.
  if (lacks === 0 && passed.length === 0) keeping.recordWhole()
  return null
}

/**
 * At most, for each kind, its token taken back and one filed, and a taking
 * back sent again as every kind.
 */
const NOTICE_FILINGS_PER_EXCHANGE = 2 * NOTICE_KINDS.length + 1

const NoticeAnswer = z.object({
  change: z.enum(["added", "unchanged", "removed"]),
})

/** Step 2¾. Null when the exchange goes on to its end. */
async function fileNotice(
  keeping: JobsRecordPort,
  send: HomeCall
): Promise<HomeExchanged | null> {
  const passed: Array<NoticeKind> = []
  let again: NoticeFiling = null
  for (let i = 0; i < NOTICE_FILINGS_PER_EXCHANGE; i += 1) {
    const filing = again ?? noticeFiling(keeping.state().home.notice, passed)
    again = null
    if (filing === null) return null
    const answer = await send(filing.method, "/jobs/notice", noticeBody(filing))
    if (answer.status === 401) return { kind: "forgotten" }
    const answered =
      answer.status === 404
        ? "absent"
        : answer.status === 422
          ? "refused"
          : answer.status === 200 && readAs(NoticeAnswer, answer.body) !== null
            ? "done"
            : null
    if (answered === null) return unexpectedAnswer("the notice", answer.status)
    const after = noticeAfter(filing, answered)
    if (after.kind === "absent") return null
    if (after.kind === "again") {
      again = after.filing
      continue
    }
    if (after.refused) {
      // Never the token: it names this phone to its push service.
      reportFailure({
        port: "home server (notice)",
        error: {
          ...toIntentError(null),
          summary: "Home didn’t take this phone’s notice token.",
        },
      })
    }
    if (after.passed !== null) passed.push(after.passed)
    keeping.noticed(after.action)
  }
  return null
}

/** The runs' records, or none from a home that doesn't keep them. */
async function readRuns(
  send: HomeCall
): Promise<
  | { runs: ReadonlyArray<JobsRun> | undefined; asksLeft: boolean }
  | HomeExchanged
> {
  const answer = await send("GET", "/jobs/runs")
  if (answer.status === 401) return { kind: "forgotten" }
  // A home from before the runs were kept: the digests still come.
  if (answer.status === 404) return { runs: undefined, asksLeft: false }
  const held = readAs(RunsAnswer, answer.body)
  if (answer.status !== 200 || held === null) {
    return unexpectedAnswer("the runs", answer.status)
  }
  const runs: Array<JobsRun> = []
  for (const { name, run } of held.runs) {
    const parsed = JobsRunSchema.safeParse(run)
    if (parsed.success) {
      runs.push(parsed.data)
      continue
    }
    reportFailure({
      port: "home server (runs)",
      error: {
        ...toIntentError(null),
        summary: `The record ${name} couldn't be read.`,
      },
    })
  }
  return { runs, asksLeft: held.asksLeft === true }
}

/** The runs, then the digests. Null when the read goes on to its end. */
async function readDigests(
  keeping: JobsRecordPort,
  send: HomeCall
): Promise<HomeExchanged | null> {
  const read = await readRuns(send)
  if ("kind" in read) return read
  const after = newestDay(keeping.state())
  const path = after === null ? "/jobs/digests" : `/jobs/digests?after=${after}`
  const answer = await send("GET", path)
  if (answer.status === 401) return { kind: "forgotten" }
  const held = readAs(DigestsAnswer, answer.body)
  if (answer.status !== 200 || held === null) {
    return unexpectedAnswer("the digests", answer.status)
  }
  const valid: Array<Digest> = []
  for (const { day, digest } of held.digests) {
    const parsed = DigestSchema.safeParse(digest)
    if (parsed.success) {
      valid.push(parsed.data)
      continue
    }
    // Only the day, never the digest (nor the parse error, which quotes
    // it): it is the owner's picks.
    reportFailure({
      port: "home server (digests)",
      error: {
        ...toIntentError(null),
        summary: `The digest for ${day} couldn't be read.`,
      },
    })
  }
  keeping.fetched(valid.slice(-DIGESTS_PER_RUN), read.runs, read.asksLeft)
  return null
}

/**
 * The briefs. Null when the read goes on to its end. What it read is kept
 * however it ends, a throw included, so a later page that fails loses
 * nothing before it.
 *
 * The phone reads on from the last name home served (`briefsAfter`). A file
 * it couldn't read is named in `briefsUnread`, and the phone reads every
 * brief from the first again when it next opens (`./stored`), so a build
 * that learns to read it gets it; each is kept once by name.
 */
async function readBriefs(
  keeping: JobsRecordPort,
  send: HomeCall
): Promise<HomeExchanged | null> {
  const from = keeping.state().home.briefsAfter
  // Where the next page starts, and where the next exchange starts.
  let after = from
  let restarted = false
  const files: Array<HeldBrief> = []
  const unread: Array<string> = []
  try {
    for (let page = 0; page < BRIEF_PAGES; page += 1) {
      const path =
        after === null
          ? "/jobs/briefs"
          : `/jobs/briefs?after=${encodeURIComponent(after)}`
      const answer = await send("GET", path)
      if (answer.status === 401) return { kind: "forgotten" }
      // A home from before briefs: nothing to read, and nothing wrong.
      if (answer.status === 404) break
      // Home holds no file by that name: read again from the first, once.
      if (answer.status === 422 && after !== null && !restarted) {
        after = null
        restarted = true
        continue
      }
      const held = readAs(BriefsAnswer, answer.body)
      if (answer.status !== 200 || held === null) {
        return unexpectedAnswer("the briefs", answer.status)
      }
      for (const { name, body } of held.briefs) {
        after = name
        const parsed = JobBriefSchema.safeParse(body)
        if (parsed.success) {
          files.push({ name, file: parsed.data })
          continue
        }
        unread.push(name)
        // The name only, never the file: it names a company and a role.
        reportFailure({
          port: "home server (briefs)",
          error: {
            ...toIntentError(null),
            summary: `The brief ${name} couldn't be read.`,
          },
        })
      }
      if (held.briefs.length < BRIEFS_PER_ANSWER) break
    }
    return null
  } finally {
    if (files.length > 0 || unread.length > 0 || after !== from) {
      keeping.briefsFetched(files, after, unread)
    }
  }
}

/** Step 2½. */
const fileOutgoing = (
  keeping: JobsRecordPort,
  send: HomeCall
): Promise<HomeExchanged> =>
  eachInTurn(
    fileTurns(keeping),
    SHARE_KINDS,
    (kind) => kind,
    async (kind): Promise<ItemEnd> => {
      const toFile = (): OutgoingFile | null => toFileNow(keeping, kind)
      if (toFile() === null) return PASSED
      // Known before the file goes: what its share says is settled for good
      // as home takes it, and this may wait a moment for home's word. Made
      // after, so it says what was decided meanwhile.
      const saysDays = kind === "decisions" && (await keeping.takesUntouched())
      const file = toFile()
      if (file === null) return PASSED
      const answer = await send(
        "PUT",
        `/jobs/files/${encodeURIComponent(file.name)}`,
        file.json
      )
      if (answer.status === 401) return FORGOTTEN_HERE
      // Home holds another file under the name: another phone filed it first
      // (TP1). The next exchange files this one under the next name.
      if (answer.status === 409) {
        keeping.fileTaken(file.name)
        return PASSED
      }
      if (answer.status === 422) {
        keeping.fileRefused(file)
        // The name only, never the file: it is the owner's decisions.
        reportFailure({
          port: "home server (files)",
          error: {
            ...toIntentError(null),
            summary: `Home didn’t take ${file.name}; it stays on this phone.`,
          },
        })
        return PASSED
      }
      if (answer.status !== 200) return unexpectedOf("a file", answer.status)
      keeping.filed(kind, file, saysDays)
      return WENT
    }
  )

/** The file of `kind` owed now, but one home refused as it says it. */
function toFileNow(
  keeping: JobsRecordPort,
  kind: ShareKind
): OutgoingFile | null {
  const made = keeping.outgoing(kind)
  return isFile(made) && !isRefusedFile(keeping.state(), made) ? made : null
}

async function exchange(
  keeping: JobsRecordPort,
  send: HomeCall,
  learned: Learned
): Promise<HomeExchanged> {
  const step =
    (run: () => Promise<HomeExchanged | null>): Step =>
    async () =>
      (await run()) ?? { kind: "synced" }
  return inSteps([
    (): Promise<HomeExchanged> => sendEvents(keeping, send, learned),
    // No file goes before home's whole copy is read: the first time (JR1), and
    // each time one is owed, since it says, and is named by, what the other
    // phone decided and filed. Read too to hear whether home holds what it
    // just refused; else what another phone recorded comes beside
    // (`JOBS_BRINGS`).
    onceSynced(
      step(() =>
        keeping.state().home.recordRead &&
        learned.refused.length === 0 &&
        !SHARE_KINDS.some((kind) => toFileNow(keeping, kind) !== null)
          ? Promise.resolve(null)
          : readRecord(keeping, send, learned)
      ),
      // A record that lacks some of home's files none, since the mail pass
      // would read it as all I said.
      () =>
        keeping.state().home.recordRead
          ? fileOutgoing(keeping, send)
          : Promise.resolve({ kind: "synced" })
    ),
    step(() => fileNotice(keeping, send)),
  ])
}

/**
 * Home's whole record read beside the lane's run (#4572): what another phone
 * recorded, and what the mail pass read. Asks nothing before the record has
 * read it once, which its exchange does (JR1).
 */
async function bringRecord(
  keeping: JobsRecordPort,
  send: HomeCall
): Promise<HomeExchanged> {
  if (!keeping.state().home.recordRead) return { kind: "synced" }
  const learned: Learned = { held: [], refused: [] }
  const ended = await readRecord(keeping, send, learned)
  if (learned.held.length > 0) keeping.answered(learned.held, [])
  return ended ?? { kind: "synced" }
}

/**
 * What the Jobs screens show of home's, read beside the lane's run
 * (`lib/home-link/jobs-reads`, HERD9): the runs and the digests, then the
 * briefs, then the record. Sends nothing of the phone's.
 */
export const JOBS_BRINGS = [
  (keeping: JobsRecordPort, send: HomeCall): Promise<HomeExchanged> =>
    readDigests(keeping, send).then((ended) => ended ?? { kind: "synced" }),
  (keeping: JobsRecordPort, send: HomeCall): Promise<HomeExchanged> =>
    readBriefs(keeping, send).then((ended) => ended ?? { kind: "synced" }),
  bringRecord,
] as const

/** Steps 1 to 3 through `send`. Throws what `send` throws. */
export async function exchangeJobs(
  keeping: JobsRecordPort,
  send: HomeCall
): Promise<HomeExchanged> {
  const learned: Learned = { held: [], refused: [] }
  try {
    return await exchange(keeping, send, learned)
  } finally {
    if (learned.held.length + learned.refused.length > 0) {
      keeping.answered(learned.held, learned.refused)
    }
  }
}
