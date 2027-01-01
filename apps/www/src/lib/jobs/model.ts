/**
 * The Jobs wing on the phone, as a value: the digests opened, and an
 * append-only log of everything done with them. `step` is the whole policy;
 * `./runtime` reads files, records voice notes, shares, and decides which
 * late result is stale. React only forwards events (CLAUDE.md, "React is
 * not the coordinator"). What the screens read off the log lives beside it,
 * each module a walk that changes nothing: `./standing` (where a pick
 * stands), `./digests` (the digests kept), `./course` (the applications),
 * `./sent` (what has gone out) and `./voice-forms` (whose notes are whose).
 *
 * The log is the record ("Never lose the record", CLAUDE.md): `step` only
 * appends to it, and a later event says what changed (a pick passed, then
 * taken, is taken). Nothing here removes an event. Digests are copies of
 * files kept in Drive's `some-ui jobs/Brief`, opened from a file or taken in
 * from home (`fetched`): the
 * phone keeps every digest the log names, that has a pick still open (it
 * holds a queue slot), that Today shows or that a suggested job still needs
 * (`./suggested-answers`), and of the rest only the newest
 * `DIGESTS_KEPT`. A pick left untouched for `LAPSE_DAYS` days lapses
 * (`standingOf` in `./standing`): it no longer holds a slot, and nothing is
 * recorded, since the lapse follows from the digest's day alone.
 */
import { assertNever } from "@some-ui/core-utils"
import type {
  AdjacentFamily,
  Board,
  DEBRIEF_RESULTS,
  Digest,
  FRICTION,
  JobBrief,
  JobsRun,
  JobBooking,
  JobStep,
  NextStepReason,
  OUTCOMES,
  PASS_REASONS,
  Readiness,
  WaitingOutcome,
} from "@some-ui/job-desk"
import {
  DebriefMinutesSchema,
  FrictionSchema,
  isAnswerDay,
  MAX_ANSWER_NOTE,
  MAX_ASKS,
  MAX_NOTE,
  MAX_POSTING_AGE_DAYS,
  MAX_POSTING_TEXT,
  MAX_SCOUT_TITLE,
  MAX_URL,
  pacificDay,
  ScoutLocationSchema,
  ScoutPostedOnSchema,
} from "@some-ui/job-desk"

import {
  isYours,
  standingOutcomes,
  waitingAsks,
  withoutSlippedPlans,
} from "./course"
import type { NoticeAction, NoticeState } from "./notice"
import { NO_NOTICE, stepNotice } from "./notice"
import {
  byRecorded,
  DECIDED,
  decisionOf,
  isPickStep,
  openOf,
  progressOf,
} from "./standing"
import { daysAnswering } from "./suggested-answers"
import {
  abandonedVoice,
  askOwner,
  formVoice,
  MAX_ANSWER_VOICE,
  named,
  namedBy,
  pickOwner,
  scoutOwner,
} from "./voice-forms"

export type PassReason = (typeof PASS_REASONS)[number]
export type FrictionChip = (typeof FRICTION)[number]
export type Outcome = (typeof OUTCOMES)[number]
export type DebriefResult = (typeof DEBRIEF_RESULTS)[number]
export const SHARE_KINDS = ["decisions", "scouts"] as const
export type ShareKind = (typeof SHARE_KINDS)[number]

/** How `home.refusedFiles` names a file of `kind` that said `says` (`OutgoingFile`). */
export const refusedFile = (kind: ShareKind, says: string): string =>
  `${kind}@${says}`

/** The most days home keeps with a share; one with more says none. */
export const UNTOUCHED_MAX = 366

/**
 * The digests no event names that the phone keeps a copy of: one a day for as
 * long as a suggested job is listed, its first day and its last included.
 */
export const DIGESTS_KEPT = MAX_POSTING_AGE_DAYS + 1

/**
 * The most digests one exchange with home takes in. Home answers with at
 * most this many (paulgsc/server's `DIGESTS_PER_ANSWER`), and the phone takes
 * no more than this from any answer.
 */
export const DIGESTS_PER_RUN = 7

/**
 * The morning runs' records the phone keeps, newest first: a week, as many as
 * home answers with (paulgsc/server's `RUNS_PER_ANSWER`). Each is a copy of
 * one home keeps for good, so the ones let go here are lost to nothing.
 */
export const RUNS_KEPT = 7

/** A voice note's audio is on the shelf under `id`. */
export type VoiceNote = {
  id: string
  mimeType: string
  durationMs: number
  /** Whose note it is, until an event names it. */
  owner: string
  /** When it was kept, ISO; a note kept before the phone noted that has none. */
  at?: string
  /**
   * Out of its form's draft, kept (MIC5): recorded again by a Redo (D2) or
   * set aside (D3). Absent for a note in the draft.
   */
  standing?: "earlier" | "set-aside"
  /**
   * When it was set aside, ISO 8601, written with its standing and never
   * after: home's mark is sent with it (MIC2). Absent on one not set aside,
   * and on one set aside before the phone noted when.
   */
  setAsideAt?: string
  /**
   * What home is told a note no event names belongs to (`<day>:<pick>`, or
   * the scout's id), and its time: that of the event that recorded its form,
   * for one out of the draft; or, for any whose form was given up on
   * (`forms-given-up`), when it was said, so one filed again says the same.
   * It goes home under that, and leaves the form (#2443).
   */
  filed?: { ref: string; at: string }
}

