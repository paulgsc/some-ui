import type { TaskAct } from "@some-ui/core-utils"
import { mentionsWord } from "@some-ui/core-utils"
import { z } from "zod"

import { AppliedPartSchema, lineOf } from "./application"
import { FORBIDDEN_TERMS } from "./policy"
import {
  EventIdSchema,
  FingerprintSchema,
  HttpsUrlSchema,
  MAX_URL,
  parseWith,
  type Parsed,
} from "./shared"
import type { WaitingOutcome } from "./waiting"
import { WAITING_OUTCOMES } from "./waiting"

/**
 * `some-ui.job-brief/3` (JOBMAIL-ACT, #3789), and `/2` before it
 * (JOBMAIL-STEP): the deck the mail pass
 * (MAIL.md) writes when a reply asks me for a next step, for the phone to
 * show one card a page. The owner, 2026-12-09: by the time a reply comes "I
 * don't remember the company, I don't remember the job I applied to", so
 * "the routine that finds that job already has done that preparation and has
 * already set up those cards".
 *
 * Its cards, in a fixed order (`BRIEF_CARDS`):
 *
 * 1. `step`: the next step itself, as facts only: its kind, from a closed set
 *    with a template of words for each on the phone (`NEXT_STEP_KINDS`), by
 *    when, how long, and how "Do it" does it (`StepActSchema`: their page,
 *    or a reply ready in my mail app; /2 had only the page, `portal`).
 * 2. `job`: the job I applied to, the title and what the description said.
 * 3. `company`: the company.
 * 4. `highlights` and 5. `lowlights`: what speaks for and against the
 *    company and the role (/3 only).
 * 6. `fit-for` and 7. `fit-against`: why I fit, and why I might not.
 * 8. `suggestion`: go or no-go on going through, and why.
 *
 * Every card past the first is at most `MAX_POINTS` points of at most
 * `MAX_POINT_WORDS` words (C1972), and every point cites where it came from:
 * a web source by its id, or, for a fit, the résumé evidence it restates
 * (ROUTINE.md §1). Card 1 carries no words: no line of the email leaves it.
 *
 * Then I decide, on the phone, as an `answered` event (`./next-step`). The
 * mail pass puts it in the mailbox's `brief` folder as
 * `job-brief-<outcomeId>.json`, `-r<n>` on for a correction, never over an
 * earlier one (`briefFileName`). Home keeps it and the phone reads it from
 * home. The Worker (`apps/mailbox/src/brief-shapes.ts`) and home mirror both
 * versions by hand, never stricter than the phone. `/1` (a six-card company
 * brief, or a prep plan) is retired whole: its pass never ran, so no file of
 * it exists. A /2 deck stays readable for good (`stepOf`, `contentCards`).
 */

/** The version the mail pass writes once its step switch is on (MAIL.md step 8). */
export const BRIEF_SCHEMA = "some-ui.job-brief/3"
/** The version it writes until then, and every deck kept before: read for good. */
export const BRIEF_SCHEMA_2 = "some-ui.job-brief/2"

/** Policy (C1972): what a card holds, so it reads as a bite. */
export const MAX_POINTS = 3
export const MAX_POINT_WORDS = 25
/** A hard bound on a point's characters, past which no count of words is a bite. */
const MAX_POINT = 240
/** The most web sources one file cites. */
const MAX_SOURCES = 12
const MAX_SOURCE_TITLE = 120
const MAX_EVIDENCE = 120
/** The longest a next step may say it takes, in minutes: a working day. */
export const MAX_STEP_MINUTES = 480

/**
 * The deck's cards, in the order the phone shows them (/3). `highlights` and
 * `lowlights` are the company's and the role's, not mine: the owner, on
 * #3789, "details about the company, some highlights, lowlights, and then it
 * gives a good fit or not good fit". A /2 deck has every card but those two.
 */
export const BRIEF_CARDS = [
  "step",
  "job",
  "company",
  "highlights",
  "lowlights",
  "fit-for",
  "fit-against",
  "suggestion",
] as const

/** The longest subject a ready reply carries. */
export const MAX_REPLY_SUBJECT = 200
/** The longest body a ready reply carries, so its mail link opens on any phone. */
export const MAX_REPLY_BODY = 1_500

