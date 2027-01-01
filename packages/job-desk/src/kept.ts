import { addDays, assertNever, pacificDay } from "@some-ui/core-utils"
import { z } from "zod"

import { messageOf } from "./ask-id"
import { standingBooking } from "./booking"
import { requestOf } from "./brief"
import { standingAnswers } from "./next-step"
import { daysOf } from "./over"
import { MessageIdSchema } from "./seen"
import { parseWith, type Parsed } from "./shared"
import { type StepWorkInput, withdrawnIn } from "./step-work"
import { tiedMessage } from "./ties"
import { messageIn } from "./trash"
import { ownDay } from "./when"

/**
 * The hidden Gmail label finished job mail is kept under (`MAIL-EVERY.md`
 * step 8, C3217), and which of it is old enough for the trash (C3219).
 */

/** Policy (C3219): how long an email is kept there, from the day it was sent. */
const KEPT_DAYS = 180
/** Policy (C3219): how long after the last day known of its step one still stays. */
const QUIET_DAYS = 30
/** Policy (C3219): the most one check trashes, so a wrong count can't empty the label. */
const MAX_FLUSH_PER_RUN = 50

/** What the connector listed under the label, one entry a message. */
const KeptSchema = z.strictObject({
  messages: z.array(
    z.strictObject({
      id: MessageIdSchema,
      /** The day it was sent, in America/Los_Angeles. */
      day: z.iso.date(),
      /** Whether it carries the kept label itself, and not only its thread. */
      kept: z.boolean(),
      inbox: z.boolean(),
      starred: z.boolean(),
    })
  ),
})

export type Kept = z.infer<typeof KeptSchema>

export function parseKept(raw: string): Parsed<Kept> {
  return parseWith(KeptSchema, "what is kept under the label", raw)
}

/** What tells the days of a step. */
type KeptInput = Pick<StepWorkInput, "mail" | "recorded" | "briefs" | "today">

const sentDay = (at: string): string => pacificDay(new Date(at))

/** What is known of each application, or of a request matched to none, by the emails that tell of it. */
type Told = {
  /** The application of each request and booking, by its email. */
  readonly of: ReadonlyMap<string, ReadonlySet<string>>
  /** Every day known of each application. */
  readonly days: ReadonlyMap<string, ReadonlyArray<string>>
  /** The emails something holds whatever its day: taken back, set for a day nobody gave, or known only by what ties them to others. */
  readonly held: ReadonlySet<string>
}

/** `message`'s own name among the applications, for a request matched to none. */
const alone = (id: string): string => `message ${messageOf(id) ?? id}`

function toldIn({ mail, recorded, briefs }: KeptInput): Told {
  const withdrawn = withdrawnIn({ recorded })
  const given = recorded.flatMap((d) => d.nextSteps)
  const answers = standingAnswers(given)
  const jobs = new Map(
    mail.flatMap((e) =>
      e.schema === "some-ui.job-outcome/1"
        ? [[e.id, `job ${e.fingerprint}`] as const]
        : []
    )
  )
  // What took the place of an earlier request is of the same application.
  const joined = new Map<string, string>()
  const rootOf = (job: string): string => {
    const to = joined.get(job)
    return to === undefined ? job : rootOf(to)
  }
  for (const { file } of briefs) {
    const earlier = requestOf(file)?.replaces ?? null
    if (earlier === null) continue
    const [one, other] = [earlier, file.outcomeId].map((id) =>
      rootOf(jobs.get(id) ?? alone(id))
    )
    if (one !== undefined && other !== undefined && one !== other)
      joined.set(one, other)
  }
  const jobOf = (id: string): string => rootOf(jobs.get(id) ?? alone(id))
  const ofPrint = (fingerprint: string): string => rootOf(`job ${fingerprint}`)
  const of = new Map<string, Set<string>>()
  const days = new Map<string, Array<string>>()
  const held = new Set<string>()
  const tied = new Set<string>()
  const suggested = new Set<string>()
  const tells = (message: string, job: string): void => {
    of.set(message, (of.get(message) ?? new Set()).add(job))
  }
  const on = (job: string, ...known: ReadonlyArray<string | null>): void => {
    days.set(job, [
      ...(days.get(job) ?? []),
      ...known.filter((day) => day !== null),
    ])
  }
  for (const e of mail) {
    const message = messageIn(e)?.message
    switch (e.schema) {
      case "some-ui.job-outcome/1":
      case "some-ui.job-going-on/1":
      case "some-ui.job-application/1": {
        const job = ofPrint(e.fingerprint)
        on(job, sentDay(e.sent))
        if (message === undefined) break
        tells(message, job)
        if (withdrawn.has(e.id)) held.add(message)
        break
      }
      case "some-ui.job-waiting/1": {
        on(jobOf(e.id), sentDay(e.sent))
        if (message === undefined) break
        tells(message, jobOf(e.id))
        if (withdrawn.has(e.id)) held.add(message)
        break
      }
      case "some-ui.job-booking/1": {
        const at = e.says === "booked" ? e.appointment.at : null
        on(jobOf(e.outcomeId), sentDay(e.sent), at === null ? null : ownDay(at))
        if (message === undefined) break
        tells(message, jobOf(e.outcomeId))
        if (withdrawn.has(e.outcomeId)) held.add(message)
        break
      }
      case "some-ui.job-step/1": {
        on(
          jobOf(e.outcomeId),
          e.due,
          e.settled === "scheduled" ? (e.on ?? null) : null
        )
        break
      }
      // It is written beside the message's own file and tells no job and no day.
      case "some-ui.job-ties/1": {
        tied.add(tiedMessage(e.id) ?? e.id)
        break
      }
      // Of no application, so it tells no job and no day.
      case "some-ui.job-suggestion/1": {
        if (message !== undefined) suggested.add(message)
        break
      }
      default: {
        assertNever(e)
      }
    }
  }
  // Ties with nothing beside them: what the email says isn't known, so it stays.
  for (const message of tied)
    if (!of.has(message) && !suggested.has(message)) held.add(message)
  for (const o of recorded.flatMap((d) => d.outcomes))
    on(ofPrint(o.fingerprint), o.on)
  for (const a of given) on(jobOf(a.outcomeId), sentDay(a.at), a.on ?? null)
  for (const { file } of briefs) {
    on(jobOf(file.outcomeId), ...daysOf(file))
  }

  /** Whether a step is set for a day nobody gave, with nothing said of it since. */
  const isUndated = (id: string): boolean => {
    const answer = answers.get(id)
    const booking = standingBooking(
      mail.flatMap((e) =>
        e.schema === "some-ui.job-booking/1" && e.outcomeId === id ? [e] : []
      )
    )
    const isOffBefore =
      booking?.says === "cancelled" &&
      answer !== undefined &&
      Date.parse(answer.at) > Date.parse(booking.sent)
    if (booking === null || isOffBefore)
      return (
        answer?.answer === "go" ||
        (answer?.answer === "scheduled" && answer.on == null)
      )
    const isSaidSince =
      (answer?.answer === "done" || answer?.answer === "no-go") &&
      Date.parse(answer.at) > Date.parse(booking.sent)
    return (
      booking.says === "booked" &&
      booking.appointment.at === null &&
      !isSaidSince
    )
  }
  const steps = new Set([
    ...given.map((a) => a.outcomeId),
    ...mail.flatMap((e) =>
      e.schema === "some-ui.job-booking/1" ? [e.outcomeId] : []
    ),
  ])
  for (const id of steps) {
    if (!isUndated(id)) continue
    held.add(messageOf(id) ?? id)
    for (const e of mail)
      if (e.schema === "some-ui.job-booking/1" && e.outcomeId === id)
        held.add(messageIn(e)?.message ?? e.id)
  }
  return { of, days, held }
}