/**
 * What I did about a next step a reply asked of me (`answered`, #3789,
 * JOBMAIL-STEP; the owner: "Scheduled, then done"): `scheduled` is booked or
 * set, on the day `on` when there is one; `done` is "I've done my part";
 * `no-go` says why not, from job-desk's closed list (`NEXT_STEP_REASONS`),
 * since why I decline is data about me (the owner, #3789 comment
 * 7538081218). `go`, with how ready I felt, is retired: the phone never
 * records one now, and reads each one kept as going through with no day.
 * The decisions file shares each one in the same shape
 * (`NextStepAnswerSchema`).
 *
 * `later` says I saw it and put it aside (JC4): it still waits on me, so it
 * is no answer to the step, and no file shares it. The rule, the same on home:
 * a `later` counts only while the ask has no other answer. Any other answer
 * stands over it, whatever order they were given or arrive in. Of several
 * `later`s, the newest by `at`, then `id`, stands.
 */
export type Answer =
  | { answer: "scheduled"; on?: string }
  | { answer: "done" }
  | { answer: "go"; readiness?: Readiness }
  | {
      answer: "no-go"
      reason: NextStepReason
      /**
       * Why, said aloud (C3095): the ids of my notes, absent with none, at
       * most `MAX_ANSWER_VOICE`. Kept on home, for me alone: no file names them.
       */
      voice?: ReadonlyArray<string>
    }
  | { answer: "later" }

/**
 * A scout as the form makes it; the runtime gives it its `id`. `location`
 * and `postedOn` are left out when I give none, so a scout without them is
 * the event it always was.
 */
export type ScoutDraft = {
  url: string
  title: string
  why: string
  postingText: string | null
  /** Where the posting is, as its page says. */
  location?: string
  /** The day its page says it was posted, or null when the page shows none. */
  postedOn?: string | null
  /** The suggested job whose posting I pasted, by its event's id (#4721). */
  suggestionId?: string
} & (
  | { track: "software"; family: null }
  | { track: "adjacent"; family: AdjacentFamily }
)

type Scout = { id: string } & ScoutDraft

/** Names one pick: ids are unique only within the digest of `day`. */
export type PickRef = { day: string; pickId: string; fingerprint: string }

/** One line of the record. `id` and `at` come from the runtime. */
export type JobEvent = { id: string; at: string } & (
  | ({ type: "taken" } & PickRef)
  /** `archived` in `@some-ui/job-desk`'s decisions. */
  | ({ type: "archived" } & PickRef)
  | ({
      type: "passed"
      reasons: ReadonlyArray<PassReason>
      note: string
      voice: ReadonlyArray<string>
    } & PickRef)
  /** Why I fit a pick I took: the next run redrafts its application from it. */
  | ({
      type: "fit-note"
      note: string
      voice: ReadonlyArray<string>
    } & PickRef)
  | ({ type: "resume-ready" } & PickRef)
  | ({ type: "apply-opened" } & PickRef)
  /** A posting read through, with no verdict: it never moves the pick. */
  | ({ type: "read" } & PickRef)
  | ({
      type: "debrief"
      /** Null when left unsaid. */
      minutes: number | null
      friction: number | null
      chips: ReadonlyArray<FrictionChip>
      what: string
      voice: ReadonlyArray<string>
      result: DebriefResult
    } & PickRef)
  | {
      type: "outcome"
      fingerprint: string
      event: Outcome
      on: string
      note: string
      /**
       * `mail` when the mail pass read it from a reply (#3789) and home kept
       * it; absent on every outcome the phone records.
       */
      source?: "mail"
    }
  /**
   * An application home read from a board's confirmation email (#3789,
   * C1940): one the phone never saw, such as one sent through Indeed. Only
   * home records it; the phone takes it in and never sends it back.
   */
  | {
      type: "applied"
      fingerprint: string
      company: string
      title: string
      location: string
      board: Board
      /** The day it was sent, in America/Los_Angeles. */
      on: string
      note: string
      source: "mail"
    }
  /**
   * A reply home read from mail that waits on me but answers no application
   * the pass could name (C1942): only its company. Only home records it.
   */
  | {
      type: "mail-waiting"
      company: string
      event: WaitingOutcome
      on: string
      note: string
      source: "mail"
    }
  /**
   * What my mail showed of a next step I left owed past its day (JOBMAIL-ACT,
   * `some-ui.job-step/1`): booked, done or lapsed. What I answer stands over
   * it (`stepState`). Only home records it.
   */
  | ({ type: "step-settled"; source: "mail" } & SettledFields)
  /**
   * What a message says of an appointment an ask led to
   * (`some-ui.job-booking/1`, #4550), `at` when it was sent. Only home
   * records it.
   */
  | ({ type: "step-booking"; source: "mail" } & BookingFields)
  /**
   * News home read from mail that an application goes on, asking nothing
   * (`some-ui.job-going-on/1`, #4607, C3099), `at` when it was sent. No
   * outcome: nothing waits on it or counts it. Only home records it.
   */
  | {
      type: "going-on"
      fingerprint: string
      /** The day it was sent, in America/Los_Angeles. */
      on: string
      source: "mail"
    }
  /**
   * What ties one job email to others (`some-ui.job-ties/1`, #4720): its id is
   * `ties-` and the message's, and each tie is a code, the same for the same
   * thing. Nothing waits on it and no screen shows a code: `./company-graph`
   * tells by them which asks are one company's. A kind of tie or a way of
   * cleaning this build doesn't know is taken as it comes, so that the phone
   * never says its record is incomplete for one. Only home records it.
   */
  | {
      type: "mail-ties"
      on: string
      /** The job the email names, or null. */
      role: string | null
      /** How its values were cleaned: codes made two ways are never compared. */
      cleaned: number
      sender: { site: string; isLikeName: boolean } | null
      ties: ReadonlyArray<{ is: string; code: string }>
      source: "mail"
    }
  /**
   * A job a board suggested to me by email (`some-ui.job-suggestion/1`,
   * #4721), which I didn't apply to, `at` when it was sent. It is no
   * application and waits on nothing: the morning run answers it in a
   * digest's `scouts`, under this id (`./suggested`). Only home records it.
   */
  | {
      type: "suggested"
      company: string
      title: string
      location: string
      pay: string | null
      board: Board
      /** The day it was sent, in America/Los_Angeles. */
      on: string
      source: "mail"
    }
  /** An outcome taken back, by its event's id; it stays in the log. */
  | { type: "outcome-withdrawn"; outcomeId: string }
  /**
   * I did my part on the outcome recorded as `outcomeId` (a reply answered,
   * a screen taken, an interview set): it no longer waits on me, and
   * the application's other asks still do (C3078). It stays in the log.
   */
  | ({ type: "answered"; outcomeId: string; note?: string } & Answer)
  /**
   * A message I read behind a job board's login, by the reply whose notice
   * told of it (#4715): what it asks as I pasted it, or null when it asks for
   * nothing. The newest stands, and the daily run drafts an answer to it
   * (`./board-message`). It answers nothing by itself.
   */
  | { type: "message-read"; outcomeId: string; asks: string | null }
  | { type: "disagree"; day: string; fingerprint: string; note: string }
  | { type: "scout"; scout: Scout; voice: ReadonlyArray<string> }
  | {
      type: "shared"
      kind: ShareKind
      /** The local day it was shared on. */
      day: string
      /** The file it went out as. */
      file: string
      /** The log's length when it was made: it covers every event before. */
      through: number
      voice: ReadonlyArray<string>
      /**
       * The days whose picks a decisions file said were left untouched, none
       * among them, for my other phones (#4395): absent where home didn't take
       * it yet as the file was filed (`UNTOUCHED_EPOCH`), and in one an earlier
       * build made. Said as it is recorded and never after, since home holds
       * one event under an id for good.
       */
      untouched?: ReadonlyArray<string>
    }
  /** A share's files arrived (filed with home, or confirmed before HF2): they count as sent. */
  | { type: "arrived"; shareId: string }
)

