import type { AddedSet } from "@topik/lib/topik/read-aloud/added-sets"
import {
  ADDED_SET_LIMIT,
  addSet,
  ALL_SETS_ID,
  inUseAgain,
  intakeSet,
  openSet,
  readAddedSets,
  readySets,
  resolveSets,
  setLevel,
  setsInUse,
  setsLeaving,
  storedSet,
  withoutSets,
  wordsKeptAfter,
  wordSetsList,
  wordsLeaving,
} from "@topik/lib/topik/read-aloud/added-sets"
import type {
  ReadAloudDeck,
  ReadAloudLine,
  ReadAloudWord,
} from "@topik/lib/topik/read-aloud/content"
import { describe, expect, it } from "vitest"

const line = (
  id: string,
  korean: string,
  words: ReadAloudLine["words"],
  level: ReadAloudLine["level"] = 1
): ReadAloudLine => ({ id, level, korean, english: id, words })

/** The first set added: 주다 and 커피. */
const CAFE: ReadAloudDeck = {
  id: "cafe",
  title: "Cafe",
  words: [
    { id: "juda", lemma: "주다", gloss: "give" },
    { id: "keopi", lemma: "커피", gloss: "coffee" },
  ],
  lines: [
    line("coffee", "커피 주세요.", [
      { wordId: "keopi", surface: "커피", stemEnd: 2 },
      { wordId: "juda", surface: "주세요", stemEnd: 1 },
    ]),
  ],
}

/** A level-two set that reuses 주다 and adds 약속. */
const PLANS: ReadAloudDeck = {
  id: "plans-2",
  title: "Plans",
  from: 'your note on Oct 13: "move to level two"',
  words: [
    { id: "yaksok", lemma: "약속", gloss: "plans" },
    { id: "juda", lemma: "주다", gloss: "give" },
  ],
  lines: [
    line(
      "line-1",
      "약속 주세요.",
      [
        { wordId: "yaksok", surface: "약속", stemEnd: 2 },
        { wordId: "juda", surface: "주세요", stemEnd: 1 },
      ],
      2
    ),
  ],
}

const added = (
  deck: ReadAloudDeck,
  openedAt: string | null = null
): AddedSet => ({
  deck,
  addedAt: "2026-10-14T06:00:00.000Z",
  openedAt,
  archivedAt: null,
})

const file = (deck: ReadAloudDeck): string =>
  JSON.stringify({ schemaVersion: 1, ...deck })

