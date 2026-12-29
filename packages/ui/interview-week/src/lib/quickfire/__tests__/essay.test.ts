import { readFileSync } from "node:fs"
import {
  essayOwed,
  essayWeekOf,
  indexSets,
  quickfireEssay,
  WEEK_CARDS_MOST,
} from "@interview-week/lib/quickfire/essay"
import type {
  EssayOwed,
  QuickfireWords,
  SetRecord,
} from "@interview-week/lib/quickfire/essay"
import { offer } from "@interview-week/lib/quickfire/key"
import { QUIZ_MOST } from "@some-ui/burn-ins/contract"
import { estimatedCardsMs, QUICKFIRE_MOST_MS } from "@some-ui/video-render"
import type { CutList } from "@some-ui/video-render"
import { describe, expect, it } from "vitest"

const NOW = new Date("2027-01-12T12:00:00-08:00")

const text = (name: string): string =>
  readFileSync(new URL(name, import.meta.url), "utf8")

type Card = Record<string, unknown> & { proof: Array<object> }
type Written = { topic: string; cards: Array<Card> }
const SAMPLE: Array<Written> = JSON.parse(text("../sample.json"))
const WORDS: QuickfireWords = JSON.parse(text("../sample-words.json"))
/** The sample essay, kept as a showcase the video packages draw. */
const SHOWCASE: CutList = JSON.parse(
  text(
    "../../../../../../video-render/src/sample/videos/quickfire/cut-list.json"
  )
)

const offered = (
  written: unknown
): Extract<ReturnType<typeof offer>, { ok: true }> => {
  const made = offer(written, NOW, "claude-routine")
  if (!made.ok) throw new Error(made.problems.join("\n"))
  return made
}

const topicOf = (topic: string): Written | undefined =>
  SAMPLE.find((set) => set.topic === topic)
const RUST = offered(topicOf("rust"))
const TYPESCRIPT = offered(topicOf("typescript"))
type Made = typeof TYPESCRIPT

const AT = "2027-01-13T09:00:00-08:00"
type RecordCard = SetRecord["cards"][number]

/** Home's record of a set of two cards, closed. */
const record = (
  cards: ReadonlyArray<Partial<RecordCard>>,
  set = TYPESCRIPT.set
): SetRecord => ({
  set: set.id,
  opens: set.opens,
  due: set.due,
  closed: true,
  cards: set.cards.map(({ id }, i) => ({
    card: id,
    pick: null,
    takes: [],
    ...cards[i],
  })),
})

type Transcript = Parameters<typeof essayOwed>[0]["transcripts"][number]

const heard = (note: string, said: string, verdict?: string): Transcript => ({
  name: `transcript-${note}-1.json`,
  body: {
    schema: "some-ui.voice-transcript/1",
    note,
    text: said,
    ...(verdict === undefined ? {} : { verdict: { kind: verdict } }),
  },
})

type SetHeld = Parameters<typeof essayOwed>[0]["sets"][number]

/** A set as the essay is asked for it, home's record closed unless `held` says. */
const held = (
  made: Made,
  cards: ReadonlyArray<Partial<RecordCard>> = [],
  over: Partial<SetRecord> = {}
): SetHeld => ({
  set: made.set,
  key: made.key,
  record: { ...record(cards, made.set), ...over },
})

const owedOf = (
  sets: ReadonlyArray<SetHeld>,
  transcripts: ReadonlyArray<Transcript> = []
): ReturnType<typeof essayOwed> =>
  essayOwed({ week: "2027-w02", sets, transcripts })

const ready = (...args: Parameters<typeof owedOf>): EssayOwed => {
  const owed = owedOf(...args)
  if (!owed.ok) throw new Error(owed.why)
  return owed.essay
}

const essayOf = (
  owed: EssayOwed,
  words: unknown
): ReturnType<typeof quickfireEssay> =>
  quickfireEssay({
    owed,
    words,
    commit: "86ed76f",
    date: "2027-01-18",
    resumeEmployers: [],
  })

const made = (owed: EssayOwed, words: unknown): CutList => {
  const essay = essayOf(owed, words)
  if (!essay.ok) throw new Error(essay.problems.join("\n"))
  return essay.body
}

const problemsOf = (owed: EssayOwed, words: unknown): string => {
  const essay = essayOf(owed, words)
  return essay.ok ? "" : essay.problems.join("\n")
}

/** Everything a shot shows and says. */
const shotText = (cut: CutList, id: string): string =>
  JSON.stringify(cut.shots.find((s) => s.id === id))

