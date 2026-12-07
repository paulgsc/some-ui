/**
 * What home tells the phone during a game week, as one port: the week's
 * games, and for the game being watched the latest offer (the live strip,
 * the scenarios that can be happening now, and what just happened), how the
 * phone stands with home, and home's clock against the phone's. Home's
 * scenario engine (GWB3) makes the offers and the game day's live socket
 * (GWB4, the app's `lib/home-link/live`) carries them; `fixtureFeed`
 * (`./fixture-feed`) stands in for both in development and tests. The recorder tells the port what it
 * is on (`choose`), so home offers for that game in that mode.
 */
import type { ScenarioId } from "@some-ui/game-scenarios"

import type { ModeId } from "./modes"
import type { BiteUnit, RankedEntry } from "./ranked"

/** One game of the week, read through SF. */
export type Game = {
  /** ESPN's id for the game: what each bite says it is about. */
  readonly id: string
  /** "SF vs SEA", as the picker shows it. */
  readonly label: string
  /** The result SF wants from it, in a few words. */
  readonly want: string
  /** Kickoff, ISO 8601. */
  readonly kickoff: string
  /**
   * The two teams' codes, as home names them; absent from a week kept
   * before the phone read them.
   */
  readonly teams?: GameTeams | undefined
}

/** A game's two teams, by their codes: "SF", "SEA". */
export type GameTeams = { readonly home: string; readonly away: string }

/** A scenario that can be happening now, as the screen offers it. */
export type OfferCard = {
  readonly scenario: ScenarioId
  /** The live detail under its name: "3rd & 9 at the SEA 38". */
  readonly context: string
  /** 1 is the likeliest. */
  readonly rank: number
}

/** A scenario that just happened, and when. */
export type JustHappened = {
  readonly scenario: ScenarioId
  readonly context: string
  /** When it happened, ISO 8601. */
  readonly at: string
  /**
   * The unit that play was about, read off it by home (null for no one
   * team); absent from a home before it named one, when the list's is used.
   */
  readonly unit?: BiteUnit | null | undefined
}

/** One offer from home: what the screen shows for one game at one moment. */
export type Offer = {
  /** Home's number for this offer; a later offer has a larger one. */
  readonly seq: number
  readonly gameId: string
  /** The live strip: clock and situation, as home words it. */
  readonly strip: string
  readonly cards: ReadonlyArray<OfferCard>
  readonly justHappened: ReadonlyArray<JustHappened>
  /**
   * Every scenario, most plausible now first, with the unit a bite on each
   * is about (#3049); absent from a home before it ranks.
   */
  readonly ranked?: ReadonlyArray<RankedEntry> | undefined
}

/**
 * How the phone stands with home, which says why there is no live offer:
 * `asking` until home first answers, `live` while it does, `away` while it
 * is out of reach, `not-following` when home follows no games, `unpaired`
 * when this phone is not paired with home, and `update` when this build
 * cannot read what home sends.
 */
export type FeedLink =
  | "asking"
  | "live"
  | "away"
  | "not-following"
  | "unpaired"
  | "update"

/** What the phone knows of the week right now. */
export type Feed = {
  /** The week's games: the last ones home sent, even while away. */
  readonly games: ReadonlyArray<Game>
  /** The latest offer, or null unless home is answering now (`live`). */
  readonly offer: Offer | null
  readonly link: FeedLink
  /**
   * Home's clock minus the phone's, in milliseconds, as last measured; null
   * until home has answered once (GW5).
   */
  readonly offsetMs: number | null
}

/** What the recorder is on, for home to offer about. */
export type FeedChoice = {
  readonly mode: ModeId
  /** The game on screen, or null while there is none. */
  readonly gameId: string | null
  /** Whether the person is watching, for each game of the week. */
  readonly watching: Readonly<Record<string, boolean>>
}

export type FeedPort = {
  /**
   * Calls `listener` with what is known now, then on each change. Returns
   * the unsubscribe.
   */
  watch: (listener: (feed: Feed) => void) => () => void
  /** What the recorder is on now; told again on every change. */
  choose: (choice: FeedChoice) => void
}
