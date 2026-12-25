/**
 * @vitest-environment jsdom
 *
 * KS1 on the takes desks: a take said on a full phone is kept as any other,
 * played, sent and let go, and is there again when the app next opens, on a
 * desk of either kind.
 */
import { microphoneOwner, ONE_TAKE } from "@some-ui/voice-capture"
import {
  memorySaving,
  memoryShelf,
  simulatedMicrophone,
} from "@some-ui/voice-capture/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { fillStorage } from "@/lib/held-list/__tests__/storage-quota"
import { patternDesk, sent, takesDesk } from "@/lib/takes-desk"
import { wireVoiceMarks } from "@/lib/voice-marks"

import type { TestDesk } from "./desk"
import { testDesk } from "./desk"

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const pass = async (ms = 0): Promise<void> => {
  await vi.advanceTimersByTimeAsync(ms)
}
const refuseWrites = (): void => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError")
  })
}

describe("a take said on a full phone (KS1)", () => {
  const make = (send: "at-once" | "on-confirm"): TestDesk =>
    testDesk(
      simulatedMicrophone({ now: Date.now }),
      microphoneOwner(),
      { max: 40, maxMs: 60_000 },
      undefined,
      { ...ONE_TAKE, send }
    )
  const say = async (
    { phone }: TestDesk,
    supersedes: string | null = null
  ): Promise<void> => {
    phone.pattern.tap("card", supersedes)
    await pass(2_000)
    phone.pattern.tap("card")
    await pass()
  }

  it("ends kept, and is its card's take", async () => {
    const on = make("at-once")
    refuseWrites()
    await say(on)
    expect(on.phone.pattern.getSnapshot().ended).toMatchObject({
      ending: "kept",
      id: "n1",
    })
    expect(on.phone.takes.getSnapshot()).toMatchObject([
      { id: "n1", answers: "card", standing: "current" },
    ])
    expect(on.keptOn("card", 0)).toBe("n1")
  })

  it("goes with its item when that is sent", async () => {
    const on = make("on-confirm")
    refuseWrites()
    await say(on)
    expect(on.listed().filter(sent)).toEqual([])
    expect(on.phone.release(["n1"])).toBe(true)
    expect(on.listed().filter(sent)).toHaveLength(1)
    expect(await on.shelf.unlisted()).toMatchObject([
      { entry: { item: { id: "n1", line: "card" } } },
    ])
  })

  it("is deleted for good with its answer, and never comes back", async () => {
    const on = make("on-confirm")
    await say(on)
    refuseWrites()
    await say(on, "n1")
    vi.restoreAllMocks()
    expect(on.phone.discard(["n1", "n2"])).toBe(true)
    await pass()
    await on.open()
    expect(on.listed()).toEqual([])
    expect(await on.shelf.ids()).toEqual([])
  })

  it("lets answers be deleted and sent, and room be made, on a phone still full", async () => {
    const on = testDesk(
      simulatedMicrophone({ now: Date.now }),
      microphoneOwner(),
      { max: 4, maxMs: 60_000 },
      undefined,
      { ...ONE_TAKE, send: "on-confirm" }
    )
    await say(on)
    await say(on)
    fillStorage()
    await say(on)
    await say(on)
    expect(on.phone.release(["n2"])).toBe(true)
    on.home.held("n2")
    on.phone.recount()
    // At its cap, the take home holds makes room for the next.
    await say(on)
    expect(on.phone.pattern.getSnapshot().ended?.ending).toBe("kept")
    expect(on.listed().map(({ id }) => id)).toEqual(["n5", "n4", "n3", "n1"])
    expect(on.phone.discard(["n1"])).toBe(true)
    expect(on.listed().map(({ id }) => id)).toEqual(["n5", "n4", "n3"])
  })

  it("leaves the sent answer earlier when its Redo is deleted", async () => {
    const on = make("on-confirm")
    await say(on)
    on.phone.release(["n1"])
    fillStorage()
    await say(on, "n1")
    expect(on.phone.discard(["n2"])).toBe(true)
    await pass()
    await on.open()
    expect(on.listed().map(({ id, standing }) => [id, standing])).toEqual([
      ["n1", "earlier"],
    ])
  })

  it("counts towards the desk's cap", async () => {
    const on = testDesk(
      simulatedMicrophone({ now: Date.now }),
      microphoneOwner(),
      { max: 1, maxMs: 60_000 }
    )
    refuseWrites()
    await say(on)
    expect(on.phone.noRoom()).not.toBeNull()
  })
})

