/**
 * The morning run's answer to each job a board suggested (#4721), as the
 * digests on this phone give it: read by `./suggested`, which says where each
 * stands, and by `./model`, which keeps the digest that holds one still needed.
 */
import { addDays } from "@some-ui/core-utils"
import type { Digest } from "@some-ui/job-desk"
import { MAX_POSTING_AGE_DAYS } from "@some-ui/job-desk"

import type { JobEvent } from "./model"

export type SuggestedEvent = JobEvent & { type: "suggested" }

/** One's answer, and the day of the digest that gave it. */
export type Answer = Digest["scouts"][number] & { readonly day: string }
type End = NonNullable<Answer["suggested"]>["end"]

/**
 * The end an answer gives. An app from before these were shown kept the
 * answer without its `suggested`, which the rest of it still tells
 * (ROUTINE.md §8's table).
 */
export function endOf({
  suggested,
  verdict,
  pickId,
  rule,
}: Digest["scouts"][number]): End {
  if (suggested !== null) return suggested.end
  if (verdict === "not-found") return "unread"
  if (verdict === "agree") return pickId === null ? "waits" : "picked"
  if (rule === "already yours") return "had"
  return rule === "no longer open" ? "closed" : "poor"
}

/** The answer that stands for each, by its id. */
export function answersIn(
  digests: ReadonlyArray<Digest>
): ReadonlyMap<string, Answer> {
  const answers = new Map<string, Answer>()
  for (const { day, scouts } of [...digests].sort((a, b) =>
    a.day.localeCompare(b.day)
  ))
    for (const said of scouts) {
      // One read and good still waits after a day it couldn't be read, as
      // home keeps it listed.
      const before = answers.get(said.scoutId)
      const waited = before !== undefined && endOf(before) === "waits"
      if (!(waited && endOf(said) === "unread"))
        answers.set(said.scoutId, { ...said, day })
    }
  return answers
}

/** The last day one is listed, and a good one tried. */
export const lastDayOf = ({ on }: Pick<SuggestedEvent, "on">): string =>
  addDays(on, MAX_POSTING_AGE_DAYS)

/** The last day a good one that waited in vain is listed. */
export const lastLateDayOf = (job: Pick<SuggestedEvent, "on">): string =>
  addDays(lastDayOf(job), MAX_POSTING_AGE_DAYS)

/**
 * The days of the digests whose answer a job still needs: a good one that
 * waits, through its last day, and one whose posting I began to paste
 * (`drafted`, by id), until I add it or clear it.
 */
export function daysAnswering(
  log: ReadonlyArray<JobEvent>,
  digests: ReadonlyArray<Digest>,
  drafted: ReadonlyArray<string>,
  today: string
): ReadonlySet<string> {
  const answers = answersIn(digests)
  return new Set(
    log.flatMap((e) => {
      const answer = e.type === "suggested" ? answers.get(e.id) : undefined
      if (e.type !== "suggested" || answer === undefined) return []
      const isLive = endOf(answer) === "waits" && today <= lastLateDayOf(e)
      return isLive || drafted.includes(e.id) ? [answer.day] : []
    })
  )
}
