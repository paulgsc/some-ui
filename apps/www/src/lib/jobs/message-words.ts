import { formatDay } from "@some-ui/core-utils"
import type { Board } from "@some-ui/job-desk"

import { boardLabels } from "./words"

/** What a message on a job board asks, pasted here, and the draft written from it (#4715). */
export const MESSAGE_WORDS = {
  heading: "Did they ask for something?",
  field: "What they wrote",
  paste: "Paste what they wrote",
  /** Under the field: what becomes of it, who sends the answer, and where both are kept (C3171). */
  what: (board: Board): string =>
    `The next morning run drafts an answer, and you send it on ${boardLabels[board]}. Your paste is kept at home, and your Drive gets a copy of the draft.`,
  /** Under the way to the board while there is a field to paste in. */
  toPaste: (board: Board): string =>
    `It opens your messages on ${boardLabels[board]}. Paste what they wrote below, or say what you did.`,
  openedToPaste: (on: string): string =>
    `You opened it ${formatDay(on)}. Paste what they wrote below, or say what you did.`,
  /** The same once I pasted it, and once its draft is here. */
  toWait: (board: Board): string =>
    `It opens your messages on ${boardLabels[board]}. Wait for the draft, or answer them there yourself.`,
  toSend: (board: Board): string =>
    `It opens your messages on ${boardLabels[board]}. Paste the draft there and send it, then say so below.`,
  ask: "Draft an answer",
  nothing: "It asked for nothing",
  /** In place of the two while home is too old to keep it. */
  notYet:
    "Home needs updating before it can take this. What you typed stays on this phone till then.",
  asked: "Your draft is on its way",
  askedOn: (on: string): string =>
    `You pasted what they wrote ${formatDay(on)}. The next morning run drafts an answer, and it comes here.`,
  notHome: "Your draft starts once this is home",
  notHomeOn: (on: string): string =>
    `You pasted what they wrote ${formatDay(on)}. It’s still on this phone, and goes home when this phone can reach it. The morning run after that drafts an answer.`,
  late: (on: string, board: Board): string =>
    `You pasted what they wrote ${formatDay(on)}, and this phone has no draft of it. Paste it again, or answer them on ${boardLabels[board]} yourself.`,
  pasted: "What you pasted",
  again: "Paste it again",
  other: "Paste another message",
  shut: "Never mind",
  drafted: "Your draft",
  draftedOn: (on: string, board: Board): string =>
    `Written ${formatDay(on)}. Read it over, then send it on ${boardLabels[board]}.`,
  noDraft: (on: string): string =>
    `The run of ${formatDay(on)} couldn’t draft an answer.`,
  lacks: "What your application doesn’t say",
  lacksWhy: "Add these yourself: nothing was made up for them.",
  copy: "the draft",
  copied: "Your draft is copied.",
  kept: "Kept. Your draft comes with the morning run after it reaches home.",
} as const
