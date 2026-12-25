/**
 * @vitest-environment jsdom
 *
 * KS1: a take the list lacks is among the store's takes like any other, over
 * each change made to it, and is found again at the next start.
 */
import { addFailureSink } from "@some-ui/intent-kit"
import type { TakeShelf } from "@some-ui/voice-capture"
import { memoryShelf } from "@some-ui/voice-capture/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { HeldList } from "@/lib/held-list"
import { heldList, onItem } from "@/lib/held-list"
import { fillStorage } from "@/lib/held-list/__tests__/storage-quota"
import type { SoundShelf } from "@/lib/sound-let-go"
import { letGoNoted } from "@/lib/sound-let-go"

import type { Item, LeavingStore } from "./leaving-store"
import { isItem, leavingStore } from "./leaving-store"

const KEY = "test:held"

let audio: ReturnType<typeof memoryShelf>

const sound = (): SoundShelf<TakeShelf> =>
  letGoNoted(() => localStorage, KEY, audio)

/** The store as the app opens it: `open` is its start. */
function store(max = 10): HeldList<Item> {
  return heldList({
    key: KEY,
    max,
    isItem,
    at: ({ at }) => at,
    stands: onItem(),
    shelf: { audio: sound, isFresh: () => false },
  })
}

async function say(
  on: HeldList<Item>,
  id: string,
  at: number,
  supersedes: string | null = null
): Promise<void> {
  const entry = { item: { id, at }, supersedes }
  await audio.put(id, new Blob(["v"]), entry)
  on.add(entry)
}

const shown = (on: HeldList<Item>): Array<string> =>
  on
    .read()
    .map(({ id, standing }) =>
      standing === undefined ? id : `${id}:${standing}`
    )

const listed = (): unknown => {
  const raw = localStorage.getItem(KEY)
  const rows: unknown = raw === null ? [] : JSON.parse(raw)
  return Array.isArray(rows)
    ? rows.map((row: unknown) => String(Reflect.get(Object(row), "id")))
    : rows
}

/** What refuses the list's write, and what lets it through again. */
const REFUSALS = [
  [
    "the storage full",
    (): void => {
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError")
      })
    },
  ],
  [
    "the storage shut",
    (): void => {
      for (const method of ["getItem", "setItem"] as const)
        vi.spyOn(Storage.prototype, method).mockImplementation(() => {
          throw new DOMException("shut", "SecurityError")
        })
    },
  ],
] as const