describe("resolveSets", () => {
  it("adds a set's new words to the one vocabulary and files its lines under it", () => {
    const { all, sets } = resolveSets([added(CAFE), added(PLANS)])
    expect(all.words.map((word) => word.id)).toEqual([
      "juda",
      "keopi",
      "yaksok",
    ])
    expect(all.lines.map((each) => each.id)).toEqual([
      "cafe.coffee",
      "plans-2.line-1",
    ])
    expect(sets.get("plans-2")?.lines.map((each) => each.id)).toEqual([
      "plans-2.line-1",
    ])
  })

  it("never lets two sets' lines collide", () => {
    const other = { ...PLANS, id: "plans-3" }
    const { all } = resolveSets([added(CAFE), added(PLANS), added(other)])
    expect(all.lines.map((each) => each.id)).toEqual([
      "cafe.coffee",
      "plans-2.line-1",
      "plans-3.line-1",
    ])
  })

  it("drops a word the phone names under another dictionary form, and its lines", () => {
    const clash: ReadAloudDeck = {
      ...PLANS,
      words: [
        ...PLANS.words,
        { id: "keopi", lemma: "코피", gloss: "nosebleed" },
      ],
      lines: [
        ...PLANS.lines,
        line("line-2", "코피", [
          { wordId: "keopi", surface: "코피", stemEnd: 2 },
        ]),
      ],
    }
    const { all, sets } = resolveSets([added(CAFE), added(clash)])
    expect(all.words.find((word) => word.id === "keopi")?.lemma).toBe("커피")
    expect(sets.get("plans-2")?.lines.map((each) => each.id)).toEqual([
      "plans-2.line-1",
    ])
  })

  it("reads a lens set's lines only in the lens, and every lens in it", () => {
    const lens = { misforms: [] }
    const asked: ReadAloudDeck = {
      ...PLANS,
      practice: "lens",
      lines: PLANS.lines.map((kept) => ({ ...kept, lens })),
    }
    const legacy: ReadAloudDeck = {
      ...CAFE,
      lines: CAFE.lines.map((kept) => ({ ...kept, lens })),
    }
    const { all, lens: asking } = resolveSets([added(legacy), added(asked)])
    expect(all.lines.map((kept) => kept.id)).toEqual(["cafe.coffee"])
    expect(all.words.map((word) => word.id)).toContain("yaksok")
    expect(asking.lines.map((kept) => kept.id)).toEqual([
      "cafe.coffee",
      "plans-2.line-1",
    ])
  })

  it("reads every set as one deck no set's id can name", () => {
    const { all } = resolveSets([])
    expect(all).toMatchObject({ id: ALL_SETS_ID, words: [], lines: [] })
    expect(intakeSet(file({ ...PLANS, id: ALL_SETS_ID }), [])).toMatchObject({
      ok: false,
    })
  })

  it("names the words a set picked again no longer names, and no others", () => {
    const shorter: ReadAloudDeck = {
      ...PLANS,
      words: PLANS.words.filter((word) => word.id !== "yaksok"),
      lines: [
        line("line-2", "주세요.", [
          { wordId: "juda", surface: "주세요", stemEnd: 1 },
        ]),
      ],
    }
    const before = [added(CAFE), added(PLANS)]
    expect([...wordsLeaving(before, addSet(before, shorter, "b"))]).toEqual([
      "yaksok",
    ])
  })

  it("names a word whose id a set picked again puts on another dictionary form", () => {
    const renamed: ReadAloudDeck = {
      ...PLANS,
      words: PLANS.words.map((word) =>
        word.id === "yaksok" ? { ...word, lemma: "약" } : word
      ),
      lines: [
        line("line-1", "약 주세요.", [
          { wordId: "yaksok", surface: "약", stemEnd: 1 },
          { wordId: "juda", surface: "주세요", stemEnd: 1 },
        ]),
      ],
    }
    const before = [added(CAFE), added(PLANS)]
    expect([...wordsLeaving(before, addSet(before, renamed, "b"))]).toEqual([
      "yaksok",
    ])
  })
})

describe("intakeSet", () => {
  it("takes a set from a fenced reply, and counts the lines it cannot read", () => {
    const withBadLine = {
      ...PLANS,
      lines: [...PLANS.lines, line("line-2", "약속이", [])],
    }
    const intake = intakeSet(`\`\`\`json\n${file(withBadLine)}\n\`\`\``, [
      added(CAFE),
    ])
    expect(intake).toMatchObject({ ok: true, dropped: 1 })
    expect(intake.ok && intake.deck.from).toBe(PLANS.from)
  })

  it("refuses what is not a readable set", () => {
    expect(intakeSet("hello", [added(CAFE)])).toEqual({
      ok: false,
      error: "That file isn't a word set.",
    })
    expect(
      intakeSet(file({ ...PLANS, lines: [line("x", "약속이", [])] }), [
        added(CAFE),
      ])
    ).toEqual({ ok: false, error: "No line in that word set can be read." })
  })

  it("refuses a set picked again that would leave another with nothing to read", () => {
    // `keopi` is CAFE's 커피 and CLASH's 코피; CAFE comes first, so CLASH's
    // line on it is dropped and it reads only its own. ONLY_KEOPI reads 커피.
    const CLASH: ReadAloudDeck = {
      id: "clash",
      title: "Clash",
      words: [
        { id: "keopi", lemma: "코피", gloss: "nosebleed" },
        { id: "yaksok", lemma: "약속", gloss: "plans" },
      ],
      lines: [
        line("nose", "코피", [
          { wordId: "keopi", surface: "코피", stemEnd: 2 },
        ]),
        line("plans", "약속", [
          { wordId: "yaksok", surface: "약속", stemEnd: 2 },
        ]),
      ],
    }
    const ONLY_KEOPI: ReadAloudDeck = {
      id: "only-keopi",
      title: "Only coffee",
      words: [{ id: "keopi", lemma: "커피", gloss: "coffee" }],
      lines: [
        line("cup", "커피", [{ wordId: "keopi", surface: "커피", stemEnd: 2 }]),
      ],
    }
    const kept = [added(CAFE), added(CLASH), added(ONLY_KEOPI)]
    // CAFE again without 커피: CLASH's 코피 would win, emptying ONLY_KEOPI.
    const withoutCoffee: ReadAloudDeck = {
      ...CAFE,
      words: CAFE.words.filter((word) => word.id !== "keopi"),
      lines: [
        line("give", "주세요", [
          { wordId: "juda", surface: "주세요", stemEnd: 1 },
        ]),
      ],
    }
    expect(intakeSet(file(withoutCoffee), kept)).toEqual({
      ok: false,
      error: 'That word set would leave "Only coffee" with nothing to read.',
    })
    expect(intakeSet(file(CAFE), kept)).toMatchObject({ ok: true })
  })

  it("leaves room to the group: a full phone still reads a set", () => {
    const full = Array.from({ length: ADDED_SET_LIMIT }, (_, index) =>
      added({ ...PLANS, id: `set-${index}` })
    )
    expect(intakeSet(file(PLANS), full)).toMatchObject({ ok: true })
  })
})

