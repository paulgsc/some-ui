/**
 * Every word the season's cards say (`./cards`), in one table: what a
 * viewer reads on a card in a Playoff Delta episode. Plain football words,
 * no machinery and no forecast: each card says where the week left the
 * team, never what will happen.
 */

import type { GroupKey, Rung, Standing } from "./clinch"

/** A rung of the ladder, as a title says it. */
const RUNG: Readonly<Record<Exclude<Rung, "out">, string>> = {
  top: "the top seed",
  division: "a division title",
  wildcard: "a wild card",
}

export const CARD_WORDS = {
  /** Each group of rivals, as a card's kicker names it. */
  group: {
    division: "Our division",
    conference: "Our conference",
  } satisfies Record<GroupKey, string>,
  /** An objective's standing, as its countdown card's title says it. */
  standing: {
    hands: "In our hands",
    help: "Needs help",
  } satisfies Partial<Record<Standing, string>>,
  /**
   * The poles card, its rows in pairs: each rival's number holds only
   * beside the finish of ours it is paired with.
   */
  poles: {
    title: "Where the week left us",
    series: "Wins",
    unit: "wins",
    usHigh: "Us, winning out",
    floor: "Best rival, held to",
    usLow: "Us, losing out",
    ceiling: "Most a rival can reach",
  },
  /** The countdown card's two numbers. */
  countdown: {
    greens: "Our wins or rival losses to clinch",
    reds: "Losses to spare",
  },
  /** The ladder card. */
  ladder: {
    kicker: "The playoff ladder",
    /** Its title: the best rung still open. */
    title: (best: Rung): string =>
      best === "out" ? "Out of the playoffs" : `At best, ${RUNG[best]}`,
    best: "Best seed still open",
    worst: "Worst seed already ours",
    /** A seed as its number shows it, or what none means where it stands. */
    seed: (seed: number | null, none: string): string =>
      seed === null ? none : `#${String(seed)}`,
    /** No best seed still open: out of the playoffs. */
    noBest: "Out",
    /** No worst seed guaranteed yet. */
    noWorst: "None",
  },
} as const
