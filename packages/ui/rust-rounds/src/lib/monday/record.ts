/**
 * What the Monday routine reads about a week that ended (RR18,
 * paulgsc/some-ui#2693): home's **final** record of it, and what home heard in
 * each take. Both are home's, read as home writes them, so unknown keys are
 * dropped rather than refused: a newer home may say more.
 *
 * - The record is `GET /rust-weeks/:id/record`'s answer (paulgsc/server
 *   `handlers/rust_week_record.rs`, `WeekRecord`), read only once it is final:
 *   `closed`, and a send that is not a draft, or none. A draft is never what
 *   the owner sent (#2231, "The record is final only after `due`").
 * - A transcript is `some-ui.voice-transcript/1` (the mailbox's `transcript`
 *   folder). A take's `ref` is `<week>:<ticket>`, or `<week>:<ticket>:<n>`
 *   for its point n (RR24), or `<week>:opening:<n>` for the answer to the
 *   opening's question n (#3269, C736); a pasted error's note is
 *   `<week>:PASTE:<at>`, and what's in the way at a step
 *   `<week>:<ticket>:<step>:friction`, and a reflection on reading n
 *   `<week>:<ticket>:reading:<n>:<at>` (RR33, RR40; `lib/week-play/take-of`,
 *   paulgsc/server `voice_repo::is_rust_round_ref`).
 */
import { WEEK_ID } from "@rust-rounds/lib/formats/week"
import { FRICTION_STEPS } from "@rust-rounds/lib/week-play/take-of"
import {
  CONVERSATION_MOST,
  hearingOf,
  transcriptName,
} from "@some-ui/video-render"
import { z } from "zod"

const Instant = z.iso.datetime({ offset: true })

const PasteSchema = z.object({
  at: Instant,
  text: z.string().min(1),
  note: z.string().min(1).nullable(),
})

const TicketRecordSchema = z.object({
  ticket: z.string().min(1),
  /** Answered whole, or by any of its points. */
  answered: z.boolean(),
  /** The take of the whole ticket, when one was sent: it answers every point. */
  take: z.string().min(1).nullable(),
  recordedAt: Instant.nullable(),
  /**
   * Each point answered by a take of its own (RR24), its point read from the
   * take's `ref`; `take` above is the whole ticket's, which answers every
   * point. A home from before RR24 says none.
   */
  points: z
    .array(
      z.object({
        point: z.int().positive(),
        take: z.string().min(1),
        recordedAt: Instant,
      })
    )
    .default([]),
  opens: z.int().nonnegative(),
  /**
   * Each time the ticket was copied to work through with a model (RR35,
   * #4057), with the owner's word on return when given. A home from before
   * it, and a ticket never copied, say none.
   */
  handOffs: z
    .array(
      z.object({
        at: Instant,
        cameBack: z
          .object({
            /**
             * claude, chatgpt, gemini, other or none, as the phone keeps
             * them; read as a string so a word a newer phone adds never
             * refuses the week's record (`workedOf` reads it as other).
             */
            with: z.string(),
            at: Instant,
          })
          .optional(),
      })
    )
    .optional(),
})

export const WeekRecordSchema = z.object({
  week: z.string().regex(WEEK_ID),
  opens: Instant,
  due: Instant,
  closed: z.boolean(),
  sent: z
    .object({ at: Instant, receivedAt: Instant, draft: z.boolean() })
    .nullable(),
  tickets: z.array(TicketRecordSchema),
  /**
   * The opening's answers this week's essay plays (#3269, C736), as home
   * resolves them: for each question n, the newest kept take of its answer
   * recorded under the week's opening `version`, from this week or an
   * earlier one (`week`, its ref being `<week>:opening:<n>`), and how long
   * it runs (`ms`) when the phone measured it. A question with no such take
   * is absent. A home from before it, or a week with no opening, says none.
   */
  opening: z
    .array(
      z.object({
        n: z.int().min(1).max(CONVERSATION_MOST),
        take: z.string().min(1),
        recordedAt: Instant,
        week: z.string().regex(WEEK_ID),
        version: z.int().positive(),
        ms: z.int().nonnegative().optional(),
      })
    )
    .default([]),
  unanswered: z.array(z.string()),
  pastes: z.array(PasteSchema),
  /**
   * What the owner said was in the way at a step of a ticket (RR33,
   * #4055), each a take of its own whose `ref` is
   * `<week>:<ticket>:<step>:friction`, in the order said. Never an answer:
   * the routine reads it to shape what comes next (RR34) and never judges
   * it. A home from before it says none.
   */
  friction: z
    .array(
      z.object({
        ticket: z.string().min(1),
        step: z.enum(FRICTION_STEPS),
        take: z.string().min(1),
        recordedAt: Instant,
      })
    )
    .default([]),
  /**
   * What the owner asked the routine to focus on (RR34, #4056; server#1590),
   * each a take of its own whose `ref` is `<week>:FOCUS:<at>`, in the order
   * said. Monday's run folds into next week each that no ticket names yet
   * (C2567). A home from before it says none.
   */
  focus: z
    .array(
      z.object({
        at: z.string().min(1),
        take: z.string().min(1),
        recordedAt: Instant,
      })
    )
    .default([]),
  /**
   * What the owner said as they read reading `reading` of a ticket, from 1
   * (RR40, #4156; server#1639), each a take of its own whose `ref` is
   * `<week>:<ticket>:reading:<reading>:<at>`, in the order recorded. Never
   * an answer, as friction is. A home from before it says none.
   */
  reflections: z
    .array(
      z.object({
        ticket: z.string().min(1),
        reading: z.int().positive(),
        at: z.string().min(1),
        take: z.string().min(1),
        recordedAt: Instant,
      })
    )
    .default([]),
})
export type WeekRecord = z.infer<typeof WeekRecordSchema>

