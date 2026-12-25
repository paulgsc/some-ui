/**
 * @vitest-environment node
 *
 * AUL1: over rows in memory, each state of the two storages: the row's audio
 * leaves on home's word, its row stays and says so, now and at later starts,
 * and a row never told to go keeps its audio.
 */
import type { BlobShelf } from "@some-ui/voice-capture"
import { memoryShelf } from "@some-ui/voice-capture/testing"
import { describe, expect, it, vi } from "vitest"

import type { AudioLeaves, AudioRow } from "@/lib/audio-leaves"
import { audioLeaves } from "@/lib/audio-leaves"
import { letGoNoted } from "@/lib/sound-let-go"

vi.mock("@some-ui/intent-kit", async (actual) => ({
  ...(await actual<object>()),
  reportFailure: vi.fn(),
}))

type Phone = {
  readonly leaves: AudioLeaves
  readonly shelf: BlobShelf
  /** The list as it reads now, and as it was. */
  list: ReadonlyArray<AudioRow>
  /** Whether the list takes a write. */
  room: boolean
  readonly writes: () => number
  /** Hears each change, as a store's screens and the voice lane do. */
  changed: () => void
  /** Each row as the store shows it: on home, and deleted. */
  readonly shown: () => ReadonlyArray<readonly [string, boolean, boolean]>
  /** The app starts again, and its start's sweep is done. */
  readonly start: () => Promise<void>
}

const row = (id: string, over: Partial<AudioRow> = {}): AudioRow => ({
  id,
  onHome: false,
  deleted: false,
  ...over,
})

async function phone(
  rows: ReadonlyArray<AudioRow>,
  audio: ReadonlyArray<string> = rows.map(({ id }) => id)
): Promise<Phone> {
  const shelf = memoryShelf()
  for (const id of audio) await shelf.put(id, new Blob([id]))
  let writes = 0
  const make = (): AudioLeaves =>
    audioLeaves({
      port: "test",
      sound: () => letGoNoted(() => null, "test", shelf),
      shelf: () => shelf,
      rows: () => on.list,
      mark: (ids, deletedAt) => {
        writes += 1
        if (!on.room) return false
        on.list = on.list.map((each) =>
          ids.includes(each.id)
            ? {
                ...each,
                onHome: true,
                deleted: each.deleted || deletedAt !== undefined,
              }
            : each
        )
        return true
      },
      changed: () => on.changed(),
      drop: (ids) => {
        on.list = on.list.filter(({ id }) => !ids.includes(id))
      },
    })
  let leaves = make()
  const on: Phone = {
    get leaves() {
      return leaves
    },
    shelf,
    list: rows,
    room: true,
    writes: () => writes,
    changed: () => undefined,
    shown: () =>
      on.list.map(({ id, onHome, deleted }) => {
        const left = leaves.left(id)
        if (left === "here") return [id, false, deleted] as const
        return [
          id,
          onHome || left !== undefined,
          deleted || left?.deletedAt !== undefined,
        ] as const
      }),
    start: async () => {
      leaves = make()
      await leaves.sweep()
    },
  }
  return on
}

const go = {
  held: (on: Phone, ...ids: Array<string>) => on.leaves.letGo(new Set(ids)),
  deleted: (on: Phone, ...ids: Array<string>) =>
    on.leaves.letGoDeleted(new Set(ids)),
} as const

