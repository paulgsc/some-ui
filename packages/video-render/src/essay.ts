/**
 * The Rust Rounds essay, the second template beside the weekly call
 * (`call.ts`; RR15, #2690): after a week's deadline, a video that answers it,
 * published to be rewatched. So it carries its own context: it restates the
 * week, each question and its speak-to points, and the rubric's whole scale,
 * and a rewatch needs nothing remembered.
 *
 * The essay's data (`EssaySchema`, `some-ui.rust-essay/1`) is its DNA with
 * the template: every word said and everything shown come from it, so the
 * video can always be made again from it. Every essay has the same scenes in
 * the same order (`essayFormat`); a ticket's scenes repeat as a group, one
 * group per ticket, in the week's order:
 *
 * 1. `open`: the week's story and SLA restated.
 * 2. For each ticket:
 *    - `question`: its spec and speak-to points;
 *    - `answer`: the owner's take, played whole and captioned with its
 *      transcript; for a ticket left unanswered, the silence and the guess
 *      at why (up to version 7; from version 8, `ESSAY_DONE_VERSION`, no
 *      scene at all); for a take home couldn't make out, a silence that says so
 *      (`./verdict`). From version 3 (`ESSAY_POINT_VERSION`, RR24) a
 *      speak-to point answered by a take of its own has an `answer` scene
 *      of its own after the ticket's (`points[j].answer`), and a ticket
 *      answered only point by point has none of the ticket's;
 *    - `best`: a best fit, an independent answer to each speak-to point,
 *      never called "correct";
 *    - `beside`: the best fit beside the owner's answer, each point covered,
 *      partly or missing, with the SOLO level and the whole scale;
 *    - `dive`, twice (K = `ESSAY_DIVES`; once for a ticket of one point):
 *      the biggest gaps, 2 to 5 minutes each; a point with no gap goes one
 *      step past the ticket. From version 8 the comparison and the dives
 *      speak only to the points spoken to, and a ticket left unanswered
 *      has neither.
 * 3. `weeks`: over the weeks, each concept's SOLO level per week, decay and
 *    fading, and the role line (#2694), all the decay record's derivation
 *    (RR19, `@some-ui/rust-rounds`' `lib/decay`).
 * 4. `next`: next week.
 *
 * The look is template A, the call (owner, 2026-11-07): two bubbles, the
 * tutor and the owner, the one speaking lit (`speaker`), the content beside
 * them, the caption underneath. The tutor's words are Kokoro's; the owner's
 * are their own take, so an answer scene's `said` is its transcript.
 *
 * The essay reaches the stage from home's store (ask #2684), through the
 * mailbox's `rust-essay` folder (RR18). Home's render worker records it from
 * the file it keeps, with the owner's takes beside it (RR16, www's
 * `record:essay`); with no essay named, the stage plays the sample
 * (`sampleEssay`), voiced as one (`Voicing`).
 *
 * This module is the essay's versioned schema: its versions and format, its
 * data (`EssaySchema`), parsing and the sample. Its pure readings and the
 * problem checks parsing shares with the interview essay are
 * `essay-reads.ts`; who says what, and in whose voice, `essay-voices.ts`;
 * the scenes in order and everything made from them (the locked intro, the
 * cut list, the zooms, chapter marks, the storyboard and the takes)
 * `essay-scenes.ts`.
 */

import { z } from "zod"

import {
  CALL_ID,
  CALL_STAGE_WIDTH,
  day,
  nightInMotion,
  SaidSchema,
} from "./call"
import { once, problemsOf } from "./cut-list"
import type { Parsed } from "./cut-list"
import {
  byPointsOnly,
  chartWeeksProblems,
  forkProblems,
  gapOf,
  hasPointAnswers,
  nextWeekProblems,
  spokenPoints,
} from "./essay-reads"
import { FORMAT_SCHEMA, versionRefusal, words } from "./format"
import type { Format, Shape } from "./format"
import { CONVERSATION_MOST } from "./opening"
import { TICKET_KEY_PATTERN } from "./screen"
import sample from "./templates/rust-essay/sample-essay.json" with { type: "json" }
import { isSilenceShape, SILENCE_FIELDS, SILENCE_SHAPE } from "./verdict"

export const ESSAY_SCHEMA = "some-ui.rust-essay/1"

/** The essay's template: its format's id. */
export const ESSAY_ID = "rust-essay"

/** The newest version `essayFormat` gives, pinned as `v<n>.json` under `templates/`. */
export const ESSAY_VERSION = 9

/**
 * The first version whose chart draws the decay record's two later cells
 * (RR19, #2695): a concept that may have faded, and an answer that came back
 * lower than an earlier week's. Each later version draws everything an
 * earlier one does; an essay is written at the newest (C841).
 */
export const ESSAY_DECAY_VERSION = 2

