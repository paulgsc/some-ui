/** What the phone says of the jobs boards suggested by email (`./suggested`). */
import { formatDay } from "@some-ui/core-utils"
import type { Board } from "@some-ui/job-desk"
import { NOT_STATED } from "@some-ui/job-desk"

import type { SuggestedAt, SuggestedPick } from "./suggested"
import type { SuggestedEvent } from "./suggested-answers"
import { boardLabels } from "./words"

const nameOf = (board: Board): string =>
  board === "other" ? "a job board" : boardLabels[board]

const AT: Readonly<Record<SuggestedAt, string>> = {
  picked: "Picked for you",
  waits: "Good, waiting for a free place",
  late: "No place came free in time",
  unread: "Couldn’t be read",
  pasted: "You pasted the posting",
  new: "Waiting for a turn",
  poor: "Read, and not a fit",
  closed: "No longer open",
  had: "Already answered",
  unknown: "Not known on this phone",
}

const SAYS: Readonly<Record<SuggestedAt, string>> = {
  picked: "Each is one of your picks, with its cover letter ready to read.",
  waits: "Each gets a place as your picks are done, until the day it says.",
  late: "Each was good, and its month went by first. It stays here a month more. Paste its posting to have it looked at again.",
  unread:
    "No page that could be read was surely the job. That says nothing of the job itself. Paste a posting here if you want one looked at.",
  pasted: "Each is one of your scouts now, and its answer shows there.",
  new: "A few are looked for each morning, and one that couldn’t be reached is tried again.",
  poor: "Each was read whole first.",
  closed: "The company’s own page says each has ended.",
  had: "Each was picked, passed on, applied to or left to lapse, came twice, or came to nothing and may be from a company you’ve heard back from.",
  unknown: "What came of these isn’t on this phone.",
}

export const SUGGESTED_WORDS = {
  heading: "Suggested by email",
  intro:
    "Jobs that boards emailed you, each tried for 30 days. Nothing is sent for you.",
  back: "Scout",
  none: "None right now.",
  at: (at: SuggestedAt): string => AT[at],
  says: (at: SuggestedAt): string => SAYS[at],
  /** One line under a job's name: where it is, what it pays, who sent it and when. */
  line: ({ location, pay, board, on }: SuggestedEvent): string =>
    [
      location === NOT_STATED ? null : location,
      pay,
      `${nameOf(board)}, ${formatDay(on)}`,
    ]
      .filter((part) => part !== null)
      .join(" · "),
  lookOn: (board: Board): string => `Look for it on ${nameOf(board)}`,
  paste: "Paste the posting",
  openPick: "Open your pick",
  readAt: "Where it was read",
  /** Under a good one that waits: how long it does. */
  until: (day: string): string => `Waits until ${formatDay(day)}.`,
  searchWeb: "Search the web for it",
  /** Why the form for a posting can't be added yet. */
  needsLink:
    "Add the posting’s own link: the address of its page where you found it.",
  /** On a pick made from one. */
  pick: ({ board, isCopy, isPlaceUnsure }: SuggestedPick): string =>
    [
      `Suggested by ${nameOf(board)}.`,
      isCopy
        ? "Read on another site; the company’s own page wasn’t found."
        : null,
      isPlaceUnsure
        ? "Its page doesn’t say where you can work from, so check before you apply."
        : null,
    ]
      .filter((part) => part !== null)
      .join(" "),
} as const
