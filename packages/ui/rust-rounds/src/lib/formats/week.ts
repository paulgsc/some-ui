/**
 * A week of Rust Rounds: `some-ui.rust-week/1` (RR11, paulgsc/some-ui#2686;
 * the shape the owner decided on 2026-11-07, #2231) and `/2` (RR25, RR29:
 * #3249, #3257; the owner approved its screens on 2026-11-19, C690, C698).
 *
 * A week is a performance task laid out by GRASPS (Wiggins & McTighe,
 * _Understanding by Design_):
 *
 * - **Goal:** the SLA rows (`sla`).
 * - **Role:** who the owner plays (`role`).
 * - **Audience:** who the work is for (`audience`).
 * - **Situation:** the owner's own code (each ticket's `code`, RR32) and
 *   the user story it serves (`story`). Weeks before 2026-w53 were set in an
 *   invented company (`company`), which the owner retired on 2026-12-20
 *   (C2543); it is still read so those weeks open, and written only for
 *   weeks before 2026-w53 (C2541).
 * - **Product:** the owner's spoken guide, one take per ticket. It is never in
 *   this file: home keeps it (RR14).
 * - **Standards:** each ticket's speak-to points (`speakTo`), judged by SOLO
 *   (`rubric`) against the named references (`references`).
 *
 * Each ticket is a constructed response, spoken: its program compiles but
 * misses the SLA, doesn't compile, or fails only in some situations. Never
 * trivia.
 *
 * What the file never holds, by design:
 *
 * - **A best fit.** It is written after the deadline (RR18), so nothing on
 *   the phone can show one early. Every object is strict, so a `bestFit`, a
 *   `correct` or a score is refused rather than ignored.
 * - **A measurement.** A ticket's `figures` are the scenario's, stated as
 *   given facts as an assessment states them. Nothing on home measures speed.
 * - **A company.** The week is the owner's own work (C2543).
 *
 * `expect` on a ticket judges the tutor's draft against home's recording,
 * never the owner, and nothing on the phone shows it.
 *
 * **`/2` makes each ticket a set of decisions** (RR29). Its speak-to points
 * become forks: each a question with 2 to 6 options as an agent would
 * recommend them, exactly one marked recommended, honest and wrong only by
 * the model it rests on. Every option cites the stated constraints it
 * trades on, by id (`S1` for an SLA row, `F1` for a figure), so a judgement
 * can be held to what the week said and nothing else (C696). Each ticket
 * also carries its academy (RR25): exercises the owner works at the
 * scratchpad, each naming the forks it builds toward, the options whose
 * models it tests and the words it works on, with a starter `main.rs` and
 * what home's rustc must make of it (`expect`), never shown on the phone
 * (C672). Which option is best, listed or not, is written only after the
 * deadline (RR18).
 *
 * **A ticket may point at real code** (RR32, #4054): `code`, the lines of a
 * file in some-ui or the server at a pinned commit (`CodeRef`,
 * `./code-ref`), each with its text, which the phone's
 * code card draws. The owner reads it (predict, find the bug, explain a
 * choice, trace a request across both repos); nothing compiles it. The
 * ticket's `program` stays the std-only drill of the same pattern, so the
 * checker does not grow. The routine names the lines; code pins the commit
 * and copies the text, read from a clone (`finish`), so the two can't
 * disagree.
 *
 * **The academy is a union** (RR38, #4060, C2612): a starter (the exercise
 * above, written with no `kind` as before), a tour of a recorded decision
 * along the code (its stops pinned and copied in as `code` is), or a
 * what-if, a patch on a pinned commit with what the routine's run of it
 * did. Home keys each starter by its place in the whole academy.
 *
 * **A ticket points at a few short readings** (RR39, #4153, C2751):
 * `readings`, each a few minutes of a primary source for the ticket, a fork
 * or an academy step (`./reading`).
 *
 * **A program has a language** (RR41, #4475, C3036): a ticket's and a
 * starter's `language`, a closed union (`@some-ui/program-proof`), left out
 * for Rust, as every week before it does. Home records a Rust program with
 * its own rustc; a TypeScript ticket carries what tsc and node did with its
 * program (`ran`), as a what-if carries its run, since home runs neither.
 *
 * Three shapes, one door:
 *
 * - `WeekV1Schema` and `WeekV2Schema` are the two files.
 * - `WeekSchema` is a week as the phone holds it: `/2`'s shape, which a `/1`
 *   week fits by `upgradeWeek` (generated ids, forks with no options, no
 *   academy), so every week the phone or home already holds still reads.
 *
 * The schemas hold the shape and its counts; `readWeek` (`lib/week-check`)
 * adds what relates one field to another (dates, ids, line widths, what an
 * option cites and an exercise tests), and is the one door a week comes in
 * by.
 */
