/**
 * Two sends of one week of Rust Rounds, joined (WJ1, #4049): the one before
 * it, home's draft or this phone's own last send, and this phone's newer one.
 * The takes join by `@some-ui/voice-capture`'s `joinTakes`; what is a week's
 * own is here. Pure.
 *
 * - **Every hand-off and every opening take either side names is kept**
 *   (C783), each once: a hand-off by its ticket and moment, an opening take
 *   by its id. A hand-off both name keeps the return either has, the later
 *   where both do.
 * - **A fork's decision carries no time**, so which is newer is read from
 *   what this phone knows (C2810). A pick stands over a fork left alone.
 *   Between two picks, this phone's stands when it was made after the other
 *   was known to stand (`Picked`), or when the take beside it, whose words
 *   say why, is the newer one; else the one before it stays. The pick that
 *   doesn't stand stays in its own phone's list (`./store`'s `weekPicks`).
 * - **A ticket is passed over only when neither side answers it.**
 */
import type { Decision, PickMade } from "@rust-rounds/lib/decisions"
import { joinTakes, recordedAfter } from "@some-ui/voice-capture"

import type { WeekHandOff } from "./hand-off-record"
import { pointItem } from "./points"
import type { OpeningSent, WeekAnswer, WeekSent, WeekVerdict } from "./spec"
import { ticketLine } from "./take-of"

/** What this phone knows of when a fork's decisions were made. */
export type Picked = {
  /**
   * When this phone's owner picked `verdict`'s decision at its fork, ISO, by
   * the send made at `by`; null when their latest pick there by then isn't it.
   * A pick made since is in no send yet, so it says nothing of this one:
   * counted, it would win every join, and two phones would trade a decision.
   */
  readonly pickedAt: (verdict: WeekVerdict, by: string) => string | null
  /** The first moment this phone knows `verdict` already stood, ISO; null when it knows none. */
  readonly stoodBy: (verdict: WeekVerdict) => string | null
}

/** The ref a fork's decision is sent under: `2026-w47:TB-101:1:verdict`. */
export const verdictRef = (
  week: string,
  ticket: string,
  fork: number
): string => `${ticketLine(week, pointItem(ticket, fork))}:verdict`

const sameDecision = (a: Decision, b: Decision): boolean =>
  a.kind === b.kind &&
  (a.kind !== "option" || b.kind !== "option" || a.option === b.option)

/**
 * `Picked` from the week's picks on this phone and the sends it keeps, each
 * in the order kept: a decision stood by the first of the latest sends in a
 * row that carry it.
 */
export function pickedOn(
  week: string,
  picks: ReadonlyArray<PickMade>,
  sends: ReadonlyArray<WeekSent>
): Picked {
  return {
    pickedAt({ ref, decision }, by): string | null {
      const latest = picks
        .filter(
          ({ ticket, fork, at }) =>
            verdictRef(week, ticket, fork) === ref &&
            Date.parse(at) <= Date.parse(by)
        )
        .at(-1)
      return latest !== undefined && sameDecision(latest.pick, decision)
        ? latest.at
        : null
    },
    stoodBy({ ref, decision }): string | null {
      let since: string | null = null
      for (const sent of [...sends].reverse()) {
        const had = sent.verdicts?.find((each) => each.ref === ref)
        if (had === undefined || !sameDecision(had.decision, decision)) break
        since = sent.at
      }
      return since
    },
  }
}

const answerKey = ({
  ticket,
  point,
}: Pick<WeekAnswer, "ticket" | "point">): string =>
  point === undefined ? ticket : pointItem(ticket, point)

/** The hand-offs of both, by ticket and moment. */
function joinHandOffs(
  before: ReadonlyArray<WeekHandOff>,
  mine: ReadonlyArray<WeekHandOff>
): ReadonlyArray<WeekHandOff> {
  const keyOf = ({ ticket, at }: WeekHandOff): string =>
    `${ticket}@${Date.parse(at)}`
  const joined = new Map(before.map((each) => [keyOf(each), each]))
  for (const each of mine) {
    const other = joined.get(keyOf(each))
    const back = other?.cameBack
    if (
      other === undefined ||
      (each.cameBack !== undefined &&
        (back === undefined ||
          Date.parse(each.cameBack.at) > Date.parse(back.at)))
    ) {
      joined.set(keyOf(each), each)
    }
  }
  return [...joined.values()]
}

