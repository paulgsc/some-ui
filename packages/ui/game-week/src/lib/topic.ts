/**
 * The game a Takes topic is about, for its moments (GWB14 D15). Takes keys a
 * game's topic `game:<ref>` (`@some-ui/soundbites`' game port); a bite about
 * a game today keys it by its day (GWB22), which names no game with moments.
 * Pure.
 */
import { isDayRef } from "./day"

const GAME_TOPIC = "game:"

/** The game a topic is (`game:<id>`); null for another topic, and a day's. */
export function gameOfTopic(about: string | undefined): string | null {
  if (about?.startsWith(GAME_TOPIC) !== true) return null
  const game = about.slice(GAME_TOPIC.length)
  return game === "" || isDayRef(game) ? null : game
}
