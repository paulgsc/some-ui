import type { KeptBite } from "@game-week/lib/bite"
import type { FeedChoice } from "@game-week/lib/feed"
import { fixtureFeed } from "@game-week/lib/fixture-feed"
import { ASK_HOLD_MS, phaseOf } from "@game-week/lib/machine"
import type { BiteStore, DoneWaitingPort } from "@game-week/lib/ports"
import {
  INITIAL_PREFS,
  NONE_DONE_WAITING,
  parsePrefs,
  storedPrefs,
} from "@game-week/lib/ports"
import type { GameWeekPorts } from "@game-week/lib/runtime"
import { createGameWeek } from "@game-week/lib/runtime"
import { NOTICES } from "@game-week/lib/words"
import { onNotKept } from "@some-ui/intent-kit"
import { microphoneOwner } from "@some-ui/voice-capture"
import {
  simulatedMicrophone,
  simulatedPlayer,
  SPEAKING,
} from "@some-ui/voice-capture/testing"
import { afterEach, describe, expect, it, vi } from "vitest"

import { T0 } from "./fixture"

type MemoryStore = BiteStore & {
  kept: Map<string, KeptBite>
  /** Bites a keep refused, as the store holds them to try again. */
  held: Map<string, KeptBite>
  failKeep: boolean
  /** A refused keep could still save the bite on the phone. */
  saves: boolean
  /** What `undo` answers: thrown away, too late, or refused by the phone. */
  undoAs: "undone" | "on-its-way" | "refused"
  /** What `amend` answers for a bite it knows. */
  amendAs: "noted" | "on-its-way"
  /** A later try keeps every held bite, and the listeners hear of it. */
  retry: () => void
}

