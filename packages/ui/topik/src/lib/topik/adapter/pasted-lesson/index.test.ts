import { inMemoryStorage } from "@some-ui/core-utils"
import { workedLesson } from "@topik/lib/topik/generation/tree-intake/worked-example"
import { beforeEach, describe, expect, it, vi } from "vitest"

import {
  createPastedLessonStore,
  PASTED_LESSON_KEY,
  purgeRetiredLessons,
  RETIRED_KEYS,
} from "."

/** What the app is told this device wouldn't keep. */
const told = vi.hoisted((): Array<string> => [])
vi.mock("@some-ui/intent-kit", async (actual) => ({
  ...(await actual<object>()),
  reportNotKept: (thing: string): void => void told.push(thing),
}))
beforeEach(() => {
  told.length = 0
})

/** Another tree, under another id. */
const otherLesson = (): ReturnType<typeof workedLesson> => ({
  ...workedLesson(),
  id: "second-tea",
})

describe("createPastedLessonStore", () => {
  it("holds one tree, and a second paste replaces the first", () => {
    const store = createPastedLessonStore(inMemoryStorage())
    expect(store.getTree()).toBeNull()
    store.setTree(workedLesson())
    store.setTree(otherLesson())
    expect(store.getTree()).toEqual(otherLesson())
  })

  it("reads a conversation lesson an earlier build held as nothing", () => {
    const storage = inMemoryStorage()
    storage.setItem(
      PASTED_LESSON_KEY,
      JSON.stringify({ version: 1, meta: { key: "local:a" }, batches: [] })
    )
    expect(createPastedLessonStore(storage).getTree()).toBeNull()
  })

  it("reads a held tree back through both audits (MK4)", () => {
    const storage = inMemoryStorage()
    const store = createPastedLessonStore(storage)
    store.setTree(workedLesson())
    const held: unknown = JSON.parse(storage.getItem(PASTED_LESSON_KEY) ?? "")
    // A tree edited in storage to name a feeling the renderer lacks.
    storage.setItem(
      PASTED_LESSON_KEY,
      JSON.stringify(held).replace('"feeling":"tension"', '"feeling":"ennui"')
    )
    expect(store.getTree()).toBeNull()
  })

  it("keeps a tree's place for the visit when storage refuses to write", () => {
    const refusing = {
      getItem: (): string | null => null,
      setItem: (): void => {
        throw new Error("QuotaExceededError")
      },
      removeItem: (): void => undefined,
    }
    const store = createPastedLessonStore(refusing)
    store.setTree(workedLesson())
    store.points.set("first-tea", { route: ["b"] })
    expect(store.points.get("first-tea")).toEqual({ route: ["b"] })
    expect(store.points.get("another")).toBeUndefined()
    // A new paste starts from its opening.
    store.setTree(workedLesson())
    expect(store.points.get("first-tea")).toBeUndefined()
  })

  it("forgets the lesson on clear", () => {
    const store = createPastedLessonStore(inMemoryStorage())
    store.setTree(workedLesson())
    store.clear()
    expect(store.getTree()).toBeNull()
  })

  it("reads nothing from a document it does not recognise", () => {
    const storage = inMemoryStorage()
    storage.setItem(PASTED_LESSON_KEY, JSON.stringify({ version: 2 }))
    expect(createPastedLessonStore(storage).getTree()).toBeNull()
    storage.setItem(PASTED_LESSON_KEY, "{not json")
    expect(createPastedLessonStore(storage).getTree()).toBeNull()
  })

  it("never throws when storage refuses", () => {
    const refusing = {
      getItem: (): string => {
        throw new Error("denied")
      },
      setItem: (): void => {
        throw new Error("quota")
      },
      removeItem: (): void => {
        throw new Error("denied")
      },
    }
    const store = createPastedLessonStore(refusing)
    expect(() => store.setTree(workedLesson())).not.toThrow()
    expect(store.getTree()).toBeNull()
  })
})

