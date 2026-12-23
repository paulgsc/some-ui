/**
 * @vitest-environment jsdom
 *
 * LG1 (RR6, #2237): on a desk whose audio leaves once home holds it (Rust
 * Rounds' notes), only a take home holds lets its audio go, and only once
 * a way to hear it from home is wired; its take stays listed, marked as
 * heard from home before the audio goes, so no sweep reads it as lost; a
 * mark the phone could store nowhere lets nothing go; and a take whose audio is
 * not on this phone plays from home.
 */
import { givesWay } from "@some-ui/core-utils"
import type { BlobShelf } from "@some-ui/voice-capture"
import { microphoneOwner, setStorageRoom } from "@some-ui/voice-capture"
import {
  memorySaving,
  memoryShelf,
  simulatedMicrophone,
  simulatedPlayer,
} from "@some-ui/voice-capture/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { UNREAD_RECORDS } from "@/test-support/unread-record"
import type { PatternDesk } from "@/lib/takes-desk"
import { deskList, patternDesk } from "@/lib/takes-desk"
import { createPatternTakes } from "@/lib/takes-desk/pattern"
import type { Take } from "@/lib/takes-desk/runtime"

const LIMITS = { max: Number.POSITIVE_INFINITY, maxMs: 60_000 }

const take = (id: string): Take => ({
  id,
  line: `rust-rounds:indexing-01/${id}`,
  takenAt: Date.parse("2026-11-02T18:00:00.000Z"),
  durationMs: 3000,
  mimeType: "audio/webm",
})

let made = 0

/** A desk under a key of its own, holding `ids` with their audio. */
async function deskOf(
  ids: ReadonlyArray<string>,
  audioLeaves: boolean
): Promise<{
  desk: PatternDesk
  shelf: BlobShelf
  key: string
  /** The desk as another start of the app makes it. */
  again: () => PatternDesk
}> {
  made += 1
  const key = `audio-leaves-${String(made)}`
  const shelf = memoryShelf()
  const again = (): PatternDesk =>
    patternDesk({
      key,
      screen: "test",
      dbName: key,
      from: "rust-round",
      limits: LIMITS,
      ...(audioLeaves ? { audioLeaves: true as const } : {}),
      shelf: memorySaving(shelf),
    })
  const desk = again()
  const list = deskList(key, LIMITS.max)
  for (const id of ids) {
    await shelf.put(id, new Blob([id]))
    list.add(take(id))
  }
  return { desk, shelf, key, again }
}

/** This device's storage takes no write from now on, until mocks are restored. */
function fillStorage(): void {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError")
  })
}

const fromHome = (): Promise<Blob | null> =>
  Promise.resolve(new Blob(["from home"]))

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("LG1 (RR6): a Rust Rounds note's audio leaves only once home holds it", () => {
  it("lets go only the audio of a take home holds, once a way back is wired, keeping the take listed", async () => {
    const { desk, shelf } = await deskOf(["a", "b"], true)
    await desk.letGo(new Set(["a"]))
    expect((await shelf.ids()).sort()).toEqual(["a", "b"])

    desk.audioFrom(fromHome)
    await desk.letGo(new Set(["a", "gone"]))
    expect(await shelf.ids()).toEqual(["b"])
    expect(desk.kept().map(({ id, onHome }) => [id, onHome ?? false])).toEqual([
      ["b", false],
      ["a", true],
    ])
  })

  it("lets audio go on a later pass when its removal failed after the mark", async () => {
    const { desk, shelf } = await deskOf(["a"], true)
    desk.audioFrom(fromHome)
    vi.spyOn(shelf, "remove").mockRejectedValueOnce(new Error("closed"))
    await expect(desk.letGo(new Set(["a"]))).rejects.toThrow("closed")
    expect(desk.kept()[0]?.onHome).toBe(true)
    await desk.letGo(new Set(["a"]))
    expect(await shelf.ids()).toEqual([])
  })

  it("lets nothing go on a desk whose audio stays", async () => {
    const { desk, shelf } = await deskOf(["a"], false)
    desk.audioFrom(fromHome)
    await desk.letGo(new Set(["a"]))
    expect(await shelf.ids()).toEqual(["a"])
    expect(desk.kept()[0]?.onHome).toBeUndefined()
  })

  it("lets nothing go when the phone could store the mark nowhere", async () => {
    const { desk, shelf } = await deskOf(["a"], true)
    desk.audioFrom(fromHome)
    fillStorage()
    vi.spyOn(shelf, "put").mockRejectedValue(new Error("idb"))
    await expect(desk.letGo(new Set(["a"]))).rejects.toThrow("idb")
    expect(await desk.stored()).toEqual(["a"])
    expect(desk.kept()[0]?.onHome).toBeUndefined()
  })

  it("keeps a take heard from home through the sweep, and lets one whose audio never landed go", async () => {
    const { desk, shelf } = await deskOf(["a", "b"], true)
    desk.audioFrom(fromHome)
    await desk.letGo(new Set(["a"]))
    await shelf.remove(["b"])
    desk.sweep()
    await vi.waitFor(() => {
      expect(desk.kept().map(({ id }) => id)).toEqual(["a"])
    })
  })
})

