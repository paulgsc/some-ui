import type { Aligned } from "@video-render/aligned"
import { aligned } from "@video-render/aligned"
import { TimedWordSchema } from "@video-render/cut-list"
import type { HeardWord } from "@video-render/heard"
import { describe, expect, it } from "vitest"

/** A hearing: each word 400 ms, a 100 ms pause between. */
const hearing = (...words: ReadonlyArray<string>): ReadonlyArray<HeardWord> =>
  words.map((text, i) => ({ text, startMs: i * 500, endMs: i * 500 + 400 }))

/** `aligned`, held to its contract: every script word, in order, as caption words, never backwards. */
function align(
  script: string,
  heard: ReadonlyArray<HeardWord>,
  takeMs?: number
): Aligned {
  const got = aligned(script, heard, takeMs)
  expect(got.words.map((w) => w.text)).toEqual(
    script.split(/\s+/).filter((w) => w !== "")
  )
  got.words.forEach((w, k) => {
    expect(TimedWordSchema.safeParse(w).success).toBe(true)
    expect(w.startMs).toBeGreaterThanOrEqual(got.words[k - 1]?.endMs ?? 0)
  })
  return got
}

describe("a script timed from a hearing of its take", () => {
  it("takes the times of the heard words matched, a number however it is written", () => {
    const got = align(
      "Only nine percent of throws travel twenty-one yards.",
      hearing("Only", "9%", "of", "throws", "travel", "21", "yards.")
    )
    expect(got.differs).toEqual([])
    // One heard word shared by letters: 4 and 7 of 11.
    expect(got.words[1]).toEqual({ text: "nine", startMs: 500, endMs: 645 })
    expect(got.words[2]).toEqual({ text: "percent", startMs: 645, endMs: 900 })
    expect(got.words[6]).toEqual({
      text: "twenty-one",
      startMs: 2500,
      endMs: 2900,
    })
    expect(
      align("Only 9 % deep.", hearing("Only", "nine", "percent", "deep."))
        .differs
    ).toEqual([])
  })

  it("lays a misheard word in its place, and lists where the two differ, and when", () => {
    const got = align(
      "Bet one goes to the Owls.",
      hearing("That", "one", "goes", "to", "the", "Owls.")
    )
    expect(got.differs).toEqual([{ said: "Bet", heard: "That", atMs: 0 }])
    expect(got.words[0]).toEqual({ text: "Bet", startMs: 0, endMs: 400 })
  })

  it("shares an unheard run by letters between the words around it", () => {
    const got = align(
      "Here is a quietly said aside then done.",
      hearing("Here", "is", "then", "done.")
    )
    expect(got.words.find((w) => w.text === "quietly")?.endMs).toBeGreaterThan(
      got.words.find((w) => w.text === "a")?.endMs ?? 0
    )
    expect(got.differs).toEqual([
      { said: "a quietly said aside", heard: "", atMs: 900 },
    ])
  })

  it("times an unheard run from the take's start, and to its end when given", () => {
    const start = align("Well then bet one.", hearing("bet", "one."))
    expect(start.words[0]?.startMs).toBe(0)
    expect(start.words[1]?.endMs).toBe(0)
    const ends = align("Bet one goes deep.", hearing("Bet", "one"), 2_000)
    expect(ends.words.slice(2).map((w) => [w.startMs, w.endMs])).toEqual([
      [900, 1389],
      [1389, 2000],
    ])
  })

  it("lays a misheard run where the hearing heard it, never across silence", () => {
    const at = (text: string, startMs: number, endMs: number): HeardWord => ({
      text,
      startMs,
      endMs,
    })
    const start = align(
      "Bet one yard",
      [at("That", 2000, 2300), at("one", 2300, 2500), at("yard", 2500, 2800)],
      6_000
    )
    expect(start.words[0]).toEqual({ text: "Bet", startMs: 2000, endMs: 2300 })
    const end = align(
      "one yard",
      [at("one", 2300, 2500), at("yarn", 2500, 2800)],
      6_000
    )
    expect(end.words[1]).toEqual({ text: "yard", startMs: 2500, endMs: 2800 })
  })

  it("keeps extra heard words out of the script, and lists them", () => {
    const got = align("Bet one.", hearing("Okay", "so", "bet", "one."))
    expect(got.words[0]).toEqual({ text: "Bet", startMs: 1000, endMs: 1400 })
    expect(got.differs).toEqual([{ said: "", heard: "Okay so", atMs: 0 }])
  })

  it("doesn't count a filler as a difference, heard or not", () => {
    expect(
      align("On to bet five.", hearing("On", "to", "um", "bet", "five."))
        .differs
    ).toEqual([])
    expect(align("Um.", [], 500).differs).toEqual([])
  })

  it("holds a hearing whose times go back to the word before", () => {
    const back: ReadonlyArray<HeardWord> = [
      { text: "a", startMs: 1000, endMs: 1400 },
      { text: "b", startMs: 500, endMs: 900 },
      { text: "c", startMs: 1500, endMs: 1600 },
    ]
    expect(align("a b c", back).words[1]).toEqual({
      text: "b",
      startMs: 1400,
      endMs: 1400,
    })
  })

  it("differs whole when nothing was heard", () => {
    expect(align("Bet one.", [], 1_000).differs).toEqual([
      { said: "Bet one.", heard: "", atMs: 0 },
    ])
  })
})
