/**
 * The steps of a flow card that marks one of them: the chapter a turn opens
 * ("now"), or the stop a turn is at on a journey ("this stop"). A card's
 * steps appear one at a time, so a step far down it would be marked seconds
 * after its line began.
 *
 * Promise CHC1: the marked step appears first or second in time, for every
 * chapter of a script of two or more, and every stop of a journey a flow
 * card can hold. Held by `marked-steps.test.ts`, which goes through both.
 */

import { BADGE_TIMING } from "./badges"

/** The most steps a flow card holds (`FlowParamsSchema`, `@some-ui/burn-ins`). */
const CARD_STEPS_MOST = 5

export type MarkedStep = {
  readonly label: string
  readonly note?: string
  readonly atMs?: number
}

/**
 * The card that opens chapter `i`: the chapter before it, itself, and what
 * follows, up to five. The last chapter's card holds two.
 */
export function chapterSteps(
  chapters: ReadonlyArray<{ readonly title: string; readonly sub: string }>,
  i: number
): ReadonlyArray<MarkedStep> {
  const from = Math.max(0, i - 1)
  return chapters.slice(from, from + CARD_STEPS_MOST).map((c, k) => ({
    label: `${String(from + k + 1)}. ${c.title}`,
    note: from + k === i ? "now" : c.sub,
  }))
}

/**
 * A journey's card, every stop on it. The stops already passed appear
 * together, so the one the turn is at comes next.
 */
export const journeySteps = (
  nodes: ReadonlyArray<string>,
  stage: number | undefined
): ReadonlyArray<MarkedStep> =>
  nodes.map((label, k) => ({
    label,
    ...(k === stage ? { note: "this stop" } : {}),
    ...(stage !== undefined && k < stage ? { atMs: BADGE_TIMING.leadMs } : {}),
  }))
