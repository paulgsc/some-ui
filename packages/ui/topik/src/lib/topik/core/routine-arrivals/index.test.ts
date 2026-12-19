import type { RoutineFile } from "@topik/lib/topik/adapter/routine-files"
import { missingOf, scenesToTry } from "@topik/lib/topik/core/routine-arrivals"
import type { AddedSet } from "@topik/lib/topik/read-aloud/added-sets"
import type { ReadAloudDeck } from "@topik/lib/topik/read-aloud/content"
import { describe, expect, it } from "vitest"

const typed = (id: string): ReadAloudDeck => ({
  id,
  title: id,
  words: [{ id: `${id}-w`, lemma: "약속", gloss: "plans" }],
  lines: [
    {
      id: `${id}-l`,
      level: 2,
      korean: "약속",
      english: "Plans",
      words: [{ wordId: `${id}-w`, surface: "약속", stemEnd: 2 }],
    },
  ],
})
const deck = (id: string): unknown => ({ schemaVersion: 1, ...typed(id) })

const scene = (name: string, decks: ReadonlyArray<unknown>): RoutineFile => ({
  kind: "scene",
  name,
  title: "TOPIK 2 · 일상 · 약속",
  decks,
})

describe("scenesToTry (KH6)", () => {
  it("tries each scene not opened, never come in, and not tried yet, in home's order", () => {
    const files = [
      scene("a.json", [deck("a")]),
      scene("b.json", [deck("b")]),
      scene("c.json", [deck("c")]),
      scene("d.json", [deck("d")]),
    ]
    expect(
      scenesToTry(
        files,
        new Set(["scene/a.json"]),
        new Set(["scene/b.json"]),
        new Set(["scene/c.json"])
      ).map((one) => one.key)
    ).toEqual(["scene/d.json"])
  })
})

describe("missingOf (KH6)", () => {
  const held = (id: string): AddedSet => ({
    deck: typed(id),
    addedAt: "a",
    openedAt: null,
    archivedAt: null,
  })

  it("names the sets not on the phone, and every set's id", () => {
    const texts = [JSON.stringify(deck("a")), JSON.stringify(deck("b"))]
    expect(missingOf(texts, [held("a")], [])).toEqual({
      missing: [texts[1]],
      ids: ["a", "b"],
    })
  })

  it("is null when one set can't come in", () => {
    expect(missingOf([JSON.stringify(deck("a")), "{}"], [], [])).toBeNull()
  })
})
