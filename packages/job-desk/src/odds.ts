import { z } from "zod"

import { LOCATIONS, MAX_POSTING_AGE_DAYS, ODDS } from "./policy"
import { parseWith, text, type Parsed } from "./shared"

/**
 * The odds of a reply (ROUTINE.md §5), worked out from `ODDS` and the facts
 * the run read in a posting. The facts are the run's to read; the sum is not.
 */

const place = (value: string): string => value.trim().toLowerCase()

const FactsSchema = z.strictObject({
  /** The run's own name for the posting, to match the answer to it. */
  id: text,
  /** The least years the posting requires, or null when it names none. */
  requiredYears: z.number().nonnegative().nullable(),
  /** The Pacific day it was posted, or null for an undated scout. */
  postedOn: z.iso.date().nullable(),
  /**
   * The day a board suggested it by email, and only for such a job: its age
   * counts from here, since the board says it is open whenever it went up.
   */
  suggestedOn: z.iso.date().optional(),
  /** The `LOCATIONS` entry it matched, or null for a scout with no place. */
  location: text
    .refine((value) => LOCATIONS.some((l) => place(l) === place(value)), {
      error: `must be null or one of ${LOCATIONS.join("; ")}`,
    })
    .nullable(),
  /** A computer-science degree is required, with no "or equivalent". */
  csDegreeRequired: z.boolean(),
})

export type OddsFacts = z.infer<typeof FactsSchema>

export type Odds =
  | { id: string; odds: number; oddsWhy: string }
  /** The rubric has no answer: the posting is one §4 sets aside. */
  | { id: string; odds: null; why: string }

const DAY_MS = 24 * 60 * 60 * 1000

function ageWords(days: number, postedOn: string): string {
  if (days < 0) return `dated ${postedOn}, after today`
  if (days === 0) return "posted today"
  return days === 1 ? "1 day old" : `${days} days old`
}

/** The odds of one posting on the run's `today`, and what they rest on. */
export function oddsOf(facts: OddsFacts, today: string): Odds {
  const { id, requiredYears, postedOn, suggestedOn, location } = facts
  const { csDegreeRequired } = facts
  const from = suggestedOn ?? postedOn
  const why: Array<string> = []
  let odds: number = ODDS.start

  if (from === null) {
    why.push("posted date not shown")
  } else {
    const days = Math.round((Date.parse(today) - Date.parse(from)) / DAY_MS)
    const band = ODDS.age.find(({ upToDays }) => days <= upToDays)
    if (band === undefined) {
      return {
        id,
        odds: null,
        why: `${suggestedOn === undefined ? "posted" : "suggested"} ${days} days ago, past ${MAX_POSTING_AGE_DAYS}: set it aside (§4)`,
      }
    }
    odds += band.adds
    why.push(
      suggestedOn === undefined
        ? ageWords(days, from)
        : `suggested ${suggestedOn}`
    )
  }
  if (location !== null) {
    odds += ODDS.place
    why.push(place(location) === "remote" ? "remote" : location)
  }
  if (requiredYears !== null && requiredYears > ODDS.years.free) {
    odds += (requiredYears - ODDS.years.free) * ODDS.years.each
    why.push(`asks ${requiredYears}+ years`)
  }
  if (csDegreeRequired) {
    odds += ODDS.csDegree
    why.push("requires a computer-science degree")
  }

  const held = Math.min(ODDS.max, Math.max(ODDS.min, odds))
  // Two places: the sums drift past them (0.45000000000000007).
  return { id, odds: Math.round(held * 100) / 100, oddsWhy: why.join(" · ") }
}

/** Every posting's odds in a file of facts, or what is wrong with the file. */
export function oddsOfFile(
  raw: string,
  today: string
): Parsed<ReadonlyArray<Odds>> {
  if (!z.iso.date().safeParse(today).success) {
    return { ok: false, problem: `${today} is no day` }
  }
  const parsed = parseWith(z.array(FactsSchema), "a list of facts", raw)
  return parsed.ok
    ? { ok: true, value: parsed.value.map((facts) => oddsOf(facts, today)) }
    : parsed
}