/**
 * What a reply asks me to do next. Each has a template of words on the
 * phone (what they ask, and what going through means), so the deck says it
 * the same way every time.
 *
 * - `phone-screen`: book or take a first call.
 * - `assessment`: an online test or a take-home to complete.
 * - `interview`: book an interview, past a first call.
 * - `form`: send something: a form, answers, documents or my availability.
 * - `offer`: answer an offer.
 * - `reply`: write back to a person, about none of the above.
 */
export const NEXT_STEP_KINDS = [
  "phone-screen",
  "assessment",
  "interview",
  "form",
  "offer",
  "reply",
] as const

export type BriefCardKind = (typeof BRIEF_CARDS)[number]
export type NextStepKind = (typeof NEXT_STEP_KINDS)[number]

/**
 * The kinds each outcome the mail pass reads may be (MAIL.md step 5): a
 * screen is a call or an assessment, which the outcome doesn't tell apart
 * but the message does.
 */
export const KINDS_OF: Readonly<
  Record<WaitingOutcome, ReadonlyArray<NextStepKind>>
> = {
  screen: ["phone-screen", "assessment"],
  interview: ["interview"],
  reply: ["form", "reply"],
  offer: ["offer"],
}

const SourceIdSchema = z.string().regex(/^s(?:[1-9]|1[0-2])$/)

const SourceSchema = z.strictObject({
  /** `s1` to `s12`, what a point cites. */
  id: SourceIdSchema,
  url: HttpsUrlSchema.max(MAX_URL),
  title: lineOf(MAX_SOURCE_TITLE),
})

/** Where a point came from: a web source, or the résumé evidence a fit restates. */
const CiteSchema = z.union([
  z.strictObject({ source: SourceIdSchema }),
  z.strictObject({ evidence: lineOf(MAX_EVIDENCE) }),
])

const PointSchema = z.strictObject({
  text: lineOf(MAX_POINT),
  cites: z.array(CiteSchema).min(1),
})

const pointsOf = z.array(PointSchema).min(1).max(MAX_POINTS)

/**
 * How "Do it" does the step (JOBMAIL-ACT): one of two, read from the message,
 * whatever its kind (a phone screen may be a booking page or a reply that
 * confirms a time).
 *
 * - `link`: open the employer's page (a booking page, the assessment, their
 *   portal), as the message gives it (C1988), or a job board's own messages
 *   page (`BOARD_MESSAGES`, C2232).
 * - `reply`: open my mail app with a reply already addressed and written,
 *   for me to check and send (the owner chose "App opens a ready reply"). The
 *   pass never sends or drafts it. `to` is the address the reply came from,
 *   `subject` the reply's own with `Re: `, and `body` what answers the step,
 *   with no signature. Only the mailbox and home hold it: it is my own mail.
 */
const StepActSchema = z.discriminatedUnion("via", [
  z.strictObject({ via: z.literal("link"), url: HttpsUrlSchema.max(MAX_URL) }),
  z.strictObject({
    via: z.literal("reply"),
    to: z.email().max(254),
    subject: lineOf(MAX_REPLY_SUBJECT),
    body: z
      .string()
      .min(1)
      .max(MAX_REPLY_BODY)
      // oxlint-disable-next-line no-control-regex -- tabs and line breaks (LF or CRLF) only, as a mail body holds them
      .regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]+$/u),
  }),
])

/**
 * The owed task's act (`@some-ui/core-utils`): `stepOf` hands the schema's
 * value out as one, so a shape the node doesn't hold fails to compile.
 */
export type StepAct = TaskAct

/** Card 1 of /3: the next step, as facts, and how "Do it" does it. */
const StepSchema = z.strictObject({
  card: z.literal("step"),
  kind: z.enum(NEXT_STEP_KINDS),
  /** The day they ask it by, or the day it is set for; null when they named none. */
  by: z.iso.date().nullable(),
  /** How long they say it takes, in minutes; null when they didn't say. */
  minutes: z.int().min(1).max(MAX_STEP_MINUTES).nullable(),
  /** How it is done from the app; null when the message gives neither a page nor an address. */
  act: StepActSchema.nullable(),
})