describe("the kept list", () => {
  it("offers unopened sets, newest first, and a set picked again as new", () => {
    let sets = addSet([], PLANS, "a")
    sets = addSet(sets, { ...PLANS, id: "later" }, "b")
    expect(readySets(sets).map((set) => set.deck.id)).toEqual([
      "later",
      "plans-2",
    ])

    sets = openSet(sets, "plans-2", "c")
    sets = openSet(sets, "plans-2", "d")
    expect(sets.find((set) => set.deck.id === "plans-2")?.openedAt).toBe("c")
    expect(readySets(sets).map((set) => set.deck.id)).toEqual(["later"])

    sets = addSet(sets, PLANS, "e")
    expect(sets.map((set) => set.deck.id)).toEqual(["plans-2", "later"])
    expect(readySets(sets).map((set) => set.deck.id)).toEqual([
      "plans-2",
      "later",
    ])
  })

  it("reads a set at its highest line's level", () => {
    expect(setLevel(PLANS)).toBe(2)
    expect(setLevel(CAFE)).toBe(1)
  })
})

describe("a set aside by an older build's archive (MD7, retired by C2415)", () => {
  const lineIds = (deck: ReadAloudDeck): Array<string> =>
    deck.lines.map((one) => one.id)
  const aside = (set: AddedSet, at = "2026-11-13T00:00:00.000Z"): AddedSet => ({
    ...set,
    archivedAt: at,
  })

  it("stays out of Read aloud and Ready for you, with its deck and words", () => {
    const sets = [added(CAFE), aside(added(PLANS))]
    const resolved = resolveSets(sets)
    expect(lineIds(resolved.all)).toEqual(["cafe.coffee"])
    expect(resolved.sets.get("plans-2")?.lines.map((one) => one.id)).toEqual([
      "plans-2.line-1",
    ])
    expect(resolved.all.words.map((word) => word.id)).toContain("yaksok")
    expect(readySets(sets).map((set) => set.deck.id)).toEqual(["cafe"])
    expect(setsInUse(sets).map((set) => set.deck.id)).toEqual(["cafe"])
  })

  it("comes back in use when its scene opens it, its first open kept", () => {
    const sets = [aside(added(PLANS, "o"))]
    expect(inUseAgain(sets, "plans-2")).toEqual([added(PLANS, "o")])
    expect(addSet(sets, PLANS, "b")[0]).toMatchObject({
      archivedAt: null,
      openedAt: "o",
    })
  })

  it("loads a store written before archiving, whole and in use, and one after", () => {
    const old = [
      { deck: { schemaVersion: 1, ...PLANS }, addedAt: "a", openedAt: null },
    ]
    expect(readAddedSets(old)).toEqual({
      value: [{ deck: PLANS, addedAt: "a", openedAt: null, archivedAt: null }],
      whole: true,
    })
    const kept = [aside(added(PLANS), "z")]
    expect(readAddedSets(kept.map(storedSet))?.value).toEqual(kept)
  })
})

