/**
 * Every word Quickfire puts on the phone (QF2), in one pure table. It never
 * says whether a pick was right, only that the week's video tells it.
 */
import { pacificClock, pacificWeekday } from "@some-ui/core-utils"
import type { Level, QuickfireSet, Topic } from "@some-ui/interview-week"
import { SUBJECT_NAMES } from "@some-ui/interview-week"
import type { NoRoom } from "@some-ui/voice-capture"

import type { Pairing } from "@/lib/home-link/model"

const LEVELS: Record<Level, string> = {
  everyday: "Comes up most days",
  sometimes: "Comes up now and then",
  seldom: "Rarely comes up",
}

const topic = (of: Topic): string =>
  of === "decisions" ? "Decisions" : SUBJECT_NAMES[of]

export const QUICKFIRE_WORDS = {
  title: "Quickfire",
  line: "Short questions: pick an answer, then say why.",
  /**
   * With no set open now: where the cards come from, never that they will, since
   * a paired phone may be away, or signed out by home.
   */
  none: (pairing: Pairing["kind"]): string =>
    pairing === "unpaired"
      ? "This week's cards aren't on this phone. They come from home, and this phone isn't paired with it."
      : "This week's cards aren't on this phone yet. They come from home.",
  topic,
  level: (of: Level): string => LEVELS[of],
  openUntil: ({ due }: Pick<QuickfireSet, "due">): string =>
    `Open until ${pacificWeekday(due)} ${pacificClock(due)}`,
  back: "All cards",
  cards: "cards",
  code: "The code",
  sayWhy: "Say why",
  /** Under a reason said, always: a pick changed since doesn't change what it was said for. */
  saidFor: (choice: string): string => `Said when your pick was ${choice}.`,
  /** Under a card once something is picked. */
  told: "This week's video tells the answer. You can still change your pick.",
  copy: "Copy for a chatbot",
  copied: "Copied. Paste it into any chatbot to hear what it thinks.",
  copyFailed: "This phone wouldn't copy it. Select it here instead",
  notKept:
    "This phone couldn't keep your pick. Make some room, then pick again.",
  /** While this phone keeps no new reason. */
  noRoom: {
    untilHome:
      "This phone holds as many reasons as it can until home has them. Get them home, then say this one.",
    checking:
      "This phone is checking which of your reasons home has. Try again in a moment.",
  } satisfies Readonly<Record<NoRoom, string>>,
} as const
