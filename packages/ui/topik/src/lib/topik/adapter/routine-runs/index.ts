/**
 * What each run of the reflections routine did, as home last said
 * (paulgsc/server `GET /routine/files`'s `runs`, through the Jobs mailbox's
 * `run` folder): when it ran, what it found unanswered, what it added and
 * what it could not do. The handheld says from it when the routine last ran
 * and whether it brought anything new (`core/routine-status`): new is what
 * home still lists that none of the learner's phones opened, so the same
 * answer's `files`, by name, and `opened` are held beside the runs.
 *
 * Held in memory for the page (`createRunLog`), for each home it reads (the
 * port's `key`). Home keeps every run, so the phone keeps none: before KH6
 * it kept a copy under `topik:routine-runs`, which `forgetRoutineCopies`
 * (`adapter/routine-files`) lets go (the owner, C2510).
 */

import { createListeners } from "@some-ui/core-utils"
import { z } from "zod"

export type RoutineRun = {
  /** Its name in the mailbox: `run-reflections-<stamp>.json`. */
  name: string
  /** ISO-8601, the routine's clock. */
  startedAt: string
  finishedAt: string | null
  /** `done`: all it found was answered; `partly`: some was not; `stopped`: it ended early. */
  outcome: "done" | "partly" | "stopped"
  /** What it found unanswered when it started. */
  found: { reflections: number; prompts: number }
  /** The files it put, each as "From the routine" names it (`openedKey`). */
  added: ReadonlyArray<{
    folder: "scene" | "drama"
    name: string
    title: string
  }>
  /** What it could not do, each a sentence. */
  problems: ReadonlyArray<string>
  /**
   * What became of the voice notes in what it found (topik's `ROUTINE.md`,
   * step 12). Null for a run from before it said, which says nothing either
   * way; `garbled` for a tally this build can't read, which keeps the run.
   */
  voice: VoiceTally | "garbled" | null
  /**
   * How many of the reflections it found were only spoken, answered and left
   * (topik's `ROUTINE.md`, step 12, RB2). Null when the run didn't say,
   * or said it in a way this build can't read, which keeps the run.
   */
  spoken: { answered: number; left: number } | null
  /** By when its next run should have reported; absent, a day and two hours on. */
  nextBy: string | null
}

type VoiceTally = {
  waiting: number
  missed: number
  unread: boolean
}

/** Any offset is taken, and kept as UTC, so instants compare as text. */
const Instant = z.iso
  .datetime({ offset: true })
  .transform((at) => new Date(at).toISOString())
const Count = z.number().int().nonnegative()
const VoiceSchema = z.object({
  waiting: Count,
  missed: Count,
  unread: z.boolean(),
})

const RunSchema = z.object({
  schema: z.literal("some-ui.routine-run/1"),
  // The jobs routine's runs share the schema and the folder
  // (`@some-ui/job-desk`'s `JobsRunSchema`); only this routine's are read.
  routine: z.literal("reflections"),
  startedAt: Instant,
  finishedAt: Instant.nullish(),
  outcome: z.enum(["done", "partly", "stopped"]),
  found: z.object({ reflections: Count, prompts: Count }),
  added: z.array(
    z.object({
      folder: z.enum(["scene", "drama"]),
      name: z.string().min(1),
      title: z.string().min(1),
    })
  ),
  problems: z.array(z.string().min(1)).default([]),
  voice: z
    .unknown()
    .optional()
    .transform((raw): VoiceTally | "garbled" | null => {
      if (raw === undefined || raw === null) return null
      const tally = VoiceSchema.safeParse(raw)
      return tally.success ? tally.data : "garbled"
    }),
  spoken: z.object({ answered: Count, left: Count }).nullable().catch(null),
  nextBy: Instant.nullish(),
})

const Lesson = z.object({ folder: z.string(), name: z.string() })

const AnswerSchema = z.object({
  files: z.array(Lesson).catch([]),
  // A home before HS5 (#4050) doesn't say, and each phone knows its own.
  opened: z.array(z.string()).catch([]),
  runs: z.array(
    z.object({ folder: z.literal("run"), name: z.string(), file: z.unknown() })
  ),
  at: Instant,
})

