import { z } from "zod"

import type { Decisions } from "./decisions"
import { DEBRIEF_RESULTS, DECISIONS, OUTCOMES } from "./decisions"
import type { NextStepAnswer } from "./next-step"
import { EventIdSchema, FingerprintSchema, IdSchema } from "./shared"
import type { Parsed } from "./shared"

/**
 * What I applied to in the last 150 days and how each went, as home works it
 * out from every decisions file it holds and leaves it in its Jobs index
 * (`applications`; paulgsc/server `mailbox::index::applications`, C2933).
 *
 * The mailbox archives a decisions file after some weeks and home keeps it
 * for good, so whatever reads the record reads this, never the files alone
 * (#4295): a file that has left the mailbox is counted here all the same.
 * A file shared since home last put its index is read on top. When neither
 * says what a listed file holds, or home couldn't count a file whole, there
 * is no answer (`applicationsOf`), and the caller stops: an application or a
 * withdrawal missed could trash a message I need.
 */

/** A next step's answer as a run reads it: which, when and for what day, never my note or my reason. */
export type StepAnswer = Pick<NextStepAnswer, "id" | "outcomeId" | "at"> & {
  readonly answer: NextStepAnswer["answer"]
  /** The day a scheduled step is set for; `null` or absent when I set none. */
  readonly on?: string | null
}

/**
 * What a run reads of what I recorded on the phone, from home's index or from
 * a decisions file (`recordedIn`).
 */
export type Recorded = {
  readonly outcomes: ReadonlyArray<
    Pick<Decisions["outcomes"][number], "id" | "fingerprint" | "event" | "on">
  >
  /** Each outcome I took back, by the id it had. */
  readonly withdrawals: ReadonlyArray<
    Pick<Decisions["withdrawals"][number], "outcome">
  >
  readonly nextSteps: ReadonlyArray<StepAnswer>
}

const HomePickSchema = z.object({
  day: z.iso.date(),
  pickId: IdSchema,
  fingerprint: FingerprintSchema,
  /** The decision that stands (JD1), which may have come after I took it. */
  decision: z.enum(DECISIONS),
  /** What its newest debrief said came of applying, or `null` with none. */
  result: z.enum(DEBRIEF_RESULTS).nullable(),
  /** As its digest names it, or `null` when only the fingerprint does. */
  posting: z
    .object({ company: z.string(), title: z.string(), location: z.string() })
    .nullable(),
})

/** A pick I took, whatever I decided after. */
export type TakenPick = z.infer<typeof HomePickSchema>

const ApplicationsSchema = z.object({
  /** The first day the lists cover. */
  since: z.iso.date(),
  /** Decisions files since then home couldn't count whole. */
  unread: z.array(z.string()),
  picks: z.array(HomePickSchema),
  /** Less those I took back, in the order I shared them. */
  outcomes: z.array(
    z.object({
      id: EventIdSchema,
      fingerprint: FingerprintSchema,
      event: z.enum(OUTCOMES),
      on: z.iso.date(),
    })
  ),
  /** The answer that stands for each next step. */
  answers: z.array(
    z.object({
      id: EventIdSchema,
      outcomeId: EventIdSchema,
      at: z.iso.datetime({ offset: true }),
      answer: z.enum(["scheduled", "done", "no-go", "go"]),
      on: z.iso.date().nullable(),
    })
  ),
  /** Every outcome read from mail that I took back, by id, of any age. */
  takenBack: z.array(EventIdSchema),
})

const IndexSchema = z.object({
  schema: z.literal("some-ui.routine-index/1"),
  routine: z.literal("jobs"),
  from: z.object({ decisions: z.array(z.string()) }),
  applications: ApplicationsSchema,
})

/** What `applicationsOf` reads. */
export type ApplicationsInput = {
  /** Home's Jobs index, as fetched; anything else when there is none. */
  readonly index: unknown
  /** Every name the `decisions` folder lists, live and archived. */
  readonly names: ReadonlyArray<string>
  /** The decisions files the index doesn't name, each under its own name. */
  readonly files: ReadonlyArray<{
    readonly name: string
    readonly file: Decisions
  }>
}