const D = { choice: "D", at: "2027-01-13T08:00:00-08:00" }
const WRONG = { pick: D, takes: [{ take: "t1", recordedAt: AT }] }
const SAID = heard("t1", "I think it waits for each one, in order.")
/** The sample's week: a wrong pick with its reason on TypeScript's first card, and nothing else. */
const WEEK = [held(TYPESCRIPT, [WRONG]), held(RUST)]
/** The same with nothing said. */
const SILENT = [held(TYPESCRIPT), held(RUST)]
const FIRST = "typescript-q1"

/** The words with no reply, for a week with no reason said. */
const QUIET: QuickfireWords = {
  ...WORDS,
  sets: WORDS.sets.map(({ set, cards }) => ({
    set,
    cards: cards.map(({ reply: _reply, ...card }) => card),
  })),
}

describe("a closed week's essay", () => {
  it("asks, plays the owner's reason, then teaches, language by language, and is the showcase", () => {
    const owed = ready(WEEK, [SAID])
    const essay = essayOf(owed, WORDS)
    expect(essay.ok && [essay.name, essay.leftOut]).toEqual([
      "cards-essay-quickfire-2027-w02-2027-01-18.json",
      [],
    ])
    const cut = made(owed, WORDS)
    expect(cut.shots.map(({ id }) => id)).toEqual([
      "intro",
      "rust-q1",
      "rust-q1-answer",
      "rust-q2",
      "rust-q2-answer",
      "typescript-q1",
      "typescript-q1-why",
      "typescript-q1-answer",
      "typescript-q2",
      "typescript-q2-answer",
      "close",
    ])
    expect(shotText(cut, `${FIRST}-why`)).toContain('"take":"t1"')
    expect(cut).toEqual(SHOWCASE)
  })

  it("opens a chapter for each language, and only there", () => {
    const cut = made(ready(WEEK, [SAID]), WORDS)
    expect(
      cut.shots.flatMap(({ spoken }) =>
        spoken?.role === "scene" && spoken.chapter !== undefined
          ? [spoken.chapter]
          : []
      )
    ).toEqual(["Chapter 1. Rust.", "Chapter 2. TypeScript."])
  })

  it("names the week each essay's file is of", () => {
    expect(essayWeekOf("cards-essay-quickfire-2027-w02-2027-01-18.json")).toBe(
      "2027-w02"
    )
    expect(essayWeekOf("cards-essay-nixos-upgrade-2026-11-14.json")).toBeNull()
    expect(essayWeekOf("interview-essay-2027-w02.json")).toBeNull()
  })

  it("marks nothing of the answer or the pick on a card while it asks", () => {
    const cut = made(ready(WEEK, [SAID]), WORDS)
    for (const { set, cards } of WORDS.sets)
      for (const card of cards) {
        const asked = shotText(cut, `${set.slice(9)}-${card.card}`)
        expect(asked).toContain("Card ")
        expect(asked).not.toMatch(/"(?:right|picked|note|proof)"/)
        for (const { why, note } of card.choices) {
          expect(asked).not.toContain(why)
          expect(asked).not.toContain(note)
        }
      }
  })

  it("tells what is right, why, why each other choice isn't, and the proof", () => {
    const cut = made(ready(WEEK, [SAID]), WORDS)
    for (const [offer, words] of [
      [RUST, WORDS.sets[0]],
      [TYPESCRIPT, WORDS.sets[1]],
    ] as const)
      words?.cards.forEach((card, i) => {
        const id = `${offer.set.topic}-${card.card}-answer`
        const told = cut.shots.find((s) => s.id === id)
        const narration =
          told?.spoken?.role === "scene" ? told.spoken.narration : ""
        const right = offer.key.answers[i]?.right ?? "none"
        expect(narration).toContain(`The answer is ${right}:`)
        for (const { why } of card.choices) expect(narration).toContain(why)
        expect(narration).toContain(card.proof)
        expect(told?.burnIns[0]?.params).toMatchObject({ right })
      })
    expect(shotText(cut, `${FIRST}-answer`)).toContain(
      "Run with node 22.24.0: done, 100, 200, 300"
    )
    expect(shotText(cut, "typescript-q2-answer")).toContain("refused, TS2339")
  })

  it("teaches a card left alone as any other, and says nothing of it", () => {
    const cut = made(ready(SILENT), QUIET)
    expect(cut.shots.some((s) => s.spoken?.role === "spoken")).toBe(false)
    expect(shotText(cut, `${FIRST}-answer`)).not.toMatch(/picked|you said/i)
  })

  it("says a pick with no reason in words, and asks for a reason with no pick", () => {
    const picked = [held(TYPESCRIPT, [{ pick: D }]), held(RUST)]
    expect(shotText(made(ready(picked), QUIET), `${FIRST}-answer`)).toContain(
      "You picked D."
    )
    const spoken = [held(TYPESCRIPT, [{ takes: WRONG.takes }]), held(RUST)]
    expect(
      shotText(made(ready(spoken, [SAID]), WORDS), `${FIRST}-why`)
    ).toContain("What do you say?")
  })

  it("never puts a pick changed since to a reason said before it", () => {
    const later = { choice: "D", at: "2027-01-15T09:00:00-08:00" }
    const owed = ready(
      [held(TYPESCRIPT, [{ ...WRONG, pick: later }]), held(RUST)],
      [SAID]
    )
    expect(owed.sets[1]?.cards[0]?.reason).toMatchObject({ beforePick: true })
    const cut = made(owed, WORDS)
    expect(shotText(cut, `${FIRST}-why`)).toContain("What do you say?")
    expect(shotText(cut, `${FIRST}-answer`)).toContain("You picked D.")
    expect(
      shotText(made(ready(WEEK, [SAID]), WORDS), `${FIRST}-why`)
    ).toContain("You picked D. Why?")
  })

  it("clears up the wrong pick before the other choices", () => {
    const told = shotText(made(ready(WEEK, [SAID]), WORDS), `${FIRST}-answer`)
    expect(told.indexOf("Why not D")).toBeGreaterThan(-1)
    expect(told.indexOf("Why not D")).toBeLessThan(told.indexOf("Why not A"))
  })
})

