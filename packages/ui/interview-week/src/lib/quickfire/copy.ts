/**
 * One Quickfire card as markdown, for whichever chat the owner pastes it into
 * (QF2, paulgsc/some-ui#4471): the question, its code, its choices, the pick
 * and what they said, and a request to say whether the pick was right. The
 * phone never says that, and this copy can't: it is made from the set alone,
 * which holds no answer (`./set`).
 *
 * The `card` case of the hand-off family (`HandOff`, `@some-ui/core-utils`).
 */
import type { QuickfireCard } from "@interview-week/lib/quickfire/set"
import { SUBJECT_NAMES } from "@interview-week/lib/quickfire/set"
import { fenced, handOffTitle } from "@some-ui/core-utils"

export type ChatCopyInput = {
  readonly card: QuickfireCard
  /** The letter picked, or null while none is. */
  readonly picked: string | null
  /** The reason said, as heard; null when none was said, or it isn't heard yet. */
  readonly said: string | null
}

/** What the owner did, and what the chat is asked for it. */
function answered({ card, picked, said }: ChatCopyInput): Array<string> {
  const pick = card.choices.find(({ id }) => id === picked)
  if (pick === undefined) {
    return [
      "I haven't picked yet. Ask me to pick and say why before you tell me which is right.",
    ]
  }
  return [
    `I picked ${pick.id}: ${pick.text}`,
    "",
    ...(said === null
      ? []
      : ["My reason, as I said it aloud:", "", fenced(said, "text"), ""]),
    `Tell me whether ${pick.id} is right, and why each other choice is right or wrong.${
      said === null ? "" : " Then tell me what my reason got right and missed."
    }`,
    "I haven't been told the answer, so say so if you aren't sure of it.",
  ]
}

/** The whole copy, ready for the clipboard. */
export function copyForChat(input: ChatCopyInput): string {
  const { card } = input
  const lines = [
    `# ${handOffTitle({
      purpose: "card",
      about:
        card.kind === "decision"
          ? "a decision I made"
          : SUBJECT_NAMES[card.subject],
    })}`,
    "",
    card.question,
    "",
    ...(card.code === undefined
      ? []
      : [fenced(card.code.text, card.code.language), ""]),
    ...card.choices.map(({ id, text }) => `- ${id}: ${text}`),
    "",
    ...answered(input),
  ]
  return `${lines.join("\n")}\n`
}