function memoryStore(failKeep = false): MemoryStore {
  const listeners = new Set<() => void>()
  const store: MemoryStore = {
    kept: new Map(),
    held: new Map(),
    failKeep,
    saves: false,
    undoAs: "undone",
    amendAs: "noted",
    retry(): void {
      for (const [id, bite] of store.held) store.kept.set(id, bite)
      store.held.clear()
      for (const listener of listeners) listener()
    },
    keep: (bite): Promise<"kept" | "saved"> => {
      if (store.failKeep) {
        store.held.set(bite.id, bite)
        return store.saves
          ? Promise.resolve("saved")
          : Promise.reject(new Error("full"))
      }
      store.kept.set(bite.id, bite)
      return Promise.resolve("kept")
    },
    amend: (id, fields, holdUntil): Promise<"noted" | "on-its-way"> => {
      const bite = store.kept.get(id)
      if (bite === undefined) return Promise.reject(new Error("gone"))
      if (store.amendAs === "noted")
        store.kept.set(id, { ...bite, fields, holdUntil })
      return Promise.resolve(store.amendAs)
    },
    release: () => Promise.resolve(),
    undo: (id): Promise<"undone" | "on-its-way"> => {
      if (store.undoAs === "refused")
        return Promise.reject(new Error("blocked"))
      if (store.undoAs === "on-its-way") return Promise.resolve("on-its-way")
      store.kept.delete(id)
      store.held.delete(id)
      return Promise.resolve("undone")
    },
    audio: (id) =>
      Promise.resolve(store.kept.has(id) ? new Blob(["said"]) : null),
    isKept: (id) => store.kept.has(id),
    getSnapshot: () => [...store.kept.values()],
    subscribe(listener): () => void {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
  }
  return store
}

/** The page's clock and visibility, which a test moves. */
type Page = { now: number; show: () => void }

function ports(
  store: BiteStore,
  level = 0.5,
  page: Page = { now: T0, show: () => undefined }
): GameWeekPorts {
  return {
    // The shared simulated microphone, hearing three seconds at `level`.
    startRecording: simulatedMicrophone({
      now: () => page.now,
      fallback: { ...SPEAKING, level, durationMs: 3_000 },
    }).startRecording,
    owner: microphoneOwner(),
    player: simulatedPlayer(),
    store,
    doneWaiting: NONE_DONE_WAITING,
    feed: fixtureFeed(() => T0),
    prefs: storedPrefs(null),
    now: () => page.now,
    newId: () => "bite-1",
    onVisibility: (listener) => {
      page.show = (): void => listener(false)
      listener(false)
      return () => undefined
    },
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe("createGameWeek", () => {
  it("GWR1: hears which bites wait for home no more while attached, and not after", () => {
    const listeners = new Set<() => void>()
    let ids: ReadonlySet<string> = new Set(["a"])
    const doneWaiting: DoneWaitingPort = {
      getSnapshot: () => ids,
      subscribe: (listener) => {
        listeners.add(listener)
        return (): void => {
          listeners.delete(listener)
        }
      },
    }
    const runtime = createGameWeek({ ...ports(memoryStore()), doneWaiting })
    expect(runtime.getSnapshot().doneWaiting.size).toBe(0)
    const detach = runtime.attach()
    expect(runtime.getSnapshot().doneWaiting).toBe(ids)
    ids = new Set(["a", "b"])
    for (const listener of listeners) listener()
    expect(runtime.getSnapshot().doneWaiting).toBe(ids)
    detach()
    expect(listeners.size).toBe(0)
  })

  it("tells home what it is on, once per change, only while the page is attached", () => {
    const chosen: Array<FeedChoice> = []
    const feed = fixtureFeed(() => T0)
    const runtime = createGameWeek({
      ...ports(memoryStore()),
      feed: { ...feed, choose: (choice) => chosen.push(choice) },
    })
    runtime.dispatch({ type: "pickMode", mode: "full" })
    expect(chosen).toEqual([])
    const detach = runtime.attach()
    expect(chosen).toEqual([
      {
        mode: "full",
        gameId: "fixture-1",
        watching: { "fixture-1": true, "fixture-2": true },
      },
    ])
    runtime.dispatch({ type: "pickGame", gameId: "fixture-1" })
    expect(chosen).toHaveLength(1)
    runtime.dispatch({ type: "toggleWatching", gameId: "fixture-2" })
    runtime.dispatch({ type: "pickGame", gameId: "fixture-2" })
    expect(chosen.slice(1)).toEqual([
      {
        mode: "full",
        gameId: "fixture-1",
        watching: { "fixture-1": true, "fixture-2": false },
      },
      {
        mode: "full",
        gameId: "fixture-2",
        watching: { "fixture-1": true, "fixture-2": false },
      },
    ])
    detach()
    runtime.dispatch({ type: "pickMode", mode: "light" })
    expect(chosen).toHaveLength(3)
  })

  it("reads the phone's offset from UTC as the clock moves, for a bite about a game today (GWB22)", () => {
    vi.useFakeTimers()
    const page: Page = { now: T0, show: () => undefined }
    const asked: Array<number> = []
    const runtime = createGameWeek({
      ...ports(memoryStore(), undefined, page),
      feed: {
        choose: () => undefined,
        watch: (listener): (() => void) => {
          listener({ games: [], offer: null, link: "away", offsetMs: null })
          return () => undefined
        },
      },
      // The offset changes on the hour, as summer time does.
      zone: (at) => {
        asked.push(at)
        return at < T0 + 3_600_000 ? 540 : 600
      },
    })
    expect(asked).toEqual([T0])
    expect(runtime.getSnapshot().zone).toBe(540)
    const detach = runtime.attach()
    page.now = T0 + 3_600_000
    vi.advanceTimersByTime(1_000)
    expect(asked).toContain(T0 + 3_600_000)
    expect(runtime.getSnapshot().zone).toBe(600)
    detach()
  })

  it("keeps a bite cut short by leaving the page", async () => {
    vi.useFakeTimers()
    const store = memoryStore()
    const runtime = createGameWeek(ports(store))
    const detach = runtime.attach()
    runtime.dispatch({
      type: "say",
      said: { how: "offered", scenario: "in.sack", context: "Pressure" },
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(phaseOf(runtime.getSnapshot())).toBe("recording")
    detach()
    await vi.advanceTimersByTimeAsync(0)
    expect([...store.kept.keys()]).toEqual(["bite-1"])
    expect(store.kept.get("bite-1")?.fields).toMatchObject({
      how: "offered",
      scenario: "in.sack",
      seq: "41",
    })
  })

  it.each([
    ["while it is said", false],
    ["while it is finished", true],
  ])(
    "VC6: a bite whose recording fails once the page is left %s is told, naming it, and not again on return",
    async (_, stopped) => {
      vi.useFakeTimers()
      vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
      const told: Array<string> = []
      const stop = onNotKept((thing) => {
        if (thing.startsWith("take:")) told.push(thing)
      })
      const runtime = createGameWeek({
        ...ports(memoryStore()),
        startRecording: simulatedMicrophone({
          now: () => T0,
          fallback: { ...SPEAKING, finish: { kind: "fail", ms: 100 } },
        }).startRecording,
      })
      const detach = runtime.attach()
      runtime.dispatch({ type: "say", said: { how: "said-first" } })
      await vi.advanceTimersByTimeAsync(0)
      if (stopped) runtime.dispatch({ type: "done" })
      detach()
      await vi.advanceTimersByTimeAsync(200)
      expect(told).toEqual(["take:game-week"])
      runtime.attach()()
      expect(runtime.getSnapshot().notice).toBe("")
      stop()
      vi.restoreAllMocks()
    }
  )

  it("leaves a bite the store refused to the store, and says so", async () => {
    vi.useFakeTimers()
    const runtime = createGameWeek(ports(memoryStore(true)))
    const detach = runtime.attach()
    runtime.dispatch({ type: "say", said: { how: "said-first" } })
    await vi.advanceTimersByTimeAsync(0)
    runtime.dispatch({ type: "done" })
    await vi.advanceTimersByTimeAsync(0)
    expect(runtime.getSnapshot().keeping).toMatchObject([
      { id: "bite-1", held: true },
    ])
    expect(runtime.getSnapshot().undo).toEqual({ id: "bite-1", until: null })
    expect(runtime.getSnapshot().notice).toBe(NOTICES.notKept)
    detach()
  })

  it("VC6: a bite the store refuses once the page is left is told, as still tried", async () => {
    vi.useFakeTimers()
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    const told: Array<string> = []
    const stop = onNotKept((thing) => told.push(thing))
    const runtime = createGameWeek(ports(memoryStore(true)))
    const detach = runtime.attach()
    runtime.dispatch({ type: "say", said: { how: "said-first" } })
    await vi.advanceTimersByTimeAsync(1_000)
    detach()
    await vi.advanceTimersByTimeAsync(200)
    expect(runtime.getSnapshot().keeping).toMatchObject([{ held: true }])
    expect(told).toEqual(["gameBite"])
    // Neither that again, nor that it was kept.
    runtime.attach()()
    expect(runtime.getSnapshot().notice).toBe("")
    stop()
    vi.restoreAllMocks()
  })

  it("still says, on return, that a bite was too short, though the one before it is refused meanwhile", async () => {
    vi.useFakeTimers()
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    let refuse: (why: Error) => void = () => undefined
    const mic = simulatedMicrophone({
      now: () => T0,
      fallback: { ...SPEAKING, durationMs: 100 },
    })
    mic.script({ ...SPEAKING, durationMs: 3_000 })
    const runtime = createGameWeek({
      ...ports({
        ...memoryStore(),
        keep: () =>
          new Promise((_, reject) => {
            refuse = reject
          }),
      }),
      startRecording: mic.startRecording,
    })
    const detach = runtime.attach()
    const say = (): void =>
      runtime.dispatch({ type: "say", said: { how: "said-first" } })
    say()
    await vi.advanceTimersByTimeAsync(3_000)
    runtime.dispatch({ type: "done" })
    await vi.advanceTimersByTimeAsync(200)
    runtime.dispatch({ type: "answer", said: null })
    say()
    await vi.advanceTimersByTimeAsync(0)
    detach()
    await vi.advanceTimersByTimeAsync(200)
    expect(runtime.getSnapshot().notice).toBe(NOTICES.tooShort)
    refuse(new Error("full"))
    await vi.advanceTimersByTimeAsync(0)
    expect(runtime.getSnapshot().keeping).toMatchObject([{ held: true }])
    expect(runtime.getSnapshot().notice).toBe(NOTICES.tooShort)
    vi.restoreAllMocks()
  })

  it("says a bite the store could only save on the phone is saved there", async () => {
    vi.useFakeTimers()
    const store = memoryStore(true)
    store.saves = true
    const runtime = createGameWeek(ports(store))
    const detach = runtime.attach()
    runtime.dispatch({ type: "say", said: { how: "said-first" } })
    await vi.advanceTimersByTimeAsync(0)
    runtime.dispatch({ type: "done" })
    await vi.advanceTimersByTimeAsync(0)
    expect(runtime.getSnapshot().keeping).toMatchObject([
      { id: "bite-1", held: true },
    ])
    expect(runtime.getSnapshot().notice).toBe(NOTICES.savedNotKept)
    detach()
  })

  it("offers Undo on a bite the store holds, and hears when a later try keeps it", async () => {
    vi.useFakeTimers()
    const store = memoryStore(true)
    const runtime = createGameWeek(ports(store))
    const detach = runtime.attach()
    runtime.dispatch({
      type: "say",
      said: { how: "offered", scenario: "in.sack", context: "Pressure" },
    })
    await vi.advanceTimersByTimeAsync(0)
    runtime.dispatch({ type: "done" })
    await vi.advanceTimersByTimeAsync(0)
    expect(runtime.getSnapshot().undo?.id).toBe("bite-1")
    expect(runtime.getSnapshot().notice).toBe(NOTICES.notKept)

    store.retry()
    expect(runtime.getSnapshot().keeping).toEqual([])
    expect(runtime.getSnapshot().notice).toBe(NOTICES.keptNow)
    // Still inside the hold: Undo throws the now-kept bite away.
    runtime.dispatch({ type: "undo" })
    await vi.advanceTimersByTimeAsync(0)
    expect(store.kept.size).toBe(0)
    detach()
  })

  it("says why an Undo didn't throw the bite away: too late, or the phone wouldn't", async () => {
    vi.useFakeTimers()
    for (const [undoAs, notice] of [
      ["on-its-way", NOTICES.tooLateToUndo],
      ["refused", NOTICES.notUndone],
    ] as const) {
      const store = memoryStore()
      store.undoAs = undoAs
      const runtime = createGameWeek(ports(store))
      const detach = runtime.attach()
      runtime.dispatch({ type: "say", said: { how: "said-first" } })
      await vi.advanceTimersByTimeAsync(0)
      runtime.dispatch({ type: "done" })
      await vi.advanceTimersByTimeAsync(0)
      runtime.dispatch({ type: "undo" })
      await vi.advanceTimersByTimeAsync(0)
      expect(runtime.getSnapshot().notice, undoAs).toBe(notice)
      detach()
    }
  })

  it("Undo throws away a bite the store still holds", async () => {
    vi.useFakeTimers()
    const store = memoryStore(true)
    const runtime = createGameWeek(ports(store))
    const detach = runtime.attach()
    runtime.dispatch({
      type: "say",
      said: { how: "offered", scenario: "in.sack", context: "Pressure" },
    })
    await vi.advanceTimersByTimeAsync(0)
    runtime.dispatch({ type: "done" })
    await vi.advanceTimersByTimeAsync(0)
    runtime.dispatch({ type: "undo" })
    await vi.advanceTimersByTimeAsync(0)
    expect(store.held.size).toBe(0)
    expect(runtime.getSnapshot().keeping).toEqual([])
    expect(runtime.getSnapshot().notice).toBe(NOTICES.thrownAway)
    detach()
  })

  it("closes a question past its bite's hold when the page comes back", async () => {
    vi.useFakeTimers()
    const page: Page = { now: T0, show: () => undefined }
    const runtime = createGameWeek(ports(memoryStore(), 0.5, page))
    const detach = runtime.attach()
    runtime.dispatch({ type: "say", said: { how: "said-first" } })
    await vi.advanceTimersByTimeAsync(0)
    runtime.dispatch({ type: "done" })
    await vi.advanceTimersByTimeAsync(0)
    expect(runtime.getSnapshot().activity.kind).toBe("asking")
    page.now += ASK_HOLD_MS
    page.show()
    expect(runtime.getSnapshot().activity.kind).toBe("idle")
    expect(runtime.getSnapshot().undo).toBeNull()
    expect(runtime.getSnapshot().notice).toBe(NOTICES.askClosed)
    detach()
  })

  it("says so when an answer arrives after its bite went on its way", async () => {
    vi.useFakeTimers()
    const store = memoryStore()
    const runtime = createGameWeek(ports(store))
    const detach = runtime.attach()
    runtime.dispatch({ type: "say", said: { how: "said-first" } })
    await vi.advanceTimersByTimeAsync(0)
    runtime.dispatch({ type: "done" })
    await vi.advanceTimersByTimeAsync(0)
    store.amendAs = "on-its-way"
    runtime.dispatch({
      type: "answer",
      said: { how: "offered", scenario: "in.sack", context: "Pressure" },
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(runtime.getSnapshot().notice).toBe(NOTICES.tooLateToNote)
    detach()
  })
})

describe("storedPrefs", () => {
  it("reads back what it saved, and starts in Standard", () => {
    const map = new Map<string, string>()
    const storage = {
      getItem: (key: string): string | null => map.get(key) ?? null,
      setItem: (key: string, value: string): void => void map.set(key, value),
      removeItem: (key: string): void => void map.delete(key),
    }
    const prefs = storedPrefs(storage)
    expect(prefs.read()).toEqual(INITIAL_PREFS)
    prefs.save({ mode: "full", gameId: "1", notWatching: ["2"] })
    expect(storedPrefs(storage).read()).toEqual({
      mode: "full",
      gameId: "1",
      notWatching: ["2"],
    })
    expect(parsePrefs('{"mode":"loud"}')).toBeNull()
  })
})