/**
 * Whether home recorded `event` from the owner's mail (#3789): the mail
 * pass's family (C1940). No file of the phone's carries one, it is never
 * something I did, and it is never sent back.
 */
export function fromMail(event: JobEvent): boolean {
  return "source" in event && event.source === "mail"
}

/** One event home would not hold, and why it said so. */
export type HomeRefusal = { id: string; why: string }

/**
 * The record kept on the paired home (`./home`): a copy, since the phone keeps
 * its whole log, and the way back for a phone that lost it.
 */
type JobsHome = {
  /** The events home answered it holds, by id. */
  held: ReadonlyArray<string>
  /** The events home refused: kept here, and not sent again until home changes. */
  refused: ReadonlyArray<HomeRefusal>
  /**
   * The decisions and scouts files home refused, by what each said
   * (`refusedFile`), the last of each kind: not filed with home again while
   * it would say the same, until home changes.
   */
  refusedFiles: ReadonlyArray<string>
  /**
   * The version of home that refused those: another one is offered them
   * again (RFA1, `lib/home-link/sent`). Null before any was heard.
   */
  refusedBy: string | null
  /**
   * When home last answered which digests it holds, even with none new:
   * whether this phone has heard from home since the morning run
   * (`./morning`).
   */
  lookedAt: string | null
  /**
   * The morning runs' records as home last told them, newest first, at most
   * `RUNS_KEPT`: what each run did, and what it couldn't (`./morning`). Null
   * until a home that keeps them has answered.
   */
  runs: ReadonlyArray<JobsRun> | null
  /** What home tells this phone of, per kind of notice (`./notice`). */
  notice: NoticeState
  /**
   * The name of the last brief home served (`./home` step 5),
   * which the next exchange reads after; null to read from the first.
   */
  briefsAfter: string | null
  /**
   * Briefs home served that this build couldn't read, by name: while any
   * is listed, the phone reads every brief from the first again each time
   * it opens, so a build that can read one gets it.
   */
  briefsUnread: ReadonlyArray<string>
  /** The build that couldn't read them, so the next build reads again once. */
  briefsUnreadBy: string | null
  /**
   * Whether this record has read home's whole copy of it since it began
   * (#3830). Until it has, the next exchange reads the whole copy, before it
   * files anything, however many events the log already holds: a record
   * reset and then given one event would otherwise read only what home read
   * from mail, and never get back the decisions this phone sent before.
   */
  recordRead: boolean
  /**
   * How many events home held at the last read that it couldn't serve, or
   * this build couldn't read, and this record doesn't have (JR1): while any
   * is lacking, what the phone shows is incomplete.
   */
  recordLacks: number
  /**
   * The shares this record made before it read home's whole copy, by id
   * (JR1): home's copy went in front of them, so what each covers by place
   * no longer matches what it carried. None counts as delivering anything
   * (`lastDelivered`), so the next file restates what came back.
   */
  unvouched: ReadonlyArray<string>
  /**
   * The events a read took in from home, by id (TP1, #4048): another
   * phone's, home's own from mail, or this record's before it began again.
   * Held, so never sent back, but none is one this record sent (`heldSent`).
   */
  received: ReadonlyArray<string>
  /** File names home holds another phone's file under (TP1): the next is named past them (`./files`). */
  takenFiles: ReadonlyArray<string>
}