describe("a take whose audio is not on this phone plays from home (RR6)", () => {
  it("asks home for it only when the phone holds none, and plays what home gives", async () => {
    const shelf = memoryShelf()
    const here = new Blob(["here"])
    const homes = new Blob(["home's"])
    await shelf.put("here", here)
    const asked: Array<string> = []
    const played: Array<Blob> = []
    const player = simulatedPlayer()
    const phone = createPatternTakes(
      {
        screen: "test",
        startRecording: simulatedMicrophone({ now: Date.now }).startRecording,
        owner: microphoneOwner(),
        audio: shelf,
        takes: deskList("plays-from-home", LIMITS.max),
        saving: () => undefined,
        player: {
          play: (blob): ReturnType<typeof player.play> => {
            played.push(blob)
            return player.play(blob)
          },
        },
        now: Date.now,
        newId: () => "n1",
        kept: () => ({ place: "home", since: null }),
        from: "rust-round",
        back:
          () =>
          (id): Promise<Blob | null> => {
            asked.push(id)
            return Promise.resolve(id === "earlier" ? homes : null)
          },
      },
      LIMITS
    )
    phone.pattern.play("here")
    await vi.waitFor(() => {
      expect(played.length).toBe(1)
    })
    expect(played[0]).toBe(here)
    await vi.waitFor(() => {
      expect(phone.pattern.getSnapshot().playback.kind).toBe("playing")
    })
    phone.pattern.stopPlaying()
    phone.pattern.play("earlier")
    await vi.waitFor(() => {
      expect(played.length).toBe(2)
    })
    expect(played[1]).toBe(homes)
    await vi.waitFor(() => {
      expect(phone.pattern.getSnapshot().playback.kind).toBe("playing")
    })
    expect(asked).toEqual(["earlier"])
    phone.pattern.stopPlaying()
    phone.pattern.play("nowhere")
    await vi.waitFor(() => {
      expect(phone.pattern.getSnapshot().unplayable).toBe("nowhere")
    })
  })
})

describe("a phone that is full (#3997)", () => {
  afterEach(() => {
    setStorageRoom(() => Promise.resolve(true))
  })

  it("lets the audio go with the app's room spent, asking for none", async () => {
    const { desk, shelf } = await deskOf(["a", "b"], true)
    desk.audioFrom(fromHome)
    const room = vi.fn(() => Promise.resolve(false))
    setStorageRoom(room)
    await desk.letGo(new Set(["a"]))
    expect(await shelf.ids()).toEqual(["b"])
    expect(desk.kept().find(({ id }) => id === "a")?.onHome).toBe(true)
    expect(room).not.toHaveBeenCalled()
  })

  it("makes room for the mark from the copies of home's records when the browser's storage is full", async () => {
    const { desk, shelf } = await deskOf(["a", "b"], true)
    desk.audioFrom(fromHome)
    const cache = "audio-leaves-cache"
    givesWay([cache])
    localStorage.setItem(cache, "x".repeat(1_000))
    const used = (): number =>
      Array.from({ length: localStorage.length }, (_, at) => {
        const key = localStorage.key(at) ?? ""
        return key.length + (localStorage.getItem(key) ?? "").length
      }).reduce((sum, size) => sum + size, 0)
    const full = used()
    const real = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string
    ) {
      const before = this.getItem(key)
      const grows = key.length + value.length
      if (
        used() - (before === null ? 0 : key.length + before.length) + grows >
        full
      )
        throw new DOMException("full", "QuotaExceededError")
      real.call(this, key, value)
    })
    await desk.letGo(new Set(["a"]))
    expect(await shelf.ids()).toEqual(["b"])
    expect(desk.kept()).toHaveLength(2)
    expect(localStorage.getItem(cache)).toBeNull()
  })
})

