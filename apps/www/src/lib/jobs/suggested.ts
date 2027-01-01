/**
 * The jobs boards suggested to me by email (#4721): what became of each, from
 * the event home recorded and the newest digest that answers it. A view of
 * the record; nothing here is kept.
 *
 * Each is shown for 30 days from its email, as long as the morning run tries
 * it, and a good one no place came free for 30 more; then it drops off by
 * itself. None asks anything of me.
 */
import { addDays, assertNever } from "@some-ui/core-utils"
import type { Board, Digest } from "@some-ui/job-desk"
import {
  isUntitled,
  mayBeRole,
  MAX_POSTING_AGE_DAYS,
  MAX_SCOUT_TITLE,
  NOT_STATED,
} from "@some-ui/job-desk"

import { standingOutcomes } from "./course"
import type { JobEvent, JobsState } from "./model"
import { DIGESTS_KEPT } from "./model"
import { standingOf } from "./standing"

type Answer = Digest["scouts"][number]
type End = NonNullable<Answer["suggested"]>["end"]

/** Where each one shown by name stands, in the order they are listed: what I may want to act on first. */
const LISTED_AT = [
  "picked",
  "waits",
  "late",
  "unread",
  "pasted",
  "new",
  "poor",
  "closed",
] as const

/**
 * Where one stands: what the run said, `new` before it has, `late` for a good
 * one no place came free for in its month, and `pasted` once I gave the run the
 * posting of one it couldn't read. Two are counted and
 * never named, since either may be one that turned me down (C1896): `had`,
 * which I had or have dealt with since, and `unknown`, whose answer this phone
 * may not hold.
 */
export type ListedAt = (typeof LISTED_AT)[number]
export type SuggestedAt = ListedAt | "had" | "unknown"

export const SUGGESTED_AT: ReadonlyArray<SuggestedAt> = [
  ...LISTED_AT,
  "had",
  "unknown",
]

export const isListedAt = (said: unknown): said is ListedAt =>
  LISTED_AT.some((at) => at === said)

export type SuggestedEvent = JobEvent & { type: "suggested" }

export type SuggestedJob = {
  readonly job: SuggestedEvent
  readonly at: SuggestedAt
  /** The run's answer, and the day of the digest that gave it. */
  readonly answer: (Answer & { readonly day: string }) | null
  /** A search for it on its board, or null for a board with none known. */
  readonly search: string | null
}

/**
 * A search for the job on its board, by what the email named: the email's own
 * links are tracked, and never kept.
 */
export function boardSearch({
  board,
  company,
  title,
  location,
}: Pick<SuggestedEvent, "board" | "company" | "title" | "location">):
  | string
  | null {
  const [address, what, where] = searchOf(board) ?? []
  if (address === undefined || what === undefined || where === undefined)
    return null
  const url = new URL(address)
  url.searchParams.set(what, `${title} ${company}`)
  if (location !== NOT_STATED) url.searchParams.set(where, location)
  return url.href
}

/** A search of the web for it, for a board with no search known. */
export function webSearch({
  title,
  company,
}: Pick<SuggestedEvent, "title" | "company">): string {
  const url = new URL("https://www.google.com/search")
  url.searchParams.set("q", `${title} ${company} job`)
  return url.href
}

/** A board's search page, and its names for what and where. */
function searchOf(board: Board): readonly [string, string, string] | null {
  switch (board) {
    case "indeed": {
      return ["https://www.indeed.com/jobs", "q", "l"]
    }
    case "linkedin": {
      return ["https://www.linkedin.com/jobs/search/", "keywords", "location"]
    }
    case "greenhouse":
    case "lever":
    case "ashby":
    case "workday":
    case "other": {
      return null
    }
    default: {
      return assertNever(board)
    }
  }
}

/** The suggestion with this id, however old; null for none. */
const suggestedJob = (
  { log }: Pick<JobsState, "log">,
  id: string | undefined
): SuggestedEvent | null =>
  log.find((e): e is SuggestedEvent => e.type === "suggested" && e.id === id) ??
  null

/** What a scout's form starts with for one. */
export const scoutTitleOf = ({
  title,
  company,
}: Pick<SuggestedEvent, "title" | "company">): string =>
  `${title} · ${company}`.slice(0, MAX_SCOUT_TITLE).trim()

/**
 * The end an answer gives. An app from before these were shown kept the
 * answer without its `suggested`, which the rest of it still tells
 * (ROUTINE.md §8's table).
 */
function endOf({ suggested, verdict, pickId, rule }: Answer): End {
  if (suggested !== null) return suggested.end
  if (verdict === "not-found") return "unread"
  if (verdict === "agree") return pickId === null ? "waits" : "picked"
  if (rule === "already yours") return "had"
  return rule === "no longer open" ? "closed" : "poor"
}

