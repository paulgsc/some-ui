import { readFileSync } from "node:fs"
import { join } from "node:path"
import {
  replayConversation,
  type ConversationEvent,
  type ConversationSpeaker,
  type ConversationState,
  type ConversationTurn,
} from "@video-render/conversation"
import {
  CONVERSATION_SERIES,
  conversationCutLists,
  placeNotes,
  type ConversationCutInput,
  type ConversationCuts,
  type HeardTurnTake,
} from "@video-render/conversation-cut"
import type { TimedWord } from "@video-render/cut-list"
import { CUTS, type Cut } from "@video-render/cuts"
import { parseSeries, type Series } from "@video-render/series"
import { describe, expect, it } from "vitest"

const AT = "2026-12-06T10:00:00.000Z"

const SPEAKERS: ReadonlyArray<ConversationSpeaker> = [
  { id: "tin", character: "tin-owlet", voice: { kind: "kokoro" } },
  { id: "mochi", character: "mochi", voice: { kind: "owner" } },
]

const TURNS: ReadonlyArray<ConversationTurn> = [
  {
    id: "k1",
    speaker: "tin",
    voice: "kokoro",
    said: "What changed in week twelve?",
  },
  {
    id: "o1",
    speaker: "mochi",
    voice: "owner",
    take: "take-a",
    transcript: "The line moved, plainly.",
  },
  {
    id: "k2",
    speaker: "tin",
    voice: "kokoro",
    said: "So the line moved.",
  },
]

/** A conversation green-lit at version 1, with notes on two turns under an approved rule. */
const GREEN_LIT: ReadonlyArray<ConversationEvent> = [
  { event: "topic", by: "owner", at: AT, topic: { said: "Week twelve" } },
  { event: "point", by: "owner", at: AT, take: "take-a" },
  {
    event: "version",
    by: "agent",
    at: AT,
    version: { n: 1, speakers: [...SPEAKERS], turns: [...TURNS], answers: [] },
  },
  { event: "heard", by: "home", at: AT, version: 1, ms: 9_000 },
  { event: "green-light", by: "owner", at: AT, version: 1 },
  {
    event: "offer",
    by: "agent",
    at: AT,
    offer: {
      preview: "tint",
      about: "How a feeling tints a word",
      recommended: "gold",
      variants: [
        { variant: "gold", title: "Gold", callouts: ["Gold"], rule: "gold" },
        { variant: "red", title: "Red", callouts: ["Red"], rule: "red" },
      ],
    },
  },
  {
    event: "approve",
    by: "owner",
    at: AT,
    preview: "tint",
    chose: { kind: "variant", variant: "gold" },
  },
  {
    event: "notes",
    by: "agent",
    at: AT,
    turn: "k1",
    words: [{ at: 4, notes: [{ emotion: "curious", weight: 0.4 }] }],
    rules: ["gold"],
  },
  {
    event: "notes",
    by: "agent",
    at: AT,
    turn: "k1",
    // A later note on a word replaces the earlier one.
    words: [{ at: 4, notes: [{ emotion: "perplexed", weight: 0.9 }] }],
    rules: ["gold"],
  },
  {
    event: "notes",
    by: "agent",
    at: AT,
    turn: "o1",
    words: [
      { at: 3, stress: 0.8, notes: [{ emotion: "intuition", weight: 1 }] },
      { at: 0, stress: 0.2 },
    ],
    rules: ["gold"],
  },
]

function stateOf(events: ReadonlyArray<ConversationEvent>): ConversationState {
  const replayed = replayConversation(events)
  if (!replayed.ok) throw new Error(JSON.stringify(replayed.refusal))
  return replayed.state
}

/** Each word of `said`, 300 ms apart from 0, as home would time it. */
const timed = (said: string): HeardTurnTake["words"] =>
  said
    .split(/\s+/)
    .map((text, k) => ({ text, startMs: k * 300, endMs: k * 300 + 240 }))

const HEARD: ReadonlyArray<HeardTurnTake> = [
  {
    turn: "k1",
    file: "lines/k1.wav",
    inMs: 0,
    outMs: 1_600,
    words: timed("What changed in week twelve?"),
  },
  {
    // Home heard the take's words its own way: no comma, and "plain".
    turn: "o1",
    file: "takes/take-a.wav",
    inMs: 400,
    outMs: 2_100,
    words: timed("The line moved plainly"),
  },
  {
    turn: "k2",
    file: "lines/k2.wav",
    inMs: 0,
    outMs: 1_300,
    words: timed("So the line moved."),
  },
]

