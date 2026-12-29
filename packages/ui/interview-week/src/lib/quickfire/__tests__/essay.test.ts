import { readFileSync } from "node:fs"
import {
  essayOwed,
  essaySetOf,
  indexSets,
  quickfireEssay,
} from "@interview-week/lib/quickfire/essay"
import type {
  EssayOwed,
  QuickfireWords,
  SetRecord,
} from "@interview-week/lib/quickfire/essay"
import { offer } from "@interview-week/lib/quickfire/key"
import { QUIZ_MOST } from "@some-ui/burn-ins/contract"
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

const TYPESCRIPT = offered(SAMPLE.find(({ topic }) => topic === "typescript"))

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

const owedOf = (
  held: SetRecord,
  transcripts: ReadonlyArray<Transcript> = [],
  made = TYPESCRIPT
): ReturnType<typeof essayOwed> =>
  essayOwed({
    set: made.set,
    key: made.key,
    record: held,
    transcripts,
  })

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

const WRONG = { pick: { choice: "D" }, takes: [{ take: "t1", recordedAt: AT }] }
const SAID = heard("t1", "I think it waits for each one, in order.")

/** The words with no reply, for a set with no reason said. */
const QUIET: QuickfireWords = {
  ...WORDS,
  cards: WORDS.cards.map(({ reply: _reply, ...card }) => card),
}

describe("a closed set's essay", () => {
  it("asks, plays the owner's reason, then teaches, and is the showcase", () => {
    const owed = ready(record([WRONG]), [SAID])
    const essay = essayOf(owed, WORDS)
    expect(essay.ok && essay.name).toBe(
      "cards-essay-quickfire-2027-w02-typescript-2027-01-18.json"
    )
    const cut = made(owed, WORDS)
    expect(cut.shots.map(({ id }) => id)).toEqual([
      "intro",
      "q1",
      "q1-why",
      "q1-answer",
      "q2",
      "q2-answer",
      "close",
    ])
    expect(shotText(cut, "q1-why")).toContain('"take":"t1"')
    expect(cut).toEqual(SHOWCASE)
  })

  it("names the set each essay's file is of", () => {
    expect(
      essaySetOf("cards-essay-quickfire-2027-w02-typescript-2027-01-18.json")
    ).toBe("2027-w02-typescript")
    expect(essaySetOf("interview-essay-2027-w02.json")).toBeNull()
  })

  it("says nothing of the answer or the pick while it asks", () => {
    const cut = made(ready(record([WRONG]), [SAID]), WORDS)
    for (const card of WORDS.cards) {
      const asked = shotText(cut, card.card)
      expect(asked).not.toMatch(/"(?:right|picked|note|proof)"/)
      for (const { why, note } of card.choices) {
        expect(asked).not.toContain(why)
        expect(asked).not.toContain(note)
      }
    }
  })

  it("tells what is right, why, why each other choice isn't, and the proof", () => {
    const cut = made(ready(record([WRONG]), [SAID]), WORDS)
    WORDS.cards.forEach((card, i) => {
      const told = cut.shots.find((s) => s.id === `${card.card}-answer`)
      const narration =
        told?.spoken?.role === "scene" ? told.spoken.narration : ""
      const right = TYPESCRIPT.key.answers[i]?.right ?? "none"
      expect(narration).toContain(`The answer is ${right}:`)
      for (const { why } of card.choices) expect(narration).toContain(why)
      expect(narration).toContain(card.proof)
      expect(told?.burnIns[0]?.params).toMatchObject({ right })
    })
    expect(shotText(cut, "q1-answer")).toContain(
      "Run with node 22.24.0: done, 100, 200, 300"
    )
    expect(shotText(cut, "q2-answer")).toContain("refused, TS2339")
  })

  it("teaches a card left alone as any other, and says nothing of it", () => {
    const cut = made(ready(record([])), QUIET)
    expect(cut.shots.some((s) => s.spoken?.role === "spoken")).toBe(false)
    expect(shotText(cut, "q1-answer")).not.toContain("picked")
    expect(shotText(cut, "q1-answer")).not.toMatch(/you (?:didn|picked)/i)
  })

  it("says a pick with no reason in words, and a reason with no pick is still asked for", () => {
    const pickOnly = made(ready(record([{ pick: { choice: "D" } }])), QUIET)
    expect(shotText(pickOnly, "q1-answer")).toContain("You picked D.")
    const cut = made(ready(record([{ takes: WRONG.takes }]), [SAID]), WORDS)
    expect(shotText(cut, "q1-why")).toContain("What do you say?")
  })

  it("clears up the wrong pick before the other choices", () => {
    const cut = made(ready(record([WRONG]), [SAID]), WORDS)
    const told = shotText(cut, "q1-answer")
    expect(told.indexOf("Why not D")).toBeGreaterThan(-1)
    expect(told.indexOf("Why not D")).toBeLessThan(told.indexOf("Why not A"))
  })
})