/**
 * The first version that draws a speak-to point answered by a take of its
 * own (RR24, #3248): `points[j].answer`, played in an answer scene of its
 * own.
 */
export const ESSAY_POINT_VERSION = 3

/** The first version that draws a point as a fork (`ForkSchema`) and takes 1 to 6 points. */
export const ESSAY_FORK_VERSION = 4

/**
 * The first version that opens on a conversation (#3269, C738): first after
 * the brand, a second voice asks each of the opening's questions, and the
 * owner's own take of their answer plays.
 */
export const ESSAY_OPENING_VERSION = 5

/**
 * The first version whose bubbles draw the cast (PDA6, #2883; C822): the
 * mochi for the owner, tin birds for the synthetic voices, in place of the
 * flat icons. It draws everything version 5 does.
 */
export const ESSAY_CAST_VERSION = 6

/**
 * The first version whose voices move on at each chapter (#3321, C840): the
 * tutor's voice changes at each chapter slide, through its lane
 * (`VOICE_LANES`); the one asking keeps its voice through the opening; and
 * the sample's answers, the owner's stand-in, keep one voice throughout, as
 * the owner's own takes do. It draws everything version 6 does, so every
 * essay Rust Rounds writes takes it (C841).
 */
export const ESSAY_VOICES_VERSION = 7

/**
 * The first version whose feedback speaks only to what was done (RR33,
 * #4055; the owner, 2026-12-20, C2553, which moves 2026-11-07's "not
 * answering is an answer"):
 *
 * - **No guess at a silence.** A ticket or point left unanswered has no
 *   answer scene and nothing said over it; only a take home couldn't make
 *   out still says so (`UNHEARD_SAID`), since something was said.
 * - **No point marked missing.** A take of the whole ticket marks only the
 *   points it spoke to, `covered` or `partly`; one it didn't speak to is
 *   `null`, and the comparison lists only the points spoken to.
 * - **Dives go into what was said,** never into the biggest gaps: one per
 *   point spoken to, up to `ESSAY_DIVES`, deeper from where the answer
 *   stood or one step past the ticket. A ticket left unanswered has its
 *   question and best fit, and no comparison and no dive; a take of the
 *   whole ticket always has its comparison, its SOLO level on it.
 * - **A fork left alone is never judged:** no `judged` whose decision is
 *   the recommended by default.
 *
 * It draws everything version 7 does.
 */
export const ESSAY_DONE_VERSION = 8

/**
 * The first version that takes a week of up to six tickets (RR34, C2565):
 * Monday's four and two a focus may fold in after Monday. It draws
 * everything version 8 does.
 */
export const ESSAY_FOLD_VERSION = 9

/** The deep dives per ticket: K (owner, 2026-11-07); from version 8, into what was said (`ESSAY_DONE_VERSION`). */
export const ESSAY_DIVES = 2

/**
 * The most tickets a week has (`some-ui.rust-week/1` and `/2`): Monday's
 * four, and from `ESSAY_FOLD_VERSION` two a focus may fold in
 * (`TICKETS_MAX` in `@some-ui/rust-rounds`'s week format, C2565).
 */
const TICKETS_MOST = 6

/** The most tickets an essay of template `version` speaks to. */
const ticketsMost = (version: number): number =>
  version >= ESSAY_FOLD_VERSION ? TICKETS_MOST : 4

/** The fewest and most speak-to points a ticket has (`some-ui.rust-week/1`'s `speakTo`). */
const POINTS_LEAST = 2
const POINTS_MOST = 3

/** The fewest and most points from version 4 (`ESSAY_FORK_VERSION`): a `/2` week's forks. */
const FORK_POINTS_LEAST = 1
const FORK_POINTS_MOST = 6

/** The most options an agent lists at a fork: `some-ui.rust-week/2`'s `OPTIONS_MAX`, which this package can't import. */
const OPTIONS_MOST = 6

/** The most weeks the chart shows, newest last. */
export const ESSAY_WEEKS_MOST = 12

/** The most concepts the chart shows. */
export const ESSAY_CONCEPTS_MOST = 12

/**
 * The most concept rows a routine's chart draws (RR19): what the stage's
 * frame holds at 1920×1080 on record beside the legend, three notes and the
 * role line, measured with `data-overflow`. The schema still reads up to
 * `ESSAY_CONCEPTS_MOST`.
 */
export const ESSAY_CHART_ROWS = 6

/**
 * SOLO's five levels, lowest first (Biggs & Collis, 1982): an answer's
 * `level` is its place here, from 1. The essay shows all five on every
 * comparison, so the level is read against the whole scale.
 */
export const SOLO_LEVELS = [
  "Prestructural",
  "Unistructural",
  "Multistructural",
  "Relational",
  "Extended abstract",
] as const

/** SOLO, as the essay cites it on screen. */
export const SOLO_SOURCE =
  "SOLO (Biggs & Collis, 1982), as applied to explaining code by Lister et al., ITiCSE 2006"

