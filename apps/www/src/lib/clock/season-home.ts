/**
 * The games Clock plans around, from home's season (CLK8): asked of home each
 * time the Clock screen opens or the day turns (`refreshSeason`), and the last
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
import {
  canonicalJson,
  createListeners,
  jsonOf,
  localStorageOrNull,
  onJson,
  openKept,
  salvageList,
  writeKept,
} from "@some-ui/core-utils"

import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { SeasonGame } from "@/lib/clock/season"
import { clockGames, isSeasonGame, seasonOf } from "@/lib/clock/season"
import type { Game } from "@/lib/clock/types"
import { askGameSchedule } from "@/lib/home-link/game-schedule"

const CLOCK_SEASON_KEY = "some-ui:clock-season"

const read = onJson(salvageList(isSeasonGame))
const listeners = createListeners()
let kept: ReadonlyArray<SeasonGame> | null = null
/** The games on the clock, and the zone they were placed in. */
let placed: { zone: string; games: ReadonlyArray<Game> } | null = null
let asking = 0

const keptSeason = (): ReadonlyArray<SeasonGame> => {
  kept ??= openKept(localStorageOrNull(), CLOCK_SEASON_KEY, read, []).value
  return kept
}

/**
 * The season's games on this phone's clock: the same array until the season
 * or the phone's time zone changes, so a phone carried across zones places
 * each game where its clock now says.
 */
export function seasonGames(): ReadonlyArray<Game> {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  if (placed?.zone !== zone)
    placed = { zone, games: clockGames(keptSeason(), CLOCK_POLICY) }
  return placed.games
}

export const subscribeSeason = listeners.add

/** Asks home for the season and keeps what it says, as the module's rules have it. */
export async function refreshSeason(): Promise<void> {
  const mine = ++asking
  const asked = await askGameSchedule()
  if (mine !== asking) return
  if (asked.kind !== "answered" || asked.answer.status !== 200) return
  const season = seasonOf(jsonOf(asked.answer.body))
  if (season === null) return
  if (canonicalJson(season) === canonicalJson(keptSeason())) return
  writeKept(localStorageOrNull(), CLOCK_SEASON_KEY, season, read)
  kept = season
  placed = null
  listeners.notify()
}