/** A next step's brief home keeps for a reply that waits on me, under its name. */
export type HeldBrief = { readonly name: string; readonly file: JobBrief }

export type JobsState = {
  /** By day, newest last. */
  digests: ReadonlyArray<Digest>
  /** The day Today shows, the digest opened last. */
  current: string | null
  /** When each kept digest first came to this phone, opened or taken in from home, by its day. */
  firstOpened: Readonly<Record<string, string>>
  log: ReadonlyArray<JobEvent>
  /**
   * The briefs home served, as they arrived (JOBMAIL-STEP):
   * copies of home's, each once by name. Which stands is `standingBriefs`'.
   */
  briefs: ReadonlyArray<HeldBrief>
  /** Voice notes whose audio is on the phone, or once was. */
  voice: ReadonlyArray<VoiceNote>
  home: JobsHome
  /**
   * Where in the log each share's file began, by the share's id: what it
   * carried runs from here to its `through` (`./journey`). The phone's own
   * note, never sent; a share made before it was kept has none.
   */
  carried: Readonly<Record<string, number>>
  /**
   * The days whose picks each share's file said were left untouched, by the
   * share's id, none among them (`untouchedReported`): known by the file, not
   * by the clock, which can move (#4388). The phone's own note, as `carried`
   * is; a share made before it was kept has none, and one of another phone's
   * says its own (`daysSaid`).
   */
  untouched: Readonly<Record<string, ReadonlyArray<string>>>
  /**
   * The days of the digests the phone already had as a share was filed, whose
   * times read later than the share's, by the share's id: the phone's clock was
   * back, and none of those runs went by the file (`./journey`, #4395). None
   * for a share filed with the clock right.
   */
  before: Readonly<Record<string, ReadonlyArray<string>>>
}

export const EMPTY: JobsState = {
  digests: [],
  current: null,
  firstOpened: {},
  log: [],
  briefs: [],
  voice: [],
  home: {
    held: [],
    refused: [],
    refusedFiles: [],
    refusedBy: null,
    lookedAt: null,
    runs: null,
    notice: NO_NOTICE,
    briefsAfter: null,
    briefsUnread: [],
    briefsUnreadBy: null,
    recordRead: false,
    recordLacks: 0,
    unvouched: [],
    received: [],
    takenFiles: [],
  },
  carried: {},
  untouched: {},
  before: {},
}

type Stamp = { id: string; at: string }

/** An event as a screen asks for it: the runtime stamps `id` and `at`. */
/** A `some-ui.job-step/1`'s fields as home records them: each member's, without the file's schema and id. */
type SettledFields = JobStep extends infer S
  ? S extends JobStep
    ? Omit<S, "schema" | "id">
    : never
  : never

/** A `some-ui.job-booking/1`'s fields as home records them, its `sent` the event's `at`. */
type BookingFields = JobBooking extends infer B
  ? B extends JobBooking
    ? Omit<B, "schema" | "id" | "sent">
    : never
  : never

export type Draft<T = JobEvent> = T extends unknown
  ? Omit<T, "id" | "at">
  : never

/** What a share's file held, where this phone made it. */
type FiledFile = {
  /** Where in the log it began (`carried`). */
  since?: number
  /** The days whose picks it said were left untouched (`untouched`). */
  untouched?: ReadonlyArray<string>
}