/** The series `cut` pins, as its sample keeps it. */
function seriesOf(cut: Cut): Series {
  const { id, version } = CONVERSATION_SERIES[cut]
  const parsed = parseSeries(
    JSON.parse(
      readFileSync(
        join(
          import.meta.dirname,
          `../sample/series/${id}/v${String(version)}.json`
        ),
        "utf8"
      )
    )
  )
  if (!parsed.ok) throw new Error(parsed.problems.join("\n"))
  return parsed.value
}

const SERIES: Readonly<Record<Cut, Series>> = {
  portrait: seriesOf("portrait"),
  landscape: seriesOf("landscape"),
}

const input = (
  over: Partial<ConversationCutInput> = {}
): ConversationCutInput => ({
  state: stateOf(GREEN_LIT),
  title: "Week twelve",
  series: SERIES,
  heard: HEARD,
  ...over,
})

function cutsOf(over: Partial<ConversationCutInput> = {}): ConversationCuts {
  const cut = conversationCutLists(input(over))
  if (!cut.ok) throw new Error(cut.problems.join("\n"))
  return cut.value
}

describe("conversationCutLists: a green-lit conversation as its two cuts (PDG2 d1)", () => {
  it("lays one scene per turn, in order, in every cut, each pinning its cut's series", () => {
    const { cuts } = cutsOf()
    for (const cut of CUTS) {
      expect(cuts[cut].shots.map((s) => s.id)).toEqual(["k1", "o1", "k2"])
      expect(cuts[cut].series).toEqual({
        id: input().series[cut].id,
        version: input().series[cut].version,
      })
      expect(cuts[cut].burnIns).toEqual([{ kind: "captions", params: {} }])
    }
  })

  it("draws the portrait cut in the cards layout", () => {
    expect(cutsOf().cuts.portrait.shots.map((s) => s.layout)).toEqual([
      "cards",
      "cards",
      "cards",
    ])
  })

  it("names who says each scene on its chip, and whose voice it is", () => {
    const { portrait } = cutsOf().cuts
    expect(
      portrait.shots.map((s) => [s.saidBy, s.speaker, s.voice, s.idea])
    ).toEqual([
      ["Tin Bird", "kokoro", "read", { origin: "agent" }],
      [
        "Mochi",
        undefined,
        "ad-lib",
        { origin: "you", from: { kind: "take", id: "take-a" } },
      ],
      ["Tin Bird", "kokoro", "read", { origin: "agent" }],
    ])
  })

  it("plays each turn's heard audio, held for its length and the policy's lead and tail", () => {
    const [, o1] = cutsOf().cuts.landscape.shots
    expect(o1?.take).toMatchObject({
      file: "takes/take-a.wav",
      inMs: 400,
      outMs: 2_100,
    })
    expect(o1?.durationMs).toBe(200 + 1_700 + 300)
  })

  it("shows a turn's scene through its rest, before its first word (C2744)", () => {
    const { shots } = cutsOf({
      rests: new Map([
        ["k1", 2_000],
        ["o1", 1_500],
        ["k2", 400],
      ]),
    }).cuts.landscape
    // The scene before ends with its 300 ms tail, so the rest is whole; the
    // first line has none, and none is shorter than the usual lead.
    expect(shots.map((s) => s.voiceInMs)).toEqual([200, 1_200, 200])
    expect(shots[1]?.durationMs).toBe(1_200 + 1_700 + 300)
  })

  it("tints each noted word with its latest feelings, on the word home heard", () => {
    const { cuts, unplaced } = cutsOf()
    const tinted = (
      id: string
    ): ReadonlyArray<readonly [string, TimedWord["notes"]]> =>
      (cuts.portrait.shots.find((s) => s.id === id)?.take?.words ?? []).map(
        (w) => [w.text, w.notes] as const
      )
    expect(tinted("k1")).toEqual([
      ["What", undefined],
      ["changed", undefined],
      ["in", undefined],
      ["week", undefined],
      ["twelve?", [{ emotion: "perplexed", weight: 0.9 }]],
    ])
    // "plainly." in the record is home's "plainly"; a note of stress alone tints nothing.
    expect(tinted("o1")).toEqual([
      ["The", undefined],
      ["line", undefined],
      ["moved", undefined],
      ["plainly", [{ emotion: "intuition", weight: 1 }]],
    ])
    expect(tinted("k2").every(([, notes]) => notes === undefined)).toBe(true)
    expect(unplaced).toEqual([])
  })

  it("says which notes found no word home heard", () => {
    const missing = HEARD.map((h) =>
      h.turn === "o1" ? { ...h, words: timed("The line moved") } : h
    )
    expect(cutsOf({ heard: missing }).unplaced).toEqual([
      "o1: word 3's feelings found no word home heard",
    ])
  })

  it("holds a script's card on until the cast has the screen, each scene picking its time up, and marks whose words aren't drawn (C2965, C2966)", () => {
    const card = {
      kind: "card",
      design: "key-v1",
      params: { headline: "The line moved" },
    }
    const staged = (cleared: ReadonlyArray<string>): ConversationCuts =>
      cutsOf({
        cards: [{ turn: "k1", card }],
        staging: {
          cleared: new Set(cleared),
          uncaptioned: new Set(["k1", "k2"]),
        },
      })
    for (const cut of CUTS) {
      const { shots } = staged([]).cuts[cut]
      const [k1, o1] = shots.map((s) => s.durationMs)
      expect(shots.map((s) => s.burnIns)).toEqual([
        [card],
        [{ ...card, fromMs: k1 }],
        [{ ...card, fromMs: (k1 ?? 0) + (o1 ?? 0) }],
      ])
      expect(shots.map((s) => s.captioned)).toEqual([false, undefined, false])
      const ended = staged(["o1"]).cuts[cut].shots
      expect(ended.map((s) => s.burnIns.length)).toEqual([1, 0, 0])
      // Unstaged, as home records it, a card is its own turn's and every word is drawn.
      const home = cutsOf({ cards: [{ turn: "k1", card }] }).cuts[cut].shots
      expect(home.map((s) => s.burnIns.length)).toEqual([1, 0, 0])
      expect(home.every((s) => s.captioned === undefined)).toBe(true)
    }
  })

  it("ends a held picture where the cast has the screen", () => {
    const { shots } = cutsOf({
      pictures: [
        { turn: "k1", picture: { kind: "still", source: "pictures/a.png" } },
      ],
      staging: { cleared: new Set(["k2"]), uncaptioned: new Set() },
    }).cuts.landscape
    expect(shots.map((s) => s.picture.kind)).toEqual(["still", "still", "card"])
  })

  it("shows a data card in the cards layout in both cuts (C1740)", () => {
    const card = { kind: "bars", params: { title: "Poles" } }
    const stamp = { sources: ["paulgsc/server@4466064"], date: "2026-12-06" }
    expect(
      conversationCutLists(input({ cards: [{ turn: "k2", card }] }))
    ).toMatchObject({
      ok: false,
      problems: [
        "portrait: k2: a card is stamped with the commits it was checked against; the cut list has no stamp",
        "landscape: k2: a card is stamped with the commits it was checked against; the cut list has no stamp",
      ],
    })
    const { cuts } = cutsOf({ cards: [{ turn: "k2", card }], stamp })
    for (const cut of CUTS) {
      const k2 = cuts[cut].shots.find((s) => s.id === "k2")
      expect(k2?.layout).toBe("cards")
      expect(k2?.burnIns).toEqual([card])
    }
    expect(cuts.landscape.shots.map((s) => s.layout)).toEqual([
      "sideline-talk",
      "sideline-talk",
      "cards",
    ])
  })

  it("holds a picture over the owner's turn in the cards layout, the window clear of the cast (#3827)", () => {
    const picture = { kind: "still", source: "stills/chart.png" } as const
    const { cuts } = cutsOf({ pictures: [{ turn: "k1", picture }] })
    for (const cut of CUTS) {
      expect(cuts[cut].shots.map((s) => s.picture)).toEqual([
        picture,
        picture,
        picture,
      ])
      expect(cuts[cut].shots.map((s) => s.layout)).toEqual([
        "cards",
        "cards",
        "cards",
      ])
    }
    expect(SERIES.landscape.windows.cards).toEqual({
      x: 330,
      y: 30,
      width: 1260,
      height: 760,
    })
  })

  it("walks the app beside its words in the 16:9 cut, and over a clear foot in the 9:16 (C2742)", () => {
    const { cuts } = cutsOf({
      pictures: [
        {
          turn: "k1",
          picture: {
            kind: "walk",
            walk: {
              schema: "some-ui.walk/1",
              app: "study",
              version: "abc",
              viewport: { width: 412, height: 732, scale: 3 },
              snips: [{ file: "snips/01.png", label: "Foyer", atMs: 0 }],
              taps: [],
              lengthMs: 1_000,
            },
            files: ["study-01.png"],
            aside: {
              kicker: "New",
              title: "One list",
              way: [],
              made: 0,
              here: 0,
            },
          },
        },
      ],
    })
    expect(cuts.landscape.shots[0]?.layout).toBe("beside")
    expect(cuts.landscape.shots[0]?.picture).toHaveProperty("variables.aside")
    expect(cuts.portrait.shots[0]?.layout).toBe("cards")
    expect(cuts.portrait.shots[0]?.picture).toHaveProperty(
      "variables.foot",
      0.35
    )
  })

  it("refuses a conversation that isn't green-lit", () => {
    expect(
      conversationCutLists(input({ state: stateOf(GREEN_LIT.slice(0, 4)) }))
    ).toEqual({
      ok: false,
      problems: [
        "the conversation isn't green-lit: only a green-lit one is cut",
      ],
    })
  })

  it("refuses what it can't lay, naming each", () => {
    const k1 = HEARD[0]
    if (k1 === undefined) throw new Error("no k1")
    const refused = conversationCutLists(
      input({
        series: { portrait: SERIES.landscape, landscape: SERIES.landscape },
        heard: [
          k1,
          { ...k1, turn: "k9" },
          { ...k1, outMs: 0 },
          ...HEARD.slice(2),
        ],
        cards: [
          { turn: "k9", card: { kind: "bars", params: {} } },
          { turn: "k2", card: { kind: "captions", params: {} } },
          { turn: "k2", card: { kind: "bars", params: {} } },
        ],
        pictures: [
          { turn: "k9", picture: { kind: "still", source: "a.png" } },
          { turn: "k2", picture: { kind: "promo", source: "b.mp4", ms: 0 } },
          { turn: "k2", picture: { kind: "still", source: "c.png" } },
        ],
      })
    )
    expect(refused).toEqual({
      ok: false,
      problems: [
        "portrait: its series conversation-wide v2 draws 1920x1080, and a portrait cut is 1080x1920",
        "o1: home heard nothing of this turn",
        "k9: the green-lit version has no such turn",
        "k1: it was heard twice",
        "k1: its audio ends before it starts",
        "k9: a card is shown on a turn the version doesn't have",
        "k2: a turn shows one card",
        "k2: captions isn't a data card",
        "k9: a picture is shown on a turn the version doesn't have",
        "k2: a turn starts one picture",
        "k9: a turn shows a card or a picture, not both",
        "k2: a turn shows a card or a picture, not both",
        "k2: its promo has no length",
      ],
    })
  })
})

