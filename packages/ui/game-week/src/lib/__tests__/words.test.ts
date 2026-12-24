/**
 * The recorder speaks in the person's terms: what is kept where, never the
 * machinery behind it (CLAUDE.md, "State in the person's terms").
 */
import type { FeedLink } from "@game-week/lib/feed"
import { MODES } from "@game-week/lib/modes"
import {
  ago,
  gameLabel,
  keptLine,
  MINUTE_LINE,
  MISSED_WORDS,
  missedHead,
  MODE_WORDS,
  noGamesLine,
  noOfferLine,
  NOTICES,
  outboxLine,
  TIER_TITLES,
  unitLine,
  wantLine,
  WORDS,
} from "@game-week/lib/words"
import { UNITS } from "@some-ui/game-scenarios"
import { describe, expect, it } from "vitest"

const MACHINERY =
  /\b(grant|consent|scope|sync\w*|server|request|response|status|error|api|http\w*|https?:|\d{3}\b|token|queue|retry|null|undefined|lane|pull\w*|outbox|upload\w*|socket|offset|seq|catalog|fixture|feed|store|idb|indexeddb|blob)\b/i

const LINKS: ReadonlyArray<FeedLink> = [
  "asking",
  "live",
  "away",
  "not-following",
  "unpaired",
  "update",
]

/** Midday UTC: Oct 28 in every zone from UTC-12 to UTC+11. */
const ON_HOME_SINCE = Date.UTC(2026, 9, 28, 12)

const NONE = {
  notKept: 0,
  saved: 0,
  unread: { bites: 0, whole: 0 },
  waiting: 0,
  refused: 0,
  sending: true,
  onHome: null,
}

function everyPhrase(): Array<string> {
  const views = [0, 1, 2].flatMap((notKept) =>
    [0, 1, 2].flatMap((saved) =>
      [0, 1, 2].flatMap((unread) =>
        [0, 1, 3].flatMap((waiting) =>
          [0, 1, 2].flatMap((refused) =>
            [true, false].flatMap((sending) =>
              [0, 1, 12].map((count) =>
                outboxLine({
                  notKept,
                  saved,
                  unread: { bites: unread, whole: unread === 2 ? 1 : 0 },
                  waiting,
                  refused,
                  sending,
                  onHome: count === 0 ? null : { count, since: ON_HOME_SINCE },
                })
              )
            )
          )
        )
      )
    )
  )
  const { yourTakes, aboutTeam, legendLede, ...fixed } = WORDS
  return [
    ...Object.values(fixed),
    legendLede(true),
    legendLede(false),
    yourTakes(true),
    yourTakes(false),
    aboutTeam("CHI"),
    ...Object.values(NOTICES),
    ...MODES.flatMap((mode) => [
      MODE_WORDS[mode].name,
      MODE_WORDS[mode].lede,
      ...MODE_WORDS[mode].rows,
    ]),
    MINUTE_LINE,
    keptLine(4_200),
    ago(40_000),
    ago(150_000),
    ...LINKS.flatMap((link) => [
      noOfferLine(link),
      noGamesLine(link, "none"),
      noGamesLine(link, "over"),
    ]),
    gameLabel("SF", "SEA"),
    wantLine("SF"),
    ...Object.values(TIER_TITLES),
    ...UNITS.flatMap((unit) => [
      unitLine({ unit, side: "CHI" }),
      unitLine({ unit, side: null }),
    ]),
    ...views,
  ]
}

