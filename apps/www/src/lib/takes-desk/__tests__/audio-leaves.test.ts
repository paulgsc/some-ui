/**
 * @vitest-environment jsdom
 *
 * LG1 (#4276) on a takes desk: only a take home holds lets its audio go; it
 * stays listed, marked as heard from home, and plays from there; and what a
 * full or failing phone makes of it (AUL1, `lib/audio-leaves`, whose own test
 * has every state).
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
import { patternDesk } from "@/lib/takes-desk"
import { createPatternTakes } from "@/lib/takes-desk/pattern"
import type { Take } from "@/lib/takes-desk/runtime"

import { seededList } from "./desk"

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
async function deskOf(ids: ReadonlyArray<string>): Promise<{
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
      screen: "rust-rounds.note",
      dbName: key,
      from: "rust-round",
      limits: LIMITS,
      shelf: memorySaving(shelf),
    })
  const desk = again()
  const list = seededList(key, LIMITS.max)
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
  it("lets go only the audio of a take home holds, keeping the take listed", async () => {
    const { desk } = await deskOf(["a", "b"])
    await desk.letGo(new Set(["a", "gone"]))
    expect(await desk.stored()).toEqual(["b"])
    expect(desk.kept().map(({ id, onHome }) => [id, onHome ?? false])).toEqual([
      ["b", false],
      ["a", true],
    ])
  })

  it("lets audio go on a later pass when its removal failed after the mark", async () => {
    const { desk, shelf } = await deskOf(["a"])
    desk.audioFrom(fromHome)
    vi.spyOn(shelf, "remove").mockRejectedValueOnce(new Error("closed"))
    await expect(desk.letGo(new Set(["a"]))).rejects.toThrow("closed")
    // Its audio is here, so its row is this phone's still, and counted.
    expect(desk.kept()[0]?.onHome).toBeUndefined()
    expect(desk.held()).toBe(1)
    await desk.letGo(new Set(["a"]))
    expect(await desk.stored()).toEqual([])
  })

  it("lets nothing go when the phone could store the mark nowhere", async () => {
    const { desk, shelf } = await deskOf(["a"])
    desk.audioFrom(fromHome)
    fillStorage()
    vi.spyOn(shelf, "put").mockRejectedValue(new Error("idb"))
    await expect(desk.letGo(new Set(["a"]))).rejects.toThrow("idb")
    expect(await desk.stored()).toEqual(["a"])
    expect(desk.kept()[0]?.onHome).toBeUndefined()
  })

  it("keeps a take heard from home through the sweep, and lets one whose audio never landed go", async () => {
    const { desk, shelf } = await deskOf(["a", "b"])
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
        screen: "soundbites",
        startRecording: simulatedMicrophone({ now: Date.now }).startRecording,
        owner: microphoneOwner(),
        audio: shelf,
        takes: seededList("plays-from-home", LIMITS.max),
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
    const { desk } = await deskOf(["a", "b"])
    desk.audioFrom(fromHome)
    const room = vi.fn(() => Promise.resolve(false))
    setStorageRoom(room)
    await desk.letGo(new Set(["a"]))
    expect(await desk.stored()).toEqual(["b"])
    expect(desk.kept().find(({ id }) => id === "a")?.onHome).toBe(true)
    expect(room).not.toHaveBeenCalled()
  })

  it("makes room for the mark from the copies of home's records when the browser's storage is full", async () => {
    const { desk } = await deskOf(["a", "b"])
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
    expect(await desk.stored()).toEqual(["b"])
    expect(desk.kept()).toHaveLength(2)
    expect(localStorage.getItem(cache)).toBeNull()
  })
})

describe("a note home deleted for good (#2579, HEARD4)", () => {
  it("lets its audio go on any desk, keeping the take listed and marked deleted first", async () => {
    const { desk } = await deskOf(["a", "b"])
    await desk.letGoDeleted(new Set(["a", "gone"]))
    expect(await desk.stored()).toEqual(["b"])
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
    const { desk, shelf } = await deskOf(["a", "b"])
    vi.spyOn(shelf, "remove").mockRejectedValueOnce(new Error("idb"))
    await expect(desk.letGoDeleted(new Set(["a"]))).rejects.toThrow("idb")
    expect([...(await desk.stored())].sort()).toEqual(["a", "b"])
    desk.sweep()
    await vi.waitFor(async () => {
      expect(await desk.stored()).toEqual(["b"])
    })
    expect(desk.kept()).toHaveLength(2)
  })

  it("finishes only on home's word a removal cut short as home held it, and one home deleted at the next start (AUL1, SWP1)", async () => {
    const { desk, shelf } = await deskOf(["held", "deleted"])
    desk.audioFrom(fromHome)
    vi.spyOn(shelf, "remove")
      .mockRejectedValueOnce(new Error("idb"))
      .mockRejectedValueOnce(new Error("idb"))
    await expect(desk.letGo(new Set(["held"]))).rejects.toThrow("idb")
    await expect(desk.letGoDeleted(new Set(["deleted"]))).rejects.toThrow("idb")
    for (let starts = 0; starts < 2; starts += 1) {
      desk.sweep()
      await vi.waitFor(async () => {
        expect(await desk.stored()).toEqual(["held"])
      })
    }
    await desk.letGo(new Set(["held"]))
    expect(await desk.stored()).toEqual([])
    expect(desk.kept()).toHaveLength(2)
  })

  it.each(UNREAD_RECORDS)(
    "finishes no removal of a take home held at a start where the list %s (AUL1, SWP1)",
    async (_what, spoil) => {
      const { desk, shelf, key } = await deskOf(["held"])
      desk.audioFrom(fromHome)
      const removes = vi
        .spyOn(shelf, "remove")
        .mockRejectedValueOnce(new Error("idb"))
      await expect(desk.letGo(new Set(["held"]))).rejects.toThrow("idb")
      spoil(localStorage, key, `${key}.aside`)
      const list = seededList(key, LIMITS.max)
      // Begun again, it names nothing from before.
      if (list.read().length > 0) list.remove(["held"])
      desk.sweep()
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(await desk.stored()).toEqual(["held"])
      expect(removes).toHaveBeenCalledTimes(1)
    }
  )

  it("marks deleted a take whose audio already left once home held it", async () => {
    const { desk } = await deskOf(["a"])
    desk.audioFrom(fromHome)
    await desk.letGo(new Set(["a"]))
    expect(await desk.stored()).toEqual([])
    expect(desk.kept()[0]?.deletedAt).toBeUndefined()
    const shown = desk.phone().takes
    await desk.letGoDeleted(new Set(["a"]))
    expect(desk.kept()[0]?.deletedAt).toEqual(expect.any(Number))
    // Its row says it was deleted, kept on neither.
    expect(shown.getSnapshot()[0]).toMatchObject({
      kept: null,
      deleted: expect.any(String),
    })
  })
  it("says it let nothing go when the phone could store the mark nowhere", async () => {
    const { desk, shelf } = await deskOf(["a"])
    fillStorage()
    vi.spyOn(shelf, "put").mockRejectedValue(new Error("idb"))
    await expect(desk.letGoDeleted(new Set(["a"]))).rejects.toThrow("idb")
    expect(await desk.stored()).toEqual(["a"])
  })
})