export type JobsAction =
  /**
   * `drafted`, here and below: the suggested jobs whose posting I began to
   * paste, by id, whose answer is kept for as long (`daysAnswering`).
   */
  | {
      type: "opened"
      digest: Digest
      at: string
      drafted?: ReadonlyArray<string>
    }
  /**
   * Digests home holds, and its morning runs' records (none from a home that
   * doesn't keep them).
   */
  | {
      type: "fetched"
      digests: ReadonlyArray<Digest>
      runs?: ReadonlyArray<JobsRun>
      at: string
      drafted?: ReadonlyArray<string>
    }
  /**
   * Briefs home served since `briefsAfter`, and the name to
   * read after next time (`./home` step 5).
   */
  | {
      type: "briefs-fetched"
      files: ReadonlyArray<HeldBrief>
      after: string | null
      /** Names served that this build couldn't read, and which build it is. */
      unread: ReadonlyArray<string>
      build: string | null
    }
  /** A note kept; `supersedes` names the draft's note a Redo recorded again (D2). */
  | { type: "voice-kept"; note: VoiceNote; supersedes?: string | null }
  /**
   * A draft's note set aside at `at` (ISO 8601), kept (D3); one the record
   * names stays as it is.
   */
  | { type: "voice-set-aside"; id: string; at: string }
  /**
   * On Pacific day `today`, files the notes of forms given up on
   * (`abandonedVoice`), so they go home and leave the phone (#2443). Only of
   * a log that has all home holds; `inUse`: the forms open or used
   * lately (`./form-use`), by owner.
   */
  | {
      type: "forms-given-up"
      today: string
      inUse: ReadonlySet<string>
    }
  /** A note as its entry beside its audio has it, which the record missed. */
  | { type: "voice-as-noted"; note: VoiceNote }
  /**
   * Home holds these notes, so their audio leaves the phone and their
   * entries go with it; the log still names them.
   */
  | { type: "voice-held"; ids: ReadonlyArray<string> }
  | ({ type: "record"; event: Draft; stamp: Stamp } & FiledFile)
  /** Several events kept together, or none if any doesn't fit. */
  | {
      type: "record-all"
      events: ReadonlyArray<{ event: Draft; stamp: Stamp } & FiledFile>
    }
  /** What one exchange with home learned (`./home`). */
  | {
      type: "home-answered"
      held: ReadonlyArray<string>
      refused: ReadonlyArray<HomeRefusal>
    }
  /**
   * Events home holds, read back (`./home`, beside its exchange or in one): each one the
   * log lacks, by id, is taken in and counts as held, so it is never sent
   * back: what another phone recorded (TP1, #4048), and an outcome the mail
   * pass read from mail (#3789). A share among them was another phone's,
   * counted by place in its log, so it vouches for nothing here.
   */
  | {
      type: "home-record"
      events: ReadonlyArray<JobEvent>
      /**
       * The first read since the record began (`recordRead`, JR1): what it
       * lacks goes before the log, where the shares home holds count it
       * from; every later read lays it after.
       */
      whole: boolean
      /**
       * How many events home holds that this phone neither read nor has
       * (JR1): above 0, the read isn't home's whole copy.
       */
      lacks: number
    }
  /** Home said which version it runs: what another refused goes again (RFA1). */
  | { type: "home-is"; version: string }
  /** Home refused the file of this kind that said this (`./home`). */
  | { type: "file-refused"; kind: ShareKind; says: string }
  /** Home holds another file under this name, another phone's (`./home`, TP1). */
  | { type: "file-taken"; name: string }
  | NoticeAction

/**
 * `state`'s notes with draft note `id` out of its draft as `standing`, set
 * aside at `at` when given; the same array when there is no such note. A
 * note the record names is part of the record, and stays as it is.
 */
function standAside(
  state: JobsState,
  id: string | null,
  standing: "earlier" | "set-aside",
  at?: string
): ReadonlyArray<VoiceNote> {
  const note = state.voice.find((n) => n.id === id)
  if (
    note === undefined ||
    note.standing !== undefined ||
    named(state.log).has(note.id)
  ) {
    return state.voice
  }
  const out: VoiceNote =
    at === undefined
      ? { ...note, standing }
      : { ...note, standing, setAsideAt: at }
  return state.voice.map((n) => (n === note ? out : n))
}

/**
 * The form `event` records, and what home is told its notes belong to: a
 * pass, fit note or debrief's pick, or a scout; null for an event of no form.
 */
function formOf(event: JobEvent): { owner: string; ref: string } | null {
  switch (event.type) {
    case "passed": {
      return {
        owner: pickOwner(event.day, event.pickId, "pass"),
        ref: `${event.day}:${event.pickId}`,
      }
    }
    case "fit-note": {
      return {
        owner: pickOwner(event.day, event.pickId, "fit"),
        ref: `${event.day}:${event.pickId}`,
      }
    }
    case "debrief": {
      return {
        owner: pickOwner(event.day, event.pickId, "debrief"),
        ref: `${event.day}:${event.pickId}`,
      }
    }
    case "scout": {
      return {
        owner: scoutOwner(event.scout.suggestionId),
        ref: event.scout.id,
      }
    }
    case "answered": {
      return event.answer === "later"
        ? null
        : { owner: askOwner(event.outcomeId), ref: event.outcomeId }
    }
    case "message-read":
    case "taken":
    case "archived":
    case "resume-ready":
    case "apply-opened":
    case "read":
    case "outcome":
    case "applied":
    case "mail-waiting":
    case "step-settled":
    case "going-on":
    case "mail-ties":
    case "suggested":
    case "step-booking":
    case "outcome-withdrawn":
    case "disagree":
    case "arrived":
    case "shared": {
      return null
    }
    default: {
      return assertNever(event)
    }
  }
}

/**
 * `state`'s notes once `event` records its form: the form's notes out of the
 * draft (recorded again or set aside) are filed with the event, so the next
 * draft of that form starts with none, and each goes home under the event
 * (#2443). A no names its notes itself; of any other answer, why I'd say no
 * was never said, so all its notes are filed. The same array when there are none.
 */
function filedAside(
  state: JobsState,
  event: JobEvent
): ReadonlyArray<VoiceNote> {
  const form = formOf(event)
  if (form === null) return state.voice
  const filed = { ref: form.ref, at: event.at }
  const aside = formVoice(state, form.owner).filter(
    (note) =>
      note.standing !== undefined ||
      (event.type === "answered" && !namedBy(event).includes(note.id))
  )
  if (aside.length === 0) return state.voice
  return state.voice.map((note) =>
    aside.includes(note) ? { ...note, filed } : note
  )
}

