/**
 * Every word Quickfire puts on the phone (QF2), in one pure table. It never
 * says whether a pick was right, only that the week's video goes over them.
 */
import { assertNever, pacificClock, pacificWeekday } from "@some-ui/core-utils"
import type { Level, QuickfireSet, Topic } from "@some-ui/interview-week"
import { roundOf, SUBJECT_NAMES } from "@some-ui/interview-week"
import type { HeardAnswer, NoRoom } from "@some-ui/voice-capture"

import { whenSaid } from "@/lib/journey"

import type { SetsLook } from "./home"
import type { CameAnswer } from "./reflection"

const LEVELS: Record<Level, string> = {
  everyday: "Comes up most days",
  sometimes: "Comes up now and then",
  seldom: "Rarely comes up",
}

const topic = (of: Topic): string =>
  of === "decisions" ? "Decisions" : SUBJECT_NAMES[of]

/** Why a phone has no set open now, as far as it knows. */
export type NoCards =
  | { readonly kind: "unpaired" }
  /** Home signed it out: it must be paired again. */
  | { readonly kind: "forgotten" }
  /** What home's last answer this week came to, and when. */
  | {
      readonly kind: "answered"
      readonly look: Exclude<SetsLook, "held">
      readonly at: number
    }
  /** Home hasn't answered this week, and the last ask found no answer. */
  | { readonly kind: "unreached" }
  /** Nothing is known yet. */
  | { readonly kind: "unasked" }

/** Why, in a sentence, at `now`. */
function whyNone(
  none: Exclude<NoCards, { kind: "unpaired" }>,
  now: Date
): string {
  switch (none.kind) {
    case "forgotten": {
      return "Home no longer knows this phone. Pair it again in Settings."
    }
    case "unreached": {
      return "It couldn't reach home when it last asked."
    }
    case "unasked": {
      return "They come from home."
    }
    case "answered": {
      const at = whenSaid(new Date(none.at).toISOString(), now)
      const answered = {
        none: `Home had none when it last answered: ${at}.`,
        failed: `Home couldn't give them when it last answered: ${at}.`,
        notGot: "Home has them, and this phone couldn't get them yet.",
        unreadable: "Home has some that this version of the app can't read.",
        noRoom: "Home has them, and this phone had no room to keep them.",
      } satisfies Record<typeof none.look, string>
      return answered[none.look]
    }
    default: {
      return assertNever(none)
    }
  }
}

/** What home heard in a reason, or why this phone can't say; undefined until it has asked. */
function heardWords(answer: HeardAnswer | undefined): string {
  if (answer === undefined) return "Asking home."
  switch (answer.kind) {
    // The line was taken, so nothing was asked; the card asks each minute.
    case "busy": {
      return "This phone will ask home again in a minute."
    }
    case "heard": {
      return answer.text.trim() || "Home heard no words in it."
    }
    case "notYet": {
      // Home says this of one it tried and failed to hear, too.
      return "Home has no words for it yet."
    }
    case "notHeld": {
      return "Home doesn't have it yet."
    }
    case "unpaired": {
      return "This phone isn't paired with home, which is what listens to it."
    }
    case "unreadable": {
      return "This version of the app can't read what home says of it."
    }
    case "unreachable": {
      return "Home didn't answer when this phone last asked."
    }
    default: {
      return assertNever(answer)
    }
  }
}

/** What came of a reflection, or why this phone can't say; undefined until it has asked. */
function cameWords(answer: CameAnswer | undefined): string {
  if (answer === undefined) return "Asking home."
  switch (answer.kind) {
    case "listed": {
      const { came } = answer
      if (came === null)
        return "Not read yet. It is read the night after home hears it, and a reading you ask for in it is written then, three a night at most. Home's Readings page says what came of it too."
      switch (came.outcome) {
        case "written": {
          return `Your reading is written: “${came.page.title}”. It's on home's Readings page.`
        }
        case "refused": {
          return `No reading on this: ${came.about}. ${came.why}`
        }
        case "none": {
          return "It was read, and no ask for a reading was found in it."
        }
        case "unknown": {
          return "This version of the app can't read what came of it."
        }
        default: {
          return assertNever(came)
        }
      }
    }
    case "busy": {
      return "This phone will ask home again in a minute."
    }
    case "notHeld": {
      return "Home doesn't have it yet."
    }
    case "olderHome": {
      return "Home can't say yet. It needs its next update."
    }
    case "unpaired": {
      return "This phone isn't paired with home, which is what keeps readings."
    }
    case "unreadable": {
      return "This version of the app can't read what home says of it."
    }
    case "unreachable": {
      return "Home didn't answer when this phone last asked."
    }
    default: {
      return assertNever(answer)
    }
  }
}

export const QUICKFIRE_WORDS = {
  title: "Quickfire",
  line: "Short questions: pick an answer, then say why.",
  /**
   * With no set open now: why, at `now`. Never that they will come: a paired
   * phone may be away, or signed out by home.
   */
  none: (why: NoCards, now: Date): string =>
    why.kind === "unpaired"
      ? "This week's cards aren't on this phone. They come from home, and this phone isn't paired with it."
      : `This week's cards aren't on this phone yet. ${whyNone(why, now)}`,
  topic,
  /** A set in the list: its topic, and its round past the week's first. */
  set: (of: Pick<QuickfireSet, "id" | "topic">): string =>
    roundOf(of) === 1
      ? topic(of.topic)
      : `${topic(of.topic)}, round ${roundOf(of)}`,
  /** Over the rounds answered, below those still to answer. */
  answered: "Answered this week",
  /** Of a topic's newest round, once every card of it has a pick. */
  next: (of: Topic): string =>
    `Answered. Once home has your picks, new ${topic(of)} cards are written overnight.`,
  level: (of: Level): string => LEVELS[of],
  openUntil: ({ due }: Pick<QuickfireSet, "due">): string =>
    `Open until ${pacificWeekday(due)} ${pacificClock(due)}`,
  back: "All cards",
  cards: "cards",
  code: "The code",
  sayWhy: "Say why",
  /** Under a reason said, always: a pick changed since doesn't change what it was said for. */
  saidFor: (choice: string): string => `Said when your pick was ${choice}.`,
  /** Over what home heard in the reason above. */
  heard: "What home heard",
  heardWords,
  /** The page after a round's last card. */
  reflect: "Look back on this round",
  reflectLine:
    "Say what these cards showed you. You can ask for a reading too, on Rust, TypeScript, React or Next.js: say what you want it to explain.",
  reflectSay: "Say it",
  /** Over what came of what was said there. */
  came: "What came of it",
  cameWords,
  /** Under a card once something is picked. The video teaches a dozen of the week's cards. */
  told: "This week's video goes over what you missed, as far as it has room. You can still change your pick.",
  copy: "Copy for a chatbot",
  copied: "Copied. Paste it into any chatbot to hear what it thinks.",
  copyFailed: "This phone wouldn't copy it. Select it here instead",
  notKept:
    "This phone couldn't keep your pick. Make some room, then pick again.",
  /** While this phone keeps no new reason. */
  noRoom: {
    untilHome:
      "This phone holds as many recordings as it can until home has them. Get them home, then say this one.",
    checking:
      "This phone is checking which of your recordings home has. Try again in a moment.",
  } satisfies Readonly<Record<NoRoom, string>>,
} as const