/** Card 1 of /2: the same facts, with only a page to open. */
const StepSchema2 = z.strictObject({
  card: z.literal("step"),
  kind: z.enum(NEXT_STEP_KINDS),
  /** The day they ask it by, or the day it is set for; null when they named none. */
  by: z.iso.date().nullable(),
  /** How long they say it takes, in minutes; null when they didn't say. */
  minutes: z.int().min(1).max(MAX_STEP_MINUTES).nullable(),
  /** Where I go to do it: their portal, a booking page, the assessment; null when it is a reply by email. */
  portal: HttpsUrlSchema.max(MAX_URL).nullable(),
})

const JobSchema = z.strictObject({ card: z.literal("job"), points: pointsOf })
const CompanySchema = z.strictObject({
  card: z.literal("company"),
  points: pointsOf,
})
const HighlightsSchema = z.strictObject({
  card: z.literal("highlights"),
  points: pointsOf,
})
const LowlightsSchema = z.strictObject({
  card: z.literal("lowlights"),
  points: pointsOf,
})
const FitForSchema = z.strictObject({
  card: z.literal("fit-for"),
  points: pointsOf,
})
const FitAgainstSchema = z.strictObject({
  card: z.literal("fit-against"),
  points: pointsOf,
})
const SuggestionSchema = z.strictObject({
  card: z.literal("suggestion"),
  call: z.enum(["go", "no-go"]),
  points: pointsOf,
})

/** The eight cards, each where `BRIEF_CARDS` puts it, so a ninth or a swap does not parse. */
const BriefCardsSchema = z.tuple([
  StepSchema,
  JobSchema,
  CompanySchema,
  HighlightsSchema,
  LowlightsSchema,
  FitForSchema,
  FitAgainstSchema,
  SuggestionSchema,
])

/** /2's six cards: no highlights or lowlights, and a step with only a page. */
const BriefCardsSchema2 = z.tuple([
  StepSchema2,
  JobSchema,
  CompanySchema,
  FitForSchema,
  FitAgainstSchema,
  SuggestionSchema,
])

const briefBase = {
  /** The reply that asks the next step, by its event id: what the deck answers. */
  outcomeId: EventIdSchema,
  /** The application, as the record names it; null for a reply no application was matched to. */
  fingerprint: FingerprintSchema.nullable(),
  /** What the mail pass read the reply as (MAIL.md step 5). */
  outcome: z.enum(WAITING_OUTCOMES),
  written: z.iso.datetime(),
  sources: z.array(SourceSchema).max(MAX_SOURCES),
  company: AppliedPartSchema,
  /** Null when neither the reply nor the application named one. */
  role: AppliedPartSchema.nullable(),
}

/** Each version a deck may be, told apart by `schema`; the phone and home read both. */
export const JobBriefSchema = z.discriminatedUnion("schema", [
  z.strictObject({
    schema: z.literal(BRIEF_SCHEMA),
    ...briefBase,
    cards: BriefCardsSchema,
  }),
  z.strictObject({
    schema: z.literal(BRIEF_SCHEMA_2),
    ...briefBase,
    cards: BriefCardsSchema2,
  }),
])

export type JobBrief = z.infer<typeof JobBriefSchema>

/** A deck's step, the same whatever its version. */
export type Step = {
  readonly kind: NextStepKind
  readonly by: string | null
  readonly minutes: number | null
  readonly act: StepAct | null
}

/** The step a deck asks: a /2 page reads as a link, and no page as no act. */
export function stepOf(brief: JobBrief): Step {
  if (brief.schema === BRIEF_SCHEMA) {
    const { kind, by, minutes, act } = brief.cards[0]
    return { kind, by, minutes, act }
  }
  const { kind, by, minutes, portal } = brief.cards[0]
  return {
    kind,
    by,
    minutes,
    act: portal === null ? null : { via: "link", url: portal },
  }
}

/** Every card past the step, in the order the phone shows them. */
export type ContentCard = Exclude<JobBrief["cards"][number], { card: "step" }>

export function contentCards(brief: JobBrief): ReadonlyArray<ContentCard> {
  const [, ...cards] = brief.cards
  return cards
}

export function parseJobBrief(raw: string): Parsed<JobBrief> {
  return parseWith(JobBriefSchema, "a next step's brief", raw)
}

/** What every brief's name in `brief` begins with (`briefFileName`). */
export const BRIEF_PREFIX = "job-brief-"

