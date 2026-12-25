import { CONTENT_CACHES } from "@some-ui/core-utils"
import type { KeyedStorage } from "@some-ui/core-utils"
import type { NotKept } from "@some-ui/intent-kit"
import { onNotKept } from "@some-ui/intent-kit"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import type { HomeHolds } from "@some-ui/voice-capture"
import type { KoreanEntry } from "@topik/lib/topik/adapter/read-aloud-store"
import {
  createReadAloudStore,
  onReadAloudWritten,
  phoneWordSets,
  plainKey,
  READ_ALOUD_STORAGE_KEYS,
  readAloudForHome,
} from "@topik/lib/topik/adapter/read-aloud-store"
import { homeSet, storedSet } from "@topik/lib/topik/read-aloud/added-sets"
import { emptyRecord } from "@topik/lib/topik/read-aloud/records"
import type { SetProgress } from "@topik/lib/topik/read-aloud/set-machine"
import { noteRead, noteShown } from "@topik/lib/topik/read-aloud/tally"
import { describe, expect, it, vi } from "vitest"

const refusing: KeyedStorage = {
  getItem: (): string | null => {
    throw new Error("denied")
  },
  setItem: (): void => {
    throw new Error("quota")
  },
  removeItem: (): void => {
    throw new Error("denied")
  },
}

const PROGRESS: SetProgress = {
  queue: [
    {
      role: "rep",
      item: {
        kind: "word",
        key: "w:juda:주세요",
        wordId: "juda",
        text: "주세요",
        lineId: "cafe-order",
        syllables: 3,
      },
    },
    {
      role: "return",
      item: {
        kind: "sentence",
        key: "s:cafe-order",
        lineId: "cafe-order",
        text: "아이스 아메리카노 한 잔 주세요.",
        syllables: 13,
        wordIds: ["aiseu", "amerikano", "hana", "jan", "juda"],
      },
    },
  ],
  returns: { "s:cafe-order": 1 },
  counted: 4,
  reported: true,
}

const SET = {
  deck: {
    id: "everyday-2",
    title: "Everyday",
    from: 'your note on Oct 13: "level two"',
    words: [{ id: "juda", lemma: "주다", gloss: "give" }],
    lines: [
      {
        id: "give",
        level: 2 as const,
        korean: "주세요.",
        english: "Please give it to me.",
        words: [{ wordId: "juda", surface: "주세요", stemEnd: 1 }],
      },
    ],
  },
  addedAt: "2026-10-14T06:00:00.000Z",
  openedAt: null,
  archivedAt: null,
}

