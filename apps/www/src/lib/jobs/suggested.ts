/**
 * The jobs boards suggested to me by email (#4721): what became of each, from
 * the event home recorded and the newest digest that answers it. A view of
 * the record; nothing here is kept.
 *
 * Each is shown for 30 days from its email, as long as the morning run tries
 * it, and a good one no place came free for 30 more; then it drops off by
 * itself. None asks anything of me.
 */
import { assertNever } from "@some-ui/core-utils"
import type { Board } from "@some-ui/job-desk"
import { mayBeAt, MAX_SCOUT_TITLE, NOT_STATED } from "@some-ui/job-desk"

import { standingOutcomes } from "./course"
import type { JobsState } from "./model"
import { DIGESTS_KEPT } from "./model"
import { standingOf } from "./standing"
import type { Answer, SuggestedEvent } from "./suggested-answers"
import { answersIn, endOf, lastDayOf, lastLateDayOf } from "./suggested-answers"

/** Where each one whose row opens stands, in the order they are listed: what I may want to act on first. */
const LISTED_AT = [
  "picked",
  "waits",
  "late",
  "unread",
  "pasted",
  "new",
  "poor",
  "closed",
  "had",
] as const

/**
 * Where one stands: what the run said, `new` before it has, `late` for a good
 * one no place came free for in its month, and `pasted` once I gave the run the
 * posting of one it couldn't read. `had` is one I had or have dealt with since,
 * or that came to nothing at a company I have heard back from. It may be one
 * that turned me down (C1896), so it is named only behind its own row, where
 * nothing says what the answer was. `unknown`, whose answer this phone may not
 * hold, is counted alone.
 */
export type ListedAt = (typeof LISTED_AT)[number]
export type SuggestedAt = ListedAt | "unknown"

export const SUGGESTED_AT: ReadonlyArray<SuggestedAt> = [
  ...LISTED_AT,
  "unknown",
]

export const isListedAt = (said: unknown): said is ListedAt =>
  LISTED_AT.some((at) => at === said)

export type SuggestedJob = {
  readonly job: SuggestedEvent
  readonly at: SuggestedAt
  /** The run's answer, and the day of the digest that gave it. */
  readonly answer: Answer | null
  /** A search for it on its board, or null for a board with none known. */
  readonly search: string | null
  /** Whether I may paste its posting to have it looked at again. */
  readonly canPaste: boolean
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

/** Every suggestion on record, however old, newest first. */
export function everySuggested(
  state: JobsState,
  today: string,
  drafted: ReadonlyArray<string> = []
): ReadonlyArray<SuggestedJob> {
  const answers = answersIn(state.digests)
  const pasted = new Set(
    state.log.flatMap((e) =>
      e.type === "scout" && e.scout.suggestionId !== undefined
        ? [e.scout.suggestionId]
        : []
    )
  )
  const heard = standingOutcomes(state.log).map((e) => e.fingerprint)
  // Older digests are kept only for what I did with them, with days missing.
  const held = state.digests
    .map(({ day }) => day)
    .sort()
    .slice(-DIGESTS_KEPT)
  const standsAt = (
    job: SuggestedEvent,
    answer: SuggestedJob["answer"]
  ): SuggestedAt => {
    // A phone holds the newest digests alone, so one it has no answer to is
    // unanswered only when they go back to the day of its email.
    if (answer === null)
      return held.some((day) => day <= job.on) ? "new" : "unknown"
    const end = endOf(answer)
    const { day, pickId } = answer
    if (end === "picked" && pickId !== null) {
      const pick = state.digests
        .find((d) => d.day === day)
        ?.picks.find((p) => p.id === pickId)
      return pick !== undefined &&
        !heard.includes(pick.fingerprint) &&
        standingOf(state, day, pickId, today).kind === "open"
        ? "picked"
        : "had"
    }
    const isLate = end === "waits" && lastDayOf(job) < today
    if ((isLate || end === "unread") && pasted.has(job.id)) return "pasted"
    if (isLate) return "late"
    // Nothing came of it, and it may be the job they answered (C1896). Whether
    // a good one is that job is the morning run's to say, never the phone's.
    const isOver = end === "poor" || end === "unread" || end === "closed"
    return isOver && heard.some((print) => mayBeAt(print, job.company))
      ? "had"
      : end
  }
  return state.log
    .filter((e): e is SuggestedEvent => e.type === "suggested")
    .sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id))
    .map((job) => {
      const answer = answers.get(job.id) ?? null
      const at = standsAt(job, answer)
      const isUnread = answer !== null && endOf(answer) === "unread"
      const isBegun = drafted.includes(job.id)
      const canPaste =
        at === "late" ||
        (isUnread && (at === "unread" || at === "had")) ||
        (isBegun && at !== "pasted" && at !== "unknown")
      return { job, at, answer, search: boardSearch(job), canPaste }
    })
}

/**
 * Those of the last 30 days. A good one that waited past them stays 30 more, as
 * `late`, unless I paste its posting, and one whose posting I began to paste
 * (`drafted`) stays until I add it or clear the form.
 */
export const suggestedJobs = (
  state: JobsState,
  today: string,
  drafted: ReadonlyArray<string> = []
): ReadonlyArray<SuggestedJob> =>
  everySuggested(state, today, drafted).filter(
    ({ job, at, canPaste }) =>
      (at === "late" ? lastLateDayOf(job) : lastDayOf(job)) >= today ||
      (canPaste && drafted.includes(job.id))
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