import {
  ProgramSchema,
  SlugSchema,
  TextSchema,
  WhenSchema,
} from "@rust-rounds/lib/formats"
import type { Language } from "@some-ui/program-proof"
import {
  RustExpectSchema,
  TypeScriptExpectSchema,
  TypeScriptRunSchema,
} from "@some-ui/program-proof"
import { CONVERSATION_MOST } from "@some-ui/video-render/opening"
import { z } from "zod"

import { FULL_COMMIT } from "@some-ui/core-utils"

import { CodeRefSchema, CodeRepoSchema } from "./code-ref"
import { READINGS_MOST, ReadingSchema } from "./reading"
import { WEEK_ID } from "./week-id"

export { WEEK_ID } from "./week-id"

/** The week the routine writes: forks and an academy (RR25, RR29). */
export const WEEK_SCHEMA = "some-ui.rust-week/2"

/** The first week, of speak-to points, which the phone and home read too. */
export const WEEK_SCHEMA_V1 = "some-ui.rust-week/1"

/**
 * A ticket's key, as a tracker writes one: `QM-311`. Upper case on purpose:
 * a key can never be a round's or card's slug, so a note's ref naming a
 * week's ticket can't be read as one naming a card.
 */
export const TICKET_KEY = /^[A-Z][A-Z0-9]{0,5}-\d{1,6}$/

/** A stated constraint's id with the given prefix: `S1`, `F2`. */
const constraintId = (prefix: string): RegExp =>
  new RegExp(`^${prefix}[1-9]\\d*$`)

/** An option's id within its fork: `A` to `F`. */
const OptionIdSchema = z
  .string()
  .regex(/^[A-F]$/, "an option's id is a capital, A to F")

/** The references a week draws on, the known space "right" is checked against. */
export const ReferenceSchema = z.enum([
  "rust-reference",
  "rustonomicon",
  "async-book",
  "ownership-inventory",
  "typescript-handbook",
  "ecmascript",
])
export type Reference = z.infer<typeof ReferenceSchema>

/** Each reference by its full name, as the essay cites it. */
export const REFERENCES: Record<Reference, string> = {
  "rust-reference": "The Rust Reference",
  rustonomicon: "The Rustonomicon",
  "async-book": "Asynchronous Programming in Rust (the Async Book)",
  "ownership-inventory":
    "The Ownership Inventory (Crichton, Gray & Krishnamurthi, OOPSLA 2023)",
  "typescript-handbook": "The TypeScript Handbook",
  ecmascript: "The ECMAScript Language Specification (ECMA-262)",
}

const RubricSchema = z.enum(["solo"])

/** The rubric every week is judged by, as the essay cites it. */
export const RUBRIC: Record<z.infer<typeof RubricSchema>, string> = {
  solo: "SOLO (Biggs & Collis, 1982), as applied to explaining code by Lister et al., ITiCSE 2006",
}

const SPEAK_TO_MIN = 2
const SPEAK_TO_MAX = 3
const TICKETS_MIN = 2
/** The most tickets a week Monday's routine writes holds. */
export const MONDAY_TICKETS_MOST = 4
/**
 * The most tickets any week holds (C2565, policy): Monday's four and up to
 * two more that revisions fold in, a focus each (RR34, #4056).
 */
export const TICKETS_MAX = MONDAY_TICKETS_MOST + 2
const FORKS_MIN = 1
const FORKS_MAX = 6
const OPTIONS_MIN = 2
const OPTIONS_MAX = 6
/** The fewest exercises a ticket's academy holds. */
export const ACADEMY_MIN = 1
export const ACADEMY_MAX = 8
/** The most pieces of real code a ticket points at: a trace across both repos and one more. */
export const CODE_MOST = 3

/** A concept a ticket touches: one row of the decay record (RR19). Its id is stable across weeks. */
const ConceptSchema = z.strictObject({
  id: SlugSchema,
  /** How the chart and the essay name it: "Borrows into a reused buffer". */
  name: TextSchema,
})
export type Concept = z.infer<typeof ConceptSchema>

