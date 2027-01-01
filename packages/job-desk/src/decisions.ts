import { z } from "zod"

import { MessageReadSchema } from "./message-read"
import { NextStepAnswerSchema } from "./next-step"
import {
  EventIdSchema,
  FingerprintSchema,
  IdSchema,
  NoteIdsSchema,
  parseWith,
  text,
  VoiceFileSchema,
  type Parsed,
} from "./shared"

/**
 * `some-ui.job-decisions/1`: what the phone shares back to Drive's
 * `some-ui jobs/Decisions/` as `decisions-<day>.json`, with the voice notes
 * it names beside it. It is how the routine learns: what I took, what I
 * passed and why, how applying went, and what happened afterwards. The
 * routine cannot reach home, so its view of the record is these files and
 * what home works out from them in its Jobs index (`./applications`).
 *
 * Append-only by convention: a later file never edits an earlier one. It
 * adds outcomes for earlier picks by fingerprint, withdraws an earlier
 * outcome by its id, and restates a pick only when I changed my mind about
 * it; the newest file's entry for a fingerprint is the decision that
 * stands, except that `untouched` is no decision: it never stands over a
 * decided entry an earlier file gave (JD1, #3830). A second share on one day is `decisions-<day>-2.json`, then `-3`,
 * and so on (`decisionsFileName`).
 *
 * A pick I archived (`archived`) is one I let go with the rest of its
 * digest, unreviewed: it says nothing about the posting, only that its slot
 * in the queue (`queueOf`) is free. The phone stopped offering it once
 * untouched picks lapsed on their own (`LAPSE_DAYS`); earlier files still
 * carry it.
 *
 * A share the phone was not told arrived is offered again, so a later file
 * can repeat what an earlier one said. Each pick's decision, debrief,
 * outcome and disagreement carries the `id` of the phone event that recorded
 * it: one already taken in from any file is the same one, not another.
 */

export const PASS_REASONS = [
  "role",
  "customer-facing",
  "seniority",
  "pay",
  "location",
  "company",
  "closed",
  "other",
] as const

export const FRICTION = [
  "account-wall",
  "company-ats",
  "retyped-resume",
  "assessment",
  "cover-letter",
  "long-questionnaire",
  "form-broke",
] as const

export const OUTCOMES = [
  "viewed",
  "reply",
  "screen",
  "interview",
  "offer",
  "rejected",
  "no-reply-30d",
] as const

/** What a decisions file can say of a pick. */
export const DECISIONS = ["taken", "passed", "archived", "untouched"] as const

export const DEBRIEF_RESULTS = ["submitted", "gave-up", "closed"] as const

/** The longest an application may be said to have taken, in minutes. */
export const MAX_DEBRIEF_MINUTES = 600

/** A debrief's minutes, from opening the posting to done, as I confirmed it. */
export const DebriefMinutesSchema = z
  .number()
  .int()
  .min(1)
  .max(MAX_DEBRIEF_MINUTES)

/** 1 smooth, 5 nearly gave up. */
export const FrictionSchema = z.number().int().min(1).max(5)

const DebriefSchema = z.object({
  id: EventIdSchema,
  /** Null when I left it unsaid. */
  minutes: DebriefMinutesSchema.nullable(),
  friction: FrictionSchema.nullable(),
  frictionChips: z.array(z.enum(FRICTION)),
  what: z.string(),
  voice: z.array(VoiceFileSchema),
  result: z.enum(DEBRIEF_RESULTS),
})

export const DecisionsSchema = z.object({
  schema: z.literal("some-ui.job-decisions/1"),
  /** The day it was shared: `decisions-<day>.json`. */
  day: z.iso.date(),
  /** The newest digest whose picks it answers; each pick names its own. */
  digestDay: z.iso.date(),
  sharedAt: z.iso.datetime(),
  picks: z.array(
    z.object({
      /** The digest the pick came from: ids are unique only within one. */
      day: z.iso.date(),
      pickId: IdSchema,
      fingerprint: FingerprintSchema,
      /** The event that decided it; null while untouched. */
      id: EventIdSchema.nullable(),
      decision: z.enum(DECISIONS),
      reasons: z.array(z.enum(PASS_REASONS)),
      note: z.string(),
      voice: z.array(VoiceFileSchema),
      debrief: DebriefSchema.nullable(),
      /**
       * Why I fit a pick I took, each note as I recorded it, for the run to
       * redraft its application from (ROUTINE.md §2). Files before it had
       * none.
       */
      fit: z
        .array(
          z.object({
            id: EventIdSchema,
            note: z.string(),
            voice: z.array(VoiceFileSchema),
          })
        )
        .default([]),
    })
  ),
  notes: NoteIdsSchema,
  /** Set-aside postings I'd have picked, and why. */
  disagreements: z.array(
    z.object({ id: EventIdSchema, fingerprint: FingerprintSchema, note: text })
  ),
  /** What happened later to any application, by its fingerprint. */
  outcomes: z.array(
    z.object({
      id: EventIdSchema,
      fingerprint: FingerprintSchema,
      event: z.enum(OUTCOMES),
      on: z.iso.date(),
      note: z.string(),
    })
  ),
  /**
   * Outcomes I took back, each by the `id` it had in `outcomes` of this file
   * or an earlier one, or, for one the mail pass read, its `mail-…` id
   * (MAIL.md). Files before it had none.
   */
  withdrawals: z
    .array(z.object({ id: EventIdSchema, outcome: EventIdSchema }))
    .default([]),
  /**
   * Every answer I gave a next step a reply asked of me (`./next-step`):
   * scheduled, done or no-go (and a retired go), each kept, the newest
   * standing (`standingAnswers`). The mail pass reads them so it writes no
   * brief for a step I already answered. Files before it had none.
   */
  nextSteps: z.array(NextStepAnswerSchema).default([]),
  /**
   * Each message I read behind a login, with what it asks as I pasted it
   * (`./message-read`), for the run to draft an answer to (ROUTINE.md §2).
   * Absent when there is none, as in every file before it.
   */
  messages: z.array(MessageReadSchema).optional(),
})

export type Decisions = z.infer<typeof DecisionsSchema>

export function parseDecisions(raw: string): Parsed<Decisions> {
  return parseWith(DecisionsSchema, "a decisions file", raw)
}

/** The `n`th decisions file shared on `day`, counting from 1. */
export function decisionsFileName(day: string, n = 1): string {
  return n <= 1 ? `decisions-${day}.json` : `decisions-${day}-${n}.json`
}

/** The day a `decisionsFileName` name is for, or `null` for any other name. */
export function decisionsFileDay(name: string): string | null {
  return (
    /^decisions-(\d{4}-\d{2}-\d{2})(?:-\d+)?\.json$/.exec(name)?.[1] ?? null
  )
}
