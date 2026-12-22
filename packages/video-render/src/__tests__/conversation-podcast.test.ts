import type { PodcastVersion } from "@video-render/conversation"
import {
  episodeTitle,
  heardTurnTakes,
  laidPodcast,
  PODCAST_POLICY,
  podcastPlan,
  shownWords,
  TITLE_MOST,
  type MadeTurn,
} from "@video-render/conversation-podcast"
import type { TimedWord } from "@video-render/cut-list"
import { describe, expect, it } from "vitest"

const VERSION: PodcastVersion = {
  n: 2,
  speakers: [
    { id: "tin", character: "tin-owlet", voice: { kind: "kokoro" } },
    {
      id: "coach",
      character: "tin-owlet",
      role: "coach",
      voice: { kind: "kokoro", id: "am_adam" },
    },
    { id: "mochi", character: "mochi", voice: { kind: "owner" } },
  ],
  turns: [
    { id: "k1", speaker: "tin", voice: "kokoro", said: "Who wins?" },
    {
      id: "o1",
      speaker: "mochi",
      voice: "owner",
      take: "take-a",
      span: { fromMs: 1_000, toMs: 4_000 },
      conditioning: { tempo: 1.2, loudnessLufs: -16, gapMostMs: 280 },
    },
    { id: "k2", speaker: "coach", voice: "kokoro", said: "Prove it." },
  ],
  answers: [],
}

const word = (text: string, startMs: number, endMs: number): TimedWord => ({
  text,
  startMs,
  endMs,
})

const MADE: ReadonlyArray<MadeTurn> = [
  { turn: "o1", ms: 2_000, words: [word("The", 100, 300)] },
  {
    turn: "k1",
    ms: 900,
    words: [word("Who", 0, 200), word("wins?", 250, 800)],
  },
  { turn: "k2", ms: 700, words: [word("Prove", 0, 300)] },
]

describe("podcastPlan: what the job makes of a version (HOST13)", () => {
  it("says each line in its speaker's voice, or the policy's, and conditions each span of the owner's", () => {
    expect(podcastPlan(VERSION, "kokoro")).toEqual({
      ok: true,
      value: {
        lines: [
          {
            turn: "k1",
            file: "turns/k1.wav",
            said: "Who wins?",
            voice: PODCAST_POLICY.kokoroVoice,
          },
          {
            turn: "k2",
            file: "turns/k2.wav",
            said: "Prove it.",
            voice: "am_adam",
          },
        ],
        spans: [
          {
            turn: "o1",
            file: "turns/o1.wav",
            take: "take-a",
            span: { fromMs: 1_000, toMs: 4_000 },
            conditioning: { tempo: 1.2, loudnessLufs: -16, gapMostMs: 280 },
          },
        ],
      },
    })
  })

  it("refuses a line voice home's speaker doesn't say yet, by name, and never falls back", () => {
    expect(podcastPlan(VERSION, "chatterbox-turbo")).toEqual({
      ok: false,
      problems: [
        "the lines are asked in chatterbox-turbo, and home's speaker says only kokoro until it takes chatterbox-turbo (#3661)",
      ],
    })
  })
})

describe("shownWords: an owner's turn shows the words the owner corrected", () => {
  const heard = [
    word("The", 0, 200),
    word("lion", 250, 500),
    word("moved", 550, 900),
  ]

  it("times the corrected words from what home heard, and keeps what home heard when nothing was corrected", () => {
    expect(
      shownWords({ shown: "The line moved" }, heard, 1_000).map((w) => w.text)
    ).toEqual(["The", "line", "moved"])
    expect(shownWords({ shown: "The line moved" }, heard, 1_000)[2]).toEqual(
      word("moved", 550, 900)
    )
    expect(shownWords({}, heard, 1_000)).toBe(heard)
  })

  it("is planned from a turn's corrected transcript", () => {
    const corrected: PodcastVersion = {
      ...VERSION,
      turns: VERSION.turns.map((t) =>
        t.voice === "owner" ? { ...t, transcript: "The line moved." } : t
      ),
    }
    const plan = podcastPlan(corrected, "kokoro")
    if (!plan.ok) throw new Error(plan.problems.join("\n"))
    expect(plan.value.spans[0]?.shown).toBe("The line moved.")
  })
})