describe.each(["held", "deleted"] as const)("AUL1: a row home %s", (why) => {
  const went = ["a", true, why === "deleted"] as const
  const here = ["b", false, false] as const

  it.each([true, false])(
    "loses its audio and stays, over later starts (the list has room: %s)",
    async (room) => {
      const on = await phone([row("a"), row("b")])
      on.room = room
      await go[why](on, "a", "never-listed")
      expect(await on.leaves.stored()).toEqual(["b"])
      expect(on.shown()).toEqual([went, here])
      await on.start()
      expect(on.shown()).toEqual([went, here])

      // With room, the list comes to say it; the mark goes once it did.
      on.room = true
      await on.start()
      expect(on.list[0]).toMatchObject({ onHome: true })
      await on.start()
      expect(await on.shelf.ids()).toEqual(["b"])
      expect(on.shown()).toEqual([went, here])
      expect(await on.leaves.stored()).toEqual(["b"])
    }
  )

  it("stays though the app was killed before the device saved the list", async () => {
    const on = await phone([row("a"), row("b")])
    const before = on.list
    await go[why](on, "a")
    on.list = before
    await on.start()
    expect(on.shown()).toEqual([went, here])
    // Killed again before the start's own write was saved.
    on.list = before
    await on.start()
    expect(on.shown()).toEqual([went, here])
  })

  it.each([true, false])(
    "keeps its audio when the app closed after the mark, until home's next word (the list has room: %s)",
    async (room) => {
      const on = await phone([row("a")])
      on.room = room
      vi.spyOn(on.shelf, "remove").mockRejectedValueOnce(new Error("idb"))
      await expect(go[why](on, "a")).rejects.toThrow("idb")
      await on.start()
      // One home deleted is finished at once; one it holds may be its last.
      expect(await on.leaves.stored()).toEqual(why === "held" ? ["a"] : [])
      // Its audio here, its row reads as this phone's: whatever home it is
      // paired with next is sent it, and no cap takes it for one home holds.
      if (why === "held") {
        expect(on.shown()).toEqual([["a", false, false]])
        expect(on.list).toEqual([row("a")])
        expect(await on.shelf.ids()).toEqual(["a"])
      }
      await go[why](on, "a")
      expect(await on.leaves.stored()).toEqual([])
      expect(on.shown()).toEqual([went])
    }
  )

  it("keeps row and audio when neither storage can be written, and says so", async () => {
    const on = await phone([row("a")])
    on.room = false
    vi.spyOn(on.shelf, "put").mockRejectedValue(new Error("idb"))
    await expect(go[why](on, "a")).rejects.toThrow("idb")
    expect(await on.leaves.stored()).toEqual(["a"])
    expect(on.shown()).toEqual([["a", false, false]])
  })

  it("tells of no change where nothing could go, so what lets go on each change doesn't without end", async () => {
    const on = await phone([row("a"), row("b")])
    on.room = false
    const put = vi.spyOn(on.shelf, "put").mockRejectedValue(new Error("idb"))
    let passes = 0
    const letGo = async (): Promise<void> => {
      passes += 1
      if (passes < 9) await go[why](on, "a", "b").catch(() => undefined)
    }
    on.changed = (): void => void letGo()
    await letGo()
    await vi.waitFor(async () => {
      expect(await on.leaves.stored()).toEqual(["a", "b"])
    })
    expect(passes).toBe(1)
    // One goes and the other can't: told of as that one
    // goes (one deleted as it is marked, too), and never again.
    on.room = true
    put.mockRestore()
    vi.spyOn(on.shelf, "put").mockImplementation((id) =>
      id.endsWith(":a") ? Promise.resolve() : Promise.reject(new Error("idb"))
    )
    on.room = false
    await letGo()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(await on.leaves.stored()).toEqual(["b"])
    expect(passes).toBe(why === "held" ? 3 : 4)
  })

  it("leaves with the shelf refusing the mark, while the list takes it", async () => {
    const on = await phone([row("a")])
    vi.spyOn(on.shelf, "put").mockRejectedValue(new Error("idb"))
    await go[why](on, "a")
    expect(await on.leaves.stored()).toEqual([])
    expect(on.shown()).toEqual([went])
  })
})

it("AUL1: audio stays, and its row as it was, when home's word no longer stands once it is marked", async () => {
  const on = await phone([row("a")])
  let stands = true
  const { put } = on.shelf
  // Paired anew while the marks are written.
  vi.spyOn(on.shelf, "put").mockImplementation(async (id, blob) => {
    stands = false
    await put(id, blob)
  })
  await on.leaves.letGo(new Set(["a"]), () => stands)
  expect(await on.leaves.stored()).toEqual(["a"])
  expect(on.shown()).toEqual([["a", false, false]])
  await on.start()
  expect(on.shown()).toEqual([["a", false, false]])
})

