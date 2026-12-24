import type { NotKept } from "@some-ui/intent-kit"
import { onNotKept } from "@some-ui/intent-kit"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import {
  createArrivedStore,
  createOpenedStore,
  createRoutineFeed,
  forgetRoutineCopies,
  openedKey,
  parseRoutineFiles,
  ROUTINE_OPENED_KEY,
} from "@topik/lib/topik/adapter/routine-files"
import { createRunLog } from "@topik/lib/topik/adapter/routine-runs"
import {
  workedExample,
  workedLesson,
} from "@topik/lib/topik/generation/tree-intake/worked-example"
import { describe, expect, it, vi } from "vitest"

const scene = {
  schema: "some-ui.routine-scene/1",
  answers: "2026-10-13_morning_session-",
  title: "TOPIK 2 · 일상 · 약속",
  decks: [{ id: "a" }, { id: "b" }],
}
const drama = {
  schema: "some-ui.routine-drama/1",
  answers: "drama-20261013T145200123Z",
  tree: JSON.parse(workedExample()),
}

describe("parseRoutineFiles", () => {
  it("reads home's word sets and dramas, newest first as home sent them", () => {
    expect(
      parseRoutineFiles({
        files: [
          { folder: "drama", name: "drama-2.json", file: drama },
          { folder: "scene", name: "scene-1.json", file: scene },
        ],
      })
    ).toEqual([
      { kind: "drama", name: "drama-2.json", tree: workedLesson() },
      {
        kind: "scene",
        name: "scene-1.json",
        title: "TOPIK 2 · 일상 · 약속",
        decks: [{ id: "a" }, { id: "b" }],
      },
    ])
  })

  it("leaves out a file of a shape it does not know, or a drama the phone could not play, and reads no answer as none", () => {
    const { tree: _tree, ...treeless } = drama
    expect(
      parseRoutineFiles({
        files: [
          { folder: "scene", name: "s.json", file: { ...scene, decks: [] } },
          {
            folder: "scene",
            name: "three.json",
            file: { ...scene, decks: [{}, {}, {}] },
          },
          { folder: "scene", name: "t.json", file: drama },
          { folder: "brief", name: "digest.json", file: scene },
          { folder: "drama", name: "none.json", file: treeless },
          {
            folder: "drama",
            name: "rejected.json",
            file: { ...drama, tree: { id: "t" } },
          },
          { folder: "drama", name: "d.json", file: drama },
        ],
      }).map((file) => file.name)
    ).toEqual(["d.json"])
    expect(parseRoutineFiles("<html>")).toEqual([])
    expect(parseRoutineFiles({ files: "no" })).toEqual([])
  })

  it("parses what the port hands back, and keeps the runs it tells of under the port's key", async () => {
    const runs = createRunLog()
    const run = {
      schema: "some-ui.routine-run/1",
      routine: "reflections",
      startedAt: "2026-10-24T16:02:08Z",
      outcome: "done",
      found: { reflections: 0, prompts: 0 },
      added: [],
    }
    const answer = {
      files: [{ folder: "drama", name: "d.json", file: drama }],
      runs: [{ folder: "run", name: "run-reflections-1.json", file: run }],
      at: "2026-10-24T18:00:00.000Z",
    }
    const feed = createRoutineFeed(
      { key: "home-1", list: () => Promise.resolve(answer) },
      runs
    )
    await expect(feed.list()).resolves.toHaveLength(1)
    expect(feed.runs).toBe(runs)
    expect(runs.held("home-1")).toMatchObject({
      runs: [{ name: "run-reflections-1.json" }],
      lookedAt: answer.at,
    })
    expect(runs.held("").runs).toEqual([])

    // An answer with no date (none, away from home) lists what it holds and
    // says nothing of the runs: the host holds home's last answer, not this.
    const before = createRoutineFeed(
      { list: () => Promise.resolve({ files: [] }) },
      runs
    )
    await expect(before.list()).resolves.toEqual([])
    expect(before.key).toBeUndefined()
    expect(runs.held("").lookedAt).toBeNull()
  })

  it("lets go of the copies of home's answers a build before KH6 kept, and those it moved aside, and nothing else (C2510)", () => {
    const map = new Map<string, string>([
      ["topik:routine-answers", "{}"],
      ["topik:routine-runs", "{}"],
      ["topik:routine-runs:unreadable:1", "{not json"],
      [ROUTINE_OPENED_KEY, "{}"],
    ])
    forgetRoutineCopies({
      get length() {
        return map.size
      },
      key: (at) => [...map.keys()][at] ?? null,
      removeItem: (name) => {
        map.delete(name)
      },
    })
    expect([...map.keys()]).toEqual([ROUTINE_OPENED_KEY])
  })

  it("remembers which scenes came in, on this device, across pages (C2509)", () => {
    const storage = memoryStorage()
    const first = createArrivedStore(storage)
    first.markArrived(["scene/a.json"])
    first.markArrived(["scene/a.json", "scene/b.json"])
    expect([...createArrivedStore(storage).arrived()]).toEqual([
      "scene/a.json",
      "scene/b.json",
    ])
    expect(createOpenedStore(storage).opened().size).toBe(0)
  })

  it("carries the port's key, which the handheld's list is keyed on", () => {
    const list = (): Promise<unknown> => Promise.resolve({ files: [] })
    expect(createRoutineFeed({ key: "pairing-1@5", list }).key).toBe(
      "pairing-1@5"
    )
  })
})

describe("a name this device won't keep (#2122)", () => {
  it("is told once, and stays known until the page goes", () => {
    const told: Array<NotKept> = []
    const stop = onNotKept((thing) => told.push(thing))
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    const storage = memoryStorage()
    const store = createOpenedStore(storage)
    store.markOpened("a.json")
    expect(told).toEqual([])
    storage.full = true
    store.markOpened("b.json")
    store.markOpened("c.json")
    expect(told).toEqual(["opened"])
    expect(store.opened().has("b.json")).toBe(true)
    // A set that came by itself is no one's opening (C2509).
    createArrivedStore(storage).markArrived(["c.json"])
    expect(told).toEqual(["opened"])
    stop()
  })
})

describe("createOpenedStore", () => {
  it("keys a file by its folder and name, as home does", () => {
    const [played, read] = parseRoutineFiles({
      files: [
        { folder: "drama", name: "same.json", file: drama },
        { folder: "scene", name: "same.json", file: scene },
      ],
    })
    expect([played && openedKey(played), read && openedKey(read)]).toEqual([
      "drama/same.json",
      "scene/same.json",
    ])
  })

  it("keeps the names opened, across stores on the same device", () => {
    const storage = memoryStorage()
    const first = createOpenedStore(storage)
    first.markOpened("a.json")
    first.markOpened("a.json")
    expect([...first.opened()]).toEqual(["a.json"])
    expect([...createOpenedStore(storage).opened()]).toEqual(["a.json"])
  })

  it("reads a record it cannot parse as none opened", () => {
    const storage = memoryStorage()
    storage.setItem(ROUTINE_OPENED_KEY, "{not json")
    expect(createOpenedStore(storage).opened().size).toBe(0)
  })
})