describe("a note home deleted for good (#2579, HEARD4)", () => {
  it("lets its audio go on any desk, keeping the take listed and marked deleted first", async () => {
    const { desk, shelf } = await deskOf(["a", "b"], false)
    expect(await desk.letGoDeleted(new Set(["a", "gone"]))).toBe(true)
    expect(await shelf.ids()).toEqual(["b"])
    expect(
      desk
        .kept()
        .map(({ id, onHome, deletedAt }) => [
          id,
          onHome ?? false,
          deletedAt !== undefined,
        ])
    ).toEqual([
      ["b", false, false],
      ["a", true, true],
    ])
  })

  it("finishes at the next start removing a deleted take's audio, keeping the take (SWP1)", async () => {
    const { desk, shelf } = await deskOf(["a", "b"], false)
    vi.spyOn(shelf, "remove").mockRejectedValueOnce(new Error("idb"))
    await expect(desk.letGoDeleted(new Set(["a"]))).rejects.toThrow("idb")
    expect((await shelf.ids()).sort()).toEqual(["a", "b"])
    desk.sweep()
    await vi.waitFor(async () => {
      expect(await shelf.ids()).toEqual(["b"])
    })
    expect(desk.kept()).toHaveLength(2)
  })

  it("finishes only on home's word a removal cut short as home held it, and one home deleted at the next start (IA1, SWP1)", async () => {
    const { desk, shelf } = await deskOf(["held", "deleted"], true)
    desk.audioFrom(fromHome)
    vi.spyOn(shelf, "remove")
      .mockRejectedValueOnce(new Error("idb"))
      .mockRejectedValueOnce(new Error("idb"))
    await expect(desk.letGo(new Set(["held"]))).rejects.toThrow("idb")
    await expect(desk.letGoDeleted(new Set(["deleted"]))).rejects.toThrow("idb")
    for (let starts = 0; starts < 2; starts += 1) {
      desk.sweep()
      await vi.waitFor(async () => {
        expect(await shelf.ids()).toEqual(["held"])
      })
    }
    await desk.letGo(new Set(["held"]))
    expect(await shelf.ids()).toEqual([])
    expect(desk.kept()).toHaveLength(2)
  })

  it.each(UNREAD_RECORDS)(
    "finishes no removal of a take home held at a start where the list %s (IA1, SWP1)",
    async (_what, spoil) => {
      const { desk, shelf, key } = await deskOf(["held"], true)
      desk.audioFrom(fromHome)
      const removes = vi
        .spyOn(shelf, "remove")
        .mockRejectedValueOnce(new Error("idb"))
      await expect(desk.letGo(new Set(["held"]))).rejects.toThrow("idb")
      spoil(localStorage, key, `${key}.aside`)
      const list = deskList(key, LIMITS.max)
      // Begun again, it names nothing from before.
      if (list.read().length > 0) list.remove(["held"])
      desk.sweep()
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(await shelf.ids()).toEqual(["held"])
      expect(removes).toHaveBeenCalledTimes(1)
    }
  )

  it("marks deleted a take whose audio already left once home held it", async () => {
    const { desk, shelf } = await deskOf(["a"], true)
    desk.audioFrom(fromHome)
    await desk.letGo(new Set(["a"]))
    expect(await shelf.ids()).toEqual([])
    expect(desk.kept()[0]?.deletedAt).toBeUndefined()
    const shown = desk.phone().takes
    expect(await desk.letGoDeleted(new Set(["a"]))).toBe(true)
    expect(desk.kept()[0]?.deletedAt).toEqual(expect.any(Number))
    // Its row says it was deleted, kept on neither.
    expect(shown.getSnapshot()[0]).toMatchObject({
      kept: null,
      deleted: expect.any(String),
    })
  })
  it("says it let nothing go when the phone could store the mark nowhere", async () => {
    const { desk, shelf } = await deskOf(["a"], false)
    fillStorage()
    vi.spyOn(shelf, "put").mockRejectedValue(new Error("idb"))
    await expect(desk.letGoDeleted(new Set(["a"]))).rejects.toThrow("idb")
    expect(await desk.stored()).toEqual(["a"])
  })
})

