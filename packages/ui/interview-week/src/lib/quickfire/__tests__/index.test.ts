import { readFileSync } from "node:fs"
import { offer, readKey } from "@interview-week/lib/quickfire/key"
import {
  readSet,
  roundOf,
  setIdOf,
  SUBJECTS,
} from "@interview-week/lib/quickfire/set"
import { describe, expect, it } from "vitest"

const NOW = new Date("2027-01-12T12:00:00-08:00")

type Json = Record<string, unknown>
type Card = Json & { choices: Array<Json>; proof: Array<Json> }
type Written = { topic: string; cards: Array<Card> }

const SAMPLE = readFileSync(new URL("../sample.json", import.meta.url), "utf8")

/** The sample as written, fresh each time, so a test may change it. */
function sample(): Array<Written> {
  const sets: Array<Written> = JSON.parse(SAMPLE)
  return sets
}

const decision = {
  topic: "decisions",
  cards: [
    {
      kind: "decision",
      question: "A pull on a Jobs screen: what should it wait on?",
      choices: [
        { text: "Read the picks itself", right: true, why: "It ends sooner." },
        { text: "Wait on the lane", right: false, why: "It ends last." },
      ],
      concept: { id: "pull-waits", name: "What a pull waits on" },
      proof: { kind: "call", call: "C988", commit: "a".repeat(40) },
    },
  ],
}

const offered = (
  written: unknown
): Extract<ReturnType<typeof offer>, { ok: true }> => {
  const made = offer(written, NOW, "claude-routine")
  if (!made.ok) throw new Error(made.problems.join("\n"))
  return made
}

/** The sample's first Rust set, with its first card changed. */
function changed(change: (card: Card) => void): unknown {
  const [set] = sample()
  change(set!.cards[0]!)
  return set
}

const problemsOf = (written: unknown): string => {
  const made = offer(written, NOW, "claude-routine")
  return made.ok ? "" : made.problems.join("\n")
}

describe("the sample cards", () => {
  it("has a proved set for every subject", () => {
    expect(sample().map(({ topic }) => topic)).toEqual([...SUBJECTS])
  })

  it.each([...sample(), decision])(
    "offers $topic as a set and its key, which read back",
    (written) => {
      const { set, key } = offered(written)
      expect(set.id).toBe(`2027-w02-${written.topic}`)
      expect(readSet(JSON.parse(JSON.stringify(set)))).toEqual({
        ok: true,
        set,
      })
      expect(readKey(JSON.parse(JSON.stringify(key)), set)).toEqual({
        ok: true,
        key,
      })
      for (const [i, card] of written.cards.entries()) {
        const right = card.choices.find((choice) => choice["right"])
        const letter = key.answers[i]?.right
        expect(
          set.cards[i]?.choices.find(({ id }) => id === letter)?.text
        ).toBe(right?.["text"])
      }
    }
  )
})