describe("what an essay waits for", () => {
  it("never writes one while the week is open, since it tells the answers", () => {
    const owed = owedOf({ ...record([WRONG]), closed: false }, [SAID])
    expect(owed.ok ? "" : owed.why).toContain("still open")
  })

  it("waits for the words of every take, and names those it has none for", () => {
    const owed = owedOf(record([WRONG]))
    expect(owed.ok ? [] : owed.takes).toEqual(["t1"])
  })

  it("plays the newest take home could hear", () => {
    const takes = [
      { take: "t1", recordedAt: "2027-01-13T09:00:00-08:00" },
      // Later, though its text sorts earlier.
      { take: "t2", recordedAt: "2027-01-13T17:30:00Z" },
      { take: "t3", recordedAt: "2027-01-14T09:00:00-08:00" },
    ]
    const owed = ready(record([{ ...WRONG, takes }]), [
      SAID,
      heard("t2", "It drops the promise."),
      heard("t3", "mm hm", "garbled"),
    ])
    expect(owed.cards[0]?.reason).toEqual({
      kind: "take",
      take: "t2",
      transcript: "It drops the promise.",
    })
  })

  it("says a reason home couldn't make out, and plays none of it", () => {
    const owed = ready(record([WRONG]), [heard("t1", "mm", "garbled")])
    const cut = made(owed, QUIET)
    expect(shotText(cut, "q1-answer")).toContain("couldn't be made out")
    expect(JSON.stringify(cut)).not.toContain('"t1"')
    const silent = ready(record([WRONG]), [heard("t1", "", "nothing_said")])
    expect(silent.cards[0]?.reason).toEqual({ kind: "none" })
  })

  it("refuses a pick the card doesn't have, and another set's record", () => {
    expect(owedOf(record([{ pick: { choice: "F" } }])).ok).toBe(false)
    expect(owedOf({ ...record([]), set: "2027-w02-rust" }).ok).toBe(false)
  })
})

describe("the model's words", () => {
  const owed = ready(record([WRONG]), [SAID])
  const changed = (change: (words: QuickfireWords) => void): string => {
    const words = structuredClone(WORDS)
    change(words)
    return problemsOf(owed, words)
  }

  it("are refused for a card or a choice left out, or out of order", () => {
    expect(changed((w) => w.cards.pop())).toContain("q1, q2")
    expect(changed((w) => w.cards[0]!.choices.reverse())).toContain(
      "A, B, C, D"
    )
  })

  it("reply to a reason that was said, and only then", () => {
    expect(changed((w) => delete w.cards[0]!.reply)).toContain("reply to it")
    expect(changed((w) => (w.cards[1]!.reply = "Quite."))).toContain(
      "leave it out"
    )
  })

  it("never keep a score, remark on a card left alone, or name a company", () => {
    expect(changed((w) => (w.close = "You got 1 right."))).toContain("score")
    expect(changed((w) => (w.close = "That is 6 out of 8."))).toContain("score")
    expect(changed((w) => (w.close = "You didn't answer two."))).toContain(
      "left alone"
    )
    expect(changed((w) => (w.opening = "As asked at Stripe."))).toContain(
      "names Stripe"
    )
  })

  it("fit the card's notes, and its quiz card holds whatever a set may ask", () => {
    expect(
      changed((w) => (w.cards[0]!.choices[0]!.note = "x".repeat(71)))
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

  it("stay within the essay's length for a full set of twelve", () => {
    const card = SAMPLE[1]!.cards[0]!
    const full = offered({
      topic: "typescript",
      cards: Array.from({ length: 12 }, (_, i) => ({
        ...card,
        question: `Card ${i + 1}: what does this print?`,
      })),
    })
    const twelve = ready(record([], full.set), [], full)
    const wordy = (n: number): QuickfireWords => ({
      set: full.set.id,
      opening: "Twelve cards.",
      cards: full.set.cards.map(({ id, choices }) => ({
        card: id,
        ask: "What does it print?",
        proof: "It ran.",
        choices: choices.map((choice) => ({
          id: choice.id,
          said: "this",
          why: Array(Math.floor(n / choices.length))
            .fill("word")
            .join(" "),
          note: "why",
        })),
      })),
      close: "Come back.",
    })
    // Each card's other fields take ten words.
    expect(problemsOf(twelve, wordy(twelve.wordsPerCard - 10))).toBe("")
    expect(problemsOf(twelve, wordy(twelve.wordsPerCard + 60))).toContain(
      "minutes"
    )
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
    const held = record([WRONG])
    const [first, ...rest] = held.cards
    const asHome = {
      ...held,
      cards: [
        {
          ...first,
          kind: "knowledge",
          pick: { choice: "D", at: AT, receivedAt: AT },
          picks: [{ choice: "D", at: AT, receivedAt: AT }],
        },
        ...rest,
      ],
    }
    expect(indexSets(index([asHome, { set: 1 }]))).toEqual([held])
    expect(indexSets(index([asHome], "rust"))).toEqual([])
    expect(indexSets(null)).toEqual([])
  })
})