it("AUL1: a row an earlier build marked, or marked in the list alone, reads as here while its audio is", async () => {
  const on = await phone([row("a", { onHome: true }), row("b")])
  await on.start()
  expect(on.shown()).toEqual([
    ["a", false, false],
    ["b", false, false],
  ])
  expect(await on.leaves.stored()).toEqual(["a", "b"])
  await on.leaves.letGo(new Set(["a"]))
  expect(on.shown()[0]).toEqual(["a", true, false])
  expect(await on.leaves.stored()).toEqual(["b"])
})

it.each(["paired anew", "removal fails"] as const)(
  "AUL1: a row marked in the list alone reads as here while its audio is, at once (%s)",
  async (how) => {
    const on = await phone([row("a")])
    vi.spyOn(on.shelf, "put").mockRejectedValue(new Error("idb"))
    let asked = 0
    if (how === "removal fails")
      vi.spyOn(on.shelf, "remove").mockRejectedValueOnce(new Error("idb"))
    await on.leaves
      // Standing as the pass begins, and no more once it has marked.
      .letGo(new Set(["a"]), () => how !== "paired anew" || (asked += 1) === 1)
      .catch(() => undefined)
    expect(await on.shelf.ids()).toEqual(["a"])
    expect(on.shown()).toEqual([["a", false, false]])
  }
)

it("AUL1: a start reading the shelf while a pass takes audio off it reads none that went as here", async () => {
  const on = await phone([row("a"), row("b")])
  await Promise.all([on.leaves.sweep(), on.leaves.letGo(new Set(["a"]))])
  expect(on.shown()).toEqual([
    ["a", true, false],
    ["b", false, false],
  ])
})

it("AUL1: a row that waits keeps its audio, whatever home says of it", async () => {
  const on = await phone([row("a", { waits: true })])
  await on.leaves.letGo(new Set(["a"]))
  await on.leaves.letGoDeleted(new Set(["a"]))
  expect(await on.shelf.ids()).toEqual(["a"])
  expect(on.shown()).toEqual([["a", false, false]])
})

it("AUL1: audio no row names stays when home holds it, and goes when home deleted it for good (#4416)", async () => {
  const on = await phone([row("a")])
  await on.shelf.put("unread", new Blob(["v"]))
  await on.leaves.letGo(new Set(["unread"]))
  expect(await on.leaves.stored()).toEqual(["a", "unread"])
  await on.leaves.letGoDeleted(new Set(["unread"]))
  expect(await on.leaves.stored()).toEqual(["a"])
})

it("AUL1: a row that couldn't be read as home's delete came says so once it can, and stays (#4416)", async () => {
  const on = await phone([row("a"), row("b")])
  const whole = on.list
  on.list = []
  await on.leaves.letGoDeleted(new Set(["a"]))
  expect(await on.leaves.stored()).toEqual(["b"])
  on.list = whole
  for (const _start of [1, 2, 3]) {
    await on.start()
    expect(on.shown()).toEqual([
      ["a", true, true],
      ["b", false, false],
    ])
  }
})

it("AUL1: many go at once with one write of the list, full or not", async () => {
  const ids = Array.from({ length: 200 }, (_, n) => `t${String(n)}`)
  for (const room of [true, false]) {
    const on = await phone(ids.map((id) => row(id)))
    on.room = room
    await on.leaves.letGo(new Set(ids))
    expect(await on.leaves.stored()).toEqual([])
    expect(on.writes()).toBe(1)
    await on.start()
    expect(on.writes()).toBeLessThanOrEqual(2)
  }
})

it("AUL1: one held and then deleted says both", async () => {
  const on = await phone([row("a")])
  on.room = false
  await on.leaves.letGo(new Set(["a"]))
  await on.leaves.letGoDeleted(new Set(["a"]))
  await on.start()
  expect(on.shown()).toEqual([["a", true, true]])
  on.room = true
  await on.start()
  await on.start()
  expect(await on.shelf.ids()).toEqual([])
  expect(on.list).toEqual([row("a", { onHome: true, deleted: true })])
})

