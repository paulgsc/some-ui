/**
 * KS1: a take is kept once its audio and entry are on the shelf, and a start
 * finds each one its list lacks.
 */
import { describe, expect, it, vi } from "vitest"

import { ShelfFullError } from "@voice-capture/lib/blob-shelf"
import { memorySaving, memoryShelf } from "@voice-capture/lib/pattern-testing"
import type { KeepResult } from "@voice-capture/lib/take-kit"
import { openShelf, shelveTake } from "@voice-capture/lib/take-shelf"

const TAKE = {
  blob: new Blob(["v"]),
  durationMs: 2_000,
  mimeType: "audio/webm",
}

const keep = (
  ports: Parameters<typeof shelveTake>[0],
  id: string,
  list = (): void => undefined
): Promise<KeepResult> =>
  new Promise((resolve) => {
    shelveTake(ports, id, TAKE, { id }, list, resolve)
  })

describe("shelveTake (KS1)", () => {
  it("keeps a take with its entry beside its audio, then lists it", async () => {
    const audio = memoryShelf()
    const saving = memorySaving(audio)
    const list = vi.fn()
    const ports = { audio, saving: saving.saving }
    expect(await keep(ports, "a", list)).toEqual({ outcome: "kept", id: "a" })
    expect(list).toHaveBeenCalledOnce()
    expect(await audio.unlisted()).toEqual([{ id: "a", entry: { id: "a" } }])
    expect(saving.isFresh("a")).toBe(true)
  })

  it("lists nothing of a take the shelf refused", async () => {
    const list = vi.fn()
    const audio = { ...memoryShelf(), put: vi.fn() }
    const ports = { audio, saving: (): void => undefined }
    audio.put.mockRejectedValueOnce(new ShelfFullError())
    expect(await keep(ports, "a", list)).toEqual({
      outcome: "full",
      // The same write, to be made again (#4224).
      again: expect.any(Function),
    })
    audio.put.mockRejectedValueOnce(new Error("shut"))
    expect(await keep(ports, "b", list)).toMatchObject({ outcome: "failed" })
    expect(list).not.toHaveBeenCalled()
  })
})

describe("openShelf (KS1)", () => {
  const start = async (
    audio: ReturnType<typeof memoryShelf>,
    named: ReadonlyArray<string>,
    fresh: ReadonlyArray<string> = []
  ): Promise<{ held: Array<unknown>; stored: ReadonlySet<string> }> => {
    const held: Array<unknown> = []
    const stored = await openShelf({
      audio,
      named: () => named,
      fresh: (id) => fresh.includes(id),
      hold: (entry) => held.push(entry),
    })
    return { held, stored }
  }

  it("holds what the list lacks, start after start, and clears what the list was saved with", async () => {
    const audio = memoryShelf()
    for (const id of ["listed", "lacked"])
      await audio.put(id, TAKE.blob, { id })
    await audio.put("older build's", TAKE.blob)
    for (const _start of [1, 2]) {
      const { held, stored } = await start(audio, ["listed"])
      expect(held).toEqual([{ id: "lacked" }])
      expect(stored.size).toBe(3)
      expect((await audio.unlisted()).map(({ id }) => id)).toEqual(["lacked"])
    }
  })

  it("leaves a take kept since the start as it is: its list may not be saved yet", async () => {
    const audio = memoryShelf()
    await audio.put("a", TAKE.blob, { id: "a" })
    expect((await start(audio, ["a"], ["a"])).held).toEqual([])
    expect(await audio.unlisted()).toHaveLength(1)
  })

  it("gives audio nothing names its entry back from a list moved aside, and says how many rows it can't read (#4416)", async () => {
    const audio = memoryShelf()
    await audio.put("entered", TAKE.blob, { id: "entered" })
    for (const id of ["aside", "unread", "listed", "fresh", "nowhere"])
      await audio.put(id, TAKE.blob)
    const asked: Array<string> = []
    const held: Array<unknown> = []
    const unread: Array<number> = []
    const once = (): Promise<unknown> =>
      openShelf({
        audio,
        named: () => ["listed"],
        fresh: (id) => id === "fresh",
        hold: (entry) => held.push(entry),
        aside: (id) => {
          asked.push(id)
          return id === "aside" ? { id } : id === "unread" ? "unread" : null
        },
        unread: (count) => unread.push(count),
      })
    await once()
    expect(asked).toEqual(["aside", "unread", "nowhere"])
    expect(held).toEqual([{ id: "aside" }, { id: "entered" }])
    expect(unread).toEqual([1])
    // Its entry is beside it now, as any other's until the list has it.
    asked.length = 0
    await once()
    expect(asked).toEqual(["unread", "nowhere"])
    expect(held.slice(2)).toEqual([{ id: "entered" }, { id: "aside" }])
  })

  it("holds a listed take whose entry says more than the list was saved with", async () => {
    const audio = memoryShelf()
    for (const id of ["behind", "level"]) await audio.put(id, TAKE.blob, { id })
    const held: Array<unknown> = []
    await openShelf({
      audio,
      named: () => ["behind", "level"],
      fresh: () => false,
      isBehind: (id) => id === "behind",
      hold: (entry) => held.push(entry),
    })
    expect(held).toEqual([{ id: "behind" }])
    expect((await audio.unlisted()).map(({ id }) => id)).toEqual(["behind"])
  })

  it("never clears a take listed only while it reads", async () => {
    const audio = memoryShelf()
    await audio.put("a", TAKE.blob, { id: "a" })
    const named: Array<string> = []
    const { ids } = audio
    audio.ids = (): Promise<Array<string>> => {
      named.push("a")
      return ids()
    }
    await start(audio, named)
    expect(await audio.unlisted()).toHaveLength(1)
  })
})