const KeySchema = z
  .string()
  .regex(
    TICKET_KEY,
    "a ticket's id is a key like QM-311: capitals, a hyphen, digits"
  )

const conceptsOf = z
  .array(ConceptSchema)
  .min(1, "name every concept the ticket touches, at least one")

const speakToCount = `a ticket has ${SPEAK_TO_MIN} or ${SPEAK_TO_MAX} speak-to points`

/** A `/1` ticket. */
const TicketV1Schema = z.strictObject({
  id: KeySchema,
  title: TextSchema,
  /** What the ticket asks, in the scenario's terms. */
  spec: TextSchema,
  /** Figures the scenario states as given (a latency, a rate); never measured. */
  figures: z.array(TextSchema),
  /** The closed space the owner's guide covers, in order; also the rows of the essay's comparison. */
  speakTo: z
    .array(TextSchema)
    .min(SPEAK_TO_MIN, speakToCount)
    .max(SPEAK_TO_MAX, speakToCount),
  program: ProgramSchema,
  /** The tutor's guess at what rustc does with `program`. */
  expect: RustExpectSchema,
  concepts: conceptsOf,
})

export const ConstraintIdSchema = z
  .string()
  .regex(
    constraintId("[SF]"),
    "a constraint's id is S1 for an SLA row or F1 for a figure"
  )

/** An SLA row, with the id options and judgements cite it by. */
export const SlaRowSchema = z.strictObject({
  id: z.string().regex(constraintId("S"), "an SLA row's id is S1, S2, …"),
  what: TextSchema,
  target: TextSchema,
})

/** A figure the scenario states as given, never measured, with its id. */
const FigureSchema = z.strictObject({
  id: z.string().regex(constraintId("F"), "a figure's id is F1, F2, …"),
  text: TextSchema,
})

/** One option at a fork, as an agent recommends it (RR29, C692). */
const OptionSchema = z.strictObject({
  id: OptionIdSchema,
  /** Exactly one option of a fork is the agent's recommendation. */
  recommended: z.boolean(),
  /** What the agent would do. */
  decision: TextSchema,
  /** Its case, honestly argued. */
  why: TextSchema,
  /** The model of the language it rests on. */
  model: z.strictObject({ id: SlugSchema, name: TextSchema }),
  /** The stated constraints it trades on, by id. */
  cites: z
    .array(ConstraintIdSchema)
    .min(1, "an option cites at least one stated constraint, by id"),
})
export type ForkOption = z.infer<typeof OptionSchema>

const optionCount = `a fork has ${OPTIONS_MIN} to ${OPTIONS_MAX} options`

/** A fork in a `/2` file: its question and the agent's options. */
const ForkSchema = z.strictObject({
  question: TextSchema,
  options: z
    .array(OptionSchema)
    .min(OPTIONS_MIN, optionCount)
    .max(OPTIONS_MAX, optionCount),
})

/** A fork as the phone holds it: a `/1` speak-to point is a fork with no options. */
const HeldForkSchema = ForkSchema.extend({
  options: z.array(OptionSchema).max(OPTIONS_MAX, optionCount),
})

/** A fork, 1-based as the screen and a take's ref count them. */
const ForkNumberSchema = z.int().min(1, "forks are counted from 1")

/**
 * Real code a ticket points at (RR32): where it is, and its lines as they
 * were at that commit, joined by newlines, for the phone's code card.
 */
const CodeExcerptSchema = CodeRefSchema.extend({
  text: z.string().min(1),
})
export type CodeExcerpt = z.infer<typeof CodeExcerptSchema>

/**
 * What every academy item names (RR25, C671, C694): its title, why, the
 * forks it builds toward, the options whose models it tests, and the words
 * it works on.
 */
const academyItemFields = {
  title: TextSchema,
  /** The motivating line. */
  why: TextSchema,
  /** The forks it builds toward, from 1. */
  forks: z
    .array(ForkNumberSchema)
    .min(1, "an exercise builds toward at least one fork"),
  /** The options whose models it tests; never whether one is right. */
  tests: z
    .array(
      z.strictObject({
        fork: ForkNumberSchema,
        option: OptionIdSchema,
      })
    )
    .min(1, "an exercise tests at least one option's model"),
  /** The words it works on. */
  keywords: z
    .array(TextSchema)
    .min(1, "an exercise names at least one word it works on"),
  /** Questions to have clarity on. */
  clarity: z
    .array(TextSchema)
    .min(1, "an exercise asks at least one question to have clarity on"),
}

