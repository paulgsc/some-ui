/**
 * The games Clock plans around, from home's season (CLK8): asked of home each
 * time the Clock screen opens or the day turns (`watchSeason`), and the last
 * season kept on the phone, so a day planned away from home still knows the
 * games. It is home's published schedule, not the owner's record: a newer
 * season replaces it. An answer home doesn't give (not paired, away, busy, a
 * refusal) or one that isn't a season leaves the last one, and of two asks
 * in flight only the later one's answer can replace it.
 *
 * On the very first open, before home has answered once, the phone holds no
 * season: today's plan is kept without the games, and their arrival shows as
 * changed facts, which offers a re-plan.
 */
import { onJson, salvageList } from "@some-ui/core-utils"

import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { SeasonGame } from "@/lib/clock/season"
import { clockGames, isSeasonGame, seasonOf } from "@/lib/clock/season"
import type { Game } from "@/lib/clock/types"
import { askGameSchedule } from "@/lib/home-link/game-schedule"
import { keptAnswer } from "@/lib/home-link/kept-answer"

const season = keptAnswer<ReadonlyArray<SeasonGame>>({
  key: "some-ui:clock-season",
  read: onJson(salvageList(isSeasonGame)),
  empty: [],
  ask: () => askGameSchedule(),
  parse: seasonOf,
})

/** The games on the clock, the season and the zone they were placed from. */
let placed: {
  zone: string
  from: ReadonlyArray<SeasonGame>
  games: ReadonlyArray<Game>
} | null = null

/**
 * The season's games on this phone's clock: the same array until the season
 * or the phone's time zone changes, so a phone carried across zones places
 * each game where its clock now says.
 */
export function seasonGames(): ReadonlyArray<Game> {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const from = season.value()
  if (placed?.zone !== zone || placed.from !== from)
    placed = { zone, from, games: clockGames(from, CLOCK_POLICY) }
  return placed.games
}

export const subscribeSeason = season.subscribe

/** Asks home for the season and keeps what it says (`keptAnswer`). */
export const refreshSeason = season.refresh

/** The same while a screen shows it (`keptAnswer`'s `watch`). */
export const watchSeason = season.watch
