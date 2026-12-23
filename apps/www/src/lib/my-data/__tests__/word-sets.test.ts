/**
 * @vitest-environment node
 *
 * My data's Korean word sets (MD7, #2496): the page's runtime over the
 * phone's real store, so what it shows is what the phone kept. A set is a
 * cache (C2415): nothing here changes one.
 */
import type { PhoneWordSets } from "@some-ui/topik"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import type { HomeHolds } from "@some-ui/voice-capture"
import { describe, expect, it, vi } from "vitest"

import { stepWordSets } from "@/lib/my-data/word-sets"
import type {
  WordSetsPage,
  WordSetsPorts,
} from "@/lib/my-data/word-sets-runtime"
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
async function phoneWith(
  sets: ReadonlyArray<unknown>,
  says: () => HomeHolds = () => "notHeld"
): Promise<PhoneWordSets> {
  // Loaded as the page loads it: topik is a lazily loaded package.
  const { phoneWordSets } = await import("@some-ui/topik")
  const storage = memoryStorage()
  storage.map.set("topik:read-aloud-sets", JSON.stringify(sets))
  return phoneWordSets(() => says, storage)
}

function pageOver(
  sets: PhoneWordSets,
  placesKnown: WordSetsPorts["placesKnown"] = () => (): void => undefined
): {
  page: WordSetsPage
  failed: ReturnType<typeof vi.fn>
} {
  const failed = vi.fn()
  const page = createWordSetsPage({
    open: () => Promise.resolve(sets),
    placesKnown,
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
    expect(state.list.sets.map((row) => row.atHome)).toEqual([
      "notHeld",
      "notHeld",
      "notHeld",
    ])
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

  // PO1: before the pairing is read, no set is said to be home's or not; once
  // it is, the page reads them again by itself, once, whatever it finds.
  it.each(["held", "notHeld"] as const)(
    "is not known yet while the pairing is read, then says %s by itself",
    async (found) => {
      let says: HomeHolds = "unread"
      const known: Array<() => void> = []
      const { page } = pageOver(
        await phoneWith([set("a")], () => says),
        (listener) => {
          known.push(listener)
          return (): void => undefined
        }
      )
      const shown = (): ReadonlyArray<HomeHolds> => {
        const state = page.getSnapshot()
        return state.kind === "read"
          ? state.list.sets.map((row) => row.atHome)
          : []
      }
      await page.checkAgain()
      await page.checkAgain()
      expect(shown()).toEqual(["unread"])
      expect(known).toHaveLength(1)
      says = found
      for (const listener of known) listener()
      expect(shown()).toEqual([found])
    }
  )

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
      placesKnown: () => (): void => undefined,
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