/** `job-brief-<outcomeId>.json`, or `-r<n>` on from 2 for a correction. */
export function briefFileName(outcomeId: string, revision = 1): string {
  const r = revision <= 1 ? "" : `-r${String(revision)}`
  return `${BRIEF_PREFIX}${outcomeId}${r}.json`
}

/**
 * Whether `name` is a brief for `outcomeId`: its first version or a
 * correction (`-r2` and on). Read for one id, never parsed from the name
 * alone: an id may itself end in `-r2`.
 */
export function isBriefFileFor(name: string, outcomeId: string): boolean {
  return revisionOf(name, outcomeId) !== null
}

/**
 * Which version of the brief for `outcomeId` the name is: 1 for the first,
 * `n` for `-rn`, or `null` for a name that isn't one of them.
 */
export function revisionOf(name: string, outcomeId: string): number | null {
  const stem = `${BRIEF_PREFIX}${outcomeId}`
  if (name === `${stem}.json`) return 1
  if (!name.startsWith(`${stem}-r`)) return null
  const r = /^([2-9]|[1-9]\d+)\.json$/.exec(name.slice(stem.length + 2))?.[1]
  return r === undefined ? null : Number(r)
}

/**
 * The brief that stands for each outcome among `files` (each a kept file
 * under its name): the highest revision, whatever order they came in, since
 * home serves them as they arrived (a correction can come after anything).
 * A file whose name isn't its own is left out. Keyed by `outcomeId`.
 */
export function standingBriefs(
  files: Iterable<{ readonly name: string; readonly file: JobBrief }>
): ReadonlyMap<string, JobBrief> {
  const best = new Map<string, { revision: number; file: JobBrief }>()
  for (const { name, file } of files) {
    const revision = revisionOf(name, file.outcomeId)
    if (revision === null) continue
    const held = best.get(file.outcomeId)
    if (held === undefined || revision > held.revision) {
      best.set(file.outcomeId, { revision, file })
    }
  }
  return new Map([...best].map(([id, { file }]) => [id, file]))
}

const words = (text: string): number =>
  text.split(/\s+/u).filter((w) => w.length > 0).length

/**
 * What is wrong with a brief about to be put as `name`, beyond its schema.
 * Empty when it is ready.
 *
 * - The name is the file's own (`briefFileName`, any revision).
 * - The step's kind is one its outcome may be (`KINDS_OF`).
 * - Every point is at most `MAX_POINT_WORDS` words, and every source it
 *   cites is one the file lists; every source listed is cited.
 * - `fit-for` claims no `FORBIDDEN_TERMS` word, as a digest's fit doesn't
 *   (`fit-against` may name one, as something I lack).
 */
export function briefFindings(
  file: JobBrief,
  name: string
): ReadonlyArray<string> {
  const findings: Array<string> = []
  if (!isBriefFileFor(name, file.outcomeId)) {
    findings.push(
      `The file must be named ${briefFileName(file.outcomeId)}, or -r2 and on for a correction.`
    )
  }
  const [step, ...cards] = file.cards
  const kinds = KINDS_OF[file.outcome]
  if (!kinds.includes(step.kind)) {
    findings.push(
      `A ${file.outcome} asks for ${kinds.join(" or ")}, not ${step.kind}.`
    )
  }
  const listed = new Set(file.sources.map((s) => s.id))
  if (listed.size !== file.sources.length) {
    findings.push("Each source's id must be its own.")
  }
  const cited = new Set<string>()
  for (const card of cards) {
    for (const point of card.points) {
      const claimed =
        card.card === "fit-for"
          ? FORBIDDEN_TERMS.find((t) => mentionsWord(point.text, t))
          : undefined
      if (claimed !== undefined) {
        findings.push(
          `A point on fit-for claims "${claimed}", which the evidence doesn't support.`
        )
      }
      if (words(point.text) > MAX_POINT_WORDS) {
        findings.push(
          `A point on ${card.card} runs past ${String(MAX_POINT_WORDS)} words: ${JSON.stringify(point.text)}`
        )
      }
      for (const cite of point.cites) {
        if (!("source" in cite)) continue
        cited.add(cite.source)
        if (!listed.has(cite.source)) {
          findings.push(
            `A point on ${card.card} cites ${cite.source}, which sources doesn't list.`
          )
        }
      }
    }
  }
  for (const id of listed) {
    if (!cited.has(id))
      findings.push(`No point cites ${id}: cite it or drop it.`)
  }
  return findings
}
