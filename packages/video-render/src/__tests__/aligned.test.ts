import { aligned } from "@video-render/aligned"
import type { HeardWord } from "@video-render/heard"
import { describe, expect, it } from "vitest"

/** A hearing: each word 400 ms, a 100 ms pause between. */
const hearing = (...words: ReadonlyArray<string>): ReadonlyArray<HeardWord> =>
  words.map((text, i) => ({ text, startMs: i * 500, endMs: i * 500 + 400 }))

describe("a script timed from a hearing of its take", () => {
  it("keeps the script's words, with the times of the heard words they matched", () => {
    const got = aligned(
      "Only nine percent of throws travel deep.",
      hearing("Only", "9%", "of", "throws", "travel", "deep.")
    )
    expect(got.differs).toEqual([])
    expect(got.words.map((w) => w.text)).toEqual([
      "Only",
      "nine",
      "percent",
      "of",
      "throws",
      "travel",
      "deep.",
    ])
    // One heard word, shared by letters: 4 and 7 of 11.
    expect(got.words[1]).toEqual({ text: "nine", startMs: 500, endMs: 645 })
    expect(got.words[2]).toEqual({ text: "percent", startMs: 645, endMs: 900 })
    expect(got.words[6]).toEqual({ text: "deep.", startMs: 2500, endMs: 2900 })
  })

  it("lays a misheard word in its place, and lists where the two differ", () => {
    const got = aligned(
      "Bet one goes to the Owls.",
      hearing("That", "one", "goes", "to", "the", "Owls.")
    )
    expect(got.differs).toEqual([{ said: "Bet", heard: "That" }])
    expect(got.words.map((w) => w.text)).toEqual([
      "Bet",
      "one",
      "goes",
      "to",
      "the",
      "Owls.",
    ])
    expect(got.words[0]).toEqual({ text: "Bet", startMs: 0, endMs: 500 })
  })

  it("shares an unheard stretch by letters, in order, never backwards", () => {
    const got = aligned(
      "Here is a quietly said aside then done.",
      hearing("Here", "is", "then", "done.")
    )
    const times = got.words.map((w) => [w.startMs, w.endMs])
    for (const [k, [start = 0, end = 0]] of times.entries()) {
      expect(end).toBeGreaterThanOrEqual(start)
      if (k > 0) expect(start).toBeGreaterThanOrEqual(times[k - 1]?.[1] ?? 0)
    }
    expect(got.words.find((w) => w.text === "quietly")?.endMs).toBeGreaterThan(
      got.words.find((w) => w.text === "a")?.endMs ?? 0
    )
    expect(got.differs).toEqual([{ said: "a quietly said aside", heard: "" }])
  })

  it("doesn't count a filler as a difference", () => {
    expect(
      aligned("On to bet five.", hearing("On", "to", "um", "bet", "five."))
        .differs
    ).toEqual([])
  })

  it("times nothing and differs whole when nothing was heard", () => {
    expect(aligned("Bet one.", [])).toEqual({
      words: [],
      differs: [{ said: "Bet one.", heard: "" }],
    })
  })

  it("is the same for the same script and hearing", () => {
    const h = hearing("Seventeenth", "of", "twenty-eight")
    expect(aligned("Seventeenth of twenty-eight.", h)).toEqual(
      aligned("Seventeenth of twenty-eight.", h)
    )
  })
})
