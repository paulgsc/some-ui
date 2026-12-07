/**
 * The NFL season as Clock knows it (#1346 on paulgsc/server, CLK8): home's
 * answer to `GET /games/schedule`, the season of each team it follows, read
 * into the games Clock plans around. A game whose time the league hasn't set
 * yet is left out: Clock places a game only once its kickoff is known. Two
 * followed teams playing each other are one game. Pure.
 *
 * A season is kept as instants (`SeasonGame`) and placed on the phone's wall
 * clock only when read (`clockGames`), so a phone that changes time zone
 * places each game where the clock now says.
 */
import { isRecord } from "@some-ui/core-utils"

import type { ClockPolicy } from "@/lib/clock/policy"
import { minuteOf } from "@/lib/clock/time"
import type { Game } from "@/lib/clock/types"

/** One game of a followed season: its kickoff as an ISO instant. */
export type SeasonGame = {
  readonly id: string
  readonly kickoff: string
  readonly label: string
}

export const isSeasonGame = (v: unknown): v is SeasonGame =>
  isRecord(v) &&
  typeof v.id === "string" &&
  typeof v.kickoff === "string" &&
  !Number.isNaN(Date.parse(v.kickoff)) &&
  typeof v.label === "string"

const sideOf = (v: unknown): string | null =>
  typeof v === "string" && v !== "" ? v : null

/**
 * The games of `answer` with a kickoff set, each once, in kickoff order; null
 * for an answer that isn't a season at all, which says nothing about the games.
 */
export function seasonOf(answer: unknown): Array<SeasonGame> | null {
  if (!isRecord(answer) || !Array.isArray(answer.teams)) return null
  const games = new Map<string, SeasonGame>()
  for (const team of answer.teams) {
    if (!isRecord(team) || !Array.isArray(team.games)) return null
    for (const g of team.games) {
      if (!isRecord(g) || typeof g.id !== "string") return null
      if (g.kickoffKnown !== true || typeof g.kickoff !== "string") continue
      if (Number.isNaN(Date.parse(g.kickoff))) continue
      const home = sideOf(g.home)
      const away = sideOf(g.away)
      games.set(g.id, {
        id: g.id,
        kickoff: g.kickoff,
        label: home !== null && away !== null ? `${away} at ${home}` : "Game",
      })
    }
  }
  return [...games.values()].sort(
    (a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff)
  )
}

/** A season's games on this phone's wall clock, for the policy's length. */
export const clockGames = (
  season: ReadonlyArray<SeasonGame>,
  policy: ClockPolicy
): Array<Game> =>
  season.map((g) => ({
    id: g.id,
    label: g.label,
    kickoff: minuteOf(new Date(g.kickoff)),
    minutes: policy.gameMinutes,
  }))