describe("the desks' start (KS1)", () => {
  const options = {
    key: "test:desk",
    screen: "studio.take-library",
    dbName: "unused",
    limits: { max: 40, maxMs: 60_000 },
    from: null,
  } as const
  const TAKE = {
    id: "a",
    line: "card",
    takenAt: 5,
    durationMs: 2_000,
    mimeType: "audio/webm",
  }
  const DESKS = [
    ["pattern", patternDesk],
    ["kit", takesDesk],
  ] as const

  it.each(DESKS)(
    "finds on a %s desk a take the app was closed on before its list was saved",
    async (_, make) => {
      const audio = memoryShelf()
      await audio.put("a", new Blob(["v"]), { item: TAKE, supersedes: null })
      const desk = make({ ...options, shelf: memorySaving(audio) })
      desk.sweep()
      await pass()
      expect(desk.kept()).toEqual([TAKE])
      expect(desk.held()).toBe(1)
    }
  )

  it("tells a screen already showing the takes", async () => {
    const audio = memoryShelf()
    await audio.put("a", new Blob(["v"]), { item: TAKE, supersedes: null })
    const desk = patternDesk({ ...options, shelf: memorySaving(audio) })
    const { takes } = desk.phone()
    const told = vi.fn()
    takes.subscribe(told)
    desk.sweep()
    await pass()
    expect(told).toHaveBeenCalled()
    expect(takes.getSnapshot()).toHaveLength(1)
  })

  it.each([
    ["on a full phone", refuseWrites, null],
    ["then killed before its list was saved", undefined, null],
    ["then killed before home's word was saved", undefined, [TAKE]],
  ] as const)(
    "still shows a take once its audio went home, %s",
    async (_, refuse, saved) => {
      const audio = memoryShelf()
      for (const id of ["a", "b"])
        await audio.put(id, new Blob(["v"]), {
          item: { ...TAKE, id },
          supersedes: null,
        })
      if (saved !== null)
        localStorage.setItem(options.key, JSON.stringify(saved))
      refuse?.()
      const start = async (): Promise<ReturnType<typeof patternDesk>> => {
        const desk = patternDesk({
          ...options,
          shelf: memorySaving(audio),
        })
        desk.audioFrom(() => Promise.resolve(null))
        desk.sweep()
        await pass()
        return desk
      }
      const desk = await start()
      await desk.letGo(new Set(["a"]))
      await desk.letGoDeleted(new Set(["b"]))
      expect(await desk.stored()).toEqual([])
      vi.restoreAllMocks()
      if (saved === null) localStorage.removeItem(options.key)
      else localStorage.setItem(options.key, JSON.stringify(saved))
      const next = await start()
      const rows = new Map(next.kept().map((take) => [take.id, take]))
      expect(rows.get("a")?.onHome).toBe(true)
      expect(rows.get("b")).toMatchObject({
        onHome: true,
        deletedAt: Date.now(),
      })
    }
  )

  it("shows every take it finds though an earlier removal keeps failing", async () => {
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    const audio = memoryShelf()
    for (const id of ["gone", "a"])
      await audio.put(id, new Blob(["v"]), {
        item: { ...TAKE, id },
        supersedes: null,
      })
    audio.remove = (): Promise<never> => Promise.reject(new Error("idb"))
    localStorage.setItem(
      `some-ui:sound-let-go:${options.key}`,
      JSON.stringify(["gone"])
    )
    const desk = patternDesk({ ...options, shelf: memorySaving(audio) })
    const then = vi.fn()
    desk.sweep()
    desk.whenRead(then)
    await pass()
    expect(desk.kept().map(({ id }) => id)).toEqual(["a"])
    expect(then).toHaveBeenCalledWith(true)
  })

  it("tells once its takes are all known, and at once after", async () => {
    const audio = memoryShelf()
    await audio.put("a", new Blob(["v"]), { item: TAKE, supersedes: null })
    const desk = patternDesk({ ...options, shelf: memorySaving(audio) })
    const said: Array<string | null> = []
    const look = (): void => void said.push(desk.keptOn("card", 0))
    desk.sweep()
    look()
    desk.whenRead(look)
    expect(said).toEqual([null])
    await pass()
    desk.whenRead(look)
    expect(said).toEqual([null, "a", "a"])
  })

  it("says when its shelf can't be read, and reads it again when next asked", async () => {
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    const audio = memoryShelf()
    vi.spyOn(audio, "ids").mockRejectedValueOnce(new Error("shut"))
    const desk = patternDesk({ ...options, shelf: memorySaving(audio) })
    const then = vi.fn()
    desk.whenRead(then)
    await pass()
    desk.whenRead(then)
    await pass()
    expect(then.mock.calls).toEqual([[false], [true]])
  })

  it.each([
    ["the list has", true],
    ["the list lacks too", false],
  ])(
    "leaves a take %s earlier at the next start, once home deleted the one said over it",
    async (_, listed) => {
      const audio = memoryShelf()
      const over = { ...TAKE, id: "b", takenAt: 6 }
      await audio.put("a", new Blob(["v"]), { item: TAKE, supersedes: null })
      await audio.put("b", new Blob(["v"]), { item: over, supersedes: "a" })
      if (listed) localStorage.setItem(options.key, JSON.stringify([TAKE]))
      fillStorage()
      const start = async (): Promise<ReturnType<typeof patternDesk>> => {
        const desk = patternDesk({ ...options, shelf: memorySaving(audio) })
        desk.sweep()
        await pass()
        return desk
      }
      const first = await start()
      await first.letGoDeleted(new Set(["b"]))
      const next = await start()
      expect(next.kept().map(({ id, standing }) => [id, standing])).toEqual([
        ["b", undefined],
        ["a", "earlier"],
      ])
    }
  )

  /** Puts `localStorage` back as it is now: what a kill before a save does. */
  const saved = (): (() => void) => {
    const was = Object.entries(localStorage)
    return () => {
      localStorage.clear()
      for (const [key, value] of was) localStorage.setItem(key, String(value))
    }
  }
  const page = (
    shelf: ReturnType<typeof memoryShelf>
  ): ReturnType<typeof patternDesk> => {
    const desk = patternDesk({
      ...options,
      key: "behind",
      from: "rust-round",
      shelf: memorySaving(shelf),
    })
    desk.audioFrom(() => Promise.resolve(null))
    return desk
  }
  const row = (id: string, takenAt: number): object => ({
    id,
    line: "card",
    takenAt,
    durationMs: 1,
    mimeType: "audio/webm",
  })

  it.each([true, false])(
    "lets nothing go by a list behind the shelf, so one set aside stays so (its audio still here: %s)",
    async (isHere) => {
      vi.spyOn(console, "error").mockImplementation(() => undefined)
      const shelf = memoryShelf()
      localStorage.setItem("behind", JSON.stringify([row("a", 1)]))
      await shelf.put("a", new Blob(["said"]))
      const first = page(shelf)
      first.sweep()
      await pass()
      const kill = saved()
      expect(first.setAsideSent("a", "2026-12-01T00:00:00.000Z")).toBe(true)
      const { remove, ids } = shelf
      let isShut = false
      shelf.ids = (): Promise<Array<string>> =>
        isShut ? Promise.reject(new Error("idb")) : ids()
      if (isHere)
        shelf.remove = (): Promise<void> => Promise.reject(new Error("idb"))
      await first.letGo(new Set(["a"])).catch(() => undefined)
      shelf.remove = remove
      kill()
      // Its next start can't read the shelf, nor can the pass after it.
      isShut = true
      const second = page(shelf)
      second.sweep()
      await pass()
      const before = await shelf.unlisted()
      await expect(second.letGo(new Set(["a"]))).rejects.toThrow("read")
      expect(await shelf.unlisted()).toEqual(before)
      isShut = false
      await second.letGo(new Set(["a"]))
      expect(await second.stored()).toEqual([])
      const third = page(shelf)
      third.sweep()
      await pass()
      for (const desk of [second, third])
        expect(desk.kept()).toMatchObject([
          { id: "a", standing: "set-aside", onHome: true },
        ])
    }
  )

  it("lets go of a take home deleted for good that only the shelf has, once that is read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const shelf = memoryShelf()
    await shelf.put("b", new Blob(["b"]), {
      item: row("b", 2),
      supersedes: null,
    })
    const { ids } = shelf
    let isShut = true
    shelf.ids = (): Promise<Array<string>> =>
      isShut ? Promise.reject(new Error("idb")) : ids()
    const desk = page(shelf)
    desk.sweep()
    await pass()
    // Not done, and said so, for whoever asked to ask again.
    await expect(desk.letGoDeleted(new Set(["b"]))).rejects.toThrow("read")
    isShut = false
    await desk.letGoDeleted(new Set(["b"]))
    expect(await desk.stored()).toEqual([])
    const next = page(shelf)
    next.sweep()
    await pass()
    expect(next.kept()).toMatchObject([
      { id: "b", deletedAt: expect.any(Number) },
    ])
  })

  describe("one still waiting that a start gives back (#4416)", () => {
    type Shelf = ReturnType<typeof memoryShelf>
    const waiting = (id: string, at: number): object => ({
      ...row(id, at),
      waits: true,
    })
    /** `aside` moved aside by an older build, which then kept `list`. */
    const phone = async (
      aside: ReadonlyArray<object>,
      list: ReadonlyArray<object>
    ): Promise<Shelf> => {
      const shelf = memoryShelf()
      for (const each of [...aside, ...list])
        await shelf.put(String(Reflect.get(each, "id")), new Blob(["said"]))
      localStorage.setItem("behind:unreadable:1", JSON.stringify(aside))
      if (list.length > 0) localStorage.setItem("behind", JSON.stringify(list))
      return shelf
    }
    const start = async (
      shelf: Shelf
    ): Promise<ReturnType<typeof patternDesk>> => {
      const desk = page(shelf)
      desk.sweep()
      await pass()
      return desk
    }

    it.each([
      ["beside one said later for the same item", [waiting("b", 2)]],
      ["its item sent without it", []],
    ])(
      "goes home when a clean-up would drop it, %s, a start and a kill between or not",
      async (_, list) => {
        const shelf = await phone([waiting("a", 1)], list)
        const kill = saved()
        await start(shelf)
        for (const isKilled of [false, true]) {
          if (isKilled) kill()
          const desk = await start(shelf)
          expect(desk.phone().takes.getSnapshot()).toContainEqual(
            expect.objectContaining({ id: "a", waits: true })
          )
          expect(desk.kept()).toEqual([])
        }
        const desk = await start(shelf)
        desk.phone().drop(["a"])
        await pass()
        const again = await start(shelf)
        for (const each of [desk, again]) {
          expect(await each.stored()).toContain("a")
          expect(each.kept()).toMatchObject([
            {
              id: "a",
              standing: "set-aside",
              setAsideAt: expect.any(Number),
            },
          ])
        }
      }
    )

    it("has its mark owed before it may go, and goes at the next clean-up when the app closed between the two", async () => {
      const shelf = await phone([waiting("a", 1)], [])
      const desk = await start(shelf)
      const owe = vi.fn(() => false)
      const unwire = wireVoiceMarks({ owe, unowe: () => undefined })
      desk.phone().drop(["a"])
      expect(owe).toHaveBeenCalledTimes(1)
      // Its mark not kept, it isn't let go, nor deleted.
      expect(desk.kept()).toEqual([])
      expect(await desk.stored()).toEqual(["a"])
      unwire()
      expect(desk.setAsideWaiting("a", "2026-12-25T00:00:00.000Z")).toBe(true)
      expect(desk.kept()).toEqual([])
      const next = await start(shelf)
      next.phone().drop(["a"])
      await pass()
      expect(next.kept()).toMatchObject([{ id: "a", standing: "set-aside" }])
      expect(await next.stored()).toEqual(["a"])
    })

    it("is dropped as any draft when its own list says it was said again, as one never moved aside is", async () => {
      const shelf = await phone(
        [{ ...waiting("a", 1), standing: "earlier" }],
        [waiting("c", 3), waiting("b", 2)]
      )
      const desk = await start(shelf)
      desk.phone().drop(["a", "b"])
      await pass()
      expect(await desk.stored()).toEqual(["c"])
      expect(desk.kept()).toEqual([])
    })

    it("is a draft as any other once the owner says it again", async () => {
      const again = {
        ...waiting("a", 1),
        broughtBack: true,
        standing: "earlier",
      }
      const shelf = await phone([], [waiting("b", 2), again])
      const desk = await start(shelf)
      desk.phone().drop(["a"])
      await pass()
      expect(await desk.stored()).toEqual(["b"])
      expect(desk.kept()).toEqual([])
    })

    it("says no more than the list does of a take listed since it was found", async () => {
      const shelf = memoryShelf()
      const now = { ...waiting("a", 1), durationMs: 2 }
      // Its entry, from the list moved aside, not cleared before a kill.
      await shelf.put("a", new Blob(["said"]), {
        item: { ...waiting("a", 1), durationMs: 1 },
        supersedes: null,
        aside: true,
      })
      localStorage.setItem("behind", JSON.stringify([now]))
      const desk = await start(shelf)
      expect(desk.phone().takes.getSnapshot()).toMatchObject([
        { id: "a", durationMs: 2 },
      ])
    })

    it.each([
      ["goes home: the later was said without it", null, ["a", "b"]],
      ["is deleted: the later was said over it", "a", ["b"]],
    ])(
      "found by the entry beside its sound, and dropped, %s",
      async (_, supersedes, stays) => {
        const shelf = memoryShelf()
        for (const [item, over] of [
          [waiting("a", 1), null],
          [waiting("b", 2), supersedes],
        ] as const)
          await shelf.put(String(Reflect.get(item, "id")), new Blob(["said"]), {
            item,
            supersedes: over,
          })
        const desk = await start(shelf)
        desk.phone().drop(["a"])
        await pass()
        expect(await desk.stored()).toEqual(stays)
        expect(desk.kept().map(({ id }) => id)).toEqual(
          supersedes === null ? ["a"] : []
        )
      }
    )

    it("shows once the owner deletes the answer that hid it, and is deleted when it is the one shown", async () => {
      const hidden = await phone([waiting("a", 1)], [waiting("b", 2)])
      const one = await start(hidden)
      expect(one.phone().discard(["b", "a"])).toBe(true)
      await pass()
      expect(await one.stored()).toEqual(["a"])
      expect(one.kept()).toEqual([])
      expect(one.phone().takes.getSnapshot()).toMatchObject([
        { id: "a", standing: "current", waits: true, broughtBack: true },
      ])
      expect(one.phone().discard(["a"])).toBe(true)
      await pass()
      expect(await one.stored()).toEqual([])
      expect(one.phone().takes.getSnapshot()).toEqual([])
    })

    it("waits on, its sound here, while the phone can't store that it goes", async () => {
      const shelf = await phone([waiting("a", 1)], [waiting("b", 2)])
      const desk = await start(shelf)
      refuseWrites()
      desk.phone().drop(["a"])
      await pass()
      expect(await desk.stored()).toContain("a")
      expect(desk.phone().takes.getSnapshot()).toContainEqual(
        expect.objectContaining({ id: "a", waits: true })
      )
    })
  })

  it("keeps a take whose audio went home, however often a page reads the shelf before a kill", async () => {
    const shelf = memoryShelf()
    localStorage.setItem("behind", JSON.stringify([row("a", 1)]))
    await shelf.put("a", new Blob(["said"]))
    const kill = saved()
    await page(shelf).letGo(new Set(["a"]))
    kill()
    const again = page(shelf)
    for (let reads = 0; reads < 2; reads += 1) {
      again.sweep()
      await pass()
    }
    kill()
    const last = page(shelf)
    last.sweep()
    await pass()
    expect(last.kept()).toMatchObject([{ id: "a", onHome: true }])
  })

  it.each(["letGo", "letGoDeleted"] as const)(
    "keeps a take only the shelf has when neither storage takes the word that it left (%s)",
    async (how) => {
      const shelf = memoryShelf()
      await shelf.put("a", new Blob(["a"]), {
        item: row("a", 1),
        supersedes: null,
      })
      refuseWrites()
      const desk = page(shelf)
      desk.sweep()
      await pass()
      const { put } = shelf
      shelf.put = (): Promise<never> => Promise.reject(new Error("no room"))
      await expect(desk[how](new Set(["a"]))).rejects.toThrow("no room")
      shelf.put = put
      vi.restoreAllMocks()
      const next = page(shelf)
      next.sweep()
      await pass()
      expect(await shelf.ids()).toEqual(["a"])
      expect(next.kept()).toEqual([row("a", 1)])
    }
  )

  it("lets go of a take only the shelf has, on home's word come before that was read", async () => {
    const shelf = memoryShelf()
    await shelf.put("a", new Blob(["a"]), {
      item: row("a", 1),
      supersedes: null,
    })
    const desk = page(shelf)
    desk.sweep()
    await desk.letGo(new Set(["a"]))
    expect(await desk.stored()).toEqual([])
    expect(desk.kept()).toMatchObject([{ id: "a", onHome: true }])
  })

  it("keeps the take home deleted, though its audio's leaving failed and the list never had it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const shelf = memoryShelf()
    await shelf.put("a", new Blob(["a"]), {
      item: row("a", 1),
      supersedes: null,
    })
    fillStorage(120)
    const desk = page(shelf)
    desk.sweep()
    await pass()
    const { remove } = shelf
    shelf.remove = (): Promise<never> => Promise.reject(new Error("idb"))
    await expect(desk.letGoDeleted(new Set(["a"]))).rejects.toThrow("idb")
    // Killed: the next start can't let it go either, the one after can.
    for (const fails of [true, false]) {
      if (!fails) shelf.remove = remove
      localStorage.removeItem("behind")
      const next = page(shelf)
      next.sweep()
      await pass()
      expect(await next.stored()).toEqual(fails ? ["a"] : [])
      expect(next.kept()).toMatchObject([
        fails ? { id: "a" } : { id: "a", deletedAt: expect.any(Number) },
      ])
    }
  })

  it("lets the takes the list has go on its word, though one it lacks can't", async () => {
    const shelf = memoryShelf()
    const rows = [row("b", 2), row("a", 1)]
    localStorage.setItem("behind", JSON.stringify(rows))
    for (const id of ["a", "b"]) await shelf.put(id, new Blob([id]))
    await shelf.put("c", new Blob(["c"]), {
      item: row("c", 3),
      supersedes: null,
    })
    fillStorage(60)
    const desk = page(shelf)
    desk.sweep()
    await pass()
    const { put } = shelf
    // Room for a mark only once some audio has gone.
    shelf.put = async (...args): Promise<void> => {
      if ((await shelf.ids()).length === 3) throw new Error("no room")
      await put(...args)
    }
    const kill = saved()
    await expect(desk.letGo(new Set(["a", "b", "c"]))).rejects.toThrow(
      "no room"
    )
    expect(await desk.stored()).toEqual(["c"])
    expect(desk.kept().map(({ id, onHome }) => [id, onHome])).toEqual([
      ["c", undefined],
      ["b", true],
      ["a", true],
    ])
    kill()
    const next = page(shelf)
    next.sweep()
    await pass()
    expect(next.kept().map(({ id, onHome }) => [id, onHome])).toEqual([
      ["c", undefined],
      ["b", true],
      ["a", true],
    ])
  })

  it("stays gone once let go, though home's delete of it was tried twice", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const shelf = memoryShelf()
    localStorage.setItem("behind", JSON.stringify([row("a", 1)]))
    await shelf.put("a", new Blob(["a"]))
    const desk = page(shelf)
    desk.sweep()
    await pass()
    fillStorage()
    const { remove } = shelf
    shelf.remove = (): Promise<never> => Promise.reject(new Error("idb"))
    await expect(desk.letGoDeleted(new Set(["a"]))).rejects.toThrow("idb")
    shelf.remove = remove
    await pass(1_000)
    await desk.letGoDeleted(new Set(["a"]))
    expect(desk.phone().letGo(["a"])).toBe(true)
    await pass()
    expect(await shelf.ids()).toEqual([])
    const next = page(shelf)
    next.sweep()
    await pass()
    expect(next.kept()).toEqual([])
  })

  it("stays set aside, whichever of a take's two marks says so", async () => {
    const shelf = memoryShelf()
    const aside = { ...row("a", 1), standing: "set-aside", setAsideAt: 9 }
    await shelf.put("on-home::a", new Blob([]), {
      item: aside,
      supersedes: null,
    })
    await shelf.put("on-home:5:a", new Blob([]), {
      item: row("a", 1),
      supersedes: null,
    })
    const desk = page(shelf)
    desk.sweep()
    await pass()
    expect(desk.kept()).toEqual([{ ...aside, onHome: true, deletedAt: 5 }])
  })

  it("leaves a take earlier though it was set aside as a start read, and that was lost to a kill", async () => {
    const shelf = memoryShelf()
    await shelf.put("a", new Blob(["a"]))
    // Said over it, and let go since: the list was not saved with that.
    await shelf.mark("replaced:b", { replaced: "a" })
    localStorage.setItem("behind", JSON.stringify([row("a", 1)]))
    const kill = saved()
    const desk = page(shelf)
    desk.sweep()
    desk.setAsideSent("a", "2026-12-23T12:00:00.000Z")
    await pass()
    kill()
    const next = page(shelf)
    next.sweep()
    await pass()
    expect(next.kept()).toMatchObject([{ id: "a", standing: "earlier" }])
  })

  it("stays gone once let go on a page that couldn't read what home's delete left of it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const shelf = memoryShelf()
    await shelf.put("on-home:5:a", new Blob([]), {
      item: row("a", 1),
      supersedes: null,
    })
    localStorage.setItem("behind", JSON.stringify([row("a", 1)]))
    const { ids } = shelf
    shelf.ids = (): Promise<never> => Promise.reject(new Error("idb"))
    const desk = page(shelf)
    desk.sweep()
    await pass()
    desk.phone().letGo(["a"])
    await pass()
    shelf.ids = ids
    const next = page(shelf)
    next.sweep()
    await pass()
    expect(next.kept()).toEqual([])
    expect(await shelf.ids()).toEqual([])
  })

  it("has one current take where two were said again for the same one", async () => {
    const shelf = memoryShelf()
    localStorage.setItem("behind", JSON.stringify([row("a", 1)]))
    await shelf.put("a", new Blob(["a"]))
    // Said again on a phone too full to list either.
    for (const [id, at] of [
      ["b", 2],
      ["c", 3],
    ] as const)
      await shelf.put(id, new Blob([id]), {
        item: row(id, at),
        supersedes: "a",
      })
    const desk = page(shelf)
    desk.sweep()
    await pass()
    expect(desk.kept().map(({ id, standing }) => [id, standing])).toEqual([
      ["c", undefined],
      ["b", "earlier"],
      ["a", "earlier"],
    ])
  })

  it("lists a take again from a list moved aside for a row an older build couldn't read, waiting or not as it was (#4416)", async () => {
    const shelf = memoryShelf()
    for (const id of ["a", "b"]) await shelf.put(id, new Blob([id]))
    const waits = { ...row("b", 2), waits: true }
    localStorage.setItem(
      "behind:unreadable:1",
      JSON.stringify([waits, row("a", 1)])
    )
    localStorage.setItem("behind", "[]")
    for (const _start of [1, 2, 3]) {
      const desk = page(shelf)
      desk.sweep()
      await pass()
      // One waiting for its Send isn't offered to home.
      expect(desk.kept()).toEqual([row("a", 1)])
      expect(desk.keptOn("card", 2)).toBe("b")
    }
  })
})