/**
 * Whether a fit note says something, in words or aloud. Home trims U+0085
 * too, and refuses a note left with nothing.
 */
export function fitNoteSays(
  note: string,
  voice: ReadonlyArray<unknown>
): boolean {
  return note.replace(/\u0085/g, "").trim() !== "" || voice.length > 0
}

/** Whether `event`'s texts are within what home takes. */
function withinLimits(event: Draft): boolean {
  switch (event.type) {
    case "answered": {
      // By code points, as home counts them. A go is retired: read, never
      // recorded again. A day is a real one, as home holds it.
      return (
        [...(event.note ?? "")].length <= MAX_ANSWER_NOTE &&
        event.answer !== "go" &&
        namedBy(event).length <= MAX_ANSWER_VOICE &&
        (event.answer !== "later" || event.note === undefined) &&
        (event.answer !== "scheduled" ||
          event.on === undefined ||
          isAnswerDay(event.on))
      )
    }
    case "message-read": {
      // Home trims U+0085 too, and refuses one left with nothing.
      return (
        event.asks === null ||
        (event.asks.replace(/\u0085/g, "").trim() !== "" &&
          event.asks.length <= MAX_ASKS)
      )
    }
    case "passed":
    case "outcome":
    case "disagree": {
      return event.note.length <= MAX_NOTE
    }
    case "debrief": {
      return event.what.length <= MAX_NOTE
    }
    case "fit-note": {
      return (
        event.note.length <= MAX_NOTE && fitNoteSays(event.note, event.voice)
      )
    }
    case "scout": {
      const { scout } = event
      return (
        scout.url.startsWith("https://") &&
        scout.url.length <= MAX_URL &&
        scout.title.length <= MAX_SCOUT_TITLE &&
        scout.why.length <= MAX_NOTE &&
        (scout.postingText?.length ?? 0) <= MAX_POSTING_TEXT &&
        (scout.location === undefined ||
          ScoutLocationSchema.safeParse(scout.location).success) &&
        (scout.postedOn === undefined ||
          ScoutPostedOnSchema.safeParse(scout.postedOn).success)
      )
    }
    case "taken":
    case "archived":
    case "resume-ready":
    case "apply-opened":
    case "read":
    case "outcome-withdrawn":
    case "shared":
    case "arrived": {
      return true
    }
    // Only home records these, from mail: the phone never drafts one.
    case "applied":
    case "mail-waiting":
    case "step-settled":
    case "going-on":
    case "mail-ties":
    case "suggested":
    case "step-booking": {
      return false
    }
    default: {
      return assertNever(event)
    }
  }
}

/**
 * Whether `event` can be added to `state`: a pick event names a pick of an
 * opened digest, and a step after the decision follows a "taken".
 */
function fits(state: JobsState, event: Draft, at: string): boolean {
  if (!withinLimits(event)) return false
  if (event.type === "scout") return true
  if (event.type === "outcome-withdrawn")
    return standingOutcomes(state.log).some((o) => o.id === event.outcomeId)
  // Answered again, the newest answer stands (`standingAnswers`). A reply
  // that waits is never taken back, so each one may be answered.
  // `later` is only for one that waits on me still.
  if (event.type === "answered" && event.answer === "later") {
    return waitingAsks(
      withoutSlippedPlans(state, pacificDay(new Date(at)))
    ).some(({ id }) => id === event.outcomeId)
  }
  if (event.type === "answered" || event.type === "message-read")
    return state.log.some(
      (e) =>
        e.id === event.outcomeId &&
        (e.type === "mail-waiting" ||
          (e.type === "outcome" &&
            isYours(e.event) &&
            standingOutcomes(state.log).includes(e)))
    )
  if (
    event.type === "debrief" &&
    !(
      DebriefMinutesSchema.nullable().safeParse(event.minutes).success &&
      FrictionSchema.nullable().safeParse(event.friction).success
    )
  ) {
    return false
  }
  if (!("pickId" in event)) return true
  const digest = state.digests.find((d) => d.day === event.day)
  const pick = digest?.picks.find((p) => p.id === event.pickId)
  if (pick?.fingerprint !== event.fingerprint) return false
  if (DECIDED.has(event.type) || event.type === "read") return true
  // A debriefed pick is out of the queue, so no run would redraft it.
  const taken = decisionOf(state, event.day, event.pickId) === "taken"
  if (event.type === "fit-note")
    return taken && progressOf(state, event.day, event.pickId).kind === "open"
  return taken
}

/** The messages I read on a board (#4715), by event id, whose request I have given no answer since. */
function draftsToSend(log: ReadonlyArray<JobEvent>): ReadonlySet<string> {
  const waits = new Map<string, Array<string>>()
  for (const e of byRecorded(log)) {
    if (e.type === "message-read")
      waits.set(e.outcomeId, [...(waits.get(e.outcomeId) ?? []), e.id])
    else if (
      e.type === "answered" &&
      (e.answer === "done" || e.answer === "no-go")
    )
      waits.delete(e.outcomeId)
  }
  return new Set([...waits.values()].flat())
}

/**
 * `state`'s digests with `incoming` among them (a day `incoming` repeats is
 * replaced), the ones kept once `DIGESTS_KEPT` has let go of the rest, and
 * when each came to this phone: a day already held keeps its first time.
 * So is one that answers a suggested job still listed (`daysAnswering`), or
 * that has the draft of a board's message I haven't answered (`draftsToSend`).
 * The digest Today shows (`shown`) is kept too: an old file opened by hand,
 * whose picks all lapsed, holds no place but is the one being read.
 */
