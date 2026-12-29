/**
 * What the model writes on a Monday (RR18, paulgsc/some-ui#2693), and nothing
 * else: the words of each essay and the content of next week's tickets. Every
 * other field of the two files is the bundle's (`bundle.ts`) or code's
 * (`finish.ts`), so the model decides nothing about their shape (LEVERS,
 * #2162).
 *
 * Per essay ticket: a best fit for each speak-to point (`bests`), what is said
 * over the question and the best fit, and for what was done (RR33, C2553:
 * the feedback speaks only to it) the comparison, the answer's reading
 * (each point spoken to covered or partly, a point not spoken to `null`, and
 * its SOLO level) and its deep dives, into points spoken to. A silence takes
 * nothing: no guess, no comparison, no dive. A take home couldn't make out
 * takes no reading either (HEARD2, #3072). A point answered by a take of its
 * own (RR24) takes its own reading in `points`.
 *
 * Next week is a `some-ui.rust-week/2` week (C730).
 */
import { TextSchema } from "@rust-rounds/lib/formats"
import { CodeRefSchema } from "@rust-rounds/lib/formats/code-ref"
import {
  READINGS_MOST,
  ReadingValuesSchema,
} from "@rust-rounds/lib/formats/reading"
import {
  ACADEMY_MAX,
  ACADEMY_MIN,
  CODE_MOST,
  ConstraintIdSchema,
  RustTicketSchema,
  SlaRowSchema,
  StarterSchema,
  TOUR_STOPS_MOST,
  TourSchema,
  TypeScriptTicketSchema,
  WEEK_ID,
  WhatIfSchema,
} from "@rust-rounds/lib/formats/week"
import { SOLO_LEVELS, SPOKEN_MARKS } from "@some-ui/video-render"
import { z } from "zod"

const VALUES_SCHEMA = "some-ui.rust-monday-values/3"

const TradeSchema = {
  meets: z.array(ConstraintIdSchema),
  breaks: z.array(ConstraintIdSchema),
  /** Why, in a few words: the fork scene's last column. */
  because: TextSchema.optional(),
  /** Its program doesn't build: its compiler's code, and why. */
  refused: z.strictObject({ code: TextSchema, why: TextSchema }).optional(),
}

/** A fork's after-deadline best fit (RR29): ROUTINE.md's `forks`. */
const ForkValuesSchema = z.strictObject({
  fork: z.int().min(1),
  best: z.union([
    z.strictObject({ option: z.string() }),
    z.strictObject({
      hidden: z.strictObject({
        decision: TextSchema,
        why: TextSchema,
        model: z.strictObject({ id: z.string().min(1), name: TextSchema }),
        ...TradeSchema,
      }),
    }),
  ]),
  options: z.array(z.strictObject({ id: z.string(), ...TradeSchema })),
  said: TextSchema,
})
export type ForkValues = z.infer<typeof ForkValuesSchema>

const DiveValuesSchema = z.strictObject({
  /** The speak-to point it goes into, from 0. */
  point: z.int().nonnegative(),
  title: TextSchema,
  shows: z.array(TextSchema).min(1).max(5),
  code: TextSchema.optional(),
  said: TextSchema,
})

/** A point spoken to, as it stands beside the best fit: never `missing` (C2553). */
const MarkSchema = z.strictObject({
  mark: z.enum(SPOKEN_MARKS),
  note: TextSchema.optional(),
})

const ReadingSchema = z.strictObject({
  /** One per speak-to point, in order: `null` for one the take didn't speak to. */
  marks: z.array(MarkSchema.nullable()),
  solo: z.strictObject({
    level: z.int().min(1).max(SOLO_LEVELS.length),
    why: TextSchema,
  }),
})

/**
 * A speak-to point answered by a take of its own (RR24, #3248), by its place
 * from 1: its take's reading, one mark and its SOLO level. A point whose own
 * take said nothing, or that home couldn't make out, takes none: leave it
 * out.
 */
const PointValuesSchema = MarkSchema.extend({
  point: z.int().min(1),
  solo: ReadingSchema.shape.solo,
})
export type PointValues = z.infer<typeof PointValuesSchema>