describe("IA3: this device's storage full, with no copy of home's to drop", () => {
  const how = {
    held: (desk: PatternDesk, id: string): Promise<unknown> =>
      desk.letGo(new Set([id])),
    deleted: (desk: PatternDesk, id: string): Promise<unknown> =>
      desk.letGoDeleted(new Set([id])),
  } as const
  const said = (desk: PatternDesk): ReadonlyArray<unknown> =>
    desk
      .kept()
      .map(({ id, onHome, deletedAt }) => [
        id,
        onHome ?? false,
        deletedAt !== undefined,
      ])

  it.each(["held", "deleted"] as const)(
    "lets the audio of a take go (%s), which still reads so after a start, and is written once there is room",
    async (why) => {
      const { desk, shelf, again } = await deskOf(["a", "b"], true)
      desk.audioFrom(fromHome)
      fillStorage()
      await how[why](desk, "a")
      const after = [
        ["b", false, false],
        ["a", true, why === "deleted"],
      ]
      expect(await desk.stored()).toEqual(["b"])
      expect(said(desk)).toEqual(after)

      // A start, the storage still full: not taken for one lost.
      const next = again()
      next.sweep()
      await vi.waitFor(() => {
        expect(said(next)).toEqual(after)
      })
      await new Promise((resolve) => setTimeout(resolve, 5))
      expect(said(next)).toEqual(after)

      // Another, with room: the list says it, and the shelf no longer has to.
      vi.restoreAllMocks()
      const last = again()
      last.sweep()
      await vi.waitFor(async () => {
        expect(await shelf.ids()).toEqual(["b"])
      })
      expect(said(last)).toEqual(after)
      expect(said(again())).toEqual(after)
    }
  )

  it("says a take that had left for home was deleted since", async () => {
    const { desk, shelf, again } = await deskOf(["a"], true)
    desk.audioFrom(fromHome)
    fillStorage()
    await desk.letGo(new Set(["a"]))
    await desk.letGoDeleted(new Set(["a"]))
    expect(said(desk)).toEqual([["a", true, true]])
    vi.restoreAllMocks()
    const next = again()
    next.sweep()
    await vi.waitFor(async () => {
      expect(await shelf.ids()).toEqual([])
    })
    expect(said(next)).toEqual([["a", true, true]])
  })

  it("keeps the audio of one the app closed on, or whose removal failed, after the mark, until home's next word", async () => {
    const { desk, shelf, again } = await deskOf(["a"], true)
    desk.audioFrom(fromHome)
    fillStorage()
    vi.spyOn(shelf, "remove").mockRejectedValueOnce(new Error("idb"))
    await expect(desk.letGo(new Set(["a"]))).rejects.toThrow("idb")
    const next = again()
    next.audioFrom(fromHome)
    next.sweep()
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(await next.stored()).toEqual(["a"])
    await next.letGo(new Set(["a"]))
    expect(await next.stored()).toEqual([])
    expect(said(next)).toEqual([["a", true, false]])
  })

  it("lists a take whose mark it can't read, or can't look for", async () => {
    const { shelf, again } = await deskOf(["a", "b"], true)
    await shelf.remove(["a", "b"])
    await shelf.put("left:a", new Blob([]))
    await shelf.put("left:later-words:b", new Blob([]))
    const next = again()
    next.sweep()
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(said(next)).toEqual([
      ["b", true, false],
      ["a", true, false],
    ])

    const other = await deskOf(["c"], true)
    vi.spyOn(other.shelf, "ids").mockRejectedValue(new Error("idb"))
    other.desk.sweep()
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(other.desk.kept().map(({ id }) => id)).toEqual(["c"])
  })

  it("finishes at the next start the removal of one home deleted, its mark beside the audio (SWP1)", async () => {
    const { desk, shelf, key, again } = await deskOf(["a"], false)
    const real = Storage.prototype.setItem
    // Room for the removal's note, and none for the list.
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      at: string,
      value: string
    ) {
      if (at === key) throw new DOMException("full", "QuotaExceededError")
      real.call(this, at, value)
    })
    vi.spyOn(shelf, "remove").mockRejectedValueOnce(new Error("idb"))
    await expect(desk.letGoDeleted(new Set(["a"]))).rejects.toThrow("idb")
    const next = again()
    next.sweep()
    await vi.waitFor(async () => {
      expect(await next.stored()).toEqual([])
    })
    expect(said(next)).toEqual([["a", true, true]])
  })
})