/**
 * The spacing scheme the decay record rechecks a concept on (RR19, C268):
 * the Leitner system (Leitner, 1972), five boxes whose intervals double, in
 * weeks. The chart cites it as it cites SOLO.
 */
export const LEITNER = {
  name: "The Leitner system",
  source: "Leitner, 1972",
  weeks: [1, 2, 4, 8, 16],
} as const

/** How a speak-to point of the owner's answer stands beside the best fit. */
export const MARKS = ["covered", "partly", "missing"] as const
export type Mark = (typeof MARKS)[number]

/**
 * The models a ticket can have been worked through with (RR35, #4057): the
 * phone's "Work it through with any model" and the owner's word on return.
 */
export const WORK_MODELS = ["claude", "chatgpt", "gemini", "other"] as const
export type WorkModel = (typeof WORK_MODELS)[number]

/**
 * How a ticket was worked (RR35; C2553), from version 8, filled in by code
 * from home's record of its hand-offs, never by a model: with the models the
 * owner named on return; copied for a chat and worked alone; or copied with
 * no word on how it went. Absent when no hand-off is on record, which says
 * nothing, since an older home or phone never asked. It sits beside
 * understanding and never lowers it: shown on the comparison, never said.
 */
export const WorkedSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("with"),
    models: z.array(z.enum(WORK_MODELS)).min(1).max(WORK_MODELS.length),
  }),
  z.strictObject({ kind: z.literal("alone") }),
  z.strictObject({ kind: z.literal("unsaid") }),
])
export type Worked = z.infer<typeof WorkedSchema>

/** The marks a point spoken to takes from version 8 (`ESSAY_DONE_VERSION`): never `missing`. */
export const SPOKEN_MARKS = [
  "covered",
  "partly",
] as const satisfies ReadonlyArray<Mark>

export type Section =
  | "ask"
  | "opening"
  | "open"
  | "question"
  | "answer"
  | "best"
  | "beside"
  | "fork"
  | "dive"
  | "weeks"
  | "next"

export type Repeated = Exclude<Section, "open" | "weeks" | "next">

/**
 * How many of each repeated scene an essay of template `version` can have:
 * from version 3 a ticket's answer scenes are its own and one per point
 * answered on its own (`ESSAY_POINT_VERSION`).
 */
const essayMost = (version: number): Readonly<Record<Repeated, number>> => {
  const points = version >= ESSAY_FORK_VERSION ? FORK_POINTS_MOST : POINTS_MOST
  const tickets = ticketsMost(version)
  return {
    ask: CONVERSATION_MOST,
    opening: CONVERSATION_MOST,
    question: tickets,
    answer: version >= ESSAY_POINT_VERSION ? tickets * (1 + points) : tickets,
    best: tickets,
    beside: tickets,
    fork: tickets * FORK_POINTS_MOST,
    dive: tickets * ESSAY_DIVES,
  }
}

const isRepeated = (section: Section): section is Repeated =>
  section in essayMost(ESSAY_VERSION)

const scene = (
  version: number,
  id: Section,
  name: string,
  point: string,
  holdMs: number
): Format["scenes"][number] => ({
  id,
  name,
  point,
  picture: {
    kind: "capture",
    from: `the essay's ${id} view`,
    cssWidth: CALL_STAGE_WIDTH,
  },
  holdMs,
  ...(isRepeated(id) ? { repeat: { max: essayMost(version)[id] } } : {}),
})

/**
 * The essay's shape: the call's from its version 4 (`call.ts`), Mochi Night
 * with the moving brand intro and outro, and a chapter slide opening each
 * ticket and the close, so the essay can be listened to.
 */
export const ESSAY_SHAPE: Shape = nightInMotion({
  brand: { intro: true, outro: true },
  chapters: ["question", "weeks"],
  subtitles: "word",
})

/** Why `version` of the essay's template can't be drawn here, or null (VS1). */
export const essayVersionRefusal = (version: number): string | null =>
  versionRefusal("the essay's template", ESSAY_VERSION, version)

/**
 * The essay's format at `version`: its scenes in the order a ticket's are
 * said, each repeated scene once per ticket (`dive` up to twice). Throws for a
 * version this build doesn't know (`essayVersionRefusal`).
 */
