/**
 * Home's draft of a week of Rust Rounds, read back from the week's record
 * (paulgsc/server `GET /rust-weeks/:id/record`, `WeekRecord`), so the phone
 * joins it with its own before it sends (WJ1, `./join`, #4049). Pure.
 *
 * The record says each answer, decision and hand-off of the send that
 * stands. Of the opening it names one take a question, the one the week
 * plays, which may be an earlier week's and is never an older take of this
 * week's: only this week's is the draft's, and a send keeps a take home's
 * record doesn't show only when this phone names it (`toldWhole`).
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { CAME_BACK_WITH, readAs } from "@some-ui/core-utils"
import { z } from "zod"

import { PARTNER } from "./hand-off-record"
import type { Picked } from "./join"
import { joinWeeks, pickedOn, verdictRef } from "./join"
import type { WeekSent } from "./spec"
import { DecisionSchema, ofWeek, weekPicks, weeksSent } from "./store"

const RecordSchema = z.object({
  closed: z.boolean(),
  sent: z.object({ at: z.string() }).nullable(),
  tickets: z.array(
    z.object({
      ticket: z.string(),
      take: z.string().nullable(),
      recordedAt: z.string().nullable(),
      points: z
        .array(
          z.object({
            point: z.number().int().positive(),
            take: z.string(),
            recordedAt: z.string(),
          })
        )
        .default([]),
      decisions: z
        .array(
          z.object({
            fork: z.number().int().positive(),
            decision: DecisionSchema,
          })
        )
        .default([]),
      handOffs: z
        .array(
          z.object({
            at: z.string(),
            cameBack: z
              .object({ with: z.enum(CAME_BACK_WITH), at: z.string() })
              .optional(),
          })
        )
        .default([]),
    })
  ),
  opening: z
    .array(
      z.object({
        n: z.number().int().positive(),
        take: z.string(),
        recordedAt: z.string(),
        week: z.string(),
        version: z.number().int().positive(),
        ms: z.number().int().nonnegative().optional(),
      })
    )
    .default([]),
})

/** A week as home's record has it: its tickets, in order, and the send that stands. */
export type HomeDraft = {
  readonly tickets: ReadonlyArray<string>
  /** Home's clock is past the deadline. */
  readonly closed: boolean
  /** Null when home holds none. */
  readonly sent: WeekSent | null
}

/** Home's draft of week `week` from its record's `body`; null for one this phone can't read. */
export function homeDraft(week: string, body: string): HomeDraft | null {
  const record = readAs(RecordSchema, body)
  if (record === null) return null
  const tickets = record.tickets.map(({ ticket }) => ticket)
  const { closed } = record
  if (record.sent === null) return { tickets, closed, sent: null }
  return {
    tickets,
    closed,
    sent: {
      week,
      at: record.sent.at,
      answers: record.tickets.flatMap(
        ({ ticket, take, recordedAt, points }) => [
          ...(take === null || recordedAt === null
            ? []
            : [{ ticket, take, recordedAt }]),
          ...points.map((point) => ({ ticket, ...point })),
        ]
      ),
      passed: record.tickets
        .filter(({ take, points }) => take === null && points.length === 0)
        .map(({ ticket }) => ticket),
      verdicts: record.tickets.flatMap(({ ticket, decisions }) =>
        decisions.map(({ fork, decision }) => ({
          ref: verdictRef(week, ticket, fork),
          decision,
        }))
      ),
      handOffs: record.tickets.flatMap(({ ticket, handOffs }) =>
        handOffs.map((each) => ({ ticket, purpose: PARTNER, ...each }))
      ),
      opening: record.opening.flatMap(({ week: saidIn, ...take }) =>
        saidIn === week ? [take] : []
      ),
    },
  }
}

/**
 * What this phone knows of when week `week`'s decisions were made, by the
 * sends it keeps less `unsent`, one home hasn't had: it says nothing yet of
 * what stood there.
 */
export const pickedIn = (
  storage: KeyedStorage | null,
  week: string,
  unsent: WeekSent | null = null
): Picked =>
  pickedOn(
    week,
    ofWeek(weekPicks(storage).list() ?? [], week),
    (weeksSent(storage).list() ?? []).filter(
      (sent) => sent.week === week && sent.at !== unsent?.at
    )
  )

/**
 * `mine` joined over home's draft, by what `storage` keeps of its week;
 * `held`, whether home had `mine` already. A decision home then holds in
 * place of `mine`'s was made since, so it stands: two phones never trade one.
 */
export const joinHomeDraft = (
  storage: KeyedStorage | null,
  { tickets }: HomeDraft,
  sent: WeekSent,
  mine: WeekSent,
  held: boolean
): WeekSent =>
  joinWeeks(
    sent,
    mine,
    tickets,
    pickedIn(storage, mine.week, held ? null : mine)
  )
