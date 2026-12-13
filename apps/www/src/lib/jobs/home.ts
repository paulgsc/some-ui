/**
 * One exchange with home for the Jobs record on a paired phone: every event home
 * does not hold yet sent, then what home holds that the phone lacks read
 * back, then the digests home holds that the phone does not. Over a `send`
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
 *   share. Restating is never loss: a decisions file may repeat what an
 *   earlier one said, and the same event id is the same answer.
 * - Family: the log at that exchange (empty; events recorded since the
 *   record began; a record set aside as unreadable and begun again; a
 *   record kept before JR1) × whether home's copy holds anything it lacks.
 * - Tolerance: an exchange that fails before step 2 files nothing either,
 *   and reads the whole copy next time. A share made before the read
 *   carried nothing the journey can place (JB2's "a restored log"): until
 *   the next file arrives, what came back and the record's own events since
 *   home's last share read as not yet sent. A whole read passes over an
 *   event of a kind this build doesn't know: home's own kinds come back
 *   through `?source=mail` once a build knows them, but one the phone
 *   recorded on a newer build, restored onto an older one, stays on home
 *   and out of this log (running a build older than the record is outside
 *   JR1).
 * - Proof: `__tests__/home.test.ts`: an empty phone, a reset phone with an
 *   event of its own (home's copy first, no mail-only read), a reset phone
 *   with a share filed (the next file owes home's events and its own), the
 *   note kept
 *   and read once on a record kept before.
 *
 * In order:
 *
 * 1. each event in `homeOutbox`, once (`PUT /jobs/events/:id`, the event as
 *    the body). Home answers with the event it holds; a `409` (another event
 *    under that id) or a `422` (an event it won't take, with why) is a
 *    refusal, kept on the phone and not sent again;
 * 2. what home holds that the log lacks, merged in by event id: home's whole
 *    record (`GET /jobs`) until this record has read it since it began
 *    (`recordRead`, JR1 below), so a reinstalled or reset phone gets its
 *    record back, and otherwise only what home recorded itself (`GET /jobs?source=mail`: the outcomes the mail pass read
 *    from mail, #3789). Each one taken in counts as held, never sent back;
 * 2½. the decisions and scouts files (`PUT /jobs/files/:name`, the file as
 *    the body), what a run missed taken back in (`deliveryView`): home hands
 *    them to the mailbox for the morning run. A file names its voice notes
 *    by id and carries no audio; each note goes home by the voice lane
 *    (LA13), and the run reads what home heard in it (paulgsc/server#596).
 *    A `200` records the file shared and arrived; a `409` or `422` is a
 *    refusal, kept by name and the file never filed again;
 * 2¾. whether home should tell this phone of each kind of notice, the
 *    morning run in and a reply that waits on me (`PUT` or `DELETE
 *    /jobs/notice`, `./notice`'s `noticeFiling`): at most, for each kind,
 *    its token taken back and one filed. A `200` records what home holds;
 *    a `422` to a filing that names its kind is a home that doesn't offer
 *    that kind yet, asked again next time, and to one that doesn't, a
 *    token home won't take, dropped so it is not sent again; a home from
 *    before the notice (a `404`) is asked again next time;
 * 3. home's records of the morning runs (`GET /jobs/runs`), its newest
 *    few: what each run did, and what it couldn't, a stopped run included.
 *    A record the phone can't read is skipped, and a home that doesn't keep
 *    them (a `404`) tells none;
 * 4. home's digests (`GET /jobs/digests`), the days after the newest one the
 *    phone holds (the newest few, on a phone holding none): the morning
 *    run's picks, which home takes from the mailbox. At most
 *    `DIGESTS_PER_RUN` are taken in (`fetched` decides which are kept), with
 *    step 3's records, so a look at home says both or neither. A digest the
 *    phone can't read is skipped and the rest are taken;
 * 5. the next-step briefs home keeps for replies that wait on me
 *    (`GET /jobs/briefs?after=<name>`, JOBMAIL-STEP), in the order they
 *    arrived, a page of 20 at a time from the last name the phone holds,
 *    and from the first on a `422` (home holds no file by that name). A home
 *    that doesn't serve them yet (a `404`) tells none. One the phone can't
 *    read is skipped by name; which stands is `standingBriefs`'.
 *
 * What an exchange learned is handed over as it ends, however it ends: a
 * throw part way (a stop, no answer) keeps what home already confirmed.
 */
import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"
import { readAs, refusalOf, unexpectedAnswer } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import type { Digest, JobsRun } from "@some-ui/job-desk"
import { DigestSchema, JobBriefSchema, JobsRunSchema } from "@some-ui/job-desk"
import { z } from "zod"

