/**
 * A made-up Sunday, for development and tests (`fixtureFeed`): one game
 * under way, offered as home would offer it, timed from the clock. It moves
 * only when told (`advance`, GWB24): a drive told beat by beat, from before
 * a snap to halftime, so a browser test can walk a game. Never the Android
 * app's source: its game ids are not ESPN's.
 */
import { createListeners } from "@some-ui/core-utils"
import type { ScenarioId } from "@some-ui/game-scenarios"

import type {
  Feed,
  FeedPort,
  Game,
  JustHappened,
  Offer,
  OfferCard,
} from "./feed"
import type { RankedEntry } from "./ranked"

const MINUTE = 60_000

const GAME_ID = "fixture-1"

/** SF has the ball: what each card's bite is about, unless a beat says. */
const SF_OFFENSE = { unit: "offense", side: "SF" } as const

/** One moment of the drive: what the screen shows, timed from `at`. */
type Beat = {
  readonly strip: string
  readonly cards: ReadonlyArray<readonly [ScenarioId, string]>
  /** What just happened, each `ago` milliseconds before the beat. */
  readonly happened: ReadonlyArray<
    Omit<JustHappened, "at"> & { readonly ago: number }
  >
}

/** The drive, beat by beat (GWB24). The first is the one fixtureFeed opens on. */
export const FIXTURE_DRIVE: readonly [Beat, ...Array<Beat>] = [
  // Before a snap.
  {
    strip: "Q2 8:42 · SF 17, SEA 13 · 3rd & 9 at the SEA 38",
    cards: [
      ["in.third-long", "3rd & 9 at the SEA 38"],
      ["in.play-call", "Shotgun, three wide"],
      ["in.sack", "Pressure off the edge"],
      ["in.penalty", "Flag on the last snap"],
      ["in.big-play", "Single-high safety"],
      ["in.red-zone", "Two first downs away"],
    ],
    happened: [
      {
        scenario: "in.big-play",
        context: "31-yard catch over the middle",
        ago: 0.5 * MINUTE,
        unit: SF_OFFENSE,
      },
      {
        scenario: "in.injury",
        context: "SEA corner down, now off",
        ago: 1.25 * MINUTE,
        unit: { unit: "defense", side: "SEA" },
      },
      {
        scenario: "in.kick",
        context: "SEA 44-yard field goal",
        ago: 2.5 * MINUTE,
        unit: { unit: "special-teams", side: "SEA" },
      },
    ],
  },
  // During the drive: the third down converted.
  {
    strip: "Q2 7:58 · SF 17, SEA 13 · 1st & 10 at the SEA 22",
    cards: [
      ["in.red-zone", "1st & 10 at the SEA 22"],
      ["in.play-call", "Under center, two tight ends"],
      ["in.sack", "Five-man rush"],
      ["in.penalty", "Holding on the edge"],
    ],
    happened: [
      {
        scenario: "in.third-long",
        context: "16-yard catch on 3rd & 9",
        ago: 0.25 * MINUTE,
        unit: SF_OFFENSE,
      },
    ],
  },
  // The big play.
  {
    strip: "Q2 7:31 · SF 23, SEA 13 · Extra point",
    cards: [
      ["in.two-point", "Going for two?"],
      ["in.kick", "Extra point from the 15"],
    ],
    happened: [
      {
        scenario: "in.big-play",
        context: "22-yard touchdown run",
        ago: 0.1 * MINUTE,
        unit: SF_OFFENSE,
      },
    ],
  },
  // The score.
  {
    strip: "Q2 7:25 · SF 24, SEA 13 · Kickoff",
    cards: [
      ["in.kick", "SF kicks off"],
      ["in.onside-kick", "Up 11, no reason to"],
    ],
    happened: [
      {
        scenario: "in.kick",
        context: "Extra point good",
        ago: 0.1 * MINUTE,
        unit: { unit: "special-teams", side: "SF" },
      },
    ],
  },
  // Halftime.
  {
    strip: "Halftime · SF 24, SEA 13",
    cards: [["in.halftime", "SF up 11 at the half"]],
    happened: [],
  },
]

/** A beat as home would offer it at `at`: ranked as its cards, in order. */
function offerOf(beat: Beat, index: number, at: number): Offer {
  const cards: ReadonlyArray<OfferCard> = beat.cards.map(
    ([scenario, context], rank) => ({ scenario, context, rank: rank + 1 })
  )
  const ranked: ReadonlyArray<RankedEntry> = [
    ...cards.map(({ scenario }) => ({
      scenario,
      tier: "now" as const,
      unit: SF_OFFENSE,
    })),
    { scenario: "pre.stakes", tier: "always", unit: null },
    { scenario: "post.pattern", tier: "always", unit: null },
  ]
  return {
    seq: 41 + index,
    gameId: GAME_ID,
    strip: beat.strip,
    cards,
    ranked,
    justHappened: beat.happened.map(({ ago, ...each }) => ({
      ...each,
      at: new Date(at - ago).toISOString(),
    })),
  }
}

/**
 * The made-up Sunday's feed, on `now`: it opens on the drive's first beat,
 * and `advance` moves it to the next, offered at that moment, until the
 * drive is over (false then).
 */
export function fixtureFeed(
  now: () => number = Date.now
): FeedPort & { readonly advance: () => boolean } {
  let beat = 0
  // The week, from the first watch: its games timed from then.
  let games: ReadonlyArray<Game> | null = null
  const listeners = createListeners()
  const weekFrom = (at: number): ReadonlyArray<Game> => {
    const iso = (ms: number): string => new Date(ms).toISOString()
    return [
      {
        id: GAME_ID,
        label: "SF vs SEA",
        want: "SF win",
        teams: { home: "SF", away: "SEA" },
        kickoff: iso(at - 70 * MINUTE),
      },
      {
        id: "fixture-2",
        label: "LAR at ARI",
        want: "LAR loss",
        kickoff: iso(at + 180 * MINUTE),
      },
    ]
  }
  const feed = (week: ReadonlyArray<Game>): Feed => ({
    games: week,
    link: "live",
    offsetMs: 0,
    offer: offerOf(FIXTURE_DRIVE[beat] ?? FIXTURE_DRIVE[0], beat, now()),
  })
  return {
    choose: () => undefined,
    watch(heard): () => void {
      const week = games ?? weekFrom(now())
      games = week
      heard(feed(week))
      return listeners.add(() => heard(feed(week)))
    },
    advance(): boolean {
      if (beat >= FIXTURE_DRIVE.length - 1) return false
      beat += 1
      listeners.notify()
      return true
    },
  }
}