describe("laidPodcast: the turns end to end, on the podcast's clock", () => {
  it("lays the turns in the version's order, a gap between each, each word with who says it", () => {
    const laid = laidPodcast(VERSION, "kokoro", MADE)
    if (!laid.ok) throw new Error(laid.problems.join("\n"))
    const gap = PODCAST_POLICY.gapMs
    expect(laid.value.ms).toBe(900 + gap + 2_000 + gap + 700)
    expect(
      laid.value.turns.map((t) => [t.turn, t.speaker, t.startMs, t.endMs])
    ).toEqual([
      ["k1", "tin", 0, 900],
      ["o1", "mochi", 900 + gap, 2_900 + gap],
      ["k2", "coach", 2_900 + 2 * gap, 3_600 + 2 * gap],
    ])
    expect(laid.value.turns[1]?.words).toEqual([
      word("The", 1_000 + gap, 1_200 + gap),
    ])
    expect(laid.value.said).toEqual({ model: "kokoro" })
  })

  it("rests longer before a turn that asks, and as usual before the others", () => {
    const laid = laidPodcast(
      VERSION,
      "kokoro",
      MADE,
      new Map([
        ["k1", 1_500],
        ["o1", 900],
      ])
    )
    if (!laid.ok) throw new Error(laid.problems.join("\n"))
    expect(laid.value.turns.map((t) => t.startMs)).toEqual([
      0,
      900 + 900,
      900 + 900 + 2_000 + PODCAST_POLICY.gapMs,
    ])
  })

  it("lays each turn on its exact length, and ends nothing past the laid audio", () => {
    const quarters = MADE.map((m) => ({ ...m, ms: m.ms + 0.25 }))
    const laid = laidPodcast(VERSION, "kokoro", quarters)
    if (!laid.ok) throw new Error(laid.problems.join("\n"))
    const gap = PODCAST_POLICY.gapMs
    expect(laid.value.turns.map((t) => [t.startMs, t.endMs])).toEqual([
      [0, 900],
      [Math.round(900.25 + gap), Math.floor(2_900.5 + gap)],
      [Math.round(2_900.5 + 2 * gap), Math.floor(3_600.75 + 2 * gap)],
    ])
    expect(laid.value.ms).toBe(Math.floor(3_600.75 + 2 * gap))
  })

  it("names each turn whose audio wasn't made", () => {
    expect(laidPodcast(VERSION, "kokoro", MADE.slice(1))).toEqual({
      ok: false,
      problems: ["o1: its audio wasn't made"],
    })
  })
})

describe("heardTurnTakes: the podcast's turns, as the video plays them", () => {
  it("plays each turn's own file whole, its exact length floored to whole ms", () => {
    expect(heardTurnTakes([{ turn: "k1", ms: 900.75, words: [] }])).toEqual([
      { turn: "k1", file: "turns/k1.wav", inMs: 0, outMs: 900, words: [] },
    ])
  })

  it("plays each turn's own file whole, so the video says what was green-lit", () => {
    expect(heardTurnTakes(MADE)[1]).toEqual({
      turn: "k1",
      file: "turns/k1.wav",
      inMs: 0,
      outMs: 900,
      words: MADE[1]?.words,
    })
  })

  it("joins a hyphenated word the hearing split, and keeps a sign", () => {
    const said = (text: string, k: number): TimedWord => ({
      text,
      startMs: k * 100,
      endMs: k * 100 + 80,
    })
    const words = ["one", "-to", "-one", "at", "-5"].map(said)
    expect(heardTurnTakes([{ turn: "k1", ms: 600, words }])[0]?.words).toEqual([
      { text: "one-to-one", startMs: 0, endMs: 280 },
      said("at", 3),
      said("-5", 4),
    ])
  })
})

describe("episodeTitle: an episode's title, in the topic's own words", () => {
  it("is the topic's first sentence, whitespace made plain", () => {
    expect(
      episodeTitle("Does the 49ers offense have an author?  Week 12.")
    ).toBe("Does the 49ers offense have an author?")
    expect(episodeTitle("Week twelve\n pick-em")).toBe("Week twelve pick-em")
  })

  it("goes on past an abbreviation", () => {
    expect(episodeTitle("Why did the U.S. lose? It was close.")).toBe(
      "Why did the U.S. lose?"
    )
    expect(episodeTitle("Cuts, e.g. this one")).toBe("Cuts, e.g. this one")
    expect(episodeTitle('He said "go." Then it ended.')).toBe('He said "go."')
  })

  it("cuts a long one on a word, never inside a character, and says it was cut", () => {
    const title = episodeTitle(`${"word ".repeat(30)}end.`)
    expect(Array.from(title).length).toBeLessThanOrEqual(TITLE_MOST)
    expect(title.endsWith("word…")).toBe(true)
    const emoji = episodeTitle("🏈".repeat(70))
    expect(Array.from(emoji)).toHaveLength(TITLE_MOST)
    expect(Array.from(emoji).every((c) => c === "🏈" || c === "…")).toBe(true)
  })
})
