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
  /** An objective's standing, as its card's title says it. */
  standing: {
    clinched: "Clinched",
    hands: "In our hands",
    help: "Needs help",
    out: "Out of reach",
  } satisfies Record<Standing, string>,
  /** The poles card: what its one series counts, and each row. */
  poles: {
    title: "Where the week left us",
    series: "Wins",
    unit: "wins",
    usHigh: "Us, winning out",
    usLow: "Us, losing out",
    floor: "Best rival, held to",
    ceiling: "Best rival, at most",
  },
  /** The countdown card's two numbers. */
  countdown: {
    greens: "Wins to clinch",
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
    /** A seed as its number shows it, or none. */
    seed: (seed: number | null): string =>
      seed === null ? "Out" : `#${String(seed)}`,
  },
} as const