export function essayFormat(version: number = ESSAY_VERSION): Format {
  const refused = essayVersionRefusal(version)
  if (refused !== null) throw new Error(refused)
  return {
    schema: FORMAT_SCHEMA,
    id: ESSAY_ID,
    version,
    title: "The Rust Rounds essay",
    // Drawn in the call's series: its frame, captions and music bed.
    series: { id: CALL_ID, version: 2 },
    look: "calm",
    scenes: [
      ...(version >= ESSAY_OPENING_VERSION
        ? [
            scene(
              version,
              "ask",
              "They ask",
              "A question someone who has never seen Rust Rounds would ask, in a second synthetic voice",
              10_000
            ),
            scene(
              version,
              "opening",
              "You answer",
              "The newest take of the answer, played whole; left out when there is none to play",
              90_000
            ),
          ]
        : []),
      scene(
        version,
        "open",
        "The week",
        "The company, its story and the SLA the tickets answer to",
        40_000
      ),
      scene(
        version,
        "question",
        "The question",
        "What the ticket asked, and what to speak to",
        40_000
      ),
      scene(
        version,
        "answer",
        "Your answer",
        version >= ESSAY_DONE_VERSION
          ? "Your take, played whole, or a point's own take; left out where nothing was said"
          : version >= ESSAY_POINT_VERSION
            ? "Your take, played whole, or a point's own take; or the silence, and a guess at why"
            : "Your take, played whole; or the silence, and a guess at why",
        45_000
      ),
      scene(
        version,
        "best",
        "A best fit",
        "An answer to each speak-to point, made apart from yours",
        60_000
      ),
      scene(
        version,
        "beside",
        "The best fit beside yours",
        version >= ESSAY_DONE_VERSION
          ? "Each point you spoke to, covered or partly, and where that sits on SOLO; left out where nothing was said"
          : "Each point covered, partly or missing, and where that sits on SOLO",
        50_000
      ),
      ...(version >= ESSAY_FORK_VERSION
        ? [
            scene(
              version,
              "fork",
              "The fork",
              "Every option, the best one too if it wasn't listed, against the week's stated constraints; and where your decision sits between A and A′",
              60_000
            ),
          ]
        : []),
      scene(
        version,
        "dive",
        "A deep dive",
        version >= ESSAY_DONE_VERSION
          ? "Deeper into a point you spoke to, from where your answer stood, or one step past the ticket"
          : "One of the biggest gaps, from the ground up, or one step past the ticket",
        180_000
      ),
      scene(
        version,
        "weeks",
        "Over the weeks",
        version >= ESSAY_DECAY_VERSION
          ? "Each concept across the weeks: shown, not met yet, met but not yet known, decayed, may have faded, or not answered; when each is due a recheck; and the role it fits"
          : "Each concept across the weeks, never known apart from decayed, and the role it fits",
        70_000
      ),
      scene(
        version,
        "next",
        "Next week",
        "What next week comes back to",
        20_000
      ),
    ],
    shape:
      version >= ESSAY_VOICES_VERSION
        ? { ...ESSAY_SHAPE, cast: "cast-v1", voices: "lanes-v1" }
        : version >= ESSAY_CAST_VERSION
          ? { ...ESSAY_SHAPE, cast: "cast-v1" }
          : ESSAY_SHAPE,
  }
}

/** A week's id, as `some-ui.rust-week/1` and `/2` write it (`@some-ui/rust-rounds`' `WEEK_ID`); the interview essay's too. */
export const weekId = z
  .string()
  .regex(/^\d{4}-w(?:0[1-9]|[1-4]\d|5[0-3])$/, "a week's id is like 2026-w46")

const ticketKey = z
  .string()
  .regex(
    new RegExp(`^${TICKET_KEY_PATTERN}$`),
    "a ticket's id is a key like QM-311"
  )

/** A program or snippet, shown as written: never only spaces. */
const code = z.string().refine((s) => s.trim().length > 0, "it is empty")

const SoloSchema = z.strictObject({
  /** Its place on `SOLO_LEVELS`, from 1. */
  level: z.number().int().min(1).max(SOLO_LEVELS.length),
  /** Why the answer reads at that level, in a sentence. */
  why: words,
})

/** How a speak-to point of a take stands beside the best fit. */
const PointMarkSchema = z.strictObject({
  mark: z.enum(MARKS),
  note: words.optional(),
})

const SilenceSchema = z.strictObject({
  ...SILENCE_FIELDS,
  /** How many times the ticket was opened and nothing sent. */
  opened: z.number().int().nonnegative(),
})

/**
 * A ticket's answer: a take of the whole ticket, or a silence. A ticket
 * answered only point by point (RR24) has no take of the whole ticket, so
 * its answer is a silence with neither a guess nor `unheard`: nothing is
 * said over it, and it has no scene (`byPointsOnly`; `ticketProblems`
 * holds that every point then has an answer of its own).
 */
const AnswerSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("take"),
    /** What the owner said, as home heard it: the answer scene's caption. */
    transcript: words,
    /**
     * Each speak-to point, in order, as it stands beside the best fit; from
     * version 8 (`ESSAY_DONE_VERSION`) `null` for one the take didn't speak
     * to, which is never marked.
     */
    marks: z.array(PointMarkSchema.nullable()),
    solo: SoloSchema,
  }),
  SilenceSchema.refine(
    (silence) => !(silence.unheard === true && silence.guess !== undefined),
    SILENCE_SHAPE
  ),
])