import { newestDay } from "./digests"
import type { Outgoing, OutgoingFile } from "./files"
import { isFile } from "./files"
import type {
  HeldBrief,
  HomeRefusal,
  JobEvent,
  JobsState,
  ShareKind,
} from "./model"
import { DIGESTS_PER_RUN } from "./model"
import type { NoticeFiling, NoticeKind } from "./notice"
import { namedKind, NOTICE_KINDS, noticeBody, noticeFiling } from "./notice"
import { homeOutbox } from "./sent"
import { EventSchema, isUnknownKind } from "./stored"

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
  merged: (events: ReadonlyArray<JobEvent>, whole: boolean) => boolean
  /**
   * Digests home holds, for the record to take in, and its runs' records
   * (none from a home that doesn't keep them).
   */
  fetched: (
    digests: ReadonlyArray<Digest>,
    runs?: ReadonlyArray<JobsRun>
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
  /** Home holds `file`: recorded shared and arrived. False if not kept. */
  filed: (kind: ShareKind, file: OutgoingFile) => boolean
  /** Home refused the file of this name. */
  fileRefused: (name: string) => void
  /** Home did what `filing` asked of this phone's notices. */
  noticeTaken: (filing: NonNullable<NoticeFiling>) => void
  /** Home doesn't offer notices of `kind` yet. */
  noticeUnoffered: (kind: NoticeKind) => void
  /** Home won't take this phone's token: it is dropped. */
  noticeRefused: () => void
}

const EventAnswer = z.object({ event: z.object({ id: z.string() }) })
/**
 * Each event's kind is read first (JOBMAIL-ACT, C2046): one of a kind a
 * newer home records and this build doesn't know is passed over and
 * reported, never the whole record with it. Such kinds are home's own, from
 * mail, so a phone updated later reads them through `?source=mail`.
 */