/** What one answer from home says of the routine's runs. */
export type RunsAnswer = {
  /** Newest first. */
  runs: ReadonlyArray<RoutineRun>
  /** The lessons home lists, each `<folder>/<name>`. */
  listed: ReadonlyArray<string>
  /** Those of them any of the learner's phones opened, as home says. */
  opened: ReadonlyArray<string>
  /** When home answered, by its clock. */
  at: string
}

/**
 * The runs in home's answer, or null when it says nothing of them (a home
 * from before run records, or no answer at all). A run of a shape this
 * build does not know, or another routine's, is left out.
 */
export function parseRoutineRuns(answer: unknown): RunsAnswer | null {
  const parsed = AnswerSchema.safeParse(answer)
  if (!parsed.success) return null
  const runs = parsed.data.runs.flatMap((held): Array<RoutineRun> => {
    const run = RunSchema.safeParse(held.file)
    if (!run.success) return []
    const { schema: _, routine: __, ...rest } = run.data
    return [
      {
        ...rest,
        name: held.name,
        finishedAt: rest.finishedAt ?? null,
        nextBy: rest.nextBy ?? null,
      },
    ]
  })
  const { files, opened, at } = parsed.data
  const listed = files.map(({ folder, name }) => `${folder}/${name}`)
  return { runs, listed, opened, at }
}

const newestFirst = (a: RoutineRun, b: RoutineRun): number =>
  b.startedAt.localeCompare(a.startedAt) || b.name.localeCompare(a.name)

/** What the phone holds for one home, from home's answers this page load. */
export type HeldRuns = {
  /** Newest first, by when each started. */
  runs: ReadonlyArray<RoutineRun>
  /** The lessons home listed when it last answered, each `<folder>/<name>`. */
  listed: ReadonlySet<string>
  /** Every lesson home said one of the learner's phones opened: only added to. */
  opened: ReadonlySet<string>
  /** When home last answered, by its clock; null before any answer. */
  lookedAt: string | null
}

const NONE: HeldRuns = {
  runs: [],
  listed: new Set(),
  opened: new Set(),
  lookedAt: null,
}

const later = (a: string | null, b: string | null): string | null =>
  a === null ? b : b === null ? a : a > b ? a : b

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
  a.size === b.size && [...a].every((key) => b.has(key))

/** What `was` holds with `answer` beside it: every run and opened lesson of either, once. */
function merged(was: HeldRuns, answer: RunsAnswer): HeldRuns {
  const names = new Set(was.runs.map((run) => run.name))
  const lookedAt = later(was.lookedAt, answer.at)
  return {
    runs: [
      ...was.runs,
      ...answer.runs.filter((run) => !names.has(run.name)),
    ].sort(newestFirst),
    listed: lookedAt === answer.at ? new Set(answer.listed) : was.listed,
    opened: new Set([...was.opened, ...answer.opened]),
    lookedAt,
  }
}

export type RunLog = {
  /** The same object until home says something new for `key`. */
  held: (key: string) => HeldRuns
  /** Adds the runs and opened lessons not held yet, and notes when home answered. */
  keep: (key: string, answer: RunsAnswer) => void
  subscribe: (listener: () => void) => () => void
}

/**
 * The runs home told this page, for each home it reads, in memory only
 * (KH6, #2106): home keeps every run (its mailbox copy only grows) and
 * serves the newest 31, a month, which is all the handheld shows.
 */
export function createRunLog(): RunLog {
  let homes: Record<string, HeldRuns> = {}
  const listeners = createListeners()
  return {
    held: (key) => homes[key] ?? NONE,
    keep(key, answer): void {
      const was = homes[key] ?? NONE
      const next = merged(was, answer)
      if (
        next.runs.length === was.runs.length &&
        sameSet(next.listed, was.listed) &&
        sameSet(next.opened, was.opened) &&
        next.lookedAt === was.lookedAt
      ) {
        return
      }
      homes = { ...homes, [key]: next }
      listeners.notify()
    },
    subscribe: listeners.add,
  }
}

let shared: RunLog | null = null

/** One log per page load. */
export function sharedRunLog(): RunLog {
  shared ??= createRunLog()
  return shared
}