/**
 * A speak-to point's answer by a take of its own (RR24, #3248), its ref
 * `<week>:<ticket>:<n>` and its file `<ticket>.<n>.<ext>` (`pointTakeId`):
 * the take, its transcript, its one mark and its SOLO level; or, for a take
 * in which home heard nothing said or couldn't make out, a silence. It
 * answers its point in place of the ticket's.
 */
const PointAnswerSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("take"),
    transcript: words,
    /** The point, as it stands beside the best fit. */
    mark: PointMarkSchema,
    solo: SoloSchema,
  }),
  SilenceSchema.refine(isSilenceShape, SILENCE_SHAPE),
])

const DiveSchema = z.strictObject({
  /** The speak-to point it goes into, by its place in `points`, from 0. */
  point: z.number().int().nonnegative(),
  title: words,
  /** What the frame lists while it is said. */
  shows: z.array(words).min(1).max(5),
  code: code.optional(),
  said: words,
})

/** A stated constraint's id, as `some-ui.rust-week/2` writes it: `S1` for an SLA row, `F1` for a figure (C696). */
const constraintId = z
  .string()
  .regex(/^[SF][1-9]\d*$/, "a stated constraint's id is like S1 or F2")

const ModelSchema = z.strictObject({ id: words, name: words })

/**
 * Which stated constraints a decision meets and which it breaks, by id; or,
 * for one whose program rustc refuses, that it doesn't build, with rustc's
 * code and why, and nothing met or broken.
 */
const TradeFields = {
  meets: z.array(constraintId),
  breaks: z.array(constraintId),
  /** Why, in a few words, as the table's last column says it; a refused one shows `refused.why` there instead. */
  because: words.optional(),
  refused: z.strictObject({ code: words, why: words }).optional(),
}

/** A listed option, by its id. */
const OptionPickSchema = z.strictObject({
  kind: z.literal("option"),
  option: z.string(),
})

/**
 * Where a decision sits between A, the naive judge whose only rational
 * choice is the recommended one, and A′, the astute observer who has the
 * words to decide, and may see past the list (RR29, owner 2026-11-19),
 * A first.
 */
export const FORK_PLACEMENTS = [
  "trusted",
  "reasoned",
  "departed",
  "own",
  "astute",
] as const
export type ForkPlacement = (typeof FORK_PLACEMENTS)[number]

/** How the owner's decision stands beside the best one. */
export const FORK_VERDICTS = ["best", "close", "off"] as const
export type ForkVerdict = (typeof FORK_VERDICTS)[number]

/**
 * The owner's decision at a fork (C693): a listed option, by id; their own,
 * as they said it; or, for a fork left alone, the recommended one by
 * default, kept apart from a pick of it.
 */
const DecisionSchema = z.discriminatedUnion("kind", [
  OptionPickSchema,
  z.strictObject({ kind: z.literal("own"), decision: words }),
  z.strictObject({ kind: z.literal("recommended-by-default") }),
])

/**
 * A point as a fork (version 4, RR29, #3257; C697): the options an agent
 * listed, each against the week's stated constraints by id; the best
 * decision, a listed option or a hidden one not on the list, as the
 * after-deadline best fit names it; what is said over its `fork` scene;
 * and, once the owner's decision is on record (RR28), the decision, the
 * verdict on it and its place between A and A′.
 */
const ForkSchema = z.strictObject({
  options: z
    .array(
      z.strictObject({
        id: z.string().regex(/^[A-F]$/, "an option's id is a capital, A to F"),
        recommended: z.boolean(),
        decision: words,
        model: ModelSchema,
        ...TradeFields,
      })
    )
    .min(2)
    .max(OPTIONS_MOST),
  best: z.discriminatedUnion("kind", [
    OptionPickSchema,
    z.strictObject({
      kind: z.literal("hidden"),
      decision: words,
      why: words,
      model: ModelSchema,
      ...TradeFields,
    }),
  ]),
  said: words,
  judged: z
    .strictObject({
      decision: DecisionSchema,
      verdict: z.strictObject({ kind: z.enum(FORK_VERDICTS), why: words }),
      placement: z.enum(FORK_PLACEMENTS),
    })
    .optional(),
})

