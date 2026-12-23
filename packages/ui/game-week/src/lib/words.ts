/**
 * Every word the recorder says about itself, in one pure table (CLAUDE.md,
 * "State in the person's terms"): what is kept where, and since when, never
 * the machinery behind it. `__tests__/words.test.ts` holds every entry and
 * every phrase these functions can make to that.
 */
import { counted, dayOf, formatDay } from "@some-ui/core-utils"
import { playClockWords, scenarioOf, UNIT_WORDS } from "@some-ui/game-scenarios"
import { TAKE_ENDING_WORDS } from "@some-ui/voice-capture"

import type { FeedLink } from "./feed"
import type { ModeId } from "./modes"
import type { GameMoment } from "./moments"
import type { OutboxView } from "./ports"
import type { BiteUnit, Tier } from "./ranked"

export const WORDS = {
  team: "SF",
  /**
   * The way to Studio's Takes, filtered to the game picked, or to every
   * game when none is: what was said, found again.
   */
  yourTakes: (picked: boolean): string =>
    picked ? "Your takes from this game" : "Your takes from game day",
  teamsFollowed: "Teams home follows live",
  teamsFollowedHow:
    "Opens home's switches in your browser, on the home network, with your passkey.",
  pickGame: "Game",
  watching: "Watching",
  notWatching: "Not watching",
  everyScenario: "Every scenario",
  likeliest: "Likeliest now",
  alsoNow: "Could also be",
  justHappened: "Just happened",
  sayItFirst: "Say it first",
  sayItFirstHint: "Talk now, say what it was about after.",
  /** A bite said first that was never said to be about anything. */
  saidFirst: "Said first",
  /** Over the game's newest bites, under the recorder (GWB14). */
  recentBites: "Said about this game",
  quietBar: "Stops when you go quiet",
  askTitle: "What was that about?",
  later: "Later: home works it out from what I said",
  undo: "Undo",
  settingsTitle: "How much to show",
  legendTitle: "Every scenario",
  /** Whether home ranked it, or it is every scenario in the catalog's order. */
  legendLede: (ranked: boolean): string =>
    ranked
      ? "Most likely first. Tap one to talk about it."
      : "Tap one to talk about it.",
  /** The unit chip while a bite is said: one tap moves it on. */
  unitChange: "Tap for offense, defense, special teams or coaching",
  /** The team switch beside it: the other team, as its code. */
  aboutTeam: (team: string): string => `About ${team} instead`,
  noUnit: "Which side of the ball",
  recordingLabel: "Saying it",
  sayingFirst: "Saying it first",
} as const

export const NOTICES = {
  // The take pattern's own words for a take too short to keep.
  tooShort: TAKE_ENDING_WORDS.short,
  notTaken: "That one couldn't be kept. Try again?",
  notKept:
    "That bite couldn't be kept on this phone yet. The app keeps trying while it's open, and the line below says whether closing it would lose the bite.",
  savedNotKept:
    "That bite is saved on this phone, but couldn't be added to your bites yet. The app keeps trying while it's open.",
  thrownAway: "Thrown away. Nothing kept.",
  tooLateToUndo: "Too late to undo: that bite is on its way home.",
  notUndone:
    "Couldn't throw that bite away, so it stays and goes home as it is. Undo can't be tried again.",
  notNoted:
    "Couldn't note what that was about. Home works it out from what you said.",
  keptNow: "That bite is kept now.",
  askClosed: "Noted as Later: home works it out from what you said.",
  tooLateToNote:
    "Too late to note what that was about: that bite is on its way home as Later.",
  notStarted: "The screen went away before the microphone opened.",
  // The take pattern's own words for a take stopped while it opened.
  early: TAKE_ENDING_WORDS.early,
} as const

/** Said when a tap starts no bite, past the bites' limit of `limitMs` (GWR1). */
export function atLimitLine(limitMs: number): string {
  return `Your bites waiting for home are at their limit, ${counted(Math.round(limitMs / 60_000), "minute")}, so this one wasn't started. They go home on their own while this phone is paired with home (Settings) and the app is open, and each leaves this phone once home has it. Then you can say more.`
}

/** A game as the picker names it: "SEA at SF". */
export function gameLabel(home: string, away: string): string {
  return `${away} at ${home}`
}

/**
 * The result SF wants from a game, in a few words ("SF win"), or nothing
 * for a game home reads as one that cannot move SF.
 */
export function wantLine(want: string | null): string {
  return want === null ? "" : `${want} win`
}

/** Why nothing is offered live, by how the phone stands with home. */
const WHY_NOT_LIVE: Readonly<Record<FeedLink, string>> = {
  asking: "Asking home what's happening now.",
  live: "Nothing offered for this game right now.",
  away: "Home is out of reach, so nothing is offered live.",
  "not-following": "Home isn't following games right now.",
  unpaired: "This phone isn't paired with home, so nothing is offered live.",
  update:
    "This version of the app can't read what home offers. Update the app to see it live.",
}

/** The line where the offer would be, when there is none for this game. */
export function noOfferLine(link: FeedLink): string {
  return `${WHY_NOT_LIVE[link]} Say it first, or pick from every scenario. Your bites wait on this phone until home has them.`
}

/**
 * The line where the games would be, when none is on screen: the phone has
 * no week (`none`), or only one whose games are all over (`over`). A bite
 * is then kept as one about a game today (GWB22); the line says only that,
 * true whether or not home places day bites yet.
 */