describe("what an essay waits for", () => {
  const why = (...args: Parameters<typeof owedOf>): string => {
    const owed = owedOf(...args)
    return owed.ok ? "" : owed.why
  }

  it("never writes one while any set is open, since it tells the answers", () => {
    expect(
      why([held(TYPESCRIPT, [WRONG], { closed: false }), held(RUST)], [SAID])
    ).toContain("still open")
  })

  it("waits for the words of every take, and names those it has none for", () => {
    const owed = owedOf(WEEK)
    expect(owed.ok ? [] : owed.takes).toEqual(["t1"])
  })

  it("plays the newest take home could hear", () => {
    const takes = [
      { take: "t1", recordedAt: "2027-01-13T09:00:00-08:00" },
      // Later, though its text sorts earlier.
      { take: "t2", recordedAt: "2027-01-13T17:30:00Z" },
      { take: "t3", recordedAt: "2027-01-14T09:00:00-08:00" },
    ]
    const owed = ready(
      [held(TYPESCRIPT, [{ ...WRONG, takes }])],
      [
        SAID,
        heard("t2", "It drops the promise."),
        heard("t3", "mm hm", "garbled"),
      ]
    )
    expect(owed.sets[0]?.cards[0]?.reason).toMatchObject({
      kind: "take",
      take: "t2",
      transcript: "It drops the promise.",
    })
  })

  it("says a reason home couldn't make out, and plays none of it", () => {
    const cut = made(ready(WEEK, [heard("t1", "mm", "garbled")]), QUIET)
    expect(shotText(cut, `${FIRST}-answer`)).toContain("couldn't be made out")
    expect(JSON.stringify(cut)).not.toContain('"t1"')
    const silent = ready(WEEK, [heard("t1", "", "nothing_said")])
    expect(silent.sets[1]?.cards[0]?.reason).toEqual({ kind: "none" })
  })

  it("refuses what doesn't belong together", () => {
    expect(why([])).toContain("no set")
    expect(why([held(RUST), held(RUST)])).toContain("twice")
    const picked = { pick: { choice: "F", at: AT } }
    expect(why([held(RUST, [picked])])).toContain("doesn't have")
    expect(why([held(RUST, [], { set: "2027-w02-react" })])).toContain("record")
    expect(why([held(RUST, [], { cards: [] })])).toContain("no q1")
    const other = essayOwed({
      week: "2027-w03",
      sets: [held(RUST)],
      transcripts: [],
    })
    expect(other.ok ? "" : other.why).toContain("isn't 2027-w03's")
  })
})