/** The opening's takes of both, by id, each question's in the order said. */
function joinOpening(
  before: ReadonlyArray<OpeningSent>,
  mine: ReadonlyArray<OpeningSent>
): ReadonlyArray<OpeningSent> {
  const joined = new Map([...mine, ...before].map((each) => [each.take, each]))
  return [...joined.values()].sort(
    (a, b) =>
      a.n - b.n ||
      Date.parse(a.recordedAt) - Date.parse(b.recordedAt) ||
      a.take.localeCompare(b.take)
  )
}

/**
 * `mine` with what `before` holds that it doesn't, at `mine`'s moment;
 * `tickets` are the week's, in its order. The same two sends join to the same
 * one on either phone, but for a fork's decision, where the phone that knows
 * it picked later says so once and the other then keeps it.
 */
export function joinWeeks(
  before: WeekSent,
  mine: WeekSent,
  tickets: ReadonlyArray<string>,
  picked: Picked
): WeekSent {
  const order = (ticket: string): number => {
    const at = tickets.indexOf(ticket)
    return at === -1 ? tickets.length : at
  }
  const answers = [...joinTakes(before.answers, mine.answers, answerKey)].sort(
    (a, b) =>
      order(a.ticket) - order(b.ticket) || (a.point ?? 0) - (b.point ?? 0)
  )
  const answered = new Set(answers.map(({ ticket }) => ticket))

  /** The take `sent` names at the fork `ref` decides. */
  const takeAt = (sent: WeekSent, ref: string): WeekAnswer | undefined =>
    sent.answers.find(
      ({ ticket, point }) =>
        point !== undefined && verdictRef(mine.week, ticket, point) === ref
    )
  const stands = (theirs: WeekVerdict, ours: WeekVerdict): WeekVerdict => {
    if (sameDecision(theirs.decision, ours.decision)) return theirs
    if (ours.decision.kind === "recommended-by-default") return theirs
    if (theirs.decision.kind === "recommended-by-default") return ours
    const pickedAt = picked.pickedAt(ours, mine.at)
    const stoodBy = picked.stoodBy(theirs) ?? before.at
    if (pickedAt !== null && Date.parse(pickedAt) > Date.parse(stoodBy)) {
      return ours
    }
    const said = takeAt(mine, ours.ref)
    const theirTake = takeAt(before, ours.ref)
    return said !== undefined &&
      (theirTake === undefined || recordedAfter(said, theirTake))
      ? ours
      : theirs
  }
  const decided = new Map(
    (before.verdicts ?? []).map((each) => [each.ref, each])
  )
  for (const ours of mine.verdicts ?? []) {
    const theirs = decided.get(ours.ref)
    decided.set(ours.ref, theirs === undefined ? ours : stands(theirs, ours))
  }
  // By ticket, then by fork: a ref ends in its fork's number.
  const place = ({ ref }: WeekVerdict): number => {
    const [, ticket = "", fork = "0"] = ref.split(":")
    return order(ticket) * 100 + Number(fork)
  }
  const verdicts = [...decided.values()].sort((a, b) => place(a) - place(b))
  const opening = joinOpening(before.opening ?? [], mine.opening ?? [])
  // By ticket, then as handed off, which is how home's record has them.
  const handOffs = [
    ...joinHandOffs(before.handOffs ?? [], mine.handOffs ?? []),
  ].sort(
    (a, b) =>
      order(a.ticket) - order(b.ticket) || Date.parse(a.at) - Date.parse(b.at)
  )
  return {
    week: mine.week,
    at: mine.at,
    answers,
    passed: [...new Set([...tickets, ...before.passed, ...mine.passed])].filter(
      (ticket) => !answered.has(ticket)
    ),
    ...(verdicts.length === 0 ? {} : { verdicts }),
    ...(opening.length === 0 ? {} : { opening }),
    ...(handOffs.length === 0 ? {} : { handOffs }),
  }
}
