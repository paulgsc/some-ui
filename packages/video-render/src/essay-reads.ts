/**
 * The pure readings of a Rust Rounds essay (`essay.ts`): what answers each
 * speak-to point and the mark it stands at, which take the beside table
 * cites, a point's gap and whether a deep dive goes past the ticket, the
 * option a fork's decision picked, and how many tickets were answered.
 * Beside them, the problem checks parsing runs (`parseEssay`): a fork's,
 * and the chart weeks' and next week's, which the interview essay's
 * checker also runs. Each reads only the essay's types.
 */

import { assertNever } from "@some-ui/core-utils"

import type {
  Essay,
  EssayDive,
  EssayFork,
  EssayPointAnswer,
  EssayPointMark,
  EssayTicket,
  ForkPlacement,
  Worked,
  WorkModel,
} from "./essay"

/** Whether `ticket` was answered only point by point: no take or silence of the whole ticket is said. */
export const byPointsOnly = (ticket: EssayTicket): boolean =>
  ticket.answer.kind === "silence" &&
  ticket.answer.guess === undefined &&
  ticket.answer.unheard !== true

/** Whether any of `ticket`'s points was answered by a take of its own. */
export const hasPointAnswers = (ticket: EssayTicket): boolean =>
  ticket.points.some((point) => point.answer !== undefined)

/**
 * What answers point `point` (from 0) of `ticket`: its own answer, where a
 * take of its own answered it (`own`), or else the ticket's (`whole`), and
 * the mark it stands at beside the best fit, if one was given.
 */
export function pointAnsweredBy(
  ticket: EssayTicket,
  point: number
):
  | { readonly by: "own"; readonly answer: EssayPointAnswer }
  | { readonly by: "whole"; readonly answer: EssayTicket["answer"] } {
  const own = ticket.points[point]?.answer
  return own === undefined
    ? { by: "whole", answer: ticket.answer }
    : { by: "own", answer: own }
}

/**
 * Which take the beside table cites under point `point` (from 0) of
 * `ticket` (RR24): `own` for a point answered by a take of its own, `whole`
 * for one the ticket's take answers; null when the ticket has no point
 * answered on its own, so its table reads as before, and for a point left
 * to the ticket's silence.
 */
export function citeOf(
  ticket: EssayTicket,
  point: number
): "own" | "whole" | null {
  if (!hasPointAnswers(ticket)) return null
  const answered = pointAnsweredBy(ticket, point)
  return answered.by === "own"
    ? "own"
    : answered.answer.kind === "take"
      ? "whole"
      : null
}

/** The mark point `point` (from 0) of `ticket` stands at, from what answers it; none for a silence. */
export function markOf(
  ticket: EssayTicket,
  point: number
): EssayPointMark | undefined {
  const answered = pointAnsweredBy(ticket, point)
  if (answered.answer.kind === "silence") return undefined
  return answered.by === "own"
    ? answered.answer.mark
    : (answered.answer.marks[point] ?? undefined)
}

/**
 * The points of `ticket` (from 0) an answer spoke to: a take of its own,
 * or a mark from the whole ticket's take. A point the take didn't speak to
 * (version 8's `null` mark), a silence and a take home couldn't make out
 * are none of them.
 */
export const spokenPoints = (ticket: EssayTicket): ReadonlyArray<number> =>
  ticket.points.flatMap((_, point) =>
    markOf(ticket, point) === undefined ? [] : [point]
  )

/**
 * How big a point's gap is: missing, partly, covered, from what answers it
 * (`pointAnsweredBy`); every point of a silence is missing.
 */
export const gapOf = (ticket: EssayTicket, point: number): number => {
  const mark = markOf(ticket, point)?.mark
  return mark === undefined || mark === "missing"
    ? 2
    : mark === "partly"
      ? 1
      : 0
}

/** A model as the owner named it on return (RR35), in the phone's own words. */
const MODEL_NAMES = {
  claude: "Claude",
  chatgpt: "ChatGPT",
  gemini: "Gemini",
  other: "another model",
} as const satisfies Record<WorkModel, string>

/**
 * How a ticket was worked (RR35, C2553), as the comparison shows it beside
 * the SOLO level: code's words, never a routine's, and never a mark against
 * understanding.
 */
