import { addDays } from "@some-ui/core-utils"
import { z } from "zod"

import { AppliedPartSchema, BOARDS, type JobApplication } from "./application"
import { companyName } from "./boards"
import { role } from "./fingerprint"
import { MAX_POSTING_AGE_DAYS, MAX_SUGGESTIONS_PER_RUN } from "./policy"
import { bareTitle, isSameRole } from "./same-job"
import { FingerprintSchema, IdSchema, parseWith, type Parsed } from "./shared"
import type { Suggested } from "./suggested"

/**
 * Which jobs boards suggested by email the daily run works through today
 * (ROUTINE.md §3, #4721), by code: home's index lists those no digest has
 * settled, and what I picked or applied to is known by company and title.
 */

const IndexSchema = z.object({
  schema: z.literal("some-ui.routine-index/1"),
  routine: z.literal("jobs"),
  /** Every posting a digest picked or a decisions file named. */
  picked: z.array(FingerprintSchema),
  /** Absent from a home that doesn't take suggestions yet. */
  suggestions: z
    .array(
      z.object({
        id: IdSchema,
        company: AppliedPartSchema,
        title: AppliedPartSchema,
        location: AppliedPartSchema,
        board: z.enum(BOARDS),
        on: z.iso.date(),
      })
    )
    .default([]),
})

type SuggestionsIndex = z.infer<typeof IndexSchema>

export function parseSuggestionsIndex(raw: string): Parsed<SuggestionsIndex> {
  return parseWith(IndexSchema, "home's Jobs index", raw)
}

export type Work = {
  /** To look for now: what `suggested` takes. */
  readonly read: ReadonlyArray<Omit<Suggested, "links">>
  /** Already picked or applied to: each is answered `had`. */
  readonly had: ReadonlyArray<string>
  /**
   * How many wait for a later run. One with the company and title of an older
   * one is among them, never `had`: it may be another opening, or the older may
   * yet age out unread. A pick made from either settles both.
   */
  readonly later: number
}

/** How a job is worked, as the end of a role in `picked`, whose marks are gone. */
const WORKED =
  /(?: (?:100|fully))? (?:remote|hybrid|on ?site)(?: only)?(?: in)?(?: the)?(?: (?:us|usa|u s|u s a|united states))?$/

/** A fingerprint's role, to compare with `roleKey`'s. */
const pickedRole = (print: string): string => {
  const [company = "", title = ""] = print.split("|")
  return `${company}|${title.replace(WORKED, "")}`
}

const roleKey = (job: { company: string; title: string }): string =>
  role({ company: companyName(job.company), title: bareTitle(job.title) })

const DAY_MS = 86_400_000

/**
 * A day's share of `all`, starting where the day before's ended, so those
 * tried each day without an answer never keep the rest from their turn.
 */
function shareOf<T>(all: ReadonlyArray<T>, today: string): ReadonlyArray<T> {
  if (all.length <= MAX_SUGGESTIONS_PER_RUN) return all
  const day = Date.parse(`${today}T00:00:00Z`) / DAY_MS
  const start = (day * MAX_SUGGESTIONS_PER_RUN) % all.length
  return [...all.slice(start), ...all.slice(0, start)].slice(
    0,
    MAX_SUGGESTIONS_PER_RUN
  )
}

export function suggestionsFor(
  index: SuggestionsIndex,
  applied: ReadonlyArray<Pick<JobApplication, "company" | "title">>,
  today: string
): Work {
  const picked = new Set(index.picked.map(pickedRole))
  const toRead: Array<Omit<Suggested, "links">> = []
  let twins = 0
  const had: Array<string> = []
  const oldestFirst = [...index.suggestions].sort(
    (a, b) => a.on.localeCompare(b.on) || a.id.localeCompare(b.id)
  )
  for (const job of oldestFirst) {
    // Home lists it a day longer when its index is from yesterday.
    if (addDays(job.on, MAX_POSTING_AGE_DAYS) < today) continue
    const isJob = (other: Parameters<typeof isSameRole>[0]): boolean =>
      isSameRole(other, job)
    if (picked.has(roleKey(job)) || applied.some(isJob)) had.push(job.id)
    else if (toRead.some(isJob)) twins += 1
    else toRead.push(job)
  }
  const read = shareOf(toRead, today)
  return { read, had, later: toRead.length - read.length + twins }
}