/** What I applied to and how it went, from `since` on. */
export type Applications = {
  readonly since: string
  /** By digest day, then pick id. */
  readonly picks: ReadonlyArray<TakenPick>
  /** Home's index first, then each newer file, oldest share first. */
  readonly recorded: ReadonlyArray<Recorded>
}

/** The names home's index doesn't have, for the run to fetch into `decisions/`. */
export function unnamedIn(
  index: unknown,
  names: ReadonlyArray<string>
): ReadonlyArray<string> {
  const parsed = IndexSchema.safeParse(index)
  const named = new Set(parsed.success ? parsed.data.from.decisions : [])
  return names.filter((name) => !named.has(name))
}

/**
 * `picks` with what `file` says of them: a decision stands over home's, an
 * `untouched` over none (JD1). Home's index carries no time for a pick, so a
 * file that reached home late counts as the newer until the next index, which
 * orders every file by when it was shared.
 */
function withFile(
  picks: ReadonlyArray<TakenPick>,
  file: Decisions
): ReadonlyArray<TakenPick> {
  const keyed = new Map(picks.map((p) => [`${p.day} ${p.pickId}`, p]))
  for (const entry of file.picks) {
    const key = `${entry.day} ${entry.pickId}`
    const held = keyed.get(key)
    // One I never took is no application; an `untouched` decides nothing.
    if (held === undefined && entry.decision !== "taken") continue
    keyed.set(key, {
      day: entry.day,
      pickId: entry.pickId,
      fingerprint: entry.fingerprint,
      posting: held?.posting ?? null,
      result: entry.debrief?.result ?? held?.result ?? null,
      decision:
        entry.decision === "untouched"
          ? (held?.decision ?? "untouched")
          : entry.decision,
    })
  }
  return [...keyed.values()].sort((a, b) =>
    a.day === b.day
      ? a.pickId.localeCompare(b.pickId)
      : a.day.localeCompare(b.day)
  )
}

/**
 * What a run reads of a file's record, and no more: a pick I passed, and any
 * note, debrief or reason of mine, stay in the file.
 */
const recordedIn = (file: Decisions): Recorded => ({
  outcomes: file.outcomes.map(({ id, fingerprint, event, on }) => ({
    id,
    fingerprint,
    event,
    on,
  })),
  withdrawals: file.withdrawals.map(({ outcome }) => ({ outcome })),
  nextSteps: file.nextSteps.map((said) => ({
    id: said.id,
    outcomeId: said.outcomeId,
    at: said.at,
    answer: said.answer,
    on: said.answer === "scheduled" ? (said.on ?? null) : null,
  })),
})

/**
 * What I applied to and how it went, or why it can't be told: home's index,
 * and each decisions file listed that it doesn't name read on top.
 */
export function applicationsOf(input: ApplicationsInput): Parsed<Applications> {
  const parsed = IndexSchema.safeParse(input.index)
  if (!parsed.success) {
    return {
      ok: false,
      problem: "home's Jobs index is missing or doesn't say what I applied to",
    }
  }
  const { applications } = parsed.data
  if (applications.unread.length > 0) {
    return {
      ok: false,
      problem: `home couldn't read all of ${applications.unread.join(", ")}`,
    }
  }
  const given = new Set(input.files.map((f) => f.name))
  const missing = unnamedIn(input.index, input.names).filter(
    (name) => !given.has(name)
  )
  if (missing.length > 0) {
    return {
      ok: false,
      problem: `home's Jobs index doesn't count ${missing.join(", ")}, and this run doesn't have it`,
    }
  }
  const named = new Set(parsed.data.from.decisions)
  const newer = input.files
    .filter((f) => !named.has(f.name))
    .map((f) => f.file)
    .sort((a, b) => a.sharedAt.localeCompare(b.sharedAt))
  return {
    ok: true,
    value: {
      since: applications.since,
      picks: newer.reduce(withFile, applications.picks),
      recorded: [
        {
          outcomes: applications.outcomes,
          withdrawals: applications.takenBack.map((outcome) => ({ outcome })),
          nextSteps: applications.answers,
        },
        ...newer.map(recordedIn),
      ],
    },
  }
}