function takeDigests(
  state: JobsState,
  incoming: ReadonlyArray<Digest>,
  at: string,
  shown: string | null,
  drafted: ReadonlyArray<string> = []
): { digests: JobsState["digests"]; firstOpened: JobsState["firstOpened"] } {
  const days = new Set(incoming.map((d) => d.day))
  const others = state.digests.filter((d) => !days.has(d.day))
  const all = [...others, ...incoming].sort((a, b) =>
    a.day.localeCompare(b.day)
  )
  const recent = new Set(all.slice(-DIGESTS_KEPT).map((d) => d.day))
  const referenced = new Set(
    state.log.flatMap((e) => (isPickStep(e) ? [e.day] : []))
  )
  const today = pacificDay(new Date(at))
  const answering = daysAnswering(state.log, all, drafted, today)
  // Over `all`, so the digests being taken count too.
  const open = openOf({ ...state, digests: all }, today)
  const holding = new Set(open.map((o) => o.day))
  const openKeys = new Set(open.map((o) => `${o.day}/${o.pick.id}`))
  // A redraft of an open pick stands in for its drafts (`kitOf`).
  const redrafting = (d: Digest): boolean =>
    d.redrafts.some((r) => openKeys.has(`${r.day}/${r.pickId}`))
  const drafting = draftsToSend(state.log)
  const digests = all.filter(
    (d) =>
      d.day === shown ||
      (d.replies ?? []).some((r) => drafting.has(r.from)) ||
      recent.has(d.day) ||
      referenced.has(d.day) ||
      holding.has(d.day) ||
      answering.has(d.day) ||
      redrafting(d)
  )
  const firstOpened = Object.fromEntries(
    Object.entries({
      ...Object.fromEntries([...days].map((day) => [day, at])),
      ...state.firstOpened,
    }).filter(([day]) => digests.some((d) => d.day === day))
  )
  return { digests, firstOpened }
}

function newestRuns(runs: ReadonlyArray<JobsRun>): ReadonlyArray<JobsRun> {
  return [...runs]
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
    .slice(0, RUNS_KEPT)
}

