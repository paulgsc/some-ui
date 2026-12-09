import { z } from "zod"

import { AppliedPartSchema, lineOf } from "./application"
import { READINESS } from "./next-step"
import {
  EventIdSchema,
  FingerprintSchema,
  HttpsUrlSchema,
  MAX_URL,
  parseWith,
  type Parsed,
} from "./shared"
import { WAITING_OUTCOMES } from "./waiting"

/**
 * `some-ui.job-brief/1` (JOBMAIL-BRIEF, #3789): what the brief routine
 * (BRIEF.md) writes for a job that waits on the owner, for the phone to show
 * as a short deck of cards, one card a page. Two kinds, told apart by `kind`:
 *
 * - `brief`: the company and role, researched on the web, in six cards in a
 *   fixed order (`BRIEF_CARDS`): what the company is, highlights, lowlights,
 *   why I fit, why I don't, and a go or no-go recommendation. Written once
 *   per application, for the first outcome of it that waits on me.
 * - `prep`: a plan for the next step, written once I said go
 *   (`./next-step`). It is generic: it names no company (the owner,
 *   2026-12-09, C1975: "the actual prep is abstract and generic of any
 *   company"), which `prepFindings` checks.
 *
 * The owner's words (2026-12-09, on #3789): "digestible snack bites, not a
 * blob of text I'm not going to read". So every card is at most
 * `MAX_POINTS` points of at most `MAX_POINT_WORDS` words (C1972), and every
 * point cites where it came from: a web source by its id, or, for a fit, the
 * résumé evidence it restates (ROUTINE.md §1).
 *
 * The routine puts each in the mailbox's `brief` folder as
 * `job-brief-<outcomeId>.json` or `job-prep-<outcomeId>.json`, `-r<n>` on for
 * a correction, never over an earlier one (`briefFileName`). Home keeps them
 * and the phone reads them from home. The Worker
 * (`apps/mailbox/src/brief-shapes.ts`) and home mirror this shape by hand.
 */

/** Policy (C1972): what a card holds, so it reads as a bite. */
export const MAX_POINTS = 3
export const MAX_POINT_WORDS = 25
/** A hard bound on a point's characters, past which no count of words is a bite. */
const MAX_POINT = 240
/** Policy (C1972): a prep plan's steps, fuller when I'm unsure or not ready. */
export const PREP_STEPS = {
  ready: { min: 3, max: 5 },
  fuller: { min: 5, max: 8 },
} as const
/** The most web sources one file cites. */
const MAX_SOURCES = 12
const MAX_SOURCE_TITLE = 120
const MAX_EVIDENCE = 120
const MAX_STEP_TITLE = 80
/** A prep step's time, in minutes. */
const MAX_STEP_MINUTES = 240

/** The brief's cards, in the order the deck shows them. */
export const BRIEF_CARDS = [
  "about",
  "highlights",
  "lowlights",
  "fit-for",
  "fit-against",
  "verdict",
] as const

/**
 * What a prep step prepares for. A screen is a phone screen or an
 * assessment, which the mail can't tell apart, so a screen's plan has a
 * part for each (the coordinator's ruling, 2026-12-09); every other next
 * step's plan is one part, named for it.
 */
export const PREP_PARTS = [
  "phone-screen",
  "assessment",
  "interview",
  "offer",
  "reply",
] as const

export type BriefCardKind = (typeof BRIEF_CARDS)[number]
export type PrepPart = (typeof PREP_PARTS)[number]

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

const AboutSchema = z.strictObject({
  card: z.literal("about"),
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

const VerdictSchema = z.strictObject({
  card: z.literal("verdict"),
  call: z.enum(["go", "no-go"]),
  points: pointsOf,
})

/** The six cards, each where `BRIEF_CARDS` puts it, so a seventh or a swap does not parse. */
const BriefCardsSchema = z.tuple([
  AboutSchema,
  HighlightsSchema,
  LowlightsSchema,
  FitForSchema,
  FitAgainstSchema,
  VerdictSchema,
])

const PrepStepSchema = z.strictObject({
  part: z.enum(PREP_PARTS),
  title: lineOf(MAX_STEP_TITLE),
  minutes: z.int().min(5).max(MAX_STEP_MINUTES),
  points: pointsOf,
})

const common = {
  /** The outcome or reply that waits, by its event id: what the file answers. */
  outcomeId: EventIdSchema,
  /** The application, as the record names it; null for a reply no application was matched to. */
  fingerprint: FingerprintSchema.nullable(),
  /** The next step: what the outcome that waits said. */
  step: z.enum(WAITING_OUTCOMES),
  written: z.iso.datetime(),
  sources: z.array(SourceSchema).max(MAX_SOURCES),
}

export const JobBriefSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    schema: z.literal("some-ui.job-brief/1"),
    kind: z.literal("brief"),
    ...common,
    company: AppliedPartSchema,
    /** Null when the reply named no role. */
    role: AppliedPartSchema.nullable(),
    cards: BriefCardsSchema,
  }),
  z.strictObject({
    schema: z.literal("some-ui.job-brief/1"),
    kind: z.literal("prep"),
    ...common,
    /** How ready I said I feel, which sets how full the plan is; null when I didn't say. */
    readiness: z.enum(READINESS).nullable(),
    steps: z.array(PrepStepSchema).min(PREP_STEPS.ready.min),
  }),
])

