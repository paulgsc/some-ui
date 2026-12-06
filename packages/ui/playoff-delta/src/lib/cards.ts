/**
 * The season's data cards (PDG2, #3599): where a week left the team, as the
 * burn-in cards a Playoff Delta episode shows, built by code from the
 * engine's season and nothing else. Every number on a card is one the
 * engine computed (`./story`) or one comparison over it (`./clinch`).
 *
 * - `polesCard`: a group's poles as bars, in pairs: our finish winning out
 *   beside the best rival's floor, which holds only then, and our finish
 *   losing out beside the most a rival can reach, which holds only then.
 * - `countdownCard`: an objective in our hands or needing help, with what
 *   it still takes and the losses still affordable; none once it is
 *   clinched or out of reach, where nothing is left to count.
 * - `ladderCard`: the best seed still open beside the worst already ours.
 *
 * Each is drawn in `@some-ui/burn-ins`' cards layout, whose test prepares
 * every card of the sample season in both frames. The sideline layouts
 * take no data card yet. A card carries no stamp: the cut list stamps it.
 */

import { CARD_WORDS } from "./card-words"
import { greensOf, ladderOf, redsOf, standingOf, type GroupKey } from "./clinch"
import type { StoryWeek } from "./story"

type Row = {
  readonly label: string
  readonly values: readonly [number]
  readonly note: string
}

type Stat = {
  readonly value: string
  readonly label: string
  readonly highlight: boolean
}

/** A bars card, in `@some-ui/burn-ins`' `bars-v1` design. */
export type BarsCard = {
  readonly kind: "bars"
  readonly design: "bars-v1"
  readonly params: {
    readonly kicker: string
    readonly title: string
    readonly series: readonly [string]
    readonly unit: string
    readonly rows: ReadonlyArray<Row>
  }
}

/** A stat-pair card, in `@some-ui/burn-ins`' `pair-v1` design. */
export type StatPairCard = {
  readonly kind: "stat-pair"
  readonly design: "pair-v1"
  readonly params: {
    readonly kicker: string
    readonly title: string
    readonly stats: readonly [Stat, Stat]
  }
}

export type SeasonCard = BarsCard | StatPairCard

/** `group`'s poles after `week`, as bars. */
export function polesCard(week: StoryWeek, group: GroupKey): BarsCard {
  const { us, [group]: rivals } = week.poles.after
  const words = CARD_WORDS.poles
  const row = (label: string, wins: number): Row => ({
    label,
    values: [wins],
    note: "",
  })
  return {
    kind: "bars",
    design: "bars-v1",
    params: {
      kicker: CARD_WORDS.group[group],
      title: words.title,
      series: [words.series],
      unit: words.unit,
      rows: [
        row(words.usHigh, us.high),
        row(words.floor, rivals.floor),
        row(words.usLow, us.low),
        row(words.ceiling, rivals.ceiling.lose),
      ],
    },
  }
}

/**
 * What `group`'s objective still takes after `week`, while it is in our
 * hands or needs help; `null` once it is clinched or out of reach.
 */
export function countdownCard(
  week: StoryWeek,
  group: GroupKey
): StatPairCard | null {
  const poles = week.poles.after
  const standing = standingOf(poles, group)
  if (standing === "clinched" || standing === "out") return null
  const words = CARD_WORDS.countdown
  return {
    kind: "stat-pair",
    design: "pair-v1",
    params: {
      kicker: CARD_WORDS.group[group],
      title: CARD_WORDS.standing[standing],
      stats: [
        {
          value: String(greensOf(poles, group)),
          label: words.greens,
          highlight: true,
        },
        {
          value: String(redsOf(poles, group)),
          label: words.reds,
          highlight: false,
        },
      ],
    },
  }
}

/** The best seed still open after `week`, and the worst already ours. */
export function ladderCard(week: StoryWeek): StatPairCard {
  const { seeds } = week.poles.after
  const words = CARD_WORDS.ladder
  return {
    kind: "stat-pair",
    design: "pair-v1",
    params: {
      kicker: words.kicker,
      title: words.title(ladderOf(week.poles.after).best),
      stats: [
        {
          value: words.seed(seeds.best, words.noBest),
          label: words.best,
          highlight: true,
        },
        {
          value: words.seed(seeds.worst, words.noWorst),
          label: words.worst,
          highlight: false,
        },
      ],
    },
  }
}
