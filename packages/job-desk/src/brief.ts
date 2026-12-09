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
 * `some-ui.job-brief/2` (JOBMAIL-STEP, #3789): the deck the mail pass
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
 *    when, how long, and the link to their portal.
 * 2. `job`: the job I applied to, the title and what the description said.
 * 3. `company`: the company.
 * 4. `fit-for` and 5. `fit-against`: why I fit, and why I might not.
 * 6. `suggestion`: go or no-go on going through, and why.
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
 * home. The Worker (`apps/mailbox/src/brief-shapes.ts`) and home mirror this
 * shape by hand. `/1` (a six-card company brief, or a prep plan) is retired
 * whole: its pass never ran, so no file of it exists.
 */

export const BRIEF_SCHEMA = "some-ui.job-brief/2"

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

/** The deck's cards, in the order the phone shows them. */
export const BRIEF_CARDS = [
  "step",
  "job",
  "company",
  "fit-for",
  "fit-against",
  "suggestion",
] as const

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

/** Card 1: the next step, as facts. Its words are the phone's, by `kind`. */
const StepSchema = z.strictObject({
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

/** The six cards, each where `BRIEF_CARDS` puts it, so a seventh or a swap does not parse. */
const BriefCardsSchema = z.tuple([
  StepSchema,
  JobSchema,
  CompanySchema,
  FitForSchema,
  FitAgainstSchema,
  SuggestionSchema,
])

export const JobBriefSchema = z.strictObject({
  schema: z.literal(BRIEF_SCHEMA),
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
  cards: BriefCardsSchema,
})

export type JobBrief = z.infer<typeof JobBriefSchema>
export type StepCard = JobBrief["cards"][0]

export function parseJobBrief(raw: string): Parsed<JobBrief> {
  return parseWith(JobBriefSchema, "a next step's brief", raw)
}

const PREFIX = "job-brief"

/** `job-brief-<outcomeId>.json`, or `-r<n>` on from 2 for a correction. */
export function briefFileName(outcomeId: string, revision = 1): string {
  const r = revision <= 1 ? "" : `-r${String(revision)}`
  return `${PREFIX}-${outcomeId}${r}.json`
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
  const stem = `${PREFIX}-${outcomeId}`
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