/**
 * The `mail-<message id>` of each message under the label to trash now,
 * the oldest first, and how many wait for a later check.
 *
 * An email is under the label only because nothing in it waited on me (TM1 to
 * TM3), and by the time it is this old much of what said so has left the
 * mailbox for home: decks and lists of settled messages after 90 days,
 * answers after 150. So that isn't decided again. What was kept of mail (each
 * request, booking, call-off and settlement) never leaves, and holds an email
 * while its application is not yet quiet.
 *
 * KL1 (promise, Change-Kind: story):
 * - Claim: an email is given from the label to the trash only when it was sent
 *   `KEPT_DAYS` ago or more, carries the label itself, is neither in the inbox
 *   nor starred, was not taken back, nor is a booking of one that was, its
 *   step is not set for a day nobody gave, what ties it to others is not all
 *   that is kept of it, and no day known of its application
 *   is within the last `QUIET_DAYS` or to come; and never more than
 *   `MAX_FLUSH_PER_RUN` at once.
 * - Family: when it was sent, about the limit; its labels; each day known of
 *   its application (a request, news, a rejection by mail or recorded on the
 *   phone, an answer and its day, a booking and its day, a call-off, a
 *   settlement, a live deck), about the quiet days and ahead, in its own email
 *   or another, for each request of one email; a request matched to no
 *   application; what ties an email to others, and a job a board suggested,
 *   alone or beside any of these;
 *   a step with no day, by an answer or a booking, and what was said since; and
 *   how many there are, about the most.
 * - Tolerance: an answer older than 150 days isn't known, so a day only it gave,
 *   or that I go with none, holds nothing then; and a booking with no day that
 *   it said is done holds its emails for good. An email no kept file names (a
 *   confirmation known already) is tied to no application, as one that only
 *   suggests jobs is, and with a file of ties alone it stays for good. Two requests matched to no application are
 *   one step only where a live deck says so. An email I put under the
 *   label myself is as any other. Gmail keeps what is trashed 30 days.
 * - Proof: `__tests__/kept.test.ts`.
 */
export function flushWork(
  kept: Kept,
  input: KeptInput
): { readonly flush: ReadonlyArray<string>; readonly later: number } {
  const { today } = input
  const { of, days, held } = toldIn(input)
  const quietSince = addDays(today, -QUIET_DAYS)
  const isQuiet = (id: string): boolean =>
    [alone(`mail-${id}`), ...(of.get(id) ?? [])].every((job) =>
      (days.get(job) ?? []).every((day) => day < quietSince)
    )
  const may = (m: Kept["messages"][number]): boolean =>
    m.kept && !m.inbox && !m.starred && m.day <= addDays(today, -KEPT_DAYS)
  // One listed twice goes only when each says so.
  const not = new Set(kept.messages.filter((m) => !may(m)).map((m) => m.id))
  const old = new Map(
    kept.messages
      .filter((m) => !not.has(m.id) && !held.has(m.id) && isQuiet(m.id))
      .map((m) => [m.id, m.day])
  )
  const all = [...old]
    .sort(([a, on], [b, other]) => on.localeCompare(other) || (a < b ? -1 : 1))
    .map(([id]) => `mail-${id}`)
  return {
    flush: all.slice(0, MAX_FLUSH_PER_RUN),
    later: Math.max(0, all.length - MAX_FLUSH_PER_RUN),
  }
}

/** Whether `MAIL-EVERY.md` lets anything leave the label: its line reads exactly so. */
export const isFlushOn = (text: string): boolean =>
  text.split("\n").includes("**Empty the kept label: on.**")