beforeEach(() => {
  localStorage.clear()
  audio = memoryShelf()
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe.each(REFUSALS)("a take said with %s (KS1)", (_, refuse) => {
  it("is shown at once, found at each start, and listed with the first write that fits", async () => {
    refuse()
    await say(store(), "a", 1)
    const again = store()
    await again.open()
    expect(shown(again)).toEqual(["a"])
    vi.restoreAllMocks()
    const next = store()
    await next.open()
    expect(shown(next)).toEqual(["a"])
    expect(listed()).toEqual(["a"])
    // The start after finds it listed, and its entry goes.
    expect(await audio.unlisted()).toHaveLength(1)
    await store().open()
    expect(await audio.unlisted()).toEqual([])
  })

  it("is let go for good", async () => {
    refuse()
    const on = store()
    await say(on, "a", 1)
    expect(on.remove(["a"])).toBe(true)
    await audio.remove(["a"])
    expect(shown(on)).toEqual([])
    vi.restoreAllMocks()
    const next = store()
    await next.open()
    expect(shown(next)).toEqual([])
  })

  it("keeps a change made to it, over a start", async () => {
    refuse()
    const on = store()
    await say(on, "a", 1)
    const aside = (item: Item): Item => ({ ...item, standing: "set-aside" })
    expect(on.update(aside)).toBe(true)
    expect(shown(on)).toEqual(["a:set-aside"])
    const next = store()
    await next.open()
    expect(shown(next)).toEqual(["a:set-aside"])
  })
})

describe("a take the list lacks, beside those it has (KS1)", () => {
  const full = REFUSALS[0][1]

  it("supersedes the one it was said over, over a start, and in the list once it fits", async () => {
    const on = store()
    await say(on, "a", 1)
    full()
    await say(on, "b", 2, "a")
    expect(shown(on)).toEqual(["b", "a:earlier"])
    const next = store()
    await next.open()
    expect(shown(next)).toEqual(["b", "a:earlier"])
    vi.restoreAllMocks()
    await say(next, "c", 3)
    expect(shown(store())).toEqual(["c", "b", "a:earlier"])
  })

  it("never undoes a Let go of the one it was said over", async () => {
    const on = store()
    await say(on, "a", 1)
    on.update((item) => ({ ...item, standing: "set-aside" }))
    full()
    await say(on, "b", 2, "a")
    vi.restoreAllMocks()
    await say(on, "c", 3)
    expect(shown(on)).toEqual(["c", "b", "a:set-aside"])
  })

  it("sorts by when each was said, one found late among them", async () => {
    const on = store()
    await audio.put("late", new Blob(["v"]), {
      item: { id: "late", at: 2 },
      supersedes: null,
    })
    await say(on, "a", 1)
    await say(on, "c", 3)
    await on.open()
    expect(shown(on)).toEqual(["c", "late", "a"])
    expect(listed()).toEqual(["c", "late", "a"])
  })

  it("refuses, whole, a change or removal of one the list has while it can't be written", async () => {
    const on = store()
    await say(on, "a", 1)
    full()
    await say(on, "b", 2)
    expect(on.update((item) => ({ ...item, standing: "set-aside" }))).toBe(
      false
    )
    expect(on.remove(["a", "b"])).toBe(false)
    expect(shown(on)).toEqual(["b", "a"])
  })

  it("never lets the list drop its oldest past its limit", async () => {
    const on = store(2)
    await say(on, "a", 1)
    await say(on, "b", 2)
    // As after a kill: the list still has what was let go for this one.
    await audio.put("c", new Blob(["v"]), {
      item: { id: "c", at: 3 },
      supersedes: null,
    })
    await on.open()
    expect(shown(on)).toEqual(["c", "b", "a"])
    expect(listed()).toEqual(["b", "a"])
    expect(on.remove(["a"])).toBe(true)
    expect(listed()).toEqual(["c", "b"])
  })

  it("leaves an entry it can't read where it is, its audio too", async () => {
    await audio.put("odd", new Blob(["v"]), { what: "no build knows" })
    const on = store()
    await on.open()
    expect(shown(on)).toEqual([])
    expect(await audio.ids()).toEqual(["odd"])
    expect(await audio.unlisted()).toHaveLength(1)
  })

  const aside = (item: Item): Item => ({ ...item, standing: "set-aside" })
  const change =
    (id: string) =>
    (item: Item): Item =>
      item.id === id ? aside(item) : item

  it("still removes and changes, alone, those the list has where that fits", async () => {
    const on = store()
    await say(on, "a", 1)
    await say(on, "b", 2)
    // Too little for a take, and with one gone enough for a change.
    fillStorage(10)
    for (const [id, at] of [
      ["c", 3],
      ["d", 4],
    ] as const)
      await say(on, id, at)
    expect(on.remove(["a"])).toBe(true)
    await audio.remove(["a"])
    expect(listed()).toEqual(["b"])
    expect(on.update(change("b"))).toBe(true)
    expect(shown(on)).toEqual(["d", "c", "b:set-aside"])
    const next = store()
    await next.open()
    expect(shown(next)).toEqual(["d", "c", "b:set-aside"])
  })

  it("still changes those the list has while there is one take past its limit", async () => {
    const on = store(2)
    await say(on, "a", 1)
    await say(on, "b", 2)
    await say(on, "c", 3)
    expect(on.update(change("a"))).toBe(true)
    expect(shown(store(2))).toEqual(["b", "a:set-aside"])
    expect(shown(on)).toEqual(["c", "b", "a:set-aside"])
  })

  it.each([
    ["once the phone has room", (): void => void vi.restoreAllMocks()],
    ["while it is still full", (): void => undefined],
  ])(
    "leaves the one it was said over earlier once it is let go itself, at the next start %s",
    async (_, then) => {
      const on = store()
      await say(on, "a", 1)
      fillStorage()
      await say(on, "b", 2, "a")
      expect(on.remove(["b"])).toBe(true)
      await audio.remove(["b"])
      expect(shown(on)).toEqual(["a:earlier"])
      const next = store()
      await next.open()
      expect(shown(next)).toEqual(["a:earlier"])
      then()
      const after = store()
      await after.open()
      expect(shown(after)).toEqual(["a:earlier"])
      vi.restoreAllMocks()
      await store().open()
      await store().open()
      expect(shown(store())).toEqual(["a:earlier"])
      expect(await audio.unlisted()).toEqual([])
    }
  )

  it("keeps its entry however often one page reads the shelf", async () => {
    full()
    const on = store()
    await say(on, "a", 1)
    await on.open()
    await on.open()
    vi.restoreAllMocks()
    // Listed now, but by this page: the list may not be saved yet.
    await on.open()
    await on.open()
    expect(await audio.unlisted()).toHaveLength(1)
  })

  it("leaves one the list lacks as well earlier, over each start and once there is room", async () => {
    const on = store()
    await say(on, "z", 0)
    fillStorage()
    await say(on, "a", 1)
    await say(on, "b", 2, "a")
    expect(on.remove(["b"])).toBe(true)
    await audio.remove(["b"])
    for (const _start of [1, 2]) {
      const next = store()
      await next.open()
      expect(shown(next)).toEqual(["a:earlier", "z"])
    }
    vi.restoreAllMocks()
    await store().open()
    expect(shown(store())).toEqual(["a:earlier", "z"])
  })

  it("keeps what it said of the one before through a start whose storage is shut", async () => {
    const on = store()
    await say(on, "a", 1)
    fillStorage()
    await say(on, "b", 2, "a")
    on.remove(["b"])
    // The one before is heard from home: its audio has left this phone.
    await audio.remove(["a", "b"])
    vi.restoreAllMocks()
    REFUSALS[1][1]()
    await store().open()
    vi.restoreAllMocks()
    const next = store()
    await next.open()
    expect(shown(next)).toEqual(["a:earlier"])
  })

  it("keeps it too when the list was killed before it was saved with it", async () => {
    const on = store()
    await say(on, "a", 1)
    const saved = localStorage.getItem(KEY) ?? ""
    fillStorage()
    await say(on, "b", 2, "a")
    vi.restoreAllMocks()
    // The write that takes b off fits whole, and gives a its standing.
    expect(on.remove(["b"])).toBe(true)
    await audio.remove(["b"])
    await on.open()
    await on.open()
    localStorage.setItem(KEY, saved)
    const next = store()
    await next.open()
    expect(shown(next)).toEqual(["a:earlier"])
  })

  it("changes a listed take though another's standing wouldn't fit beside it", async () => {
    const on = store()
    await say(on, "a", 1)
    await say(on, "c", 2)
    on.update(change("c"))
    fillStorage()
    await say(on, "b", 3, "a")
    // Shorter by less than the standing the list has no room for.
    const again = (item: Item): Item => ({ ...item, standing: "earlier" })
    expect(on.update((item) => (item.id === "c" ? again(item) : item))).toBe(
      true
    )
    expect(shown(on)).toEqual(["b", "c:earlier", "a:earlier"])
  })

  describe.each([
    ["the list was saved with neither", false],
    ["the list was saved with it as said", true],
  ])("set aside with room, killed before that was saved: %s", (_, had) => {
    it("stays set aside, over each start until the list was saved so", async () => {
      const on = store()
      await say(on, "z", 0)
      const before = localStorage.getItem(KEY) ?? ""
      await say(on, "a", 1)
      const saved = had ? (localStorage.getItem(KEY) ?? "") : before
      expect(on.update(change("a"))).toBe(true)
      for (const _kill of [1, 2]) {
        localStorage.setItem(KEY, saved)
        const next = store()
        await next.open()
        expect(shown(next)).toEqual(["a:set-aside", "z"])
      }
      await store().open()
      expect(await audio.unlisted()).toEqual([])
      expect(shown(store())).toEqual(["a:set-aside", "z"])
    })

    it("stays sent, once it waited for its Send", async () => {
      const on = store()
      const item: Item = { id: "a", at: 1, waits: true }
      const before = localStorage.getItem(KEY) ?? "[]"
      await audio.put("a", new Blob(["v"]), { item, supersedes: null })
      on.add({ item, supersedes: null })
      const saved = had ? (localStorage.getItem(KEY) ?? "") : before
      on.update(({ waits: _sent, ...sent }) => sent)
      localStorage.setItem(KEY, saved)
      const next = store()
      await next.open()
      expect(next.read()).toEqual([{ id: "a", at: 1 }])
    })
  })

  it("still sends and removes others where one the shelf says more of has no room to be listed so", async () => {
    const on = store()
    await say(on, "a", 1)
    await say(on, "gone", 2)
    const item: Item = { id: "b", at: 3, waits: true }
    await audio.put("b", new Blob(["v"]), { item, supersedes: null })
    on.add({ item, supersedes: null })
    const saved = localStorage.getItem(KEY) ?? ""
    on.update(change("a"))
    localStorage.setItem(KEY, saved)
    fillStorage()
    const next = store()
    await next.open()
    expect(
      next.update(({ waits: _sent, ...sent }) => ({ ...sent, id: sent.id }))
    ).toBe(true)
    expect(next.remove(["gone"])).toBe(true)
    await sound().remove(["gone"])
    const after = [
      { id: "b", at: 3 },
      expect.objectContaining(aside({ id: "a", at: 1 })),
    ]
    expect(next.read()).toEqual(after)
    const last = store()
    await last.open()
    expect(last.read()).toEqual(after)
  })

  it("shows what a start found though clearing up after it failed", async () => {
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    await audio.put("a", new Blob(["v"]), {
      item: { id: "a", at: 1 },
      supersedes: null,
    })
    audio.listed = (): Promise<never> => Promise.reject(new Error("idb"))
    const on = store()
    await on.open()
    expect(shown(on)).toEqual(["a"])
  })

  it("stays gone when let go on a full phone while a start reads the shelf", async () => {
    full()
    const on = store()
    await say(on, "a", 1)
    const reading = on.open()
    expect(on.remove(["a"])).toBe(true)
    await reading
    expect(shown(on)).toEqual([])
  })

  it("never shows again one let go whose removal keeps failing, and shows the rest", async () => {
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    full()
    const on = store()
    await say(on, "a", 1)
    await say(on, "b", 2)
    vi.restoreAllMocks()
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    audio.remove = (): Promise<never> => Promise.reject(new Error("idb"))
    expect(on.remove(["a"])).toBe(true)
    await expect(sound().remove(["a"])).rejects.toThrow("idb")
    // As killed before the list was saved.
    localStorage.removeItem(KEY)
    const next = store()
    await sound().finish(() => [])
    await next.open()
    expect(shown(next)).toEqual(["b"])
  })
})

describe("a take whose audio left for home, killed before the list was saved (KS1)", () => {
  const store = (): LeavingStore => leavingStore(KEY, sound, () => audio)
  /** Home holds these: their audio leaves, the takes stay shown. */
  const goHome = (
    on: ReturnType<typeof store>,
    ids: ReadonlyArray<string>
  ): Promise<void> => on.letGo(new Set(ids))
  const rows = (on: HeldList<Item>): Array<unknown> =>
    on.read().map(({ id, standing, onHome }) => [id, standing, onHome])
  const start = async (): Promise<ReturnType<typeof store>> => {
    const on = store()
    await on.open()
    return on
  }

  it.each([
    ["the list had it saved", true],
    ["the list was never saved with it", false],
  ])("is shown as heard from home, where %s", async (_, had) => {
    const on = store()
    await say(on, "a", 1)
    const before = localStorage.getItem(KEY) ?? ""
    await say(on, "b", 2, "a")
    const saved = had ? (localStorage.getItem(KEY) ?? "") : before
    await goHome(on, ["b"])
    for (const _kill of [1, 2]) {
      localStorage.setItem(KEY, saved)
      expect(rows(await start())).toEqual([
        ["b", undefined, true],
        ["a", "earlier", undefined],
      ])
    }
    // Saved this time: its entry goes at the start that finds it so.
    expect(rows(await start())).toHaveLength(2)
    expect(await audio.unlisted()).toEqual([])
  })

  it("is found however often the page it left on read the shelf", async () => {
    const on = store()
    await say(on, "a", 1)
    const saved = localStorage.getItem(KEY) ?? ""
    await goHome(on, ["a"])
    await on.open()
    await on.open()
    localStorage.setItem(KEY, saved)
    expect(rows(await start())).toEqual([["a", undefined, true]])
  })

  it.each([
    ["set aside", ["a:set-aside"], "this page's next read"],
    ["set aside", ["a:set-aside"], "the next start"],
    ["said again", ["b", "a:earlier"], "this page's next read"],
    ["said again", ["b", "a:earlier"], "the next start"],
  ])(
    "keeps what was done to it before a start could read the shelf: %s, %s at %s",
    async (what, after, when) => {
      const on = store()
      await say(on, "a", 1)
      const saved = localStorage.getItem(KEY) ?? ""
      await goHome(on, ["a"])
      localStorage.setItem(KEY, saved)
      const next = store()
      const { ids } = audio
      audio.ids = (): Promise<never> => Promise.reject(new Error("idb"))
      await expect(next.open()).rejects.toThrow("shut")
      audio.ids = ids
      if (what === "said again") await say(next, "b", 2, "a")
      else next.update((item) => ({ ...item, standing: "set-aside" }))
      const last = when === "the next start" ? store() : next
      await last.open()
      expect(shown(last)).toEqual(after)
      expect(last.read().find(({ id }) => id === "a")?.onHome).toBe(true)
    }
  )

  it("is shown as it was when it left, not as the older list has it", async () => {
    const on = store()
    await say(on, "a", 1)
    on.update((item) => ({ ...item, waits: true }))
    const saved = localStorage.getItem(KEY) ?? ""
    on.update(({ waits: _sent, ...item }) => item)
    await goHome(on, ["a"])
    localStorage.setItem(KEY, saved)
    expect((await start()).read()).toEqual([{ id: "a", at: 1, onHome: true }])
  })

  it("stays set aside where that was done once it had left, and was never saved", async () => {
    const on = store()
    await say(on, "a", 1)
    const saved = localStorage.getItem(KEY) ?? ""
    await goHome(on, ["a"])
    on.update((item) => ({ ...item, standing: "set-aside" }))
    localStorage.setItem(KEY, saved)
    expect(rows(await start())).toEqual([["a", "set-aside", true]])
  })

  it.each([
    ["the list doesn't have it", false],
    ["the list has it, its entry cleared", true],
  ])(
    "stays set aside where that was done as its audio was leaving, over each kill: %s (#4419)",
    async (_, had) => {
      const on = store()
      const before = localStorage.getItem(KEY) ?? "[]"
      await say(on, "a", 1)
      const saved = had ? (localStorage.getItem(KEY) ?? "") : before
      // A start that finds it listed clears its entry.
      if (had) await start()
      const leaving = had ? await start() : on
      // Its mark is written, and its audio's removal never done.
      const { remove } = audio
      audio.remove = (): Promise<never> => Promise.reject(new Error("idb"))
      await expect(goHome(leaving, ["a"])).rejects.toThrow("idb")
      audio.remove = remove
      // As one set aside while the mark was on its way there reads.
      if (!had)
        await audio.put("on-home::a", new Blob([]), {
          item: { id: "a", at: 1 },
          supersedes: null,
        })
      const aside = (item: Item): Item => ({ ...item, standing: "set-aside" })
      if (had) leaving.update(aside)
      else
        await audio.note("a", {
          item: aside({ id: "a", at: 1 }),
          supersedes: null,
        })
      for (const _kill of [1, 2, 3]) {
        localStorage.setItem(KEY, saved)
        expect(rows(await start())).toEqual([["a", "set-aside", undefined]])
      }
      // Saved so, all of it goes but the audio.
      await start()
      expect(await audio.unlisted()).toEqual([])
      expect(await audio.ids()).toEqual(["a"])
    }
  )

  it("leaves the one it was said over earlier where it was let go, and killed before the shelf did any of that (#4419)", async () => {
    const on = store()
    await say(on, "a", 1)
    await start()
    const full = localStorage.getItem(KEY) ?? ""
    // No room to list it, or to say the one before it is earlier.
    fillStorage(0)
    await say(on, "b", 2, "a")
    vi.restoreAllMocks()
    // What the device had saved: the list without it, and the note to go.
    sound().owe(["b", "on-home::b"])
    expect(localStorage.getItem(KEY)).toBe(full)
    for (const _start of [1, 2, 3]) {
      expect(rows(await start())).toEqual([["a", "earlier", undefined]])
      expect(await audio.ids()).toEqual(["a"])
    }
  })

  it.each([
    ["the shelf can't be read once", "unlisted", "b"],
    ["the shelf refuses to keep that once", "mark", "b"],
    ["its mark alone says it", null, "on-home::b"],
  ] as const)(
    "leaves the one it was said over earlier where its removal is finished at a start: %s (#4419)",
    async (_, refused, at) => {
      vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
      const on = store()
      await say(on, "a", 1)
      await start()
      await audio.put(at, new Blob([]), {
        item: { id: "b", at: 2 },
        supersedes: "a",
      })
      sound().owe(["b", "on-home::b"])
      if (refused !== null)
        vi.spyOn(audio, refused).mockRejectedValueOnce(new Error("idb"))
      if (refused === "unlisted") await expect(start()).rejects.toThrow("shut")
      for (const _start of [1, 2, 3])
        expect(rows(await start())).toEqual([["a", "earlier", undefined]])
      expect(await audio.ids()).toEqual(["a"])
      expect(await audio.unlisted()).toEqual([])
    }
  )

  it.each([
    ["earlier", "is here", false, undefined],
    ["earlier", "has gone home", true, undefined],
    ["set-aside", "is here", false, "set-aside"],
    ["set-aside", "has gone home", true, "set-aside"],
  ] as const)(
    "reads as %s where a kill brings it back once let go, and the one said over it %s (#4419)",
    async (standing, _, isGone, was) => {
      const on = store()
      await say(on, "a", 1)
      if (was !== undefined) on.update((item) => ({ ...item, standing: was }))
      await say(on, "b", 2, "a")
      if (isGone) await goHome(on, ["b"])
      // As saved in a list without it, its removal never done or noted.
      const saved = JSON.stringify([{ id: "b", at: 2 }])
      for (const _kill of [1, 2, 3]) {
        localStorage.setItem(KEY, saved)
        expect(rows(await start())).toEqual([
          ["b", undefined, isGone ? true : undefined],
          ["a", standing, undefined],
        ])
      }
    }
  )

  it("stays set aside where that was done as home's delete was being marked (#4419)", async () => {
    const on = store()
    await say(on, "a", 1)
    const saved = localStorage.getItem(KEY) ?? ""
    await goHome(on, ["a"])
    const { put } = audio
    vi.spyOn(audio, "put").mockImplementationOnce(async (...mark) => {
      // Noted after the mark lands, as the shelf does one thing at a time.
      const written = put(...mark)
      on.update((item) => ({ ...item, standing: "set-aside" }))
      await written
    })
    await on.letGoDeleted(new Set(["a"]))
    // Its first mark goes, so the delete's is the only word of it.
    await audio.remove(["on-home::a"])
    localStorage.setItem(KEY, saved)
    expect((await start()).read()).toEqual([
      expect.objectContaining({
        id: "a",
        standing: "set-aside",
        onHome: true,
        deletedAt: expect.any(Number),
      }),
    ])
  })

  const ASIDE = { id: "a", at: 1, standing: "set-aside" } as const
  const aside = (item: Item): Item => ({ ...item, standing: "set-aside" })

  it("stays set aside where home's delete is finished at a start killed as its sound goes (#4419)", async () => {
    await say(store(), "a", 1)
    const saved = localStorage.getItem(KEY) ?? ""
    // Beside its sound it is set aside; its delete's mark was written before.
    await audio.note("a", { item: ASIDE, supersedes: null })
    await audio.put("on-home:5:a", new Blob([]), {
      item: { id: "a", at: 1 },
      supersedes: null,
    })
    const { remove } = audio
    vi.spyOn(audio, "remove").mockImplementationOnce(async (ids) => {
      await remove(ids)
      throw new Error("killed")
    })
    await expect(start()).rejects.toThrow("shut")
    expect(await audio.ids()).toEqual(["on-home:5:a"])
    for (const _kill of [1, 2]) {
      localStorage.setItem(KEY, saved)
      expect(rows(await start())).toEqual([["a", "set-aside", true]])
    }
  })

  it("keeps the later one's word until the earlier one's own entry says it (#4419)", async () => {
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    const on = store()
    await say(on, "a", 1)
    await say(on, "b", 2, "a")
    const saved = JSON.stringify([{ id: "b", at: 2 }])
    localStorage.setItem(KEY, saved)
    vi.spyOn(audio, "note").mockRejectedValueOnce(new Error("idb"))
    for (const _kill of [1, 2, 3]) {
      expect(rows(await start())).toEqual([
        ["b", undefined, undefined],
        ["a", "earlier", undefined],
      ])
      localStorage.setItem(KEY, saved)
    }
  })

  it("leaves the one it was said over earlier where home's delete is finished at the start that couldn't write that (#4419)", async () => {
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    await say(store(), "a", 1)
    const saved = JSON.stringify([{ id: "b", at: 2 }])
    const later = { item: { id: "b", at: 2, deletedAt: 5 }, supersedes: "a" }
    await audio.put("b", new Blob(["v"]), later)
    await audio.put("on-home:5:b", new Blob([]), later)
    vi.spyOn(audio, "note").mockRejectedValueOnce(new Error("idb"))
    for (const _kill of [1, 2, 3]) {
      localStorage.setItem(KEY, saved)
      expect(rows(await start())).toEqual([
        ["b", undefined, true],
        ["a", "earlier", undefined],
      ])
      expect(await audio.ids()).not.toContain("b")
    }
  })

  it("finishes home's delete at a start though its mark can't be written again (#4419)", async () => {
    await say(store(), "a", 1)
    await audio.put("on-home:5:a", new Blob([]), {
      item: { id: "a", at: 1 },
      supersedes: null,
    })
    vi.spyOn(audio, "put").mockRejectedValueOnce(new Error("full"))
    expect(rows(await start())).toEqual([["a", undefined, true]])
    expect(await audio.ids()).not.toContain("a")
  })

  it("stays set aside where that was done as a start read the one said over it (#4419)", async () => {
    REFUSALS[0][1]()
    const on = store()
    await say(on, "a", 1)
    await say(on, "b", 2, "a")
    const { unlisted } = audio
    vi.spyOn(audio, "unlisted").mockImplementationOnce(async () => {
      const entries = await unlisted()
      on.update((item) => (item.id === "a" ? aside(item) : item))
      return entries
    })
    await on.open()
    expect(shown(await start())).toEqual(["b", "a:set-aside"])
  })

  it("leaves the one it was said over earlier though the list is put back once its removal is finished (#4419)", async () => {
    const on = store()
    await say(on, "a", 1)
    await start()
    const saved = localStorage.getItem(KEY) ?? ""
    await audio.put("b", new Blob(["v"]), {
      item: { id: "b", at: 2 },
      supersedes: "a",
    })
    sound().owe(["b"])
    for (const _kill of [1, 2, 3]) {
      expect(rows(await start())).toEqual([["a", "earlier", undefined]])
      expect(await audio.ids()).toEqual(["a"])
      localStorage.setItem(KEY, saved)
    }
  })

  it.each(["letGo", "letGoDeleted"] as const)(
    "stays set aside where that was done as the shelf looked for its mark's room, and killed as its sound went: %s (#4419)",
    async (why) => {
      const on = store()
      await say(on, "a", 1)
      const saved = localStorage.getItem(KEY) ?? ""
      const { put } = audio
      vi.spyOn(audio, "put").mockImplementationOnce(async (...mark) => {
        on.update(aside)
        await Promise.resolve()
        await put(...mark)
      })
      const { remove } = audio
      vi.spyOn(audio, "remove").mockImplementationOnce(async (ids) => {
        await remove(ids)
        throw new Error("killed")
      })
      await expect(on[why](new Set(["a"]))).rejects.toThrow("killed")
      localStorage.setItem(KEY, saved)
      expect(rows(await start())).toEqual([["a", "set-aside", true]])
    }
  )

  it("stays set aside over each kill, though the list was saved with its leaving", async () => {
    const on = store()
    await say(on, "a", 1)
    await goHome(on, ["a"])
    const saved = localStorage.getItem(KEY) ?? ""
    on.update((item) => ({ ...item, standing: "set-aside" }))
    for (const _kill of [1, 2, 3]) {
      localStorage.setItem(KEY, saved)
      expect(rows(await start())).toEqual([["a", "set-aside", true]])
    }
    expect(rows(await start())).toEqual([["a", "set-aside", true]])
    expect(await audio.unlisted()).toEqual([])
  })

  it("keeps what the list came to say of it since, though the list never had its leaving", async () => {
    const on = store()
    await say(on, "a", 1)
    const saved = JSON.stringify([
      { id: "a", at: 1, waits: true, prompted: true },
    ])
    await goHome(on, ["a"])
    localStorage.setItem(KEY, saved)
    expect((await start()).read()).toEqual([
      { id: "a", at: 1, onHome: true, prompted: true },
    ])
  })

  it("stays set aside where the older list has it only earlier", async () => {
    const on = store()
    await say(on, "a", 1)
    await say(on, "b", 2, "a")
    const saved = localStorage.getItem(KEY) ?? ""
    on.update((item) =>
      item.id === "a" ? { ...item, standing: "set-aside" } : item
    )
    await goHome(on, ["a"])
    localStorage.setItem(KEY, saved)
    expect(shown(await start())).toEqual(["b", "a:set-aside"])
  })

  it("takes a change once it is back, as any other", async () => {
    const on = store()
    await say(on, "a", 1)
    const saved = localStorage.getItem(KEY) ?? ""
    await goHome(on, ["a"])
    localStorage.setItem(KEY, saved)
    const next = await start()
    next.update((item) => ({ ...item, standing: "set-aside" }))
    expect(rows(next)).toEqual([["a", "set-aside", true]])
  })

  it("stays earlier while the list lacks it, once the one said over it is let go", async () => {
    const on = store()
    await say(on, "z", 0)
    const saved = localStorage.getItem(KEY) ?? ""
    await say(on, "a", 1)
    await goHome(on, ["a"])
    await say(on, "b", 2, "a")
    expect(on.remove(["b"])).toBe(true)
    await sound().remove(["b"])
    for (const _kill of [1, 2]) {
      localStorage.setItem(KEY, saved)
      expect(rows(await start())).toEqual([
        ["a", "earlier", true],
        ["z", undefined, undefined],
      ])
    }
  })

  it("is shown so while the phone is full, a change to it too", async () => {
    const on = store()
    await say(on, "a", 1)
    const saved = localStorage.getItem(KEY) ?? ""
    await goHome(on, ["a"])
    localStorage.setItem(KEY, saved)
    REFUSALS[0][1]()
    expect(rows(await start())).toEqual([["a", undefined, true]])
    await say(on, "b", 2)
    await goHome(on, ["b"])
    on.update((item) =>
      item.id === "b" ? { ...item, standing: "set-aside" } : item
    )
    expect(rows(await start())).toEqual([
      ["b", "set-aside", true],
      ["a", undefined, true],
    ])
  })

  it("stays gone once let go, and leaves the one it was said over earlier", async () => {
    const on = store()
    await say(on, "a", 1)
    const saved = localStorage.getItem(KEY) ?? ""
    await say(on, "b", 2, "a")
    await goHome(on, ["b"])
    localStorage.setItem(KEY, saved)
    const next = await start()
    expect(next.remove(["b"])).toBe(true)
    localStorage.setItem(KEY, saved)
    expect(rows(await start())).toEqual([["a", "earlier", undefined]])
  })

  it.each([
    ["set aside", "a:set-aside", (): Promise<void> => Promise.resolve()],
    [
      "said again",
      "b,a:earlier",
      (on: HeldList<Item>): Promise<void> => say(on, "b", 2, "a"),
    ],
  ])(
    "keeps what is done to it while a start reads the shelf: %s",
    async (what, after, act) => {
      const on = store()
      await say(on, "a", 1)
      const saved = localStorage.getItem(KEY) ?? ""
      await goHome(on, ["a"])
      localStorage.setItem(KEY, saved)
      const next = store()
      let read = (): void => undefined
      const { ids } = audio
      audio.ids = async (): Promise<Array<string>> => {
        audio.ids = ids
        await new Promise<void>((resolve) => (read = resolve))
        return ids()
      }
      const reading = next.open()
      if (what === "set aside")
        next.update((item) => ({ ...item, standing: "set-aside" }))
      await act(next)
      read()
      await reading
      expect(shown(next).join(",")).toBe(after)
      expect(next.read().find(({ id }) => id === "a")?.onHome).toBe(true)
    }
  )

  it("stays gone once let go, though no start had read its entry and clearing it failed", async () => {
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    const on = store()
    await say(on, "a", 1)
    await say(on, "z", 0)
    await goHome(on, ["a"])
    const { remove, listed: clear } = audio
    audio.remove = (): Promise<never> => Promise.reject(new Error("idb"))
    audio.listed = audio.remove
    expect(store().remove(["a"])).toBe(true)
    await Promise.resolve()
    expect(rows(await start())).toEqual([["z", undefined, undefined]])
    Object.assign(audio, { remove, listed: clear })
    await sound().finish(() => [])
    expect(rows(await start())).toEqual([["z", undefined, undefined]])
    expect(await audio.ids()).toEqual(["z"])
  })

  it("stays gone once let go before a start read that home had deleted it", async () => {
    const on = store()
    await say(on, "a", 1)
    await goHome(on, ["a"])
    // Beside the first mark, the one home's delete leaves.
    await audio.put("on-home:5:a", new Blob([]), {
      item: { id: "a", at: 1 },
      supersedes: null,
    })
    const next = store()
    expect(next.remove(["a"])).toBe(true)
    await vi.waitFor(async () => {
      expect(await audio.ids()).toEqual([])
    })
    expect(rows(next)).toEqual([])
    expect(rows(await start())).toEqual([])
  })

  it("stays gone when let go while a start reads the shelf", async () => {
    const on = store()
    await say(on, "a", 1)
    await goHome(on, ["a"])
    const next = store()
    const reading = next.open()
    expect(next.remove(["a"])).toBe(true)
    await reading
    expect(rows(next)).toEqual([])
  })

  it("leaves the one it was said over earlier when let go before the list was saved with either", async () => {
    const on = store()
    await say(on, "a", 1)
    const saved = localStorage.getItem(KEY) ?? ""
    await say(on, "b", 2, "a")
    expect(on.remove(["b"])).toBe(true)
    await sound().remove(["b"])
    localStorage.setItem(KEY, saved)
    expect(rows(await start())).toEqual([["a", "earlier", undefined]])
  })
})

describe("a take whose list was moved aside for a row one build can't read (KS1, #4416)", () => {
  /** A row a later build wrote, which `older` can't read. */
  const later = { id: "b", at: 2, mood: "said later" }
  const older = (): HeldList<Item> =>
    heldList({
      key: KEY,
      max: 10,
      isItem: (value): value is Item =>
        isItem(value) && !Object.hasOwn(value, "mood"),
      at: ({ at }) => at,
      stands: onItem<Item>(),
      shelf: { audio: sound, isFresh: () => false },
    })
  const keep = async (rows: ReadonlyArray<object>): Promise<void> => {
    for (const row of rows)
      await audio.put(String(Reflect.get(row, "id")), new Blob(["v"]))
    localStorage.setItem(KEY, JSON.stringify(rows))
  }
  /** The older build opens on `rows`, and writes the list it could read of them. */
  const goBack = async (rows: ReadonlyArray<object>): Promise<void> => {
    await keep(rows)
    const on = older()
    await on.open()
    await say(on, "z", 9)
    on.remove(["z"])
    await audio.remove(["z"])
    expect(listed()).not.toContain("b")
  }
  const failures = (): Array<string> => {
    const said: Array<string> = []
    removeSink = addFailureSink(({ error }) => said.push(error.summary))
    return said
  }
  let removeSink = (): void => undefined
  afterEach(() => removeSink())

  it("is back, as it was, once a build that can read it opens, and the older build says it can't", async () => {
    await keep([{ id: "c", at: 3 }, later, { id: "a", at: 1 }])
    const said = failures()
    const on = older()
    await on.open()
    expect(shown(on)).toEqual(["c", "a"])
    expect(said).toEqual([
      "1 recording is on this phone, and this version can't read what the phone noted of it.",
    ])
    // What the older build does since stands: one let go, one said.
    expect(on.remove(["a"])).toBe(true)
    await audio.remove(["a"])
    await say(on, "d", 4)
    for (const _start of [1, 2, 3]) {
      const next = store()
      await next.open()
      expect(shown(next)).toEqual(["d", "c", "b"])
      expect(next.read()).toContainEqual(later)
    }
    expect(said).toHaveLength(1)
    expect(await audio.unlisted()).toEqual([])
  })

  it("stays gone once let go, though the list moved aside still has it", async () => {
    await goBack([later])
    const on = store()
    await on.open()
    expect(on.remove(["b"])).toBe(true)
    await on.open()
    expect(shown(on)).toEqual([])
    await audio.remove(["b"])
    const next = store()
    await next.open()
    expect(shown(next)).toEqual([])
    expect(await audio.unlisted()).toEqual([])
  })

  it("isn't brought back while its removal is owed", async () => {
    await goBack([later])
    sound().owe(["b"])
    const next = store()
    await next.open()
    expect(shown(next)).toEqual([])
  })

  it("is as the newest list moved aside has it, and is shown and changed on a full phone", async () => {
    localStorage.setItem(`${KEY}:unreadable:1`, JSON.stringify([later]))
    await goBack([{ ...later, standing: "earlier" }])
    fillStorage()
    const on = store()
    await on.open()
    expect(shown(on)).toEqual(["b:earlier"])
    expect(on.update((item) => ({ ...item, standing: "set-aside" }))).toBe(true)
    await Promise.resolve()
    const next = store()
    await next.open()
    expect(shown(next)).toEqual(["b:set-aside"])
  })

  it("is found in an older list where a newer one is damaged, or has a row of it that can't be read", async () => {
    await goBack([later])
    localStorage.setItem(`${KEY}:unreadable:2`, '[{"id":"b","at":2,')
    localStorage.setItem(`${KEY}:unreadable:3`, '[{"id":"b","at":"later"}]')
    const on = store()
    await on.open()
    expect(shown(on)).toEqual(["b"])
  })

  it("says so of a list moved aside that isn't one at all, and keeps the audio", async () => {
    await keep([later])
    localStorage.setItem(KEY, '{"v":2,"takes":[{"id":"b"}]}')
    const said = failures()
    const on = store()
    await on.open()
    expect(shown(on)).toEqual([])
    expect(said).toHaveLength(1)
    expect(await audio.ids()).toEqual(["b"])
  })
})