const TicketSchema = z.strictObject({
  id: ticketKey,
  title: words,
  spec: words,
  /** The figures the scenario stated as given; never measured. */
  figures: z.array(words),
  program: code,
  /**
   * The speak-to points in order, each with the best fit's answer to it, and
   * its own answer when a take of its own answered it (version 3).
   */
  points: z
    .array(
      z.strictObject({
        to: words,
        best: words,
        answer: PointAnswerSchema.optional(),
        fork: ForkSchema.optional(),
      })
    )
    .min(FORK_POINTS_LEAST)
    .max(FORK_POINTS_MOST),
  /**
   * The constraints the week stated that its forks trade on, by id (the SLA's
   * rows and the ticket's figures), as the fork scene's columns name them.
   */
  stated: z.array(z.strictObject({ id: constraintId, says: words })).optional(),
  answer: AnswerSchema,
  question: SaidSchema,
  best: SaidSchema,
  /** The comparison; from version 8 absent for a ticket left unanswered. */
  beside: SaidSchema.optional(),
  /** How it was worked (RR35), from version 8; shown on the comparison. */
  worked: WorkedSchema.optional(),
  /**
   * `ESSAY_DIVES`, or one for a ticket of one point (version 4); from
   * version 8 one per point spoken to, up to `ESSAY_DIVES`, and none for a
   * ticket left unanswered.
   */
  dives: z.array(DiveSchema).max(ESSAY_DIVES),
})

const soloLevel = z.number().int().min(1).max(SOLO_LEVELS.length)

/**
 * A concept's cell for one week, as the decay record (RR19) reads it: the
 * SOLO level shown; an answer lower than the level shown in week `below`
 * (decay, observed); not met; not answered; or `faded`, not checked since it
 * was shown and past its recheck (presumed). `below` and `faded` are
 * version 2's (`ESSAY_DECAY_VERSION`).
 */
const CellSchema = z.union([
  soloLevel,
  z.strictObject({ level: soloLevel, below: weekId }),
  z.literal("unmet"),
  z.literal("silent"),
  z.literal("faded"),
])

export const EssaySchema = z.strictObject({
  schema: z.literal(ESSAY_SCHEMA),
  template: z.strictObject({
    id: z.literal(ESSAY_ID),
    version: z
      .number()
      .int()
      .min(1)
      .max(ESSAY_VERSION, {
        error: `newer than this build knows: it draws up to version ${ESSAY_VERSION}, so publish a newer stage first`,
      }),
  }),
  /** The week it answers: its id and days, both included. */
  week: z.strictObject({ id: weekId, from: day, to: day }),
  /**
   * History only (C2543): the invented company a week before 2026-w53 was
   * set in, restated so its essay reads on a render image from before. The
   * stage never shows it.
   */
  company: z.strictObject({ name: words, about: words }).optional(),
  story: words,
  sla: z.array(z.strictObject({ what: words, target: words })).min(1),
  /** The references the week was checked against, by their full names. */
  references: z.array(words).min(1),
  /**
   * The opening conversation (#3269, C738): each question asked and what
   * home heard in the owner's newest take of its answer, by the question's
   * place in the week's opening (from 1), in order, with that take's voice
   * note id (C736). Absent when no answer has a take to play; a question
   * whose answer has none is left out.
   */
  opening: z
    .strictObject({
      exchanges: z
        .array(
          z.strictObject({
            n: z.int().min(1).max(CONVERSATION_MOST),
            ask: words,
            transcript: words,
            take: z.string().regex(/^[A-Za-z0-9._:-]{1,64}$/),
          })
        )
        .min(1)
        .max(CONVERSATION_MOST),
    })
    .optional(),
  open: SaidSchema,
  tickets: z.array(TicketSchema).min(2).max(TICKETS_MOST),
  weeks: z.strictObject({
    said: words,
    /** The weeks the chart shows, oldest first, this essay's last. */
    weeks: z.array(weekId).min(1).max(ESSAY_WEEKS_MOST),
    concepts: z
      .array(
        z.strictObject({
          name: words,
          /** One cell per week of `weeks`. */
          cells: z.array(CellSchema),
        })
      )
      .min(1)
      .max(ESSAY_CONCEPTS_MOST),
    /** The role line (#2694): the role fitted on a published ladder, and the gap to the next. */
    role: z.strictObject({
      ladder: words,
      /** Where the ladder is published, as the frame cites it. */
      source: words,
      fits: words,
      next: words,
      gap: words,
    }),
  }),
  next: z.strictObject({ said: words, week: weekId, topics: z.array(words) }),
})

export type Essay = z.infer<typeof EssaySchema>
export type EssayTicket = Essay["tickets"][number]
export type EssayDive = EssayTicket["dives"][number]
export type EssayCell = Essay["weeks"]["concepts"][number]["cells"][number]
export type EssayFork = NonNullable<EssayTicket["points"][number]["fork"]>
export type EssayPointAnswer = NonNullable<
  EssayTicket["points"][number]["answer"]
>

/** How a speak-to point of a take stands beside the best fit, as `PointMarkSchema` reads it. */
export type EssayPointMark = z.infer<typeof PointMarkSchema>

/** Whether `cell` is one only version 2 of the template draws (`ESSAY_DECAY_VERSION`). */
const needsDecayVersion = (cell: EssayCell): boolean =>
  cell === "faded" || typeof cell === "object"