/** A week's record, once home made it final; otherwise why it can't be read as final. */
export function readFinalRecord(
  input: unknown
): { ok: true; record: WeekRecord } | { ok: false; why: string } {
  const parsed = WeekRecordSchema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return {
      ok: false,
      why: `it isn't home's record of a week (${issue?.path.join(".") ?? ""}: ${issue?.message ?? ""})`,
    }
  }
  const record = parsed.data
  if (!record.closed || record.sent?.draft === true) {
    return { ok: false, why: "home hasn't made it final yet" }
  }
  for (const ticket of record.tickets) {
    if (
      ticket.answered !== (ticket.take !== null || ticket.points.length > 0)
    ) {
      return {
        ok: false,
        why: `${ticket.ticket} says answered and its take disagree`,
      }
    }
  }
  const answered = new Set<number>()
  for (const { n, week } of record.opening) {
    if (answered.has(n))
      return { ok: false, why: `the opening's question ${n} has two takes` }
    answered.add(n)
    if (week > record.week)
      return {
        ok: false,
        why: `the opening's question ${n} plays a take from ${week}, after the week`,
      }
  }
  return { ok: true, record }
}

const TRANSCRIPT_SCHEMA = "some-ui.voice-transcript/1"

export const TranscriptSchema = z.object({
  schema: z.literal(TRANSCRIPT_SCHEMA),
  note: z.string().min(1),
  of: z.string(),
  ref: z.string().nullable().optional(),
  at: z.string(),
  text: z.string(),
  /** When home heard it. */
  heardAt: z.string().optional(),
})

/**
 * What home heard in a note, by its verdict (`hearingOf`): only a heard
 * note keeps its text, so no essay can read garble as an answer.
 */
export type Heard =
  | { readonly hearing: "heard"; readonly text: string }
  | { readonly hearing: "silent" }
  | { readonly hearing: "unheard" }

/**
 * What home heard in each note, by the note's id: the transcript with the
 * highest `<n>` (compared as a number), since a better model's goes under a
 * new name. A file whose body isn't a transcript of the note its name carries
 * is left out.
 */
export function heardByNote(
  files: ReadonlyArray<{ name: string; body: unknown }>
): ReadonlyMap<string, Heard> {
  const best = new Map<string, { n: bigint; heard: Heard }>()
  for (const file of files) {
    const named = transcriptName(file.name)
    if (named === null) continue
    const { note, n } = named
    const parsed = TranscriptSchema.safeParse(file.body)
    if (!parsed.success || parsed.data.note !== note) continue
    const held = best.get(note)
    if (held === undefined || n > held.n) {
      const hearing = hearingOf(file.body)
      best.set(note, {
        n,
        heard:
          hearing === "heard"
            ? { hearing, text: parsed.data.text }
            : { hearing },
      })
    }
  }
  return new Map([...best].map(([note, { heard }]) => [note, heard]))
}

/**
 * When home first made out words in each note, by the note's id, in
 * milliseconds since the epoch: a better model's hearing of words already
 * made out is no news. A note home made nothing out in is left out.
 */
export function firstHeard(
  files: ReadonlyArray<{ name: string; body: unknown }>
): ReadonlyMap<string, number> {
  const first = new Map<string, number>()
  for (const file of files) {
    const read = TranscriptSchema.safeParse(file.body)
    if (!read.success || hearingOf(file.body) !== "heard") continue
    const { note, heardAt, at } = read.data
    const when = Date.parse(heardAt ?? at)
    first.set(note, Math.min(first.get(note) ?? when, when))
  }
  return first
}

/**
 * The weeks home's Rust Rounds index lists (`apps/mailbox` README, "The Rust
 * Rounds index"): `{"schema":"some-ui.routine-index/1","routine":"rust",
 * "asOf","weeks":[<record>…]}`. Anything else lists none.
 */
export function indexWeeks(body: unknown): Array<WeekRecord> {
  const parsed = z
    .object({
      schema: z.literal("some-ui.routine-index/1"),
      routine: z.literal("rust"),
      weeks: z.array(z.unknown()),
    })
    .safeParse(body)
  if (!parsed.success) return []
  return parsed.data.weeks.flatMap((week) => {
    const read = WeekRecordSchema.safeParse(week)
    return read.success ? [read.data] : []
  })
}