export function step(state: JobsState, action: JobsAction): JobsState {
  switch (action.type) {
    case "opened": {
      const { digests, firstOpened } = takeDigests(
        state,
        [action.digest],
        action.at,
        action.digest.day,
        action.drafted
      )
      return { ...state, digests, current: action.digest.day, firstOpened }
    }
    case "briefs-fetched": {
      // Each once by name: a read from the first again (home's 422) serves
      // what the phone holds already.
      const held = new Set(state.briefs.map((b) => b.name))
      const fresh = action.files.filter((b) => {
        if (held.has(b.name)) return false
        held.add(b.name)
        return true
      })
      // Unread until a build reads it: then it is a brief like any other.
      const unread = [
        ...new Set([...state.home.briefsUnread, ...action.unread]),
      ].filter((name) => !held.has(name))
      if (
        fresh.length === 0 &&
        action.after === state.home.briefsAfter &&
        unread.length === state.home.briefsUnread.length
      ) {
        return state
      }
      return {
        ...state,
        briefs: [...state.briefs, ...fresh],
        home: {
          ...state.home,
          briefsAfter: action.after,
          briefsUnread: unread,
          briefsUnreadBy:
            action.unread.length > 0 ? action.build : state.home.briefsUnreadBy,
        },
      }
    }
    case "fetched": {
      // A day the phone holds is never replaced: it may be the one a person
      // is deciding on, and the file they opened is the one they read.
      const held = new Set(state.digests.map((d) => d.day))
      const fresh = new Map<string, Digest>()
      for (const d of action.digests) {
        if (!held.has(d.day) && !fresh.has(d.day)) fresh.set(d.day, d)
      }
      const { digests, firstOpened } = takeDigests(
        state,
        [...fresh.values()],
        action.at,
        state.current,
        action.drafted
      )
      const home = {
        ...state.home,
        lookedAt: action.at,
        // Home answers its newest, so they replace what the phone held.
        ...(action.runs === undefined ? {} : { runs: newestRuns(action.runs) }),
      }
      // Taken, and not let go at once by `DIGESTS_KEPT`.
      const kept = digests.filter((d) => fresh.has(d.day))
      const newest = kept.at(-1)
      if (newest === undefined) return { ...state, home }
      const current =
        state.current === null || newest.day > state.current
          ? newest.day
          : state.current
      return { ...state, digests, current, firstOpened, home }
    }
    case "voice-kept": {
      if (state.voice.some((n) => n.id === action.note.id)) return state
      return {
        ...state,
        voice: [
          ...standAside(state, action.supersedes ?? null, "earlier"),
          action.note,
        ],
      }
    }
    case "voice-set-aside": {
      const voice = standAside(state, action.id, "set-aside", action.at)
      return voice === state.voice ? state : { ...state, voice }
    }
    case "forms-given-up": {
      const given = abandonedVoice(
        state,
        action.today,
        action.inUse,
        new Set(
          waitingAsks(withoutSlippedPlans(state, action.today)).map(
            ({ id }) => id
          )
        )
      )
      if (given.size === 0) return state
      return {
        ...state,
        voice: state.voice.map((note) => {
          const filed = given.get(note.id)
          return filed === undefined ? note : { ...note, filed }
        }),
      }
    }
    case "voice-as-noted": {
      const { note } = action
      return {
        ...state,
        voice: state.voice.map((n) => (n.id === note.id ? note : n)),
      }
    }
    case "voice-held": {
      const voice = state.voice.filter((n) => !action.ids.includes(n.id))
      return voice.length === state.voice.length ? state : { ...state, voice }
    }
    case "record": {
      if (!fits(state, action.event, action.stamp.at)) return state
      const event: JobEvent = { ...action.event, ...action.stamp }
      const log = [...state.log, event]
      const voice = filedAside(state, event)
      if (event.type !== "shared" || action.since === undefined) {
        return { ...state, log, voice }
      }
      const carried = { ...state.carried, [event.id]: action.since }
      const untouched =
        action.untouched === undefined
          ? state.untouched
          : { ...state.untouched, [event.id]: action.untouched }
      const at = Date.parse(event.at)
      const later = state.digests
        .filter(({ createdAt }) => Date.parse(createdAt) > at)
        .map(({ day }) => day)
      const before =
        later.length === 0
          ? state.before
          : { ...state.before, [event.id]: later }
      return { ...state, log, voice, carried, untouched, before }
    }
    case "record-all": {
      let next = state
      for (const { event, stamp, ...file } of action.events) {
        const after = step(next, {
          type: "record",
          event,
          stamp,
          ...file,
        })
        if (after === next) return state
        next = after
      }
      return next
    }
    case "home-answered": {
      const inLog = new Set(state.log.map((e) => e.id))
      const known = new Set(state.home.held)
      const fresh = (id: string): boolean => {
        if (!inLog.has(id) || known.has(id)) return false
        known.add(id)
        return true
      }
      // What home holds, it refused in no way that counts, now or before.
      const held = action.held.filter(fresh)
      const before = state.home.refused.filter((r) => !known.has(r.id))
      for (const { id } of before) known.add(id)
      const refused = action.refused.filter((r) => fresh(r.id))
      if (held.length + refused.length === 0) return state
      return {
        ...state,
        home: {
          ...state.home,
          held: [...state.home.held, ...held],
          refused: [...before, ...refused],
        },
      }
    }
    case "home-is": {
      if (state.home.refusedBy === action.version) return state
      return {
        ...state,
        home: {
          ...state.home,
          refused: [],
          refusedFiles: [],
          refusedBy: action.version,
        },
      }
    }
    case "file-taken": {
      if (state.home.takenFiles.includes(action.name)) return state
      return {
        ...state,
        home: {
          ...state.home,
          takenFiles: [...state.home.takenFiles, action.name],
        },
      }
    }
    case "file-refused": {
      const refused = refusedFile(action.kind, action.says)
      if (state.home.refusedFiles.includes(refused)) return state
      // The last of each kind: one that says something else took its place,
      // and an earlier build's, by name, is dropped.
      const others = SHARE_KINDS.filter((kind) => kind !== action.kind)
      return {
        ...state,
        home: {
          ...state.home,
          refusedFiles: [
            ...state.home.refusedFiles.filter((each) =>
              others.some((kind) => each.startsWith(refusedFile(kind, "")))
            ),
            refused,
          ],
        },
      }
    }
    case "notice-wanted":
    case "notice-token":
    case "notice-filed":
    case "notice-withdrawn":
    case "notice-unoffered": {
      const notice = stepNotice(state.home.notice, action)
      if (notice === state.home.notice) return state
      return { ...state, home: { ...state.home, notice } }
    }
    case "home-record": {
      const inLog = new Set(state.log.map((e) => e.id))
      const lacking = action.events.filter((e) => {
        if (inLog.has(e.id)) return false
        inLog.add(e.id)
        return true
      })
      const recordRead =
        state.home.recordRead || (action.whole && action.lacks === 0)
      const recordLacks = action.lacks
      // Shares made before home's copy goes in front of them stop vouching
      // for what they covered (JR1, #3830).
      // So does a share a later read brings (TP1, #4048): it is another
      // phone's, counting events by their place in that phone's log. Home's
      // copy on the first read keeps its shares, which bound what the next
      // file restates, but not when it leaves an event out: places are then
      // off, and a share would cover what it never carried.
      const unvouched =
        lacking.length === 0
          ? state.home.unvouched
          : [
              ...state.home.unvouched,
              ...[
                ...(action.whole ? state.log : []),
                ...(action.whole && action.lacks === 0 ? [] : lacking),
              ].flatMap((e) => (e.type === "shared" ? [e.id] : [])),
            ]
      if (lacking.length === 0) {
        return recordRead === state.home.recordRead &&
          recordLacks === state.home.recordLacks
          ? state
          : { ...state, home: { ...state.home, recordRead, recordLacks } }
      }
      const held = new Set(state.home.held)
      return {
        ...state,
        log: action.whole
          ? [...lacking, ...state.log]
          : [...state.log, ...lacking],
        home: {
          ...state.home,
          recordRead,
          recordLacks,
          unvouched,
          received: [...state.home.received, ...lacking.map((e) => e.id)],
          held: [
            ...state.home.held,
            ...lacking.flatMap((e) => (held.has(e.id) ? [] : [e.id])),
          ],
        },
      }
    }
    default: {
      return assertNever(action)
    }
  }
}