const EssayTicketValuesSchema = z.strictObject({
  id: z.string(),
  /** A best fit for each speak-to point, in order, made apart from the answer. */
  bests: z.array(TextSchema).min(1).max(6),
  question: TextSchema,
  best: TextSchema,
  /** The comparison of what was said; left out for a ticket nothing was said of. */
  beside: TextSchema.optional(),
  /**
   * A take's reading. Left out for a silence, and for a take home couldn't
   * make out (HEARD2): code says what is said over that.
   */
  answer: ReadingSchema.optional(),
  /** Each point the bundle says was answered by a take of its own (RR24), read on its own. */
  points: z.array(PointValuesSchema).optional(),
  /** Each fork's best fit (`/2`), for a ticket whose forks list options. */
  forks: z.array(ForkValuesSchema).optional(),
  dives: z.array(DiveValuesSchema),
})
export type EssayTicketValues = z.infer<typeof EssayTicketValuesSchema>

const EssayValuesSchema = z.strictObject({
  week: z.string().regex(WEEK_ID),
  open: TextSchema,
  tickets: z.array(EssayTicketValuesSchema),
  weeks: TextSchema,
  next: TextSchema,
})
export type EssayValues = z.infer<typeof EssayValuesSchema>

/**
 * A tour as the model writes it (RR38): each stop's code is named as a
 * ticket's is (`code` below), and code pins and copies it in.
 */
const TourValuesSchema = TourSchema.extend({
  stops: z
    .array(
      z.strictObject({
        says: TextSchema,
        code: CodeRefSchema.partial({ commit: true }),
      })
    )
    .min(1)
    .max(TOUR_STOPS_MOST),
})

/**
 * A what-if as the model writes it (RR38): `base` only to set it before the
 * commit the bundle gives its repository, which code uses otherwise; never
 * what happened, which code runs it for; and `expect`, what the model says
 * its run does, which `finish` holds to what it did.
 */
const WhatIfValuesSchema = WhatIfSchema.omit({ ran: true }).extend({
  base: WhatIfSchema.shape.base.optional(),
  expect: z.enum(["passes", "fails"]),
})

const AcademyItemValuesSchema = z.discriminatedUnion("kind", [
  StarterSchema,
  TourValuesSchema,
  WhatIfValuesSchema,
])
export type AcademyItemValues = z.infer<typeof AcademyItemValuesSchema>

// A ticket names the focus it is for (C2565, C2567); `finish` holds Monday's
// to the foci the bundle lists, and `fold` names its own.
const ticketValues = {
  academy: z
    .array(AcademyItemValuesSchema)
    .min(
      ACADEMY_MIN,
      `a ticket's academy has ${ACADEMY_MIN} to ${ACADEMY_MAX} items`
    )
    .max(
      ACADEMY_MAX,
      `a ticket's academy has ${ACADEMY_MIN} to ${ACADEMY_MAX} items`
    ),
  /** The pasted error it was built from, by its `at`, as the bundle's seeds name them. */
  seed: z.string().optional(),
  /**
   * Real code the ticket is about (RR32): where it is and which lines, and
   * the commit only to read it as it stood before (a defect before its fix).
   * Code pins the bundle's commit (`next.code`) otherwise, and copies the
   * lines in.
   */
  code: z
    .array(CodeRefSchema.partial({ commit: true }))
    .min(1)
    .max(CODE_MOST)
    .optional(),
  readings: z.array(ReadingValuesSchema).min(1).max(READINGS_MOST).optional(),
}

// What a TypeScript program did (`ran`) is code's: `finish` runs it.
const TypeScriptTicketValuesSchema = TypeScriptTicketSchema.omit({
  ran: true,
}).extend(ticketValues)
const RustTicketValuesSchema = RustTicketSchema.extend(ticketValues)

const WeekTicketValuesSchema = z.discriminatedUnion("language", [
  RustTicketValuesSchema,
  TypeScriptTicketValuesSchema,
])
export type WeekTicketValues = z.infer<typeof WeekTicketValuesSchema>

