/**
 * What home calls a voice note's kind, in home's order (paulgsc/server
 * `voice_repo::Of`): a plain value, so the contract can carry it to a
 * workspace that doesn't carry soundbites (`../../contract`). www's
 * `VOICE_OFS` is held to it by a test.
 */
export const TAKE_OFS = [
  "reflection",
  "jobs",
  "scene",
  "game",
  "studio",
  "soundbite",
  "lens",
  "leetype",
  "rust-round",
  "interview",
  "hunch",
  "quickfire",
  "day",
  "jobs-answer",
] as const

/**
 * How home matched a game bite to its play, or why it didn't (paulgsc/server
 * `bite_match::Method`): the play at or before the bite (`nearest`), the
 * play the offer on screen pointed at (`next`, #3040), or none found, the
 * scenario about no one play, nothing said yet to match it under, or, for
 * a bite about a game today, no game to place it in (`unplaced`, GWB22).
 */
export const MATCH_METHODS = [
  "nearest",
  "next",
  "unmatched",
  "not-a-play",
  "no-scenario",
  "unplaced",
] as const

export type MatchMethod = (typeof MATCH_METHODS)[number]

/**
 * Why home left a bite about a game today unplaced (GWB22): no game was in
 * play at the moment it was said (`started`), or several were and none was
 * a team home follows. Its day is a hint, never the bound: a bite said just
 * past midnight during a late game is that game's.
 */
export const UNPLACED_REASONS = ["no_game_in_play", "several_in_play"] as const

export type UnplacedReason = (typeof UNPLACED_REASONS)[number]

/**
 * The prefix of a game bite's ref when it names a day, not a game (GWB22):
 * `day:YYYY-MM-DD`, a bite said with no game on screen, which home keeps
 * and is to place by its time (not yet: it comes back with no game).
 */
export const DAY_REF_PREFIX = "day:"
