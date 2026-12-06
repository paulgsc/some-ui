/**
 * The season's data cards (PDG2, #3599): where a week left the team, as the
 * burn-in cards a Playoff Delta conversation episode shows, built by code
 * from the engine's season and nothing else. Every number on a card is one
 * the engine computed (`./story`) or one comparison over it (`./clinch`), so
 * a line that says a card's number agrees with the card (video-render's
 * `agreement.ts`).
 *
 * - `polesCard`: a group's poles as bars (design `bars-v2`): our best and
 *   worst finish against the best rival's floor and ceiling, ours
 *   highlighted.
 * - `countdownCard`: an objective's standing, with the wins still needed
 *   and the losses still affordable (`stat-pair`).
 * - `ladderCard`: the best playoff rung still open and the worst already
 *   ours (`stat-pair`).
 *
 * A card carries no stamp: the cut list gives every card its stamp.
 */

import type { BurnIn } from "@some-ui/video-render"

import { CARD_WORDS } from "./card-words"
import { greensOf, ladderOf, redsOf, standingOf, type GroupKey } from "./clinch"
import type { StoryWeek } from "./story"

/** A count of wins as a card shows it: halves as `.5`, never a fraction sign. */
const shown = (n: number): string => String(n)

/** A bars row: one series, so one value. */
type Row = {
  readonly label: string
  readonly values: readonly [number]
  readonly note: string
  readonly highlight: boolean
}

/** One number of a stat pair, as shown. */
type Stat = {
  readonly value: string
  readonly label: string
  readonly highlight: boolean
}

/** A bars card, as `@some-ui/burn-ins`' `bars-v2` takes it. */
export type BarsCard = {
  readonly kind: "bars"
  readonly design: "bars-v2"
  readonly params: {
    readonly kicker: string
    readonly title: string
    readonly series: readonly [string]
    readonly unit: string
    readonly rows: ReadonlyArray<Row>
  }
}

/** A stat-pair card, as `@some-ui/burn-ins`' `pair-v1` takes it. */
export type StatPairCard = {
  readonly kind: "stat-pair"
  readonly params: {
    readonly kicker: string
    readonly title: string
    readonly stats: readonly [Stat, Stat]
  }
}

/** A card the compiler holds to a burn-in a cut list takes as it is. */
type Burned<T extends BurnIn> = T

/** Every card the season gives. */
export type SeasonCard = Burned<BarsCard> | Burned<StatPairCard>

/** `group`'s poles after `week`, as bars. */
export function polesCard(week: StoryWeek, group: GroupKey): BarsCard {
  const { us, [group]: rivals } = week.poles.after
  const words = CARD_WORDS.poles
  const row = (label: string, wins: number, highlight = false): Row => ({
    label,
    values: [wins],
    note: "",
    highlight,
  })
  return {
    kind: "bars",
    design: "bars-v2",
    params: {
      kicker: CARD_WORDS.group[group],
      title: words.title,
      series: [words.series],
      unit: words.unit,
      rows: [
        row(words.usHigh, us.high, true),
        row(words.usLow, us.low),
        row(words.floor, rivals.floor),
        row(words.ceiling, rivals.ceiling.lose),
      ],
    },
  }
}

/** Where `group`'s objective stands after `week`, and how far it is from changing. */
export function countdownCard(week: StoryWeek, group: GroupKey): StatPairCard {
  const poles = week.poles.after
  const words = CARD_WORDS.countdown
  return {
    kind: "stat-pair",
    params: {
      kicker: CARD_WORDS.group[group],
      title: CARD_WORDS.standing[standingOf(poles, group)],
      stats: [
        {
          value: shown(greensOf(poles, group)),
          label: words.greens,
          highlight: true,
        },
        {
          value: shown(Math.max(0, redsOf(poles, group))),
          label: words.reds,
          highlight: false,
        },
      ],
    },
  }
}

/** The best rung still open after `week`, and the worst already ours. */
export function ladderCard(week: StoryWeek): StatPairCard {
  const { seeds } = week.poles.after
  const words = CARD_WORDS.ladder
  return {
    kind: "stat-pair",
    params: {
      kicker: words.kicker,
      title: words.title(ladderOf(week.poles.after).best),
      stats: [
        { value: words.seed(seeds.best), label: words.best, highlight: true },
        {
          value: words.seed(seeds.worst),
          label: words.worst,
          highlight: false,
        },
      ],
    },
  }
}