export type JobBrief = z.infer<typeof JobBriefSchema>
export type Brief = Extract<JobBrief, { kind: "brief" }>
export type Prep = Extract<JobBrief, { kind: "prep" }>

export function parseJobBrief(raw: string): Parsed<JobBrief> {
  return parseWith(JobBriefSchema, "a job brief", raw)
}

const PREFIX = { brief: "job-brief", prep: "job-prep" } as const

/** `job-brief-<outcomeId>.json`, or `-r<n>` on from 2 for a correction. */
export function briefFileName(
  kind: JobBrief["kind"],
  outcomeId: string,
  revision = 1
): string {
  const r = revision <= 1 ? "" : `-r${String(revision)}`
  return `${PREFIX[kind]}-${outcomeId}${r}.json`
}

/**
 * Whether `name` is a file of `kind` for `outcomeId`: its first version or a
 * correction (`-r2` and on). Read for one id, never parsed from the name
 * alone: an id may itself end in `-r2`.
 */
export function isBriefFileFor(
  name: string,
  kind: JobBrief["kind"],
  outcomeId: string
): boolean {
  return revisionOf(name, kind, outcomeId) !== null
}

/**
 * Which version of `kind`'s file for `outcomeId` the name is: 1 for the
 * first, `n` for `-rn`, or `null` for a name that isn't one of them.
 */
export function revisionOf(
  name: string,
  kind: JobBrief["kind"],
  outcomeId: string
): number | null {
  const stem = `${PREFIX[kind]}-${outcomeId}`
  if (name === `${stem}.json`) return 1
  if (!name.startsWith(`${stem}-r`)) return null
  const r = /^([2-9]|[1-9]\d+)\.json$/.exec(name.slice(stem.length + 2))?.[1]
  return r === undefined ? null : Number(r)
}

/**
 * The file that stands for each kind and outcome among `files` (each a
 * kept file under its name): the highest revision, whatever order they
 * came in, since home serves them as they arrived (a correction can come
 * after anything). A file whose name isn't its own is left out. Keyed
 * `<kind>:<outcomeId>`.
 */
export function standingBriefs(
  files: Iterable<{ readonly name: string; readonly file: JobBrief }>
): ReadonlyMap<string, JobBrief> {
  const best = new Map<string, { revision: number; file: JobBrief }>()
  for (const { name, file } of files) {
    const revision = revisionOf(name, file.kind, file.outcomeId)
    if (revision === null) continue
    const key = `${file.kind}:${file.outcomeId}`
    const held = best.get(key)
    if (held === undefined || revision > held.revision) {
      best.set(key, { revision, file })
    }
  }
  return new Map([...best].map(([key, { file }]) => [key, file]))
}

const words = (text: string): number =>
  text.split(/\s+/u).filter((w) => w.length > 0).length

/** Every point a file carries, with where it sits, for its findings. */
function pointsIn(
  file: JobBrief
): ReadonlyArray<readonly [string, z.infer<typeof PointSchema>]> {
  return file.kind === "brief"
    ? file.cards.flatMap((c) => c.points.map((p) => [c.card, p] as const))
    : file.steps.flatMap((s, i) =>
        s.points.map((p) => [`step ${String(i + 1)}`, p] as const)
      )
}

/** The parts a prep's steps must cover, in order, for its next step. */
export function prepPartsFor(step: JobBrief["step"]): ReadonlyArray<PrepPart> {
  return step === "screen" ? ["phone-screen", "assessment"] : [step]
}

/** How many steps a prep plan holds for each part, by how ready I said I feel (C1972). */
export function prepStepsFor(readiness: Prep["readiness"]): {
  min: number
  max: number
} {
  return readiness === "unsure" || readiness === "not-ready"
    ? PREP_STEPS.fuller
    : PREP_STEPS.ready
}

/** Every whole word of `name`, lower-cased, for finding it in text. */
const tokens = (text: string): ReadonlyArray<string> =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0)

/** Words a company's name carries that name no company. */
const GENERIC = new Set([
  "inc",
  "llc",
  "ltd",
  "co",
  "com",
  "corp",
  "corporation",
  "company",
  "the",
  "and",
  "of",
  "for",
  "with",
  "from",
  "into",
  "group",
  "holdings",
  "platforms",
  "systems",
  "solutions",
  "services",
  "software",
  "technologies",
  "technology",
  "labs",
])