describe("a replacement storage refuses", () => {
  it("empties the slot rather than leave the tree it replaced", () => {
    const storage = inMemoryStorage()
    const store = createPastedLessonStore(storage)
    store.setTree(workedLesson())
    const full: Storage = {
      ...storage,
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => {
        // Room for an empty slot, not for a tree.
        if (value.length > 0) throw new Error("QuotaExceededError")
        storage.setItem(key, value)
      },
    }
    createPastedLessonStore(full).setTree(otherLesson())
    expect(store.getTree()).toBeNull()
  })

  it("removes the tree it replaced when storage takes no write at all", () => {
    const storage = inMemoryStorage()
    const store = createPastedLessonStore(storage)
    store.setTree(workedLesson())
    // Reads and removals still work; every write is refused.
    const full: Storage = {
      ...storage,
      getItem: (key) => storage.getItem(key),
      removeItem: (key) => storage.removeItem(key),
      setItem: () => {
        throw new Error("QuotaExceededError")
      },
    }
    createPastedLessonStore(full).setTree(otherLesson())
    expect(store.getTree()).toBeNull()
  })
})

describe("what the app is told (#2122)", () => {
  const TREE = workedLesson()
  const point = { route: ["b"] }

  it("is nothing while this device holds the tree and its place, nor as it is let go", () => {
    const store = createPastedLessonStore(inMemoryStorage())
    store.setTree(TREE)
    store.points.set(TREE.id, point)
    store.clear()
    expect(told).toEqual([])
    createPastedLessonStore(null).clear()
    expect(told).toEqual([])
  })

  it.each(["full", "blocked"])(
    "is each tree not held (storage %s), and not each place in it",
    (why) => {
      const storage = inMemoryStorage()
      const full = {
        getItem: (key: string): string | null => storage.getItem(key),
        removeItem: (key: string): void => storage.removeItem(key),
        setItem: (): void => {
          throw new Error("QuotaExceededError")
        },
      }
      const store = createPastedLessonStore(why === "full" ? full : null)
      store.setTree(TREE)
      store.points.set(TREE.id, point)
      store.points.set(TREE.id, { route: ["b", "a"] })
      expect(told).toEqual(["scene"])
      // Another is another loss, and said again.
      store.setTree(otherLesson())
      expect(told).toEqual(["scene", "scene"])
    }
  )

  it("is a place not held in a tree that is", () => {
    const storage = inMemoryStorage()
    createPastedLessonStore(storage).setTree(TREE)
    const full = {
      getItem: (key: string): string | null => storage.getItem(key),
      removeItem: (key: string): void => storage.removeItem(key),
      setItem: (): void => {
        throw new Error("QuotaExceededError")
      },
    }
    const store = createPastedLessonStore(full)
    store.points.set(TREE.id, point)
    expect(told).toEqual(["drama"])
    // The tree is still there, and the place lasts the visit.
    expect(store.getTree()).toEqual(TREE)
    expect(store.points.get(TREE.id)).toEqual(point)
  })
})

describe("purgeRetiredLessons", () => {
  it("deletes what the retired stores kept, and nothing else", () => {
    const storage = inMemoryStorage()
    for (const key of RETIRED_KEYS) storage.setItem(key, "[]")
    storage.setItem(PASTED_LESSON_KEY, "kept")
    purgeRetiredLessons(storage)
    for (const key of RETIRED_KEYS) expect(storage.getItem(key)).toBeNull()
    expect(storage.getItem(PASTED_LESSON_KEY)).toBe("kept")
  })

  it("is silent where storage throws", () => {
    expect(() =>
      purgeRetiredLessons({
        getItem: () => {
          throw new Error("denied")
        },
        setItem: () => {
          throw new Error("denied")
        },
        removeItem: () => {
          throw new Error("denied")
        },
      })
    ).not.toThrow()
  })
})
