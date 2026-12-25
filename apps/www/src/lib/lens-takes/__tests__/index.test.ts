/**
 * @vitest-environment jsdom
 */

import type { TakeShelf } from "@some-ui/voice-capture"
import { memorySaving, memoryShelf } from "@some-ui/voice-capture/testing"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { UNREAD_RECORDS } from "@/test-support/unread-record"
import { lensDesk } from "@/lib/lens-takes"
import type { PatternDesk } from "@/lib/takes-desk"

/** The audio on the desk's shelf, in memory. */
let shelf: TakeShelf
/** The ids whose read fails. */
const unreadable = new Set<string>()
/** The desk over that shelf, made anew for each test. */
let desk: PatternDesk

/** Puts each id's audio on the shelf. */
async function shelved(...ids: Array<string>): Promise<void> {
  for (const id of ids) await shelf.put(id, new Blob(["opus"]))
}

const KEY = "some-ui:lens-takes"

function listed(...ids: Array<string>): void {
  localStorage.setItem(
    KEY,
    JSON.stringify(
      ids.map((entry) => {
        const at = entry.indexOf(":")
        const id = at < 0 ? entry : entry.slice(0, at)
        const standing = at < 0 ? undefined : entry.slice(at + 1)
        return {
          id,
          line: "school-bus",
          takenAt: 1_760_000_000_000,
          durationMs: 3_000,
          mimeType: "audio/webm",
          ...(standing === undefined ? {} : { standing }),
        }
      })
    )
  )
}

const ids = (): Array<string> => {
  const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]")
  return Array.isArray(parsed)
    ? parsed.map((take: unknown) => String(Reflect.get(Object(take), "id")))
    : []
}

/** Every step of a sweep over a shelf in memory has run. */
const settled = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 5)
  })

beforeEach(() => {
  localStorage.clear()
  unreadable.clear()
  const memory = memoryShelf()
  shelf = {
    ...memory,
    get: (id): Promise<Blob | null> =>
      unreadable.has(id) ? Promise.reject(new Error("idb")) : memory.get(id),
  }
  desk = lensDesk(memorySaving(shelf))
})

describe("lensTakesForExport", () => {
  it("marks a take whose audio could not be read, apart from one whose audio is gone", async () => {
    await shelved("a", "c")
    unreadable.add("c")
    listed("a", "b", "c")
    const [a, b, c] = desk.forExport()
    expect([a.take.id, b.take.id, c.take.id]).toEqual(["a", "b", "c"])
    expect(await a.audio()).not.toBeNull()
    expect(await b.audio()).toBeNull()
    await expect(c.audio()).rejects.toThrow("idb")
  })
})

describe("lensTakesForExport, out of view", () => {
  it("leaves out a take recorded again or set aside, which stays on the phone (D2, D3)", async () => {
    await shelved("a", "b", "c")
    listed("a", "b:earlier", "c:set-aside")
    const out = desk.forExport()
    expect(out.map(({ take }) => take.id)).toEqual(["a"])
    expect(ids()).toEqual(["a", "b", "c"])
  })
})

describe("sweepLensTakes", () => {
  it("finishes letting go of audio whose removal failed, and lets go of a take with no audio", async () => {
    await shelved("kept", "gone")
    listed("kept", "silent", "gone")
    // It is tried twice.
    vi.spyOn(shelf, "remove")
      .mockRejectedValueOnce(new Error("idb"))
      .mockRejectedValueOnce(new Error("idb"))
    desk.phone().letGo(["gone"])
    await settled()
    expect(await shelf.ids()).toEqual(["kept", "gone"])
    desk.sweep()
    await settled()
    expect(await shelf.ids()).toEqual(["kept"])
    expect(ids()).toEqual(["kept"])
  })

  it.each(UNREAD_RECORDS)(
    "SWP1: removes no audio while the list %s",
    async (_, spoil) => {
      await shelved("a", "b")
      listed("b", "silent")
      spoil(localStorage, KEY, `${KEY}:unreadable:`)
      // At each start, over the list begun since at the last.
      for (const start of [1, 2, 3]) {
        if (start === 3) listed("c")
        desk.sweep()
        await settled()
        expect(await shelf.ids()).toEqual(["a", "b"])
      }
    }
  )

  it("SWP1: removes no audio while one take in the list can't be read", async () => {
    await shelved("a", "b")
    listed("a", "b")
    const [a] = JSON.parse(localStorage.getItem(KEY) ?? "[]")
    localStorage.setItem(KEY, JSON.stringify([a, { id: "b", shape: "new" }]))
    desk.sweep()
    await settled()
    expect(await shelf.ids()).toEqual(["a", "b"])
  })
})