/** What a program is written in, each language a member of its own; Rust when left out. */
const inRust = { language: z.literal("rust").optional() }
const inTypeScript = { language: z.literal("typescript") }

const starterFields = {
  kind: z.literal("starter").optional(),
  ...academyItemFields,
  /** A whole `main.rs` or `main.ts`, read at the desk, so not held to the phone's columns. */
  starter: ProgramSchema,
  /** What to try with it, in order. */
  tries: z.array(TextSchema).min(1, "an exercise has at least one step to try"),
}

/**
 * A starter (RR25): a whole program worked at the desk, using only its
 * language's own library. Weeks before RR38 write it with no `kind`, and
 * still do; `kind` is there for a reader to name it. Its `expect` is what
 * its compiler must make of it, never shown on the phone (C672).
 */
export const StarterSchema = z.discriminatedUnion("language", [
  z.strictObject({ ...starterFields, ...inRust, expect: RustExpectSchema }),
  z.strictObject({
    ...starterFields,
    ...inTypeScript,
    expect: TypeScriptExpectSchema,
  }),
])
export type Starter = z.infer<typeof StarterSchema>

/** The most stops a tour makes. */
export const TOUR_STOPS_MOST = 6

/**
 * A recorded decision a tour reads: a gray-area call (`C2551`, in some-ui's
 * `docs/calls`) or an epic, by its issue in some-ui (`#3854`), whose Reach
 * says what was weighed.
 */