describe("what the phone gets", () => {
  it.each([...sample(), decision])(
    "tells nothing of $topic's key",
    (written) => {
      const text = JSON.stringify(offered(written).set)
      for (const card of written.cards) {
        for (const { why } of card.choices) {
          expect(text).not.toContain(JSON.stringify(why).slice(1, -1))
        }
      }
      expect(text).not.toMatch(/"(?:right|why|whys|proof|concept|call)":/)
    }
  )

  it.each(["right", "why", "proof", "concept"])(
    "refuses a card that carries %s",
    (field) => {
      const { set } = offered(sample()[0])
      const [card, ...rest] = set.cards
      expect(
        readSet({ ...set, cards: [{ ...card, [field]: "A" }, ...rest] }).ok
      ).toBe(false)
    }
  )

  it("refuses the same card twice, and a day no week has", () => {
    const { set } = offered(sample()[0])
    const [card] = set.cards
    expect(readSet({ ...set, cards: [card, { ...card, id: "q2" }] })).toEqual({
      ok: false,
      problems: ["two of its cards ask the same"],
    })
    // Written twice, a card comes in two orders, since each is shuffled by its number.
    const [written] = sample()
    const twice = { ...written, cards: [written!.cards[0], written!.cards[0]] }
    expect(problemsOf(twice)).toContain("two of its cards ask the same")
    // The same words over other choices is another card.
    const other = {
      ...card,
      id: "q2",
      choices: card!.choices.map((each) => ({
        ...each,
        text: `${each.text}?`,
      })),
    }
    expect(readSet({ ...set, cards: [card, other] }).ok).toBe(true)
    expect(readSet({ ...set, opens: "1800-01-01T00:00:00Z" }).ok).toBe(false)
  })

  it("reads a week's later rounds, 2 to 7, by their own ids", () => {
    const { set } = offered(sample()[0])
    for (const round of [2, 3, 4, 5, 6, 7]) {
      const later = { ...set, id: `${set.id}-${round}` }
      expect(readSet(later)).toEqual({ ok: true, set: later })
      expect(roundOf(later)).toBe(round)
      expect(setIdOf("2027-w02", set.topic, round)).toBe(later.id)
    }
    expect(roundOf(set)).toBe(1)
    for (const round of ["0", "1", "8", "02", "2-2", "r2", ""])
      expect(readSet({ ...set, id: `${set.id}-${round}` }).ok).toBe(false)
  })

  it("refuses a choice that says whether it is right", () => {
    const { set } = offered(sample()[0])
    const [card, ...rest] = set.cards
    const choices = card!.choices.map((each) => ({ ...each, right: false }))
    expect(readSet({ ...set, cards: [{ ...card, choices }, ...rest] }).ok).toBe(
      false
    )
  })

  it("numbers the cards, so no name can hint", () => {
    const { set } = offered(sample()[0])
    expect(set.cards.map(({ id }) => id)).toEqual(["q1", "q2"])
  })

  it("orders the choices the same however they were written", () => {
    const [set] = sample()
    const flipped = {
      ...set,
      cards: set!.cards.map((card) => ({
        ...card,
        choices: [...card.choices].reverse(),
      })),
    }
    expect(offered(flipped)).toEqual(offered(set))
  })
})

describe("a card that can't be offered", () => {
  const cases: Array<[string, (card: Card) => void, string]> = [
    ["no proof", (card): void => void (card.proof = []), "no proof"],
    [
      "two right choices",
      (card): void => {
        card.choices[1]!["right"] = true
      },
      "exactly one choice is right",
    ],
    [
      "a run of other code",
      (card): void => {
        card.proof[0]!["program"] = "fn main() {}"
      },
      "isn't of the code it shows",
    ],
    [
      "a run that was stopped",
      (card): void => {
        card.proof[0]!["run"] = {
          outcome: "stopped",
          toolchain: "1.100.1",
          compileStderr: "",
          why: "time",
          stdout: "",
          stderr: "",
        }
      },
      "shows nothing",
    ],
    [
      "another language's code",
      (card): void => {
        card["code"] = { language: "typescript", text: "fn main() {" }
      },
      "rust's code is rust",
    ],
    [
      "another subject's run",
      (card): void => {
        card.proof[0]!["react"] = "19.2.8"
      },
      "a react run doesn't prove rust",
    ],
    [
      "someone else's page",
      (card): void => {
        card.proof = [
          {
            kind: "docs",
            url: "https://example.com/rust",
            version: "1",
            says: "It says so on this page.",
          },
        ]
      },
      "isn't rust's own docs",
    ],
    [
      "another subject",
      (card): void => {
        card["subject"] = "typescript"
      },
      "it isn't about rust",
    ],
    [
      "the same choice twice",
      (card): void => {
        card.choices[2]!["text"] = " Only the first,  of a and b"
      },
      "say the same",
    ],
    [
      "code too wide for the phone",
      (card): void => {
        card["code"] = { language: "rust", text: "/".repeat(41) }
      },
      "at most 12 lines of 40",
    ],
  ]
  it.each(cases)("%s", (_, change, problem) => {
    expect(problemsOf(changed(change))).toContain(problem)
  })
})

describe("a key", () => {
  it("is refused for another set, or with an answer missing or out of place", () => {
    const { set, key } = offered(sample()[0])
    const [first, ...rest] = key.answers
    const reads = [
      { ...key, set: "2027-w03-rust" },
      { ...key, answers: rest },
      { ...key, answers: [first, first, ...rest] },
      { ...key, answers: [{ ...first, right: "F" }, ...rest] },
      { ...key, answers: [{ ...first, whys: [] }, ...rest] },
    ].map((each) => readKey(each, set).ok)
    expect(reads).toEqual([false, false, false, false, false])
  })
})