describe("the recorder's words", () => {
  it.each(everyPhrase())("names no machinery: %s", (phrase) => {
    expect(phrase).not.toMatch(MACHINERY)
  })

  it("says what isn't kept yet, what waits, and what home couldn't take, in counts", () => {
    const none = NONE
    expect(outboxLine(none)).toBe("")
    expect(outboxLine({ ...none, waiting: 1 })).toBe(
      "1 bite waits on this phone until home has it."
    )
    expect(outboxLine({ ...none, waiting: 3, refused: 2 })).toBe(
      "3 bites wait on this phone until home has them. Home couldn't take 2 bites. They stay on this phone."
    )
    expect(outboxLine({ ...none, waiting: 2, sending: false })).toMatch(
      /paired with home/
    )
    // Not known yet whether this phone sends: nothing said of pairing.
    expect(outboxLine({ ...none, waiting: 2, sending: null })).toBe(
      "2 bites wait on this phone."
    )
    expect(outboxLine({ ...none, unread: { bites: 1, whole: 0 } })).toBe(
      "This phone holds 1 bite it can't read. It stays here and doesn't go home."
    )
    expect(outboxLine({ ...none, unread: { bites: 0, whole: 1 } })).toBe(
      "Part of this phone's record of bites can't be read. It stays here and doesn't go home."
    )
    expect(outboxLine({ ...none, notKept: 2, waiting: 1 })).toBe(
      "2 bites are held only while the app is open. They go home if home is in reach; closing the app before then loses them. 1 bite waits on this phone until home has it."
    )
    // Not paired, a held one goes nowhere.
    expect(outboxLine({ ...none, notKept: 1, sending: false })).toBe(
      "1 bite is held only while the app is open: closing it loses the bite."
    )
    expect(outboxLine({ ...none, notKept: 1, saved: 1 })).toBe(
      "1 bite is held only while the app is open. It goes home if home is in reach; closing the app before then loses it. 1 bite is saved on this phone but isn't among your bites yet. It goes home as the others do."
    )
    expect(outboxLine({ ...none, saved: 2 })).toBe(
      "2 bites are saved on this phone but aren't among your bites yet. They go home as the others do."
    )
  })

  it("says how many bites are kept on home instead, and since when (#2080)", () => {
    const none = NONE
    expect(
      outboxLine({ ...none, onHome: { count: 1, since: ON_HOME_SINCE } })
    ).toBe("1 bite kept on home since Oct 28.")
    expect(
      outboxLine({
        ...none,
        waiting: 1,
        onHome: { count: 12, since: ON_HOME_SINCE },
      })
    ).toBe(
      "1 bite waits on this phone until home has it. 12 bites kept on home since Oct 28."
    )
  })

  it("says why nothing is offered live, in the person's terms", () => {
    expect(noOfferLine("away")).toBe(
      "Home is out of reach, so nothing is offered live. Say it first, or pick from every scenario. Your bites wait on this phone until home has them."
    )
    expect(noGamesLine("not-following", "none")).toMatch(
      /^Home isn't following games/
    )
    expect(noGamesLine("live", "over")).toBe(
      "This week's games are over. A bite said now is kept as one about a game today."
    )
    expect(gameLabel("SF", "SEA")).toBe("SEA at SF")
    expect([wantLine("SF"), wantLine(null)]).toEqual(["SF win", ""])
  })

  it("counts time the way the screen shows it", () => {
    expect(ago(40_000)).toBe("40 s ago")
    expect(ago(150_000)).toBe("2 min ago")
  })
})

describe("a big moment with no bite (GWB14 D15)", () => {
  const moment = {
    scenario: "in.turnover" as const,
    context: "CHI intercepted at the NE 40",
    at: "2026-10-23T01:10:00Z",
    playId: "1",
    period: 3,
    clock: "4:12",
  }

  it("heads it with its quarter and clock, as a matched bite's, then its scenario", () => {
    expect(MISSED_WORDS.noBite).toBe("No bite")
    expect(missedHead(moment)).toMatch(/^Q3 4:12 · \S/)
    expect(missedHead({ ...moment, period: 5 })).toMatch(/^OT 4:12 · /)
    expect(missedHead({ ...moment, period: null, clock: null })).not.toMatch(
      /^ · /
    )
    expect(missedHead({ ...moment, period: null })).toMatch(/^4:12 · /)
  })

  it("says no machinery", () => {
    expect(MISSED_WORDS.noBite).not.toMatch(MACHINERY)
    expect(missedHead(moment)).not.toMatch(MACHINERY)
  })
})
