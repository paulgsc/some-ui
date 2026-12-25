/**
 * @vitest-environment jsdom
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { fillStorage } from "@/lib/held-list/__tests__/storage-quota"
import type { Reflection } from "@/lib/session-reflection"
import {
  answersOf,
  REFLECTION_LIMIT,
  reflections,
  SHARED_LIMIT,
} from "@/lib/session-reflection"
import { giveAnswers } from "@/lib/session-reflection/__tests__/give-answers"

function line(id: string, sessionId = "s1"): Reflection {
  return {
    id,
    sessionId,
    createdAt: "2026-10-11T12:00:00.000Z",
    atMs: 1000,
    body: { kind: "text", text: `line ${id}` },
  }
}

beforeEach(() => {
  localStorage.clear()
  reflections.letGo(reflections.getSnapshot().kept.map((r) => r.id))
})

describe("reflections", () => {
  it("never refuses one for room, and drops none past the offline set (LA23)", () => {
    const many = REFLECTION_LIMIT * 3
    for (let i = 0; i < many; i++)
      expect(reflections.keep(line(`r${i}`, `s${i % 3}`))).toBe("kept")
    expect(reflections.getSnapshot().kept).toHaveLength(many)
  })

  it("lets go only the ones past the offline set that home holds", () => {
    for (let i = 0; i < REFLECTION_LIMIT + 2; i++) {
      const at = new Date(Date.UTC(2026, 9, 11, 12, i)).toISOString()
      reflections.keep({ ...line(`r${i}`), createdAt: at })
    }
    // r0 and r1 are the two oldest, past the newest twenty; home holds r0
    // and the newest, r21.
    reflections.trimOffline(new Set(["r0", "r21"]))
    const ids = reflections.getSnapshot().kept.map((r) => r.id)
    expect(ids).toHaveLength(REFLECTION_LIMIT + 1)
    expect(ids).not.toContain("r0")
    expect(ids).toContain("r1")
    expect(ids).toContain("r21")
  })

  it("tells subscribers of each write, and reads it afresh", () => {
    const listener = vi.fn()
    const unsubscribe = reflections.subscribe(listener)

    giveAnswers("s1", { difficulty: "too-hard" }, 500)
    reflections.keep(line("a"))

    expect(listener).toHaveBeenCalledTimes(2)
    expect(reflections.getSnapshot().kept).toHaveLength(2)
    unsubscribe()
  })

  it("says failed when the device does not store a new one, a change or a removal", () => {
    giveAnswers("s1", { difficulty: "too-hard" }, null)
    const ids = reflections.getSnapshot().kept.map((r) => r.id)
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError")
    })
    expect(reflections.keep(line("a"))).toBe("failed")
    expect(giveAnswers("s1", { difficulty: "right" }, null)).toBe("failed")
    expect(giveAnswers("s1", {}, null)).toBe("failed")
    expect(reflections.letGo(ids)).toBe(false)
    vi.restoreAllMocks()
    expect(reflections.getSnapshot().kept).toMatchObject([
      { body: { answers: { difficulty: "too-hard" } } },
    ])
  })

  it("reads home's beside this phone's own, which stay as they were (HS5)", () => {
    reflections.keep(line("mine"))
    let held: ReadonlyArray<unknown> = [line("mine"), line("theirs")]
    const told = new Set<() => void>()
    const asking = { now: 0 }
    const nothing = (): void => undefined
    const stop = reflections.watchHome()
    const listener = vi.fn()
    const unsubscribe = reflections.subscribe(listener)
    reflections.fromHome({
      held: () => held,
      subscribe: (heard) => {
        told.add(heard)
        return (): void => void told.delete(heard)
      },
      watch: () => {
        asking.now += 1
        return (): void => {
          asking.now -= 1
        }
      },
      sweep: () => true,
    })
    const ids = (): Array<string> =>
      reflections.getSnapshot().read.map((r) => r.id)
    expect(ids()).toEqual(["mine", "theirs"])
    // A screen open before home was handed in is asking too, once.
    expect(asking.now).toBe(1)
    expect(listener).toHaveBeenCalledTimes(1)

    // Home's copy telling of the link alone moves nothing.
    for (const heard of told) heard()
    expect(listener).toHaveBeenCalledTimes(1)

    held = [...held, line("later")]
    for (const heard of told) heard()
    expect(ids()).toEqual(["mine", "theirs", "later"])
    expect(reflections.getSnapshot().kept.map((r) => r.id)).toEqual(["mine"])

    // Let go on this phone, whoever wrote it: gone from here for good.
    reflections.letGo(["mine", "theirs"])
    expect(ids()).toEqual(["later"])
    expect(reflections.wasLetGo("theirs")).toBe(true)
    expect(reflections.wasLetGo("later")).toBe(false)

    // A phone too full to remember one says it isn't let go, and shows it.
    const { setItem } = Storage.prototype
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key,
      value
    ) {
      if (key === "some-ui:reflections-let-go")
        throw new DOMException("full", "QuotaExceededError")
      setItem.call(this, key, value)
    })
    expect(reflections.letGo(["later"])).toBe(false)
    vi.restoreAllMocks()
    expect(ids()).toEqual(["later"])

    stop()
    expect(asking.now).toBe(0)
    unsubscribe()
    expect(told.size).toBe(0)
    reflections.fromHome({
      held: () => [],
      subscribe: () => nothing,
      watch: () => nothing,
      sweep: () => true,
    })
  })

  it("moves the old answers list over once, as stale answers", () => {
    localStorage.setItem(
      "some-ui:session-reflections",
      JSON.stringify([{ id: "s9", answers: { worthwhile: "no" } }])
    )
    reflections.letGo([])

    expect(reflections.getSnapshot().kept).toMatchObject([
      { id: "legacy-s9", sessionId: "s9", body: { kind: "answers" } },
    ])
    expect(localStorage.getItem("some-ui:session-reflections")).toBeNull()
  })

  it("keeps the old answers list when moving it over could not be stored", () => {
    localStorage.setItem(
      "some-ui:session-reflections",
      JSON.stringify([{ id: "s8", answers: { worthwhile: "yes" } }])
    )
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError")
    })
    reflections.letGo([])

    expect(reflections.getSnapshot().kept).toEqual([])
    expect(localStorage.getItem("some-ui:session-reflections")).not.toBeNull()
    vi.restoreAllMocks()
  })

  describe("one set of answers a session, however the old list moves over", () => {
    const LEGACY = "some-ui:session-reflections"
    const old = (...ids: Array<string>): void =>
      localStorage.setItem(
        LEGACY,
        JSON.stringify(
          ids.map((id) => ({
            id,
            answers: { worthwhile: "no", difficulty: "right" },
          }))
        )
      )
    /** A look as at the next start: the store reads what is kept afresh. */
    const look = (): ReadonlyArray<Reflection> => {
      reflections.letGo([])
      return reflections.getSnapshot().kept
    }
    const given = (): ReadonlyArray<unknown> =>
      look().flatMap(({ sessionId, body }) =>
        body.kind === "answers" ? [[sessionId, body.answers]] : []
      )
    const JOINED = ["s1", { worthwhile: "yes", difficulty: "right" }]
    afterEach(() => {
      vi.restoreAllMocks()
    })

    it.each([0, 30])(
      "joins what was answered again %i days before it moved, that one the later",
      (days) => {
        const at = new Date(Date.now() - days * 24 * 60 * 60_000)
        giveAnswers("s1", { worthwhile: "yes" }, null, at)
        old("s1")
        expect(given()).toEqual([JOINED])
        expect(reflections.getSnapshot().kept).toHaveLength(1)
        expect(localStorage.getItem(LEGACY)).toBeNull()
      }
    )

    it("never writes an old answer again over one changed since, where the move was cut short", () => {
      old("s1", "s2")
      const { setItem } = Storage.prototype
      // The second set to go doesn't fit.
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(function set(
        this: Storage,
        key,
        value
      ): void {
        if (key === "some-ui:reflections" && value.includes('"s1"'))
          throw new DOMException("full", "QuotaExceededError")
        Reflect.apply(setItem, this, [key, value])
      })
      expect(given()).toMatchObject([["s2", { worthwhile: "no" }]])
      expect(localStorage.getItem(LEGACY)).toContain('"s1"')
      giveAnswers("s2", { worthwhile: "yes" }, null)
      expect(given()).toEqual([["s2", { worthwhile: "yes" }]])
      vi.restoreAllMocks()
      expect(given()).toHaveLength(2)
      expect(given()).toContainEqual(["s2", { worthwhile: "yes" }])
    })

    it("keeps answers taken back so, though a row that can't move has no room to be copied aside", () => {
      const odd = { id: "odd", answers: {}, pad: "x".repeat(300) }
      old("s1")
      const rows: unknown = JSON.parse(localStorage.getItem(LEGACY) ?? "[]")
      localStorage.setItem(LEGACY, JSON.stringify([rows, odd].flat()))
      const { setItem } = Storage.prototype
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(function set(
        this: Storage,
        key,
        value
      ): void {
        if (key.startsWith(`${LEGACY}:unreadable`))
          throw new DOMException("full", "QuotaExceededError")
        Reflect.apply(setItem, this, [key, value])
      })
      expect(given()).toHaveLength(1)
      expect(reflections.answer("s1", "difficulty", null, null)).toBe("kept")
      expect(given()).toEqual([["s1", { worthwhile: "no" }]])
      expect(giveAnswers("s1", {}, null)).toBe("kept")
      expect(given()).toEqual([])
      // The row that can't move is still there, then copied aside.
      expect(localStorage.getItem(LEGACY)).toBe(JSON.stringify([odd]))
      vi.restoreAllMocks()
      expect(given()).toEqual([])
      expect(localStorage.getItem(LEGACY)).toBeNull()
      expect(localStorage.getItem(`${LEGACY}:unreadable:1`)).toBe(
        JSON.stringify([odd])
      )
    })

    it("keeps answers taken back so, though the session's old ones still waited for room", () => {
      giveAnswers("s1", { worthwhile: "yes" }, null)
      old("s1", "s2")
      fillStorage()
      expect(given()).toEqual([["s1", { worthwhile: "yes" }]])
      expect(giveAnswers("s1", {}, null)).toBe("kept")
      vi.restoreAllMocks()
      // What it never answered comes, now that there is room.
      expect(given()).toHaveLength(2)
      expect(given()).toContainEqual(["s1", { difficulty: "right" }])
    })

    it("doesn't bring a session's old ones back as its set is let go", () => {
      giveAnswers("s1", { worthwhile: "yes" }, null)
      old("s1")
      fillStorage()
      expect(given()).toEqual([["s1", { worthwhile: "yes" }]])
      const [set] = reflections.getSnapshot().kept
      expect(reflections.letGo([set.id])).toBe(true)
      vi.restoreAllMocks()
      expect(given()).toEqual([])
    })

    it("keeps, at a tap, what moved over since the screen was drawn", () => {
      giveAnswers("s1", { worthwhile: "yes" }, null)
      old("s1")
      expect(reflections.answer("s1", "enthusiasm", "keen", null)).toBe("kept")
      expect(given()).toEqual([
        ["s1", { worthwhile: "yes", difficulty: "right", enthusiasm: "keen" }],
      ])
    })

    it("removes a list that isn't one, once copied aside", () => {
      localStorage.setItem(LEGACY, '{"not":"a list"}')
      reflections.letGo([])
      expect(localStorage.getItem(LEGACY)).toBeNull()
      expect(localStorage.getItem(`${LEGACY}:unreadable:1`)).toContain("not")
    })

    /** Two sets of one session, as a build before this one left them. */
    const doubled = (): void => {
      const set = (id: string, at: string, answers: object): object => ({
        id,
        sessionId: "s1",
        createdAt: at,
        atMs: null,
        body: { kind: "answers", answers },
      })
      localStorage.setItem(
        "some-ui:reflections",
        JSON.stringify([
          set("legacy-s1", "2026-10-01T00:00:00.000Z", {
            worthwhile: "no",
            difficulty: "right",
          }),
          set("own", "2026-10-05T00:00:00.000Z", { worthwhile: "yes" }),
        ])
      )
    }

    it("makes one of two left by a build before", () => {
      doubled()
      expect(given()).toEqual([JOINED])
      expect(look().map(({ id }) => id)).toEqual(["own"])
    })

    it("shows the later, and loses neither, while two can't be made one", () => {
      doubled()
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError")
      })
      expect(answersOf(look(), "s1")?.answers).toEqual({ worthwhile: "yes" })
      vi.restoreAllMocks()
      expect(given()).toEqual([JOINED])
    })

    it("keeps the old ones that wait where the set can't be let go or taken back", () => {
      giveAnswers("s1", { worthwhile: "yes" }, null)
      const [set] = reflections.getSnapshot().kept
      old("s1")
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError")
      })
      expect(reflections.letGo([set.id])).toBe(false)
      expect(giveAnswers("s1", {}, null)).toBe("failed")
      vi.restoreAllMocks()
      expect(given()).toEqual([JOINED])
    })

    const copies = (): ReadonlyArray<unknown> =>
      Object.entries({ ...localStorage })
        .filter(([key]) => key.startsWith("some-ui:reflections:joined:"))
        .map(([, set]): unknown => JSON.parse(String(set)))
    const LEGACY_SET = expect.objectContaining({
      id: "legacy-s1",
      body: {
        kind: "answers",
        answers: { worthwhile: "no", difficulty: "right" },
      },
    })

    it("copies aside, once, the set that said otherwise, before it goes", () => {
      doubled()
      const before = localStorage.getItem("some-ui:reflections")
      expect(given()).toEqual([JOINED])
      expect(copies()).toEqual([LEGACY_SET])
      // As after a kill before the join was stored.
      localStorage.setItem("some-ui:reflections", before ?? "")
      expect(given()).toEqual([JOINED])
      expect(copies()).toHaveLength(1)
    })

    it("leaves both as they are, and takes back neither's answer, while there is no room for that copy", () => {
      doubled()
      const before = localStorage.getItem("some-ui:reflections")
      fillStorage()
      expect(look()).toHaveLength(2)
      expect(reflections.answer("s1", "worthwhile", null, null)).toBe("failed")
      expect(localStorage.getItem("some-ui:reflections")).toBe(before)
      vi.restoreAllMocks()
      expect(given()).toEqual([JOINED])
      expect(copies()).toEqual([LEGACY_SET])
    })

    it("takes back what the later says, with room for the copy and none to join them", () => {
      doubled()
      const rows: ReadonlyArray<object> = JSON.parse(
        localStorage.getItem("some-ui:reflections") ?? "[]"
      )
      const copy = `some-ui:reflections:joined:1${JSON.stringify(rows[0])}`
      fillStorage(copy.length)
      expect(look()).toHaveLength(2)
      expect(copies()).toEqual([LEGACY_SET])
      expect(reflections.answer("s1", "worthwhile", null, null)).toBe("kept")
      expect(given()).toEqual([["s1", { difficulty: "right" }]])
    })

    it("keeps one of two earlier sets that say the same, where a full phone can't join them", () => {
      const set = (id: string, day: number, answers: object): object => ({
        id,
        sessionId: "s1",
        createdAt: `2026-10-0${String(day)}T00:00:00.000Z`,
        atMs: null,
        body: { kind: "answers", answers },
      })
      localStorage.setItem(
        "some-ui:reflections",
        JSON.stringify([
          set("c", 3, { worthwhile: "yes" }),
          set("b", 2, { difficulty: "right" }),
          set("a", 1, { difficulty: "right" }),
        ])
      )
      fillStorage()
      expect(look().map(({ id }) => id)).toEqual(["c", "b"])
      expect(copies()).toEqual([])
      vi.restoreAllMocks()
      expect(given()).toEqual([JOINED])
    })

    it("doesn't bring back one answer replaced, then taken back, while the old one waited", () => {
      const was = { worthwhile: "yes", difficulty: "too-hard" }
      giveAnswers("s1", was, null)
      old("s1")
      fillStorage()
      expect(given()).toEqual([["s1", was]])
      expect(reflections.answer("s1", "difficulty", null, null)).toBe("kept")
      vi.restoreAllMocks()
      expect(given()).toEqual([["s1", { worthwhile: "yes" }]])
    })
  })

  it("remembers which sessions were shared", () => {
    reflections.markShared(["s1", "s1", "s2"], new Date("2026-10-10T21:42:00Z"))
    expect(reflections.getSnapshot().shared).toEqual([
      { sessionId: "s1", sharedAt: "2026-10-10T21:42:00.000Z" },
      { sessionId: "s2", sharedAt: "2026-10-10T21:42:00.000Z" },
    ])
  })

  const some = (of: string, count: number): Array<string> =>
    Array.from({ length: count }, (_, n) => `${of}${String(n)}`)
  it.each(
    [1, SHARED_LIMIT - 1, SHARED_LIMIT, SHARED_LIMIT + 10].flatMap((count) =>
      [0, 20, SHARED_LIMIT].flatMap((before) =>
        [false, true].map((again) => ({ count, before, again }))
      )
    )
  )(
    "SHM1: a share of $count sessions keeps its newest marked, $before marked before it (some of them again: $again)",
    ({ count, before, again }) => {
      // Newest first, as the list is.
      const earlier = some("before", before)
      const shared = [
        ...some("new", count),
        ...(again ? earlier.slice(0, 5) : []),
      ]
      reflections.markShared(earlier)
      reflections.markShared(shared)
      expect(reflections.getSnapshot().shared.map((m) => m.sessionId)).toEqual(
        [...new Set([...shared, ...earlier])].slice(0, SHARED_LIMIT)
      )
    }
  )
})