it("AUL1: the mark of a row the list can't show stays, and the list isn't written for it", async () => {
  const on = await phone([row("a"), row("b")])
  on.room = false
  await on.leaves.letGo(new Set(["a"]))
  const [, b] = on.list
  const whole = on.list
  on.room = true
  for (const unread of [[], [b]]) {
    on.list = unread
    const before = on.writes()
    await on.start()
    expect(on.writes()).toBe(before)
    expect(on.list).toEqual(unread)
  }
  on.list = whole
  await on.start()
  expect(on.shown()).toEqual([
    ["a", true, false],
    ["b", false, false],
  ])
})

it("AUL1: a row let go takes its audio and its mark with it", async () => {
  const on = await phone([row("a"), row("b")])
  on.room = false
  await on.leaves.letGo(new Set(["a"]))
  await on.leaves.remove(["a", "b"])
  expect(await on.shelf.ids()).toEqual([])
})

it("AUL1: a start tells of a row its own list brings back as on home, its audio here", async () => {
  const on = await phone([row("a")])
  const { ids } = on.shelf
  let reads = 0
  // As a store reads what sits beside the audio, between the start's two reads.
  vi.spyOn(on.shelf, "ids").mockImplementation(() => {
    reads += 1
    if (reads === 2) on.list = [row("a", { onHome: true })]
    return ids()
  })
  const told: Array<unknown> = []
  on.changed = (): void => void told.push(on.shown())
  await on.start()
  expect(told.at(-1)).toEqual([["a", false, false]])
})

it("AUL1: a row let go frees its room at once, though a pass is under way, and leaves no mark", async () => {
  const on = await phone([row("a"), row("b")])
  let write = (): void => undefined
  const { put } = on.shelf
  vi.spyOn(on.shelf, "put").mockImplementationOnce(async (id, blob) => {
    await new Promise<void>((resolve) => (write = resolve))
    await put(id, blob)
  })
  const passing = on.leaves.letGo(new Set(["a"]))
  await new Promise((resolve) => setTimeout(resolve, 0))
  on.list = on.list.filter(({ id }) => id !== "a")
  const removing = on.leaves.remove(["a"])
  // What a take kept in its place finds.
  expect(await on.shelf.ids()).toEqual(["b"])
  write()
  await Promise.all([passing, removing])
  expect(await on.shelf.ids()).toEqual(["b"])
})

describe("a start", () => {
  it("lets go of a row whose audio never landed, and of no other", async () => {
    const on = await phone(
      [row("silent"), row("kept"), row("home", { onHome: true })],
      ["kept", "stray"]
    )
    await on.start()
    expect(on.list.map(({ id }) => id)).toEqual(["kept", "home"])
    expect(await on.shelf.ids()).toEqual(["kept", "stray"])
  })

  it("lets go of none that lands, or whose audio does, while the shelf is read", async () => {
    const on = await phone([row("writing")], [])
    const { ids } = on.shelf
    vi.spyOn(on.shelf, "ids").mockImplementation(async () => {
      const before = await ids()
      await on.shelf.put("writing", new Blob(["w"]))
      on.list = [row("writing"), row("late")]
      return before
    })
    await on.start()
    expect(on.list.map(({ id }) => id)).toEqual(["writing", "late"])
  })

  it("lets go of nothing when the shelf can't be read, and never rejects", async () => {
    const on = await phone([row("a")])
    vi.spyOn(on.shelf, "ids").mockRejectedValue(new Error("idb"))
    await on.start()
    expect(on.list).toEqual([row("a")])
  })

  it("reads a mark written in another way as one that left", async () => {
    const on = await phone([row("a"), row("b")], [])
    await on.shelf.put("on-home:a", new Blob([]))
    await on.shelf.put("on-home:later-words:b", new Blob([]))
    await on.start()
    expect(on.shown()).toEqual([
      ["a", true, false],
      ["b", true, false],
    ])
  })
})
