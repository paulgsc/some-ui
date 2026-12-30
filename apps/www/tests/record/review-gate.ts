/**
 * No essay is voiced unreviewed (C2986): `record:explainer` and
 * `record:conversation-script` read the script's review here before they voice
 * or lay anything. `review:essay` (`./review-essay`) makes it, and
 * `@some-ui/video-render`'s `reviewProblems` says what stops it.
 */
import type { EssayReview, ScriptSpeech } from "@some-ui/video-render"
import { EssayReviewSchema, reviewProblems } from "@some-ui/video-render"

import { fail, here } from "./command"
import { readAs } from "./conversation-script-schema"
import type { Turn } from "./conversation-script-schema"

/** What a turn speaks, as a review keeps it. */
export const spokenOf = (turn: Turn): ScriptSpeech =>
  turn.who === "mo"
    ? { take: turn.take, fromMs: turn.fromMs, toMs: turn.toMs }
    : { said: turn.said }

/** The review at `file`, or a refusal saying why `turns` can't be voiced on it. */
export async function reviewed(
  file: string | undefined,
  turns: ReadonlyArray<Turn>
): Promise<EssayReview> {
  if (file === undefined)
    fail([
      "no --review: an essay is reviewed before it is voiced (`pnpm --filter www review:essay`)",
    ])
  const review = await readAs(EssayReviewSchema, here(file))
  const problems = reviewProblems(review, turns.map(spokenOf))
  if (problems.length > 0)
    fail([`${file} doesn't clear this script:`, ...problems])
  if (review.panel === null)
    console.log(
      "reviewed for the owner alone: no stranger has read its opening, so it isn't one to publish"
    )
  return review
}
