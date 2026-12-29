/**
 * Every word Quickfire puts on the phone (QF2), in one pure table. It never
 * says whether a pick was right, only that the week's video tells it.
 */
import { assertNever, pacificClock, pacificWeekday } from "@some-ui/core-utils"
import type { Level, QuickfireSet, Topic } from "@some-ui/interview-week"
import { SUBJECT_NAMES } from "@some-ui/interview-week"
import type { NoRoom } from "@some-ui/voice-capture"

import type { KeptRun } from "@/lib/home-link/kept-model"
import type { Pairing } from "@/lib/home-link/model"

const LEVELS: Record<Level, string> = {
  everyday: "Comes up most days",
  sometimes: "Comes up now and then",
  seldom: "Rarely comes up",
}

const topic = (of: Topic): string =>
  of === "decisions" ? "Decisions" : SUBJECT_NAMES[of]

const FROM_HOME = "They come from home."

/** How the phone's last ask of home for cards ended, with when where that is known. */
function lastAsk(last: KeptRun | null): string {
  if (last === null) return FROM_HOME
  switch (last.kind) {
    case "synced": {
      return `None came from home at ${pacificClock(new Date(last.at))}.`
    }
    case "unreachable": {
      return `It couldn't reach home at ${pacificClock(new Date(last.at))}.`
    }
    case "forgotten": {
      return "Home no longer knows this phone. Pair it again in Settings."
    }
    case "failed": {
      return "It couldn't get them from home just now."
    }
    // Cut off before home answered: it asks again.
    case "stopped":
    case "busy":
    case "unpaired": {
      return FROM_HOME
    }
    default: {
      return assertNever(last)
    }
  }
}

export const QUICKFIRE_WORDS = {
  title: "Quickfire",
  line: "Short questions: pick an answer, then say why.",
  /**
   * With no set open now: why, by how this phone's last ask of home for them
   * ended. Never that they will come: a paired phone may be away, or signed
   * out by home.
   */
  none: (pairing: Pairing["kind"], last: KeptRun | null): string =>
    pairing === "unpaired"
      ? "This week's cards aren't on this phone. They come from home, and this phone isn't paired with it."
      : `This week's cards aren't on this phone yet. ${lastAsk(last)}`,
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