describe("the read-aloud store", () => {
  it("keeps each word's pace across stores on the same storage", () => {
    const storage = memoryStorage()
    createReadAloudStore(storage).savePace("juda", { factor: 1.4, seen: 2 })
    createReadAloudStore(storage).savePace("jan", { factor: 0.9, seen: 1 })
    expect(createReadAloudStore(storage).paces()).toEqual({
      juda: { factor: 1.4, seen: 2 },
      jan: { factor: 0.9, seen: 1 },
    })
  })

  it("starts over the pace of a word the vocabulary dropped (Rem. 7.5)", () => {
    const store = createReadAloudStore(memoryStorage())
    store.savePace("juda", { factor: 1, seen: 1 })
    store.savePace("gone", { factor: 1, seen: 1 })
    store.prunePaces(["juda", "jan"])
    expect(store.paces()).toEqual({
      juda: { factor: 1, seen: 1 },
      gone: { factor: 1, seen: 0, again: 1 },
    })
    // A drill begun before then doesn't bring it back.
    store.savePace("gone", { factor: 1.2, seen: 2 })
    expect(store.paces()["gone"]).toEqual({ factor: 1, seen: 0, again: 1 })
  })

  it("counts reps and sets into the practice record (Def. 6.6)", () => {
    const storage = memoryStorage()
    const store = createReadAloudStore(storage)
    store.count({ type: "rep", creditMs: 9000 }, "2026-09-28")
    const after = store.count({ type: "set" }, "2026-09-28")
    expect(after.totals).toEqual({ reps: 1, sets: 1, practiceMs: 9000 })
    expect(createReadAloudStore(storage).record()).toEqual(after)
  })

  it("resumes an unfinished set at its own level, from its own deck, only", () => {
    const storage = memoryStorage()
    const store = createReadAloudStore(storage)
    store.saveProgress(2, "everyday-2", PROGRESS)
    expect(store.progress(2, "everyday-2")).toEqual(PROGRESS)
    expect(store.progress(1, "everyday-2")).toBeNull()
    expect(store.progress(2, ":all")).toBeNull()
    store.saveProgress(2, "everyday-2", null)
    expect(store.progress(2, "everyday-2")).toBeNull()

    // Progress saved without a deck's id never resumes.
    storage.map.set(
      READ_ALOUD_STORAGE_KEYS.progress,
      JSON.stringify({ version: 1, level: 2, progress: PROGRESS })
    )
    expect(store.progress(2, ":all")).toBeNull()
    expect(store.progress(2, "starter")).toBeNull()
  })

  it("keeps the added word sets, and leaves out one that no longer parses", () => {
    const storage = memoryStorage()
    const store = createReadAloudStore(storage)
    const set = SET
    store.saveSets([set])
    expect(createReadAloudStore(storage).sets()).toEqual([set])

    storage.map.set(
      READ_ALOUD_STORAGE_KEYS.sets,
      JSON.stringify([
        { deck: { id: "broken" }, addedAt: "x", openedAt: null },
        storedSet(set),
      ])
    )
    expect(store.sets()).toEqual([set])
  })

  it("keeps a leaving set's words before the sets, and neither when the phone can't (C2416)", () => {
    const storage = memoryStorage()
    const store = createReadAloudStore(storage)
    store.saveSets([SET])
    const words = SET.deck.words
    expect(store.saveSetsKeepingWords([], words)).toBe(true)
    expect(createReadAloudStore(storage).keptWords()).toEqual(words)
    expect(store.sets()).toEqual([])
    expect(createReadAloudStore(refusing).saveSetsKeepingWords([], words)).toBe(
      false
    )
  })

  it("tells once that a pace, a count or a place wasn't kept, and says of the rest itself (#2122)", () => {
    const told: Array<NotKept> = []
    const stop = onNotKept((thing) => told.push(thing))
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    const storage = memoryStorage()
    const store = createReadAloudStore(storage)
    store.savePace("w1", { factor: 1, seen: 1 })
    expect(told).toEqual([])
    storage.full = true
    expect(store.saveSets([SET])).toBe(false)
    expect(store.saveTally({})).toBe(false)
    expect(told).toEqual([])
    store.savePace("w1", { factor: 1, seen: 2 })
    store.saveProgress(1, "deck", null)
    expect(told).toEqual(["readAloud"])
    stop()
  })

  it("says of a set what the host says home holds of the very entry sent (C2415)", () => {
    const storage = memoryStorage()
    createReadAloudStore(storage).saveSets([SET])
    // A host with no home: none is held, so none leaves.
    expect(createReadAloudStore(storage).atHome()(SET)).toBe("notHeld")

    // Home's word is about the very entry the drain sends.
    const sent = readAloudForHome(storage).find((entry) => entry.kind === "set")
    expect(sent?.body).toEqual(homeSet(SET))
    const store = createReadAloudStore(
      storage,
      () =>
        (entry): HomeHolds =>
          entry.kind === sent?.kind &&
          entry.key === sent.key &&
          JSON.stringify(entry.body) === JSON.stringify(sent.body)
            ? "held"
            : "notHeld"
    )
    expect(store.atHome()(SET)).toBe("held")
    expect(store.atHome()({ ...SET, openedAt: "later" })).toBe("notHeld")
    expect(
      createReadAloudStore(storage, () => (): HomeHolds => "unread").atHome()(
        SET
      )
    ).toBe("unread")
  })

  it("lists a set by what its reader says of the very entry sent, not known yet too", () => {
    const storage = memoryStorage()
    createReadAloudStore(storage).saveSets([SET])
    const sent = readAloudForHome(storage).find((entry) => entry.kind === "set")
    for (const says of ["held", "notHeld", "unread"] as const) {
      const asked = vi.fn((_: KoreanEntry): HomeHolds => says)
      expect(phoneWordSets(() => asked, storage).list()).toMatchObject({
        limit: CONTENT_CACHES.wordSets.cap,
        sets: [{ id: SET.deck.id, atHome: says }],
      })
      expect(asked).toHaveBeenCalledExactlyOnceWith(sent)
    }
  })

  it("resumes a set an older build stored with lenses, without them", () => {
    const storage = memoryStorage()
    storage.map.set(
      READ_ALOUD_STORAGE_KEYS.progress,
      JSON.stringify({
        version: 1,
        level: 1,
        deck: ":all",
        progress: {
          ...PROGRESS,
          queue: PROGRESS.queue.map((entry) => ({
            ...entry,
            item: { ...entry.item, lens: { kind: "tense", tense: "past" } },
          })),
        },
      })
    )
    expect(createReadAloudStore(storage).progress(1, ":all")).toEqual(PROGRESS)
  })

  it("keeps the sitting's answers across stores, says when it could not, and tells of each write it kept", () => {
    const storage = memoryStorage()
    let told = 0
    const stop = onReadAloudWritten(() => {
      told += 1
    })
    const answers = {
      tooEasy: { at: "2026-10-21T08:00:00.000Z" },
      tooManyRepeats: null,
    }
    expect(createReadAloudStore(storage).saveFeedback(answers)).toBe(true)
    expect(createReadAloudStore(storage).feedback()).toEqual(answers)
    createReadAloudStore(storage).saveFeedback(null)
    expect(createReadAloudStore(storage).feedback()).toBeNull()
    expect(told).toBe(2)
    for (const gone of [null, refusing]) {
      expect(createReadAloudStore(gone).saveFeedback(answers)).toBe(false)
    }
    expect(told).toBe(2)
    stop()
    createReadAloudStore(storage).saveFeedback(answers)
    expect(told).toBe(2)
  })

  it("keeps the sentence tally across stores, empties it on a clear, and says when it could not", () => {
    const storage = memoryStorage()
    const tally = noteRead(
      noteShown({}, "cafe-order", "2026-10-20T09:00:00.000Z"),
      "cafe-order"
    )
    expect(createReadAloudStore(storage).saveTally(tally)).toBe(true)
    expect(createReadAloudStore(storage).tally()).toEqual(tally)
    const cleared = "2026-10-20T10:00:00.000Z"
    expect(createReadAloudStore(storage).clearTally(cleared)).toBe(true)
    expect(createReadAloudStore(storage).tally()).toEqual({})
    // A screen still holding the rows doesn't bring them back.
    expect(createReadAloudStore(storage).tally(tally)).toEqual({})
    for (const gone of [null, refusing]) {
      expect(createReadAloudStore(gone).saveTally(tally)).toBe(false)
      expect(createReadAloudStore(gone).clearTally(cleared)).toBe(false)
    }
  })

  it("resumes a set with the rep it had begun", () => {
    const store = createReadAloudStore(memoryStorage())
    const begun: SetProgress = { ...PROGRESS, begun: true }
    store.saveProgress(1, ":all", begun)
    expect(store.progress(1, ":all")).toEqual(begun)
  })

  it("discards what it cannot parse", () => {
    const storage = memoryStorage()
    storage.map.set(READ_ALOUD_STORAGE_KEYS.paces, "{not json")
    storage.map.set(READ_ALOUD_STORAGE_KEYS.record, '{"version":9}')
    storage.map.set(READ_ALOUD_STORAGE_KEYS.feedback, '{"version":1}')
    storage.map.set(READ_ALOUD_STORAGE_KEYS.tally, '{"version":1,"rows":[]}')
    storage.map.set(
      READ_ALOUD_STORAGE_KEYS.progress,
      JSON.stringify({
        version: 1,
        level: 2,
        progress: { ...PROGRESS, queue: [{ role: "rep", item: {} }] },
      })
    )
    const store = createReadAloudStore(storage)
    expect(store.paces()).toEqual({})
    expect(store.record()).toEqual(emptyRecord())
    expect(store.feedback()).toBeNull()
    expect(store.tally()).toEqual({})
    expect(store.progress(2, ":all")).toBeNull()
  })

  it("runs without storage, and survives storage that throws", () => {
    for (const storage of [null, refusing]) {
      const store = createReadAloudStore(storage)
      store.savePace("juda", { factor: 1, seen: 1 })
      store.saveProgress(1, ":all", PROGRESS)
      store.saveSets([])
      expect(store.paces()).toEqual({})
      expect(store.progress(1, ":all")).toBeNull()
      expect(store.sets()).toEqual([])
      expect(store.tally()).toEqual({})
      expect(store.count({ type: "set" }, "2026-09-28").totals.sets).toBe(1)
    }
  })

  it("reads every Korean record it keeps as home's entries (KH3), and nothing it doesn't", () => {
    const storage = memoryStorage()
    expect(readAloudForHome(storage)).toEqual([])
    const store = createReadAloudStore(storage)
    store.savePace("juda", { factor: 1.2, seen: 3 })
    store.count({ type: "set" }, "2026-10-20")
    store.saveProgress(2, "everyday-2", PROGRESS)
    store.saveFeedback({
      tooEasy: { at: "2026-10-21T08:00:00.000Z" },
      tooManyRepeats: null,
    })
    store.saveTally(noteShown({}, "cafe-order:1x2", "2026-10-20T09:00:00.000Z"))
    store.saveSets([SET])
    const entries = readAloudForHome(storage)
    expect(entries.map(({ kind, key }) => `${kind} ${key}`)).toEqual([
      "set everyday-2",
      "pace juda",
      "tally cafe-order~3a~1x2",
      "record phone",
      "progress phone",
      "feedback phone",
    ])
    expect(entries[0]?.body).toEqual(homeSet(SET))
    expect(entries[1]?.body).toEqual({ wordId: "juda", factor: 1.2, seen: 3 })
    expect(entries[2]?.body).toMatchObject({ sentence: "cafe-order:1x2" })

    // A set finished and the answers taken back go home as cleared, so
    // home doesn't keep holding them as they were.
    store.saveProgress(2, "everyday-2", null)
    store.saveFeedback(null)
    const cleared = readAloudForHome(storage).filter(
      ({ kind }) => kind === "progress" || kind === "feedback"
    )
    expect(cleared).toEqual([
      { kind: "progress", key: "phone", body: { version: 1, cleared: true } },
      { kind: "feedback", key: "phone", body: { version: 1, cleared: true } },
    ])

    // A document this build can't read is never sent as cleared: home's
    // copy stands.
    storage.map.set(READ_ALOUD_STORAGE_KEYS.progress, '{"version":9}')
    storage.map.set(READ_ALOUD_STORAGE_KEYS.feedback, "{not json")
    expect(
      readAloudForHome(storage).filter(
        ({ kind }) => kind === "progress" || kind === "feedback"
      )
    ).toEqual([])
  })

  it("makes any id a key home takes, and no two ids one key", () => {
    expect(plainKey("everyday-2")).toBe("everyday-2")
    const ids = [
      "w:주다",
      "w:가다",
      ".hidden",
      "https-deck",
      "~p~https-deck",
      "deck.json",
      "deck.json~s~",
      "a~b",
      "",
    ]
    const keys = ids.map(plainKey)
    expect(new Set(keys).size).toBe(ids.length)
    for (const key of keys) {
      expect(key).toMatch(/^[\w.~-]+$/)
      expect(key.startsWith(".") || key.startsWith("http")).toBe(false)
      expect(/\.json$/i.test(key)).toBe(false)
    }
  })
})
