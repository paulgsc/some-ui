/**
 * The games Clock plans around, from home's season (CLK8): asked of home each
 * time Clock opens (`refreshSeason`), and the last answer kept on the phone,
 * so a day planned away from home still knows the games. It is home's
 * published schedule, not the owner's record: a newer answer replaces it.
 * An answer home doesn't give (not paired, away, busy) leaves the last one.
 */
import {
  createListeners,
  isRecord,
  jsonOf,
  localStorageOrNull,
  onJson,
  openKept,
  salvageList,
  writeKept,
} from "@some-ui/core-utils"

import { CLOCK_POLICY } from "@/lib/clock/policy"
import { gamesOf } from "@/lib/clock/season"
import type { Game } from "@/lib/clock/types"
import { askGameSchedule } from "@/lib/home-link/game-schedule"

const CLOCK_SEASON_KEY = "some-ui:clock-season"

const isGame = (v: unknown): v is Game =>
  isRecord(v) &&
  typeof v.id === "string" &&
  Number.isSafeInteger(v.kickoff) &&
  Number.isSafeInteger(v.minutes)

const read = onJson(salvageList(isGame))
const listeners = createListeners()
let snapshot: ReadonlyArray<Game> | null = null

/** The games last read from home, in kickoff order: the same array until they change. */
export function seasonGames(): ReadonlyArray<Game> {
  snapshot ??= openKept(localStorageOrNull(), CLOCK_SEASON_KEY, read, []).value
  return snapshot
}

export const subscribeSeason = listeners.add

/** Asks home for the season and keeps what it says; leaves the last one when home doesn't answer. */
export async function refreshSeason(): Promise<void> {
  const asked = await askGameSchedule()
  if (asked.kind !== "answered" || asked.answer.status !== 200) return
  const games = gamesOf(jsonOf(asked.answer.body), CLOCK_POLICY)
  if (JSON.stringify(games) === JSON.stringify(seasonGames())) return
  writeKept(localStorageOrNull(), CLOCK_SEASON_KEY, games, read)
  snapshot = games
  listeners.notify()
}