/** Whether `ticket` is drawn only from version 4: a fork, or a point count outside 2 to 3. */
const needsForkVersion = (ticket: EssayTicket): boolean =>
  ticket.points.some((point) => point.fork !== undefined) ||
  ticket.points.length < POINTS_LEAST ||
  ticket.points.length > POINTS_MOST

function ticketProblems(ticket: EssayTicket, version: number): Array<string> {
  const problems: Array<string> = []
  const points = ticket.points.length
  const forks = ticket.points.flatMap((point, j) =>
    point.fork === undefined ? [] : [{ fork: point.fork, n: j + 1 }]
  )
  if (version < ESSAY_FORK_VERSION && needsForkVersion(ticket))
    problems.push(
      `${ticket.id}: a fork, or ${FORK_POINTS_LEAST} to ${FORK_POINTS_MOST} points, is drawn from version ${ESSAY_FORK_VERSION} of the template`
    )
  if (forks.length > 0 && ticket.stated === undefined)
    problems.push(
      `${ticket.id}: its forks trade on stated constraints, and it names none`
    )
  const stated = new Set((ticket.stated ?? []).map((row) => row.id))
  if (stated.size !== (ticket.stated ?? []).length)
    problems.push(`${ticket.id}: a stated constraint's id repeats`)
  for (const { fork, n } of forks)
    problems.push(...forkProblems(fork, stated, `${ticket.id} fork ${n}`))
  if (hasPointAnswers(ticket) && version < ESSAY_POINT_VERSION)
    problems.push(
      `${ticket.id}: a point answered by a take of its own is drawn from version ${ESSAY_POINT_VERSION} of the template`
    )
  if (ticket.answer.kind === "take" && ticket.answer.marks.length !== points)
    problems.push(
      `${ticket.id}: its answer marks ${ticket.answer.marks.length} points, and it has ${points}`
    )
  const dived = ticket.dives.map((dive) => dive.point)
  if (dived.some((point) => point >= points))
    problems.push(`${ticket.id}: a deep dive goes into a point it doesn't have`)
  if (new Set(dived).size !== dived.length)
    problems.push(`${ticket.id}: two deep dives go into the same point`)
  problems.push(
    ...(version >= ESSAY_DONE_VERSION
      ? doneProblems(ticket)
      : gapProblems(ticket))
  )
  return problems
}

/**
 * Up to version 7: a silence carries a guess unless every point has an
 * answer of its own, every ticket has a comparison, and K dives go into
 * the K biggest gaps.
 */
function gapProblems(ticket: EssayTicket): Array<string> {
  const problems: Array<string> = []
  const points = ticket.points.length
  if (byPointsOnly(ticket) && !ticket.points.every((p) => p.answer))
    problems.push(
      `${ticket.id}: its silence carries no guess at why, and a point has no answer of its own`
    )
  if (ticket.answer.kind === "take" && ticket.answer.marks.includes(null))
    problems.push(
      `${ticket.id}: a point left unmarked is drawn from version ${ESSAY_DONE_VERSION} of the template`
    )
  if (ticket.beside === undefined)
    problems.push(
      `${ticket.id}: a ticket with no comparison is drawn from version ${ESSAY_DONE_VERSION} of the template`
    )
  if (ticket.worked !== undefined)
    problems.push(
      `${ticket.id}: how it was worked is drawn from version ${ESSAY_DONE_VERSION} of the template`
    )
  const dives = Math.min(ESSAY_DIVES, points)
  if (ticket.dives.length !== dives)
    problems.push(
      `${ticket.id}: it has ${ticket.dives.length} deep dives; its points take ${dives}`
    )
  // K dives go into the K biggest gaps: no point left out has a bigger one.
  const dived = ticket.dives.map((dive) => dive.point)
  const least = Math.min(...dived.map((point) => gapOf(ticket, point)))
  for (let point = 0; point < points; point++)
    if (!dived.includes(point) && gapOf(ticket, point) > least)
      problems.push(
        `${ticket.id}: point ${point + 1} has a bigger gap than a deep dive's, and no deep dive`
      )
  return problems
}

/**
 * From version 8 (`ESSAY_DONE_VERSION`): nothing speaks to what wasn't
 * done. No silence carries a guess, no point is marked missing, a ticket
 * left unanswered has no comparison and no dive, every dive goes into a
 * point spoken to, and a fork left alone is never judged.
 */