const DECISION = /^(C[1-9]\d*|#[1-9]\d*)$/

/**
 * A tour (RR38, #4060): why the code is the way it is, read along the
 * code. It names the decision it reads, and stops at the code that decision
 * shaped, each stop the lines (pinned and copied in as a ticket's `code`)
 * and what to see there.
 */
export const TourSchema = z.strictObject({
  kind: z.literal("tour"),
  ...academyItemFields,
  decision: z
    .string()
    .regex(
      DECISION,
      "a decision is a call, like C2551, or an epic, like #3854"
    ),
  stops: z
    .array(
      z.strictObject({
        /** What to see at this stop. */
        says: TextSchema,
        code: CodeExcerptSchema,
      })
    )
    .min(1, "a tour makes at least one stop")
    .max(TOUR_STOPS_MOST, `a tour makes at most ${TOUR_STOPS_MOST} stops`),
})
export type Tour = z.infer<typeof TourSchema>

/**
 * The most bytes of one what-if's patch (C2612): about 200 lines of diff,
 * one concept's change. It reaches the box inside the pasted command, a
 * heredoc into `git apply`, and the bubble shows it whole before it is
 * copied, so it stays a paste a person reads. Policy (C771), moved with the
 * story.
 */
const WHAT_IF_PATCH_MOST = 8 * 1024

/** The most lines of a what-if's run a week keeps: its tail. */
export const WHAT_IF_TAIL_LINES = 40

/** The most bytes of a what-if's run a week keeps, so long lines can't swell it. */
export const WHAT_IF_TAIL_BYTES = 4 * 1024

/** A what-if's name, which names its branch: `academy/<week>/<name>`. */
const WHAT_IF_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * A what-if (RR38, #4060): code that never lands, to run. A patch against
 * a pinned commit of one repository, the question it puts, and the command
 * that shows the answer, run from the checkout's root. The routine runs it
 * before the week is put, and the week keeps what happened (`ran`), so the
 * step knows the real outcome. It is never a pushed branch: the owner's box
 * makes `academy/<week>/<name>` from the patch (`lib/box-commands`).
 */
export const WhatIfSchema = z.strictObject({
  kind: z.literal("whatIf"),
  ...academyItemFields,
  name: z
    .string()
    .max(48)
    .regex(
      WHAT_IF_NAME,
      "a what-if's name is lower case words joined by hyphens"
    ),
  repo: CodeRepoSchema,
  base: z
    .string()
    .regex(FULL_COMMIT, "a commit's 40 hex digits, never a branch that moves"),
  /** A unified diff `git apply` takes at `base`. */
  patch: z
    .string()
    .min(1)
    .refine(
      (patch) => new TextEncoder().encode(patch).length <= WHAT_IF_PATCH_MOST,
      `a what-if's patch is at most ${WHAT_IF_PATCH_MOST} bytes`
    ),
  question: TextSchema,
  /** The command that shows the answer, run from the checkout's root. */
  run: z.string().min(1).max(400),
  /** What happened when the routine ran it: its exit status and its last lines. */
  ran: z.strictObject({
    status: z.int(),
    tail: z.string().max(WHAT_IF_TAIL_BYTES),
  }),
})
export type WhatIf = z.infer<typeof WhatIfSchema>

/**
 * One item of a ticket's academy (RR38): a starter worked at the desk, a
 * tour of a decision along the code, or a what-if run on real code. A new
 * kind is one more member every reader's `switch` must meet.
 */
// Routed by `kind` (a starter's may be left out), so a bad item's problem
// keeps its own field and words.
const AcademyItemSchema = z.discriminatedUnion("kind", [
  StarterSchema,
  TourSchema,
  WhatIfSchema,
])
export type AcademyItem = z.infer<typeof AcademyItemSchema>
export type AcademyKind = NonNullable<AcademyItem["kind"]>

/** What `item` is: a starter written with no `kind` is a starter. */
export const academyKindOf = (item: AcademyItem): AcademyKind =>
  item.kind ?? "starter"

const codeCount = `a ticket points at 1 to ${CODE_MOST} pieces of real code, or leaves \`code\` out`

const forkCount = `a ticket has ${FORKS_MIN} to ${FORKS_MAX} forks`
const academyCount = `a ticket's academy has ${ACADEMY_MIN} to ${ACADEMY_MAX} exercises`

/** What a `/2` ticket holds whatever its program is written in. */
const ticketFields = {
  id: KeySchema,
  title: TextSchema,
  spec: TextSchema,
  figures: z.array(FigureSchema),
  /** The speak-to points, each a fork the owner decides (C691). */
  forks: z
    .array(ForkSchema)
    .min(FORKS_MIN, forkCount)
    .max(FORKS_MAX, forkCount),
  program: ProgramSchema,
  concepts: conceptsOf,
  academy: z
    .array(AcademyItemSchema)
    .min(ACADEMY_MIN, academyCount)
    .max(ACADEMY_MAX, academyCount),
  /** Real code the ticket is about (RR32), in the order it is read; left out when it has none. */
  code: z
    .array(CodeExcerptSchema)
    .min(1, codeCount)
    .max(CODE_MOST, codeCount)
    .optional(),
  /** Left out before `READINGS_FROM`. */
  readings: z.array(ReadingSchema).min(1).max(READINGS_MOST).optional(),
  /**
   * The focus it was folded in for (RR34, C2565): the line of the owner's
   * take of it, `<week>:FOCUS:<at>` (`lib/week-play/take-of`), so a focus
   * is never folded twice. Left out of every other ticket.
   */
  focus: z.string().min(1).optional(),
}

/** A ticket whose program is Rust, which home records. */
export const RustTicketSchema = z.strictObject({
  ...ticketFields,
  ...inRust,
  expect: RustExpectSchema,
})

/** A ticket whose program is TypeScript (RR41), which carries its own run. */
export const TypeScriptTicketSchema = z.strictObject({
  ...ticketFields,
  ...inTypeScript,
  expect: TypeScriptExpectSchema,
  /** What tsc, and node after it, did with `program` when the routine proved it. */
  ran: TypeScriptRunSchema,
})

/** A `/2` ticket, by its program's language: the next one is a member here. */
const TicketV2Schema = z.discriminatedUnion("language", [
  RustTicketSchema,
  TypeScriptTicketSchema,
])

/** What a ticket holds on the phone: `/2`'s shape, which a `/1` ticket fits too. */
const heldFields = {
  forks: z
    .array(HeldForkSchema)
    .min(FORKS_MIN, forkCount)
    .max(FORKS_MAX, forkCount),
  academy: z.array(AcademyItemSchema).max(ACADEMY_MAX, academyCount),
}
const TicketSchema = z.discriminatedUnion("language", [
  RustTicketSchema.extend(heldFields),
  TypeScriptTicketSchema.extend(heldFields),
])
export type Ticket = z.infer<typeof TicketSchema>

/** What a ticket's or a starter's program is written in. */
export const languageOf = ({
  language,
}: {
  readonly language?: Language | undefined
}): Language => language ?? "rust"

const ticketCount = `a week has ${TICKETS_MIN} to ${TICKETS_MAX} tickets`

const weekFields = {
  id: z
    .string()
    .regex(WEEK_ID, "a week's id is its ISO year and week, like 2026-w46"),
  /** Which tutor wrote it: `claude-routine`, … */
  by: TextSchema,
  /** The exercise family. Only the performance task exists; others come later in the same frame. */
  family: z.literal("performance-task"),
  /** When the week opens: Monday 00:00, the owner's time. */
  opens: WhenSchema,
  /** The deadline: Sunday 23:59, the owner's time. A take not sent by then doesn't count. */
  due: WhenSchema,
  /**
   * History (C2543): the invented company a week before 2026-w53 was set
   * in. Kept so older weeks read; written only for weeks before 2026-w53
   * (C2541), which phones from before C2543 need; never shown.
   */
  company: z.strictObject({ name: TextSchema, about: TextSchema }).optional(),
  role: TextSchema,
  audience: TextSchema,
  /** The user story the SLA comes from. */
  story: TextSchema,
  references: z
    .array(ReferenceSchema)
    .min(1, "name at least one reference the week draws on"),
  rubric: RubricSchema,
}

/** A `/1` week. */
export const WeekV1Schema = z.strictObject({
  schema: z.literal(WEEK_SCHEMA_V1),
  ...weekFields,
  sla: z
    .array(z.strictObject({ what: TextSchema, target: TextSchema }))
    .min(1, "a week states at least one SLA row"),
  tickets: z
    .array(TicketV1Schema)
    .min(TICKETS_MIN, ticketCount)
    .max(TICKETS_MAX, ticketCount),
})
export type WeekV1 = z.infer<typeof WeekV1Schema>

/**
 * The essay's opening, a conversation (#3269, C738): one to three
 * questions someone who has never seen Rust Rounds would ask, each with the
 * answer the owner reads through the teleprompter. It is the standing set
 * (`@rust-rounds/lib/opening`, C737), which `finish` copies into every
 * `/2` week the routine writes (#3272): the routine never writes its words.
 * `version` is the set's, so a take recorded under one version answers that
 * version's words, and plays only while the week's opening is the same
 * version (C736).
 */
const OpeningSchema = z.strictObject({
  version: z.int().positive(),
  exchanges: z
    .array(z.strictObject({ ask: TextSchema, script: TextSchema }))
    .min(1)
    .max(CONVERSATION_MOST),
})
export type Opening = z.infer<typeof OpeningSchema>

/** A `/2` week. */
export const WeekV2Schema = z.strictObject({
  schema: z.literal(WEEK_SCHEMA),
  ...weekFields,
  /** Optional: a week with none opens on its tickets, and its essay as before. */
  opening: OpeningSchema.optional(),
  sla: z.array(SlaRowSchema).min(1, "a week states at least one SLA row"),
  tickets: z
    .array(TicketV2Schema)
    .min(TICKETS_MIN, ticketCount)
    .max(TICKETS_MAX, ticketCount),
})
export type WeekV2 = z.infer<typeof WeekV2Schema>

/** A week as the phone holds it, whichever schema it came in. */
export const WeekSchema = z.strictObject({
  /** The schema it came in; a `/1` week's forks have no options and it has no academy. */
  schema: z.enum([WEEK_SCHEMA_V1, WEEK_SCHEMA]),
  ...weekFields,
  opening: OpeningSchema.optional(),
  sla: z.array(SlaRowSchema).min(1, "a week states at least one SLA row"),
  tickets: z
    .array(TicketSchema)
    .min(TICKETS_MIN, ticketCount)
    .max(TICKETS_MAX, ticketCount),
})
export type Week = z.infer<typeof WeekSchema>

/**
 * A `/1` week in the shape the phone holds: SLA rows `S1…` and figures
 * `F1…` in the order written (figures counted across the week, so each id
 * names one), each speak-to point a fork with no options, and no academy.
 */
export function upgradeWeek(week: WeekV1): Week {
  let figure = 0
  return {
    ...week,
    sla: week.sla.map((row, i) => ({ id: `S${i + 1}`, ...row })),
    tickets: week.tickets.map(({ speakTo, figures, ...ticket }) => ({
      ...ticket,
      figures: figures.map((text) => {
        figure += 1
        return { id: `F${figure}`, text }
      }),
      forks: speakTo.map((question) => ({ question, options: [] })),
      academy: [],
    })),
  }
}