describe("the model's words", () => {
  const owed = ready(WEEK, [SAID])
  type Words = QuickfireWords["sets"][number]["cards"][number]
  const changed = (
    change: (card: Words, words: QuickfireWords) => void
  ): string => {
    const words = structuredClone(WORDS)
    change(words.sets[1]!.cards[0]!, words)
    return problemsOf(owed, words)
  }

  it("are refused for a set, a card or a choice left out, or out of order", () => {
    expect(changed((_, w) => w.sets.reverse())).toContain("write each set once")
    expect(changed((_, w) => w.sets[1]!.cards.pop())).toContain("q1, q2")
    expect(changed((c) => c.choices.reverse())).toContain("A, B, C, D")
  })

  it("reply to a reason that was said, and only then", () => {
    expect(changed((c) => delete c.reply)).toContain("reply to it")
    expect(
      changed((_, w) => (w.sets[0]!.cards[0]!.reply = "Quite."))
    ).toContain("leave it out")
  })

  it.each([
    "You got 1 right.",
    "You got both right.",
    "You got two of the three right.",
    "Three of your four picks were right.",
    "You were right on every card.",
    "Your score is good.",
  ])("never keep a score: %s", (close) => {
    expect(changed((_, w) => (w.close = close))).toContain("keeps a score")
  })

  it.each([
    "You didn't answer two.",
    "You left the second card empty.",
    "The second card had no pick.",
  ])("never remark on a card left alone: %s", (close) => {
    expect(changed((_, w) => (w.close = close))).toContain("left alone")
  })

  it.each([
    "Each arm takes one out of two values.",
    "One out of three times, it is late.",
    "A score field on b is a string.",
    "You were right that it pauses, but only inside its callback.",
    "Both of the names are still good.",
  ])("may still teach: %s", (reply) => {
    expect(changed((c) => (c.reply = reply))).toBe("")
  })

  it("name no company, and tell no answer before it is told", () => {
    expect(changed((_, w) => (w.opening = "As asked at Stripe."))).toContain(
      "names Stripe"
    )
    expect(changed((c) => (c.ask = "The answer is C. Which?"))).toContain(
      "tells one"
    )
    expect(
      changed((c) => (c.choices[2]!.said = "done, the right answer: C"))
    ).toContain("tells one")
  })

  it("fit the card's notes, and its quiz card holds whatever a set may ask", () => {
    expect(
      changed((c) => (c.choices[0]!.note = "x".repeat(QUIZ_MOST.note + 1)))
    ).toContain("note")
    const card = SAMPLE[1]!.cards[0]!
    const refuses = (change: object): boolean =>
      !offer(
        { topic: "typescript", cards: [{ ...card, ...change }] },
        NOW,
        "claude-routine"
      ).ok
    const choice = (says: string): object => ({
      choices: [
        { text: says, right: true, why: "It is." },
        { text: "No", right: false, why: "It isn't." },
      ],
    })
    expect(refuses({ question: "q".repeat(QUIZ_MOST.title + 1) })).toBe(true)
    expect(refuses(choice("c".repeat(QUIZ_MOST.choice + 1)))).toBe(true)
    const code = (program: string): object => ({
      code: { language: "typescript", text: program },
      proof: [{ ...card.proof[0], program }],
    })
    expect(refuses(code("a".repeat(QUIZ_MOST.codeColumns)))).toBe(false)
    expect(refuses(code("a".repeat(QUIZ_MOST.codeColumns + 1)))).toBe(true)
    expect(
      refuses(
        code(
          Array(QUIZ_MOST.codeLines + 1)
            .fill("a")
            .join("\n")
        )
      )
    ).toBe(true)
    expect(refuses(code('log("→")'))).toBe(true)
  })
})

