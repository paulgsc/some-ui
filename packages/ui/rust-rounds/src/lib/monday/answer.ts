/**
 * The routine's answer to an ask of the phone's (C2564, C2755), as the Jobs
 * mailbox's `brief` holds it (`apps/mailbox`, `rustAnswerRefusal`):
 * `rust-answer-<the stamp's digits>.json`, put last, which tells home to stop
 * starting the routine for the ask.
 */
import type { MailboxFile } from "@rust-rounds/lib/monday/bundle"

const ANSWER_SCHEMA = "some-ui.rust-answer/1"

/** What came of an ask, for each kind code answers. */
export type Answer =
  /** A focus: the week revised with its ticket. */
  | { readonly outcome: "folded" }
  /** A reflection on a reading: the reply, a paragraph each. */
  | { readonly outcome: "replied"; readonly reply: ReadonlyArray<string> }
  | { readonly outcome: "refused"; readonly note: string }

/** The name of the answer to the ask stamped `stamp`. */
export const answerName = (stamp: string): string =>
  `rust-answer-${stamp.replace(/^rust-/, "")}.json`

/** The answer to the ask stamped `stamp`, given at `now`. */
export const answerFile = (
  stamp: string,
  now: Date,
  answer: Answer
): MailboxFile => ({
  name: answerName(stamp),
  body: {
    schema: ANSWER_SCHEMA,
    prompt: stamp,
    at: now.toISOString(),
    ...answer,
  },
})