export function noGamesLine(link: FeedLink, why: "none" | "over"): string {
  const reason =
    why === "over"
      ? "This week's games are over."
      : link === "live"
        ? "Home has no games this week."
        : link === "away" || link === "asking"
          ? "This phone hasn't had this week's games from home yet."
          : WHY_NOT_LIVE[link]
  return `${reason} A bite said now is kept as one about a game today.`
}

/** What a kept bite's toast says. */
export function keptLine(durationMs: number): string {
  return `Kept, ${seconds(durationMs)}.`
}

/** `ms` as whole seconds, "4 s". */
function seconds(ms: number): string {
  return `${Math.max(0, Math.round(ms / 1000))} s`
}

/** How long ago something happened, "40 s ago", "2 min ago". */
export function ago(ms: number): string {
  if (ms < 60_000) return `${seconds(ms)} ago`
  return `${Math.floor(ms / 60_000)} min ago`
}

export const MODE_WORDS: Readonly<
  Record<ModeId, { name: string; lede: string; rows: ReadonlyArray<string> }>
> = {
  light: {
    name: "Light",
    lede: "The fewest cards, for a game you half watch.",
    rows: [
      "2 cards",
      "1 just happened, shown for a minute",
      "Pregame from an hour before kickoff",
      "Stops after 2 s of quiet",
    ],
  },
  standard: {
    name: "Standard (recommended)",
    lede: "Enough to keep up without hunting.",
    rows: [
      "4 cards",
      "2 just happened, shown for 90 s",
      "Pregame from 3 hours before kickoff",
      "Stops after 2 s of quiet",
    ],
  },
  full: {
    name: "Full",
    lede: "Everything, for a game you live in.",
    rows: [
      "6 cards",
      "3 just happened, shown for 3 minutes",
      "Pregame from 8 AM on game day",
      "Stops after 3 s of quiet",
    ],
  },
}

/** Every mode stops a bite at one minute. */
export const MINUTE_LINE = "Every bite stops at one minute."

/**
 * What the outbox line under the screen says, or "" when nothing waits,
 * home holds none, and the phone holds nothing it can't read.
 */
export function outboxLine(view: OutboxView): string {
  const lines: Array<string> = []
  if (view.notKept > 0) {
    lines.push(
      view.notKept === 1
        ? `1 bite is held only while the app is open${view.sending === true ? ". It goes home if home is in reach; closing the app before then loses it." : ": closing it loses the bite."}`
        : `${view.notKept} bites are held only while the app is open${view.sending === true ? ". They go home if home is in reach; closing the app before then loses them." : ": closing it loses them."}`
    )
  }
  if (view.saved > 0) {
    lines.push(
      view.saved === 1
        ? "1 bite is saved on this phone but isn't among your bites yet. It goes home as the others do."
        : `${view.saved} bites are saved on this phone but aren't among your bites yet. They go home as the others do.`
    )
  }
  const { bites: unread, whole } = view.unread
  if (unread > 0) {
    lines.push(
      unread === 1
        ? "This phone holds 1 bite it can't read. It stays here and doesn't go home."
        : `This phone holds ${unread} bites it can't read. They stay here and don't go home.`
    )
  }
  if (whole > 0) {
    lines.push(
      "Part of this phone's record of bites can't be read. It stays here and doesn't go home."
    )
  }
  if (view.waiting > 0) {
    const bites =
      view.waiting === 1 ? "1 bite waits" : `${view.waiting} bites wait`
    lines.push(
      view.sending === null
        ? `${bites} on this phone.`
        : view.sending
          ? `${bites} on this phone until home has ${view.waiting === 1 ? "it" : "them"}.`
          : `${bites} on this phone. They go home once this phone is paired with home, in Settings.`
    )
  }
  if (view.refused > 0) {
    lines.push(
      view.refused === 1
        ? "Home couldn't take 1 bite. It stays on this phone."
        : `Home couldn't take ${view.refused} bites. They stay on this phone.`
    )
  }
  if (view.onHome !== null) {
    const { count, since } = view.onHome
    lines.push(
      `${counted(count, "bite")} kept on home since ${formatDay(dayOf(new Date(since)))}.`
    )
  }
  return lines.join(" ")
}

/** The ranked list's headings, most plausible first (#3049). */
export const TIER_TITLES: Readonly<Record<Tier, string>> = {
  now: "Likely now",
  always: "Any time",
  rest: "Everything else",
}

/** Which unit a bite is about: "CHI defense", or "Coaching" for no one team. */
export function unitLine(unit: BiteUnit): string {
  const word = UNIT_WORDS[unit.unit]
  return unit.side === null ? word : `${unit.side} ${word.toLowerCase()}`
}

/**
 * A game's big moment no bite was said about, as Takes lists it among the
 * game's bites (GWB14 D15): "No bite", then its quarter and clock as a
 * matched bite's are said, the scenario's name, and the play as home words it.
 */
export const MISSED_WORDS = { noBite: "No bite" } as const

/** What heads a moment with no bite: "Q3 4:12 · Turnover". */
export function missedHead(moment: GameMoment): string {
  const { period, clock } = moment
  const when =
    period === null ? (clock ?? "") : playClockWords(period, clock ?? undefined)
  return [when, scenarioOf(moment.scenario).name]
    .filter((part) => part !== "")
    .join(" · ")
}