describe("the essay's length", () => {
  /** A TypeScript set of `cards` cards with `choices` choices each. */
  const set = (cards: number, choices = 4): Made => {
    const card = SAMPLE[1]!.cards[0]!
    return offered({
      topic: "typescript",
      cards: Array.from({ length: cards }, (_, i) => ({
        ...card,
        question: `Card ${i + 1}: what does this print?`,
        choices: Array.from({ length: choices }, (__, n) => ({
          text: `choice ${n}`,
          right: n === 0,
          why: "It is so.",
        })),
      })),
    })
  }

  const words = (n: number): string => Array(n).fill("words").join(" ")

  /** Each card's words, `n` of them as the budget counts: each `said` twice, the notes not at all. */
  const wordy = (owed: EssayOwed, n: number): QuickfireWords => ({
    week: owed.week,
    opening: words(40),
    sets: owed.sets.map(({ set: id, cards }) => ({
      set: id,
      cards: cards.map(({ card, reason }) => {
        const rest = n - 10 - card.choices.length * 8
        const each = Math.floor(rest / card.choices.length)
        return {
          card: card.id,
          ask: words(5),
          proof: words(5 + (rest - each * card.choices.length)),
          ...(reason.kind === "take" ? { reply: words(3) } : {}),
          choices: card.choices.map(({ id: letter }) => ({
            id: letter,
            said: words(4),
            why: words(each - (reason.kind === "take" ? 1 : 0)),
            note: "why",
          })),
        }
      }),
    })),
    close: words(40),
  })

  /** A set with a take of `ms` on every card. */
  const spoken = (offer: Made, ms: number): EssayOwed =>
    ready(
      [
        held(
          offer,
          offer.set.cards.map(({ id }) => ({
            pick: { choice: "B", at: "2027-01-13T08:00:00-08:00" },
            takes: [{ take: `take-${id}`, recordedAt: AT }],
          }))
        ),
      ],
      offer.set.cards.map(({ id }, i) => ({
        name: `transcript-take-${id}-1.json`,
        body: {
          schema: "some-ui.voice-transcript/1",
          note: `take-${id}`,
          text: "Because.",
          // Each a little longer than the last, so the longest is one card's.
          words: [{ text: "Because.", startMs: 0, endMs: ms + i, p: 0.9 }],
        },
      }))
    )

  it.each(
    [1, 2, 4, 8, WEEK_CARDS_MOST].flatMap((cards) =>
      [2, 4, 6].map((choices) => [cards, choices] as const)
    )
  )(
    "holds words written to the budget: %i cards of %i choices",
    (cards, choices) => {
      for (const owed of [
        ready([held(set(cards, choices))]),
        spoken(set(cards, choices), 20_000),
      ])
        expect(problemsOf(owed, wordy(owed, owed.wordsPerCard))).toBe("")
    }
  )

  it("refuses teaching that runs past its share, and more cards than a week holds", () => {
    const owed = ready([held(set(WEEK_CARDS_MOST))])
    expect(problemsOf(owed, wordy(owed, owed.wordsPerCard + 40))).toContain(
      "the teaching at most 14"
    )
    const react = offered(topicOf("react"))
    const many = owedOf([held(set(WEEK_CARDS_MOST)), held(react)])
    expect(many.ok ? "" : many.why).toContain("at most 12")
  })

  it("leaves out the longest takes whole when they run long, says so, and still teaches", () => {
    const owed = spoken(set(WEEK_CARDS_MOST), 60_000)
    const essay = essayOf(owed, wordy(owed, owed.wordsPerCard))
    if (!essay.ok) throw new Error(essay.problems.join("\n"))
    // The longest are the last cards'.
    expect(essay.leftOut.length).toBeGreaterThan(0)
    expect(essay.leftOut[0]).toBe("take-q12")
    const plays = JSON.stringify(essay.body)
    for (const { id } of set(WEEK_CARDS_MOST).set.cards) {
      const out = essay.leftOut.includes(`take-${id}`)
      expect(plays.includes(`"take":"take-${id}"`)).toBe(!out)
      const told = shotText(essay.body, `typescript-${id}-answer`)
      expect(told.includes("left out to keep this essay to its time")).toBe(out)
      expect(told).toContain("The answer is")
    }
    // What is left fits twenty minutes, each take counted whole.
    const kept = WEEK_CARDS_MOST - essay.leftOut.length
    expect(estimatedCardsMs(essay.body) + kept * 60_000).toBeLessThanOrEqual(
      QUICKFIRE_MOST_MS
    )
    expect(
      essayOf(spoken(set(3), 60_000), wordy(spoken(set(3), 60_000), 200))
    ).toMatchObject({ ok: true, leftOut: [] })
  })
})

describe("home's quickfire index", () => {
  const index = (
    sets: ReadonlyArray<unknown>,
    routine = "quickfire"
  ): unknown => ({
    schema: "some-ui.routine-index/1",
    routine,
    asOf: null,
    sets,
  })

  it("lists each set it can read, and nothing of another routine's", () => {
    const kept = record([WRONG])
    const [first, ...rest] = kept.cards
    const asHome = {
      ...kept,
      cards: [
        {
          ...first,
          kind: "knowledge",
          pick: { ...D, receivedAt: AT },
          picks: [{ ...D, receivedAt: AT }],
        },
        ...rest,
      ],
    }
    expect(indexSets(index([asHome, { set: 1 }]))).toEqual([kept])
    expect(indexSets(index([asHome], "rust"))).toEqual([])
    expect(indexSets(null)).toEqual([])
  })
})