export function workedLine(worked: Worked): string {
  switch (worked.kind) {
    case "with": {
      const names = worked.models.map((model) => MODEL_NAMES[model])
      const last = names.at(-1) ?? ""
      const listed =
        names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${last}` : last
      return `Worked it through with ${listed}`
    }
    case "alone": {
      return "Copied it for a chat, and worked it alone"
    }
    case "unsaid": {
      return "Copied it for a chat; didn't say how it went"
    }
    default: {
      return assertNever(worked)
    }
  }
}

/** Whether dive `dive` of `ticket` goes past it: into a point the answer covered. */
export const isPast = (ticket: EssayTicket, dive: EssayDive): boolean =>
  gapOf(ticket, dive.point) === 0

/** How many of the essay's tickets the owner answered: whole, or any point by a take of its own. */
export const answeredOf = (essay: Essay): number =>
  essay.tickets.filter(
    (ticket) =>
      ticket.answer.kind === "take" ||
      ticket.points.some((point) => point.answer?.kind === "take")
  ).length

type Trade = {
  readonly id: string
  readonly meets: ReadonlyArray<string>
  readonly breaks: ReadonlyArray<string>
  readonly because?: string
  readonly refused?: unknown
}

/** Every decision's trade at `fork`: each listed option's, and the hidden best's, as `hidden`. */
const tradesOf = (fork: EssayFork): Array<Trade> => [
  ...fork.options,
  ...(fork.best.kind === "hidden" ? [{ ...fork.best, id: "hidden" }] : []),
]

/**
 * Whether `hidden` is better than `option` on what the week stated: it
 * builds where `option` doesn't, meets an id `option` doesn't meet, or
 * avoids an id `option` breaks.
 */
const betterOnStated = (hidden: Trade, option: Trade): boolean =>
  hidden.refused === undefined &&
  (option.refused !== undefined ||
    hidden.meets.some((id) => !option.meets.includes(id)) ||
    option.breaks.some((id) => !hidden.breaks.includes(id)))

/**
 * The listed option the owner's decision at `fork` picked: by id, or the
 * recommended one for a fork left alone; none for their own, or before the
 * decision is on record.
 */
export function pickedOf(
  fork: EssayFork
): EssayFork["options"][number] | undefined {
  const decision = fork.judged?.decision
  return decision?.kind === "option"
    ? fork.options.find((option) => option.id === decision.option)
    : decision?.kind === "recommended-by-default"
      ? fork.options.find((option) => option.recommended)
      : undefined
}

/** Why fork `at` contradicts itself or what the week stated (`stated`, the ids it gave). */
export function forkProblems(
  fork: EssayFork,
  stated: ReadonlySet<string>,
  at: string
): Array<string> {
  const problems: Array<string> = []
  const recommended = fork.options.filter((option) => option.recommended)
  if (recommended.length !== 1)
    problems.push(
      `${at}: ${recommended.length} options are recommended; exactly one is`
    )
  const ids = fork.options.map((option) => option.id)
  if (new Set(ids).size !== ids.length)
    problems.push(`${at}: two options share an id`)
  for (const trade of tradesOf(fork)) {
    const named = trade.id === "hidden" ? "the hidden best" : trade.id
    for (const id of [...trade.meets, ...trade.breaks])
      if (!stated.has(id))
        problems.push(
          `${at}: ${named} names ${id}, which the week doesn't state`
        )
    if (trade.meets.some((id) => trade.breaks.includes(id)))
      problems.push(`${at}: ${named} both meets and breaks a constraint`)
    if (trade.refused === undefined && trade.because === undefined)
      problems.push(`${at}: ${named} says nothing of why, in a few words`)
    if (
      trade.refused !== undefined &&
      trade.meets.length + trade.breaks.length > 0
    )
      problems.push(
        `${at}: ${named} doesn't build, so it meets and breaks nothing`
      )
  }
  const best = fork.best
  if (best.kind === "option" && !ids.includes(best.option))
    problems.push(`${at}: the best is ${best.option}, which isn't listed`)
  if (best.kind === "hidden")
    for (const option of fork.options)
      if (!betterOnStated({ ...best, id: "hidden" }, option))
        problems.push(
          `${at}: the hidden best is no better than ${option.id} on any stated constraint, so its advantage over ${option.id} isn't stated`
        )
  const judged = fork.judged
  if (judged === undefined) return problems
  const { decision, verdict, placement } = judged
  const picked = pickedOf(fork)
  if (decision.kind === "option" && picked === undefined)
    problems.push(
      `${at}: the decision is ${decision.option}, which isn't listed`
    )
  const fits: Readonly<Record<ForkPlacement, boolean>> = {
    trusted: decision.kind === "recommended-by-default",
    reasoned: decision.kind === "option" && picked?.recommended === true,
    departed: decision.kind === "option" && picked?.recommended === false,
    own: decision.kind === "own",
    astute: decision.kind === "own",
  }
  if (!fits[placement])
    problems.push(
      `${at}: a ${decision.kind} decision isn't placed ${placement}`
    )
  if (
    decision.kind === "own" &&
    best.kind === "option" &&
    verdict.kind === "best"
  )
    problems.push(
      `${at}: the verdict says best, and the best is the listed ${best.option}, not their own`
    )
  if (picked !== undefined) {
    const isBest = best.kind === "option" && best.option === picked.id
    if (isBest !== (verdict.kind === "best"))
      problems.push(
        `${at}: the verdict says ${verdict.kind}, and the decision ${isBest ? "is" : "isn't"} the best`
      )
  }
  return problems
}

/**
 * Why an essay's chart weeks and next week don't fit the week it answers:
 * the chart ends on it, oldest first, each once, and next week comes after.
 * Both essays' checkers say these the same way (`interview-essay.ts`).
 */
export function chartWeeksProblems(
  week: string,
  weeks: ReadonlyArray<string>
): Array<string> {
  const problems: Array<string> = []
  if (weeks.at(-1) !== week)
    problems.push(`weeks: the chart doesn't end on ${week}`)
  if (weeks.some((each, i) => i > 0 && each <= (weeks[i - 1] ?? "")))
    problems.push("weeks: they aren't oldest first, each once")
  return problems
}

export const nextWeekProblems = (week: string, next: string): Array<string> =>
  next <= week ? [`next: ${next} doesn't come after ${week}`] : []