function doneProblems(ticket: EssayTicket): Array<string> {
  const problems: Array<string> = []
  const silences = [
    ticket.answer,
    ...ticket.points.flatMap(({ answer }) =>
      answer === undefined ? [] : [answer]
    ),
  ]
  if (silences.some((answer) => answer.kind === "silence" && answer.guess))
    problems.push(
      `${ticket.id}: a silence carries a guess at why; from version ${ESSAY_DONE_VERSION} nothing is said of what wasn't done`
    )
  const marks = [
    ...(ticket.answer.kind === "take" ? ticket.answer.marks : []),
    ...ticket.points.flatMap(({ answer }) =>
      answer?.kind === "take" ? [answer.mark] : []
    ),
  ]
  if (marks.some((mark) => mark?.mark === "missing"))
    problems.push(
      `${ticket.id}: a point is marked missing; from version ${ESSAY_DONE_VERSION} a point not spoken to is left unmarked`
    )
  const spoken = spokenPoints(ticket)
  // A take of the whole ticket was something done, even one that spoke to
  // no single point: its SOLO level is shown on the comparison.
  const answered = ticket.answer.kind === "take" || spoken.length > 0
  if (!answered && ticket.beside !== undefined)
    problems.push(
      `${ticket.id}: it was left unanswered, and it has a comparison`
    )
  if (answered && ticket.beside === undefined)
    problems.push(`${ticket.id}: it was answered, and it has no comparison`)
  if (ticket.worked !== undefined && ticket.beside === undefined)
    problems.push(
      `${ticket.id}: how it was worked is shown on the comparison, and it has none`
    )
  if (ticket.worked?.kind === "with") {
    const { models } = ticket.worked
    if (new Set(models).size !== models.length)
      problems.push(`${ticket.id}: a model it was worked with is named twice`)
  }
  const dives = Math.min(ESSAY_DIVES, spoken.length)
  if (ticket.dives.length !== dives)
    problems.push(
      `${ticket.id}: it has ${ticket.dives.length} deep dives; the points spoken to take ${dives}`
    )
  if (ticket.dives.some((dive) => !spoken.includes(dive.point)))
    problems.push(
      `${ticket.id}: a deep dive goes into a point that wasn't spoken to`
    )
  if (
    ticket.points.some(
      ({ fork }) => fork?.judged?.decision.kind === "recommended-by-default"
    )
  )
    problems.push(
      `${ticket.id}: a fork left alone is judged; from version ${ESSAY_DONE_VERSION} it never is`
    )
  return problems
}

/** Every reason the essay's parsed data contradicts itself. */
function essayProblems(essay: Essay): Array<string> {
  const problems: Array<string> = []
  if (essay.week.to < essay.week.from)
    problems.push("week: it ends before it starts")
  const most = ticketsMost(essay.template.version)
  if (essay.tickets.length > most)
    problems.push(
      `tickets: version ${essay.template.version} of the template speaks to at most ${most}; ${TICKETS_MOST} from version ${ESSAY_FOLD_VERSION}`
    )
  const ids = essay.tickets.map((ticket) => ticket.id)
  if (new Set(ids).size !== ids.length)
    problems.push("tickets: two share an id")
  for (const ticket of essay.tickets)
    problems.push(...ticketProblems(ticket, essay.template.version))
  const { weeks, concepts } = essay.weeks
  problems.push(...chartWeeksProblems(essay.week.id, weeks))
  for (const concept of concepts) {
    if (concept.cells.length !== weeks.length)
      problems.push(
        `${concept.name}: it has ${concept.cells.length} cells for ${weeks.length} weeks`
      )
    concept.cells.forEach((cell, i) => {
      if (!needsDecayVersion(cell)) return
      if (essay.template.version < ESSAY_DECAY_VERSION)
        problems.push(
          `${concept.name}: decay and fading are drawn from version ${ESSAY_DECAY_VERSION} of the template`
        )
      const week = weeks[i]
      if (typeof cell === "object" && week !== undefined && cell.below >= week)
        problems.push(
          `${concept.name}: in ${week} it came back lower than ${cell.below}, which isn't earlier`
        )
    })
  }
  problems.push(...nextWeekProblems(essay.week.id, essay.next.week))
  if (essay.opening !== undefined) {
    if (essay.template.version < ESSAY_OPENING_VERSION)
      problems.push(
        `opening: the template plays the owner's opening from version ${ESSAY_OPENING_VERSION}`
      )
    const ns = essay.opening.exchanges.map((e) => e.n)
    if (ns.some((n, i) => i > 0 && n <= (ns[i - 1] ?? 0)))
      problems.push(
        `opening.exchanges: each question once, in the opening's order; got ${ns.join(", ")}`
      )
  }
  return once(problems)
}

/** The essay's data, or every reason it can't make an essay. */
export function parseEssay(raw: unknown): Parsed<Essay> {
  const parsed = EssaySchema.safeParse(raw)
  if (!parsed.success)
    return { ok: false, problems: problemsOf(parsed.error, "essay") }
  const problems = essayProblems(parsed.data)
  return problems.length > 0
    ? { ok: false, problems }
    : { ok: true, value: parsed.data }
}

/** The template's sample essay: Quillmoss's week 46, two tickets answered and one not. */
export const sampleEssay = (): Parsed<Essay> => parseEssay(sample)
