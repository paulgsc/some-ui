/**
 * The NFL season as Clock knows it (#1346 on paulgsc/server, CLK8): home's
 * answer to `GET /games/schedule`, the season of each team it follows, read
 * into the games Clock plans around. A game whose time the league hasn't set
 * yet is left out: Clock places a game only once its kickoff is known. Two
 * followed teams playing each other are one game. Pure: the answer and the
 * policy in, the games out; an answer it can't read is no games.
 */
import { isRecord } from "@some-ui/core-utils"

import type { ClockPolicy } from "@/lib/clock/policy"
import { minuteOf } from "@/lib/clock/time"
import type { Game } from "@/lib/clock/types"

/** The games of `answer`, each once, in kickoff order. */
export function gamesOf(answer: unknown, policy: ClockPolicy): Array<Game> {
  if (!isRecord(answer) || !Array.isArray(answer.teams)) return []
  const games = new Map<string, Game>()
  for (const team of answer.teams) {
    if (!isRecord(team) || !Array.isArray(team.games)) continue
    for (const g of team.games) {
      if (!isRecord(g) || typeof g.id !== "string") continue
      if (g.kickoffKnown !== true || typeof g.kickoff !== "string") continue
      const at = new Date(g.kickoff)
      if (Number.isNaN(at.getTime())) continue
      games.set(g.id, {
        id: g.id,
        kickoff: minuteOf(at),
        minutes: policy.gameMinutes,
      })
    }
  }
  return [...games.values()].sort((a, b) => a.kickoff - b.kickoff)
}