/**
 * Whether `text` names `company`: any distinctive word of its name, as a
 * whole word. A company is often called by one word of its legal name
 * ("Meta" for Meta Platforms, Inc.), so one word is enough. It errs toward
 * refusing: a company named by a plain word ("Block") refuses that word in a
 * prep, which the routine words another way (C1975).
 */
function names(text: string, company: string): boolean {
  const all = tokens(company)
  // Its Inc, Company and the like aside, unless that leaves nothing.
  const distinct = all.filter((t) => !GENERIC.has(t))
  const whole = distinct.length > 0 ? distinct : all
  const said = tokens(text)
  // A word of one or two letters ("at" in AT&T, "a", "in") is too common to
  // tell on its own.
  const name = new Set(whole.filter((t) => t.length > 2 && !GENERIC.has(t)))
  if (name.size > 0) return said.some((t) => name.has(t))
  // A name of short words only ("HP", "AT&T"): the whole of it, in a row.
  return (
    whole.length > 0 &&
    said.some((_, i) => whole.every((t, j) => said[i + j] === t))
  )
}

/**
 * What is wrong with a brief or a prep about to be put as `name`, beyond
 * its schema. Empty when it is ready.
 *
 * - The name is the file's own (`briefFileName`, any revision).
 * - Every point is at most `MAX_POINT_WORDS` words, and every source it
 *   cites is one the file lists; every source listed is cited.
 * - A prep covers its step's parts in order (`prepPartsFor`) with the number
 *   of steps `prepStepsFor` gives for each, and names no company: not
 *   `company` (the brief's) nor the fingerprint's, in any step's title or
 *   point or any source's title or link (C1975).
 */
export function briefFindings(
  file: JobBrief,
  name: string,
  company: string | null = null
): ReadonlyArray<string> {
  const findings: Array<string> = []
  if (!isBriefFileFor(name, file.kind, file.outcomeId)) {
    findings.push(
      `The file must be named ${briefFileName(file.kind, file.outcomeId)}, or -r2 and on for a correction.`
    )
  }
  const listed = new Set(file.sources.map((s) => s.id))
  if (listed.size !== file.sources.length) {
    findings.push("Each source's id must be its own.")
  }
  const cited = new Set<string>()
  for (const [where, point] of pointsIn(file)) {
    if (words(point.text) > MAX_POINT_WORDS) {
      findings.push(
        `A point on ${where} runs past ${String(MAX_POINT_WORDS)} words: ${JSON.stringify(point.text)}`
      )
    }
    for (const cite of point.cites) {
      if (!("source" in cite)) continue
      cited.add(cite.source)
      if (!listed.has(cite.source)) {
        findings.push(
          `A point on ${where} cites ${cite.source}, which sources doesn't list.`
        )
      }
    }
  }
  for (const id of listed) {
    if (!cited.has(id))
      findings.push(`No point cites ${id}: cite it or drop it.`)
  }
  if (file.kind === "prep") findings.push(...prepFindings(file, company))
  return findings
}

function prepFindings(
  prep: Prep,
  company: string | null
): ReadonlyArray<string> {
  const findings: Array<string> = []
  const parts = prepPartsFor(prep.step)
  const { min, max } = prepStepsFor(prep.readiness)
  const order = prep.steps.map((s) => parts.indexOf(s.part))
  if (order.some((at, i) => at < 0 || (i > 0 && at < (order[i - 1] ?? 0)))) {
    findings.push(
      `The plan for this ${prep.step} has steps for ${parts.join(" then ")} only, in that order.`
    )
  }
  for (const part of parts) {
    const count = prep.steps.filter((s) => s.part === part).length
    if (count < min || count > max) {
      findings.push(
        `The plan needs ${String(min)} to ${String(max)} steps for ${part}, not ${String(count)}.`
      )
    }
  }
  const companies = [
    ...(company === null ? [] : [company]),
    ...(prep.fingerprint === null
      ? []
      : [prep.fingerprint.split("|")[0] ?? ""]),
  ]
  const texts = [
    ...prep.steps.flatMap((s) => [s.title, ...s.points.map((p) => p.text)]),
    ...prep.sources.flatMap((s) => [s.title, s.url]),
  ]
  for (const who of companies) {
    if (texts.some((t) => names(t, who))) {
      findings.push(
        `A prep plan names no company, and this one names ${JSON.stringify(who)} (C1975).`
      )
    }
  }
  if (company === null && prep.fingerprint === null) {
    findings.push(
      "A prep plan for a reply with no application is checked against its brief's company: pass it."
    )
  }
  return findings
}