const HeldSchema = z.object({ events: z.array(z.unknown()) })
const KnownEvents = z.array(EventSchema)
/** Each digest is read by job-desk's own parser, not by this schema. */
const DigestsAnswer = z.object({
  digests: z.array(z.object({ day: z.iso.date(), digest: z.unknown() })),
})
/** Each record is read by job-desk's own schema, not by this one. */
const RunsAnswer = z.object({
  runs: z.array(z.object({ name: z.string(), run: z.unknown() })),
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

/** Step 1. Null when every event is dealt with and the exchange goes on. */
async function sendEvents(
  keeping: JobsRecordPort,
  send: HomeCall,
  learned: Learned
): Promise<HomeExchanged | null> {
  for (const event of homeOutbox(keeping.state())) {
    const answer = await send(
      "PUT",
      `/jobs/events/${encodeURIComponent(event.id)}`,
      JSON.stringify(event)
    )
    if (answer.status === 401) return { kind: "forgotten" }
    if (answer.status === 409) {
      learned.refused.push({
        id: event.id,
        why: "home holds a different event under this id",
      })
      continue
    }
    if (answer.status === 422) {
      learned.refused.push({ id: event.id, why: refusalOf(answer.body) })
      continue
    }
    const held = readAs(EventAnswer, answer.body)?.event.id ?? null
    if (answer.status !== 200 || held !== event.id) {
      return unexpectedAnswer("an event", answer.status)
    }
    learned.held.push(held)
  }
  return null
}

/**
 * Step 2: what home holds that the log lacks, merged in by event id. A record
 * that hasn't read home's whole copy since it began (`recordRead`, #3830)
 * reads it, before anything is filed; any other reads only what home
 * recorded itself (`?source=mail`, the outcomes the mail pass read from mail,
 * #3789), since every other event home holds came from this phone. Null
 * when the exchange goes on.
 */
async function readRecord(
  keeping: JobsRecordPort,
  send: HomeCall
): Promise<HomeExchanged | null> {
  // The whole copy until this record has read it once (#3830), not only
  // while the log is empty: a reset record may hold an event already.
  const whole = !keeping.state().home.recordRead
  const answer = await send("GET", whole ? "/jobs" : "/jobs?source=mail")
  if (answer.status === 401) return { kind: "forgotten" }
  // A home before the mail outcomes that refuses the narrow read has
  // nothing of its own to give: the exchange goes on.
  if (!whole && (answer.status === 400 || answer.status === 404)) return null
  const record = readAs(HeldSchema, answer.body)
  if (answer.status !== 200 || record === null) {
    return unexpectedAnswer("the record", answer.status)
  }
  // The merge is by id, so an event the log gained while the read was out
  // is never taken twice, and home's whole copy goes before it.
  // Nothing the log lacks is a read that went well, not one that wasn't kept.
  // Only a kind this build doesn't know is passed over; one of a known kind
  // that doesn't parse fails the read, as before.
  const known = record.events.filter((raw) => !isUnknownKind(raw))
  const read = KnownEvents.safeParse(known)
  if (!read.success) return unexpectedAnswer("the record", answer.status)
  const events = read.data
  const passed = record.events.length - known.length
  if (passed > 0) {
    reportFailure({
      port: "home server (record)",
      error: {
        ...toIntentError(null),
        summary: `${String(passed)} of home's events couldn't be read on this phone.`,
      },
    })
  }
  const inLog = new Set(keeping.state().log.map((e) => e.id))
  const lacking = events.some((e) => !inLog.has(e.id))
  // A whole read is merged even when nothing is lacking, so the record
  // notes it read home's copy (`recordRead`) and reads only mail's after.
  if (!lacking && !whole) return null
  const kept = keeping.merged(events, whole)
  if (lacking && !kept) {
    return { kind: "failed", why: "this phone couldn't keep home's record" }
  }
  return null
}

/** At most, for each kind, its token taken back and one filed. */
const NOTICE_FILINGS_PER_EXCHANGE = 2 * NOTICE_KINDS.length

const NoticeAnswer = z.object({
  change: z.enum(["added", "unchanged", "removed"]),
})

/** Step 2¾. Null when the exchange goes on to its end. */
async function fileNotice(
  keeping: JobsRecordPort,
  send: HomeCall
): Promise<HomeExchanged | null> {
  const passed: Array<NoticeKind> = []
  for (let i = 0; i < NOTICE_FILINGS_PER_EXCHANGE; i += 1) {
    const filing = noticeFiling(keeping.state().home.notice, passed)
    if (filing === null) return null
    const answer = await send(filing.method, "/jobs/notice", noticeBody(filing))
    if (answer.status === 401) return { kind: "forgotten" }
    // A home from before the notice: nothing filed, and asked again later.
    if (answer.status === 404) return null
    const named = namedKind(filing)
    if (answer.status === 422 && named !== null) {
      // A home from before this kind: it holds none of it, and is asked
      // again next exchange. Not a failure, so nothing is reported.
      passed.push(named)
      if (filing.method === "PUT") keeping.noticeUnoffered(named)
      else keeping.noticeTaken(filing)
      continue
    }
    if (answer.status === 422) {
      // Never the token: it names this phone to its push service.
      reportFailure({
        port: "home server (notice)",
        error: {
          ...toIntentError(null),
          summary: "Home didn’t take this phone’s notice token.",
        },
      })
      if (filing.method === "PUT") keeping.noticeRefused()
      else keeping.noticeTaken(filing)
      continue
    }
    if (answer.status !== 200 || readAs(NoticeAnswer, answer.body) === null) {
      return unexpectedAnswer("the notice", answer.status)
    }
    keeping.noticeTaken(filing)
  }
  return null
}

/** Step 3: the records, or none from a home that doesn't keep them. */
async function readRuns(
  send: HomeCall
): Promise<{ runs: ReadonlyArray<JobsRun> | undefined } | HomeExchanged> {
  const answer = await send("GET", "/jobs/runs")
  if (answer.status === 401) return { kind: "forgotten" }
  // A home from before the runs were kept: the digests still come.
  if (answer.status === 404) return { runs: undefined }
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
  return { runs }
}

/** Steps 3 and 4. Null when the exchange goes on to its end. */
export async function readDigests(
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
  keeping.fetched(valid.slice(-DIGESTS_PER_RUN), read.runs)
  return null
}

/**
 * Step 5. Null when the exchange goes on to its end. What it read is kept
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

const FILED: ReadonlyArray<ShareKind> = ["decisions", "scouts"]

/** Step 2½. Null when the exchange goes on to its end. */
async function fileOutgoing(
  keeping: JobsRecordPort,
  send: HomeCall
): Promise<HomeExchanged | null> {
  for (const kind of FILED) {
    const file = keeping.outgoing(kind)
    if (!isFile(file)) continue
    if (keeping.state().home.refusedFiles.includes(file.name)) continue
    const answer = await send(
      "PUT",
      `/jobs/files/${encodeURIComponent(file.name)}`,
      file.json
    )
    if (answer.status === 401) return { kind: "forgotten" }
    if (answer.status === 409 || answer.status === 422) {
      keeping.fileRefused(file.name)
      // The name only, never the file: it is the owner's decisions.
      reportFailure({
        port: "home server (files)",
        error: {
          ...toIntentError(null),
          summary: `Home didn’t take ${file.name}; it stays on this phone.`,
        },
      })
      continue
    }
    if (answer.status !== 200) return unexpectedAnswer("a file", answer.status)
    keeping.filed(kind, file)
  }
  return null
}

async function exchange(
  keeping: JobsRecordPort,
  send: HomeCall,
  learned: Learned
): Promise<HomeExchanged> {
  const sent = await sendEvents(keeping, send, learned)
  if (sent !== null) return sent
  const read = await readRecord(keeping, send)
  if (read !== null) return read
  const filed = await fileOutgoing(keeping, send)
  if (filed !== null) return filed
  const told = await fileNotice(keeping, send)
  if (told !== null) return told
  const digests = await readDigests(keeping, send)
  if (digests !== null) return digests
  return (await readBriefs(keeping, send)) ?? { kind: "synced" }
}

/** Steps 1 to 5 through `send`. Throws what `send` throws. */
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