describe("placeNotes", () => {
  const happy = { notes: [{ emotion: "happy" as const, weight: 1 }] }

  it("costs a word home heard differently only its own place", () => {
    const { words, unplaced } = placeNotes(
      ["the", "cat", "sat", "on", "the", "mat"],
      timed("a cat sat on the mat"),
      new Map([
        [0, { at: 0, ...happy }],
        [1, { at: 1, ...happy }],
      ])
    )
    expect(words.map((w) => w.notes !== undefined)).toEqual([
      false,
      true,
      false,
      false,
      false,
      false,
    ])
    expect(unplaced).toEqual([0])
  })

  it("compares words as said: a number, a percent, a hyphen", () => {
    const { words, unplaced } = placeNotes(
      ["a", "9%", "well-known", "edge"],
      timed("a nine percent well known edge"),
      new Map([
        [1, { at: 1, ...happy }],
        [2, { at: 2, ...happy }],
        [3, { at: 3, ...happy }],
      ])
    )
    expect(words.map((w) => w.notes !== undefined)).toEqual([
      false,
      true,
      false,
      true,
      false,
      true,
    ])
    expect(unplaced).toEqual([])
  })

  it("merges the feelings of several words home heard as one, each at its strongest", () => {
    const { words, unplaced } = placeNotes(
      ["well", "known"],
      timed("well-known"),
      new Map([
        [0, { at: 0, notes: [{ emotion: "happy" as const, weight: 0.4 }] }],
        [
          1,
          {
            at: 1,
            notes: [
              { emotion: "happy" as const, weight: 0.7 },
              { emotion: "curious" as const, weight: 0.2 },
            ],
          },
        ],
      ])
    )
    expect(words[0]?.notes).toEqual([
      { emotion: "happy", weight: 0.7 },
      { emotion: "curious", weight: 0.2 },
    ])
    expect(unplaced).toEqual([])
  })

  it("carries no note of stress alone, and reports none", () => {
    const { words, unplaced } = placeNotes(
      ["so", "it", "moved"],
      timed("it moved"),
      new Map([[0, { at: 0, stress: 0.9 }]])
    )
    expect(words.every((w) => w.notes === undefined)).toBe(true)
    expect(unplaced).toEqual([])
  })

  it("matches in order, so a repeated word takes its own place", () => {
    const heard = timed("the line and the line")
    const { words, unplaced } = placeNotes(
      ["the", "line", "and", "the", "line."],
      heard,
      new Map([[4, { at: 4, notes: [{ emotion: "happy", weight: 1 }] }]])
    )
    expect(words.map((w) => w.notes)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      [{ emotion: "happy", weight: 1 }],
    ])
    expect(unplaced).toEqual([])
  })
})
