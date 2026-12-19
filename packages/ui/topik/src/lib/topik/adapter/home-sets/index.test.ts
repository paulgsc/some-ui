import {
  createHomeSetsFeed,
  homeSetText,
  onHomeOnly,
  parseHomeSets,
  withLeft,
} from "@topik/lib/topik/adapter/home-sets"
import type { AddedSet } from "@topik/lib/topik/read-aloud/added-sets"
import { homeSet, intakeSet } from "@topik/lib/topik/read-aloud/added-sets"
import type { ReadAloudDeck } from "@topik/lib/topik/read-aloud/content"
import { describe, expect, it } from "vitest"

const deckOf = (id: string): ReadAloudDeck => ({
  id,
  title: `Set ${id}`,
  words: [
    { id: `${id}-juda`, lemma: "주다", gloss: "give" },
    { id: `${id}-keopi`, lemma: "커피", gloss: "coffee" },
  ],
  lines: [
    {
      id: `${id}-l`,
      level: 1,
      korean: "커피 주세요.",
      english: "Coffee, please.",
      words: [
        { wordId: `${id}-keopi`, surface: "커피", stemEnd: 2 },
        { wordId: `${id}-juda`, surface: "주세요", stemEnd: 1 },
      ],
    },
  ],
})

const setOf = (id: string, addedAt: string): AddedSet => ({
  deck: deckOf(id),
  addedAt,
  openedAt: null,
  archivedAt: null,
})

/** Home's answer, each body as the drain sent it (`homeSet`). */
const answerOf = (...sets: ReadonlyArray<AddedSet>): unknown => ({
  entries: sets.map((set, at) => ({
    key: set.deck.id,
    revision: at + 1,
    body: homeSet(set),
    written_at: set.addedAt,
  })),
})

describe("the word sets home keeps (KH4)", () => {
  it("reads each set back as the drain sent it", () => {
    const a = setOf("a", "2026-12-01T00:00:00Z")
    expect(parseHomeSets(answerOf(a))).toEqual([a])
  })

  it("leaves out a body this build can't read, and reads no answer as none", () => {
    const a = setOf("a", "2026-12-01T00:00:00Z")
    const answer = {
      entries: [{ body: { deck: "no" } }, { body: homeSet(a) }],
    }
    expect(parseHomeSets(answer)).toEqual([a])
    expect(parseHomeSets({ files: [] })).toEqual([])
    expect(parseHomeSets(null)).toEqual([])
  })

  it("lists only what is not on this phone, newest first", () => {
    const a = setOf("a", "2026-12-01T00:00:00Z")
    const b = setOf("b", "2026-12-03T00:00:00Z")
    const c = setOf("c", "2026-12-02T00:00:00Z")
    expect(onHomeOnly([a, b, c], [a]).map((set) => set.deck.id)).toEqual([
      "b",
      "c",
    ])
    // A set that left this phone and is in home's answer too is listed once.
    expect(onHomeOnly([c, a, b, c], [a]).map((set) => set.deck.id)).toEqual([
      "b",
      "c",
    ])
  })

  it("keeps only the newest version of a set that left again", () => {
    const old = setOf("a", "2026-12-01T00:00:00Z")
    const fixed = { ...setOf("a", "2026-12-05T00:00:00Z"), openedAt: "x" }
    const b = setOf("b", "2026-12-02T00:00:00Z")
    const left = withLeft(withLeft([], [old, b]), [fixed])
    expect(left).toEqual([fixed, b])
    expect(onHomeOnly([...left, old], [])[1]).toEqual(b)
    expect(
      onHomeOnly([...left, old], []).filter((s) => s.deck.id === "a")
    ).toEqual([fixed])
  })

  it("brings a set back as the very deck the phone added", () => {
    const b = setOf("b", "2026-12-03T00:00:00Z")
    const intake = intakeSet(homeSetText(b), [], [])
    expect(intake.ok && intake.deck).toEqual(b.deck)
  })

  it("parses what the port answers", async () => {
    const a = setOf("a", "2026-12-01T00:00:00Z")
    const feed = createHomeSetsFeed({
      key: "pairing-1",
      list: () => Promise.resolve(answerOf(a)),
    })
    expect(feed.key).toBe("pairing-1")
    await expect(feed.list()).resolves.toEqual([a])
  })
})