describe("the cache: first in, first out at the limit (C2415)", () => {
  const at = (index: number): string =>
    new Date(Date.UTC(2026, 0, 1) + index * 60_000).toISOString()
  /** `n` sets with no word in common, the first added first. */
  const full = (n: number): Array<AddedSet> =>
    Array.from({ length: n }, (_, index) => ({
      ...added({
        ...CAFE,
        id: `set-${index}`,
        words: [{ id: `w-${index}`, lemma: `낱말${index}`, gloss: "a" }],
        lines: [
          line("l", `낱말${index}.`, [
            { wordId: `w-${index}`, surface: `낱말${index}`, stemEnd: 1 },
          ]),
        ],
      }),
      addedAt: at(index),
    }))
  const ids = (
    leaving: {
      setAside: ReadonlyArray<AddedSet>
      room: ReadonlyArray<AddedSet>
    } | null
  ): Array<string> | null =>
    leaving === null
      ? null
      : [...leaving.setAside, ...leaving.room].map((set) => set.deck.id)
  const every = (): boolean => true
  const none = new Set<string>()

  it("lets nothing go while there is room", () => {
    expect(ids(setsLeaving(full(ADDED_SET_LIMIT - 2), 2, none, every))).toEqual(
      []
    )
  })

  it("lets the oldest go, as many as come in", () => {
    expect(ids(setsLeaving(full(ADDED_SET_LIMIT), 2, none, every))).toEqual([
      "set-0",
      "set-1",
    ])
  })

  it("lets go only what home holds, and nothing while home holds too few", () => {
    const sets = full(ADDED_SET_LIMIT)
    const heldPast =
      (n: number): ((set: AddedSet) => boolean) =>
      (set: AddedSet): boolean =>
        Number(set.deck.id.slice(4)) >= n
    expect(ids(setsLeaving(sets, 1, none, heldPast(3)))).toEqual(["set-3"])
    expect(setsLeaving(sets, 1, none, () => false)).toBeNull()
    expect(setsLeaving(sets, 3, none, heldPast(ADDED_SET_LIMIT - 2))).toBeNull()
  })

  it("never lets go a set of the group coming in", () => {
    expect(
      ids(setsLeaving(full(ADDED_SET_LIMIT), 1, new Set(["set-0"]), every))
    ).toEqual(["set-1"])
  })

  it("lets a set aside go first, whenever it was added", () => {
    const sets = full(ADDED_SET_LIMIT).map((set) =>
      set.deck.id === "set-9" ? { ...set, archivedAt: at(99) } : set
    )
    expect(ids(setsLeaving(sets, 2, none, every))).toEqual(["set-9", "set-0"])
  })

  it("lets a set aside go first only once home holds it, as every other", () => {
    const sets = full(ADDED_SET_LIMIT).map((set) =>
      set.deck.id === "set-9" ? { ...set, archivedAt: at(99) } : set
    )
    const notNine = (set: AddedSet): boolean => set.deck.id !== "set-9"
    expect(ids(setsLeaving(sets, 1, none, notNine))).toEqual(["set-0"])
    const onlyNine = (set: AddedSet): boolean => set.deck.id === "set-9"
    expect(ids(setsLeaving(sets, 1, none, onlyNine))).toEqual(["set-9"])
    expect(setsLeaving(sets, 2, none, onlyNine)).toBeNull()
  })

  // `clash` names 주다's id as 받다, so the phone drops it while CAFE holds 주다.
  const clash: ReadAloudDeck = {
    ...CAFE,
    id: "clash",
    words: [
      { id: "juda", lemma: "받다", gloss: "receive" },
      { id: "yaksok", lemma: "약속", gloss: "plans" },
    ],
    lines: [
      line("l", "받아요.", [{ wordId: "juda", surface: "받아요", stemEnd: 1 }]),
      line("m", "약속.", [{ wordId: "yaksok", surface: "약속", stemEnd: 2 }]),
    ],
  }
  const lemmaOf = (
    sets: ReadonlyArray<AddedSet>,
    kept: ReadonlyArray<ReadAloudWord>
  ): string | undefined =>
    resolveSets(sets, kept).all.words.find((word) => word.id === "juda")?.lemma

  it("keeps the words of a set that leaves, so a set already on the phone can't take their ids", () => {
    const sets = [
      { ...added(CAFE), addedAt: at(-2) },
      { ...added(clash), addedAt: at(-1) },
      ...full(ADDED_SET_LIMIT - 2),
    ]
    const leaving = new Set(ids(setsLeaving(sets, 1, none, every)))
    expect([...leaving]).toEqual(["cafe"])
    const kept = wordsKeptAfter(sets, leaving, [])
    expect(kept.map((word) => [word.id, word.lemma])).toEqual([
      ["juda", "주다"],
      ["keopi", "커피"],
    ])
    const rest = withoutSets(sets, leaving)
    expect(lemmaOf(rest, kept)).toBe("주다")
    expect(
      resolveSets(rest, kept)
        .sets.get("clash")
        ?.lines.map((one) => one.id)
    ).toEqual(["clash.m"])
    // Without the kept words the pace would pass to 받다.
    expect(lemmaOf(rest, [])).toBe("받다")
  })

  it("keeps them against a set coming in by the same add, and any later one", () => {
    const sets = [
      { ...added(CAFE), addedAt: at(-1) },
      ...full(ADDED_SET_LIMIT - 1),
    ]
    const withClash = addSet(sets, clash, at(70))
    const leaving = new Set(
      ids(setsLeaving(sets, 1, new Set(["clash"]), every))
    )
    expect([...leaving]).toEqual(["cafe"])
    const kept = wordsKeptAfter(withClash, leaving, [])
    expect(lemmaOf(withoutSets(withClash, leaving), kept)).toBe("주다")
    const later = withoutSets(sets, leaving)
    expect(intakeSet(file(clash), later, kept)).toMatchObject({
      ok: true,
      dropped: 1,
    })
    expect(lemmaOf(addSet(later, clash, at(80)), kept)).toBe("주다")
  })

  it("keeps every word a leaving set names, once, so a set left behind can't rename one later", () => {
    const sets = [
      { ...added(CAFE), addedAt: at(-2) },
      { ...added(PLANS), addedAt: at(-1) },
    ]
    // PLANS still names 주다, and 주다 is kept all the same.
    const kept = wordsKeptAfter(sets, new Set(["cafe"]), [])
    expect(kept.map((word) => word.id)).toEqual(["juda", "keopi"])
    expect(wordsKeptAfter(sets, new Set(["cafe"]), kept)).toEqual(kept)
    // PLANS picked again with 주다's id as 받다 renames nothing and prunes no pace.
    const rest = withoutSets(sets, new Set(["cafe"]))
    const renamed: ReadAloudDeck = {
      ...PLANS,
      words: [
        { id: "yaksok", lemma: "약속", gloss: "plans" },
        { id: "juda", lemma: "받다", gloss: "receive" },
      ],
    }
    const after = addSet(rest, renamed, at(9))
    expect(wordsLeaving(rest, after, kept).size).toBe(0)
    expect(
      resolveSets(after, kept).all.words.find((word) => word.id === "juda")
        ?.lemma
    ).toBe("주다")
  })

  it("lets one go for each that comes in on a phone past the limit, and none for a set picked again", () => {
    const sets = full(ADDED_SET_LIMIT + 3)
    expect(ids(setsLeaving(sets, 1, none, every))).toEqual(["set-0"])
    expect(ids(setsLeaving(sets, 0, new Set(["set-4"]), every))).toEqual([])
  })

  it("counts a day that doesn't parse as oldest", () => {
    const sets = full(ADDED_SET_LIMIT).map((set) =>
      set.deck.id === "set-30" ? { ...set, addedAt: "" } : set
    )
    expect(ids(setsLeaving(sets, 1, none, every))).toEqual(["set-30"])
  })

  it("keeps every pace: leaving to make room is not a set picked again", () => {
    const sets = full(ADDED_SET_LIMIT)
    const leaving = setsLeaving(sets, 1, none, every)
    const next = addSet(sets, PLANS, at(60))
    // The prune reads what the group changed, before any set leaves.
    expect(wordsLeaving(sets, next).size).toBe(0)
    expect(withoutSets(next, new Set(ids(leaving) ?? []))).toHaveLength(
      ADDED_SET_LIMIT
    )
  })

  it("lists every set newest first, with whether home holds it", () => {
    const sets = [
      { ...added(CAFE), addedAt: "1" },
      { ...added(PLANS), addedAt: "2", archivedAt: "3" },
    ]
    const list = wordSetsList(sets, (set) => set.deck.id === "cafe")
    expect(list.limit).toBe(ADDED_SET_LIMIT)
    expect(list.sets).toEqual([
      expect.objectContaining({
        id: "plans-2",
        title: "Plans",
        lines: 1,
        setAside: true,
        homeHasIt: false,
      }),
      expect.objectContaining({ id: "cafe", setAside: false, homeHasIt: true }),
    ])
  })
})
