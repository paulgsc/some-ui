/**
 * @vitest-environment node
 *
 * My data's Korean word sets (MD7, #2496): the page's runtime over the
 * phone's real store, so what it shows is what the phone kept. A set is a
 * cache (C2415): nothing here changes one.
 */
import type { PhoneWordSets } from "@some-ui/topik"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import { describe, expect, it, vi } from "vitest"

import { stepWordSets } from "@/lib/my-data/word-sets"
import type { WordSetsPage } from "@/lib/my-data/word-sets-runtime"
import { createWordSetsPage } from "@/lib/my-data/word-sets-runtime"

const set = (
  id: string,
  openedAt: string | null = null,
  more: Readonly<Record<string, string>> = {}
): Record<string, unknown> => ({
  deck: {
    schemaVersion: 1,
    id,
    title: `Set ${id}`,
    words: [{ id: "juda", lemma: "주다", gloss: "give" }],
    lines: [
      {
        id: "give",
        level: 1,
        korean: "주세요.",
        english: "Please give it to me.",
        words: [{ wordId: "juda", surface: "주세요", stemEnd: 1 }],
      },
    ],
  },
  addedAt: "2026-10-01T00:00:00.000Z",
  openedAt,
  ...more,
})

/** A phone holding `sets` as an older build wrote them: no `archivedAt`. */
async function phoneWith(sets: ReadonlyArray<unknown>): Promise<PhoneWordSets> {
  // Loaded as the page loads it: topik is a lazily loaded package.
  const { phoneWordSets } = await import("@some-ui/topik")
  const storage = memoryStorage()
  storage.map.set("topik:read-aloud-sets", JSON.stringify(sets))
  return phoneWordSets(storage)
}

function pageOver(sets: PhoneWordSets): {
  page: WordSetsPage
  failed: ReturnType<typeof vi.fn>
} {
  const failed = vi.fn()
  const page = createWordSetsPage({
    open: () => Promise.resolve(sets),
    failed,
  })
  return { page, failed }
}

describe("My data's Korean word sets", () => {
  it("reads an older store whole, newest first, and says home has no copy yet", async () => {
    const { page, failed } = pageOver(
      await phoneWith([
        set("a", "2026-10-02T00:00:00.000Z"),
        set("b", null, { addedAt: "2026-10-03T00:00:00.000Z" }),
        set("c", null, { archivedAt: "2026-11-01T00:00:00.000Z" }),
      ])
    )
    page.open()
    await vi.waitFor(() => {
      expect(page.getSnapshot().kind).toBe("read")
    })
    const state = page.getSnapshot()
    if (state.kind !== "read") throw new Error("not read")
    expect(state.list.limit).toBe(50)
    expect(state.list.sets.map((row) => row.id)).toEqual(["b", "a", "c"])
    expect(state.list.sets.map((row) => row.setAside)).toEqual([
      false,
      false,
      true,
    ])
    expect(state.list.sets.every((row) => !row.homeHasIt)).toBe(true)
    expect(failed).not.toHaveBeenCalled()
  })

  it("reads again on a drag down, so a set that left since is gone", async () => {
    let list = ["a", "b"]
    const phone = await phoneWith(list.map((id) => set(id)))
    const sets: PhoneWordSets = {
      list: () => {
        const all = phone.list()
        return {
          ...all,
          sets: all.sets.filter((row) => list.includes(row.id)),
        }
      },
    }
    const { page } = pageOver(sets)
    await page.checkAgain()
    list = ["b"]
    await page.checkAgain()
    const state = page.getSnapshot()
    expect(
      state.kind === "read" && state.list.sets.map((row) => row.id)
    ).toEqual(["b"])
  })

  it("says the sets couldn't be read, reports it, and reads them on a drag down", async () => {
    const sets = await phoneWith([set("a")])
    let opens = 0
    const failed = vi.fn()
    const page = createWordSetsPage({
      open: () => {
        opens += 1
        return opens === 1
          ? Promise.reject(new Error("no store"))
          : Promise.resolve(sets)
      },
      failed,
    })
    await expect(page.checkAgain()).rejects.toThrow("no store")
    expect(page.getSnapshot()).toEqual({ kind: "unread" })
    expect(failed).toHaveBeenCalledOnce()
    await page.checkAgain()
    expect(page.getSnapshot().kind).toBe("read")
  })

  it("keeps a read list when a later read fails", () => {
    const list = { sets: [], limit: 50 }
    const read = stepWordSets({ kind: "reading" }, { type: "read", list })
    expect(stepWordSets(read, { type: "unread" })).toBe(read)
  })
})