const WeekValuesSchema = z.strictObject({
  /**
   * Only for a week before 2026-w53 (`next.code` null): the invented company
   * a phone from before C2543 still needs. Retired from then; `finish`
   * refuses it. Delete it once 2026-w53 is out.
   */
  company: z.strictObject({ name: TextSchema, about: TextSchema }).optional(),
  role: TextSchema,
  audience: TextSchema,
  story: TextSchema,
  sla: z.array(SlaRowSchema),
  tickets: z.array(WeekTicketValuesSchema),
})

export const ValuesSchema = z.strictObject({
  schema: z.literal(VALUES_SCHEMA),
  essays: z.array(EssayValuesSchema),
  /** Next week's content; null when the bundle has no `next`. */
  week: WeekValuesSchema.nullable(),
})
export type Values = z.infer<typeof ValuesSchema>

/** What a ticket folded in never names: it is seeded by no paste, and `fold` names its focus. */
const NOT_A_FOLDS = { seed: true, focus: true } as const

const FOLD_SCHEMA = "some-ui.rust-fold-values/1"

/** An ask's stamp (C2561), as its file in `prompt` is named. */
const RUST_ASK_STAMP = /^rust-\d{8}T\d{9}Z$/

export const AskStampSchema = z
  .string()
  .regex(RUST_ASK_STAMP, "an ask's stamp, like rust-20261220T180501234Z")

/**
 * What the on-call routine writes to fold a focus into a week (RR34,
 * C2565): the ask it answers, the focus that ask is about, the open week it
 * revises, and what it adds after the week's own: SLA rows its tickets may
 * cite, and the tickets. A ticket is a Monday week's ticket, but seeded by
 * no paste; `fold` marks each with the focus.
 */
export const FoldValuesSchema = z.strictObject({
  schema: z.literal(FOLD_SCHEMA),
  ask: AskStampSchema,
  week: z.string().regex(WEEK_ID),
  /** The ask's `ref`: the line of the focus take, `<week>:FOCUS:<at>`. */
  focus: z.string().min(1),
  sla: z.array(SlaRowSchema),
  tickets: z
    .array(
      z.discriminatedUnion("language", [
        RustTicketValuesSchema.omit(NOT_A_FOLDS),
        TypeScriptTicketValuesSchema.omit(NOT_A_FOLDS),
      ])
    )
    .min(1),
})
export type FoldValues = z.infer<typeof FoldValuesSchema>

export const REPLY_SCHEMA = "some-ui.rust-reply-values/1"

/** The most paragraphs a reply runs to, and the most bytes in all, as the mailbox holds it (`apps/mailbox`, C2755). */
const REPLY_PARAGRAPHS_MAX = 6
const REPLY_BYTES_MAX = 4096

/** A paragraph as the mailbox takes one: a line of text, no break or tab in it and no space around it. */
const ParagraphSchema = z
  .string()
  .regex(
    /^(?!\p{White_Space})[^\p{Cc}\p{Zl}\p{Zp}\p{Cs}]+(?<!\p{White_Space})$/u,
    "a paragraph is one line of text: no line break or tab in it, and no space at either end"
  )
  // What the mailbox takes for audio or a Drive link in any body
  // (`carriesRefusal`, apps/mailbox `shape-checks.ts`).
  .refine(
    (text) =>
      !/\bdata:[\w.+-]+\/[\w.+-]+[;,]|[\w+/=-]{256,}/i.test(text) &&
      !/drive\.google\.com|docs\.google\.com\/(?:uc|open|file)/i.test(text),
    "the mailbox refuses a data: address, a Drive link, and a run of 256 or more letters and digits with no space; say it another way"
  )

/**
 * What the routine writes for a day's reflections on readings (RR40, C2755,
 * C2757): one reply for each, by its ask.
 */
export const ReplyValuesSchema = z.strictObject({
  schema: z.literal(REPLY_SCHEMA),
  replies: z.array(
    z.strictObject({
      ask: AskStampSchema,
      reply: z
        .array(ParagraphSchema)
        .min(1)
        .max(REPLY_PARAGRAPHS_MAX)
        .refine(
          (reply) =>
            new TextEncoder().encode(reply.join("")).byteLength <=
            REPLY_BYTES_MAX,
          `a reply is at most ${REPLY_BYTES_MAX} bytes in all; shorten it`
        ),
    })
  ),
})