/**
 * Each role my record holds an application or an answer to, by its
 * fingerprint. An answer that names no title may be to any job there, and
 * hides only what the run came back from with nothing for me; an
 * application that names none turned down nothing, and hides nothing.
 */
const heardOf = ({ log }: JobsState): ReadonlyArray<string> => [
  ...new Set(
    [
      ...standingOutcomes(log),
      ...log
        .filter((e) => e.type === "applied" || e.type === "going-on")
        .filter((e) => !isUntitled(e.fingerprint)),
    ].map(({ fingerprint }) => fingerprint)
  ),
]

/** The last day one is listed, and a good one tried. */
export const lastDayOf = ({ on }: Pick<SuggestedEvent, "on">): string =>
  addDays(on, MAX_POSTING_AGE_DAYS)

/** Every suggestion on record, however old, newest first. */
export function everySuggested(
  state: JobsState,
  today: string
): ReadonlyArray<SuggestedJob> {
  const byDay = [...state.digests].sort((a, b) => a.day.localeCompare(b.day))
  const answers = new Map<string, NonNullable<SuggestedJob["answer"]>>()
  for (const { day, scouts } of byDay)
    for (const said of scouts) {
      // One read and good still waits after a day it couldn't be read, as
      // home keeps it listed.
      const before = answers.get(said.scoutId)
      const waited = before !== undefined && endOf(before) === "waits"
      if (!(waited && endOf(said) === "unread"))
        answers.set(said.scoutId, { ...said, day })
    }
  const pasted = new Set(
    state.log.flatMap((e) =>
      e.type === "scout" && e.scout.suggestionId !== undefined
        ? [e.scout.suggestionId]
        : []
    )
  )
  const heard = heardOf(state)
  const titled = heard.filter((print) => !isUntitled(print))
  // Older digests are kept only for what I did with them, with days missing.
  const held = byDay.slice(-DIGESTS_KEPT)
  const standsAt = (
    job: SuggestedEvent,
    answer: SuggestedJob["answer"]
  ): SuggestedAt => {
    if (titled.some((print) => mayBeRole(print, job))) return "had"
    // A phone holds the newest digests alone, so one it has no answer to is
    // unanswered only when they go back to the day of its email.
    if (answer === null)
      return held.some(({ day }) => day <= job.on) ? "new" : "unknown"
    const end = endOf(answer)
    const { day, pickId } = answer
    if (end === "picked" && pickId !== null) {
      const pick = state.digests
        .find((d) => d.day === day)
        ?.picks.find((p) => p.id === pickId)
      return pick !== undefined &&
        !titled.some((print) => mayBeRole(print, pick.posting)) &&
        standingOf(state, day, pickId, today).kind === "open"
        ? "picked"
        : "had"
    }
    const isLate = end === "waits" && lastDayOf(job) < today
    if ((isLate || end === "unread") && pasted.has(job.id)) return "pasted"
    if (isLate) return "late"
    const isOver = end === "poor" || end === "unread" || end === "closed"
    return isOver && heard.some((print) => mayBeRole(print, job)) ? "had" : end
  }
  return state.log
    .filter((e): e is SuggestedEvent => e.type === "suggested")
    .sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id))
    .map((job) => {
      const answer = answers.get(job.id) ?? null
      const at = standsAt(job, answer)
      return { job, at, answer, search: boardSearch(job) }
    })
}

/**
 * Those of the last 30 days. A good one that waited past them stays up to 30
 * more, as `late`, while this phone holds its answer and I haven't pasted its
 * posting.
 */
export const suggestedJobs = (
  state: JobsState,
  today: string
): ReadonlyArray<SuggestedJob> =>
  everySuggested(state, today).filter(
    ({ job, at }) =>
      addDays(lastDayOf(job), at === "late" ? MAX_POSTING_AGE_DAYS : 0) >= today
  )

/** What a pick's page says of the suggestion it was made from. */
export type SuggestedPick = {
  readonly board: Board
  /** Its posting was read on another site. */
  readonly isCopy: boolean
  /** Its page doesn't say where it may be worked from. */
  readonly isPlaceUnsure: boolean
}

/** That of the pick, or null for one no board suggested. */
export function suggestedPick(
  state: JobsState,
  day: string,
  pickId: string
): SuggestedPick | null {
  const answer = state.digests
    .find((d) => d.day === day)
    ?.scouts.find((s) => s.pickId === pickId)
  if (answer?.suggested == null) return null
  const job = suggestedJob(state, answer.scoutId)
  const { isCopy = false, isPlaceUnsure = false } = answer.suggested.read ?? {}
  return job === null ? null : { board: job.board, isCopy, isPlaceUnsure }
}
