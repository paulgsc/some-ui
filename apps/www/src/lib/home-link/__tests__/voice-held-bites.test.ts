/**
 * @vitest-environment jsdom
 *
 * GWB30 (#4250): a game bite the phone had no room to keep goes home while
 * the app is open, through the voice lane's own run, over the real bites'
 * store and the real voice record, on a phone whose audio store, whose
 * storage, or both refuse every write.
 */
import { Blob as NodeBlob } from "node:buffer"
import type { HomeCall } from "@some-ui/core-utils"
import type { KeptBite } from "@some-ui/game-week"
import type { MemoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import type { TakeShelf } from "@some-ui/voice-capture"
import { ShelfFullError } from "@some-ui/voice-capture"
import { memoryShelf } from "@some-ui/voice-capture/testing"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { fakeClock } from "@/test-support/fake-clock"
import type { GameBites } from "@/lib/game-bites/runtime"
import { createGameBites, RETRY_MS } from "@/lib/game-bites/runtime"
import { deletedHere, noteDeleted } from "@/lib/home-link/deleted-here"
import { gameKept, gameOutbox, voiceLane } from "@/lib/home-link/voice"
import { copyRunning } from "@/lib/home-link/voice-copy"
import { letGoDeleted } from "@/lib/home-link/voice-let-go"
import { sendVoice } from "@/lib/home-link/voice-run"
import { watchVoiceNotes } from "@/lib/home-link/voice-watch"
import type { Encoded } from "@/lib/voice-home/home"
import type { VoiceHome } from "@/lib/voice-home/runtime"
import { createVoiceHome } from "@/lib/voice-home/runtime"

// jsdom's Blob has no text(), which a device's has.
vi.stubGlobal("Blob", NodeBlob)

const T0 = Date.UTC(2026, 11, 23, 17)
const HOLD_MS = 5_000

const app = vi.hoisted(
  (): {
    bites: GameBites | null
    home: VoiceHome | null
    pairing: string
    /** Who listens to the link, to hear the pairing move. */
    readonly heard: Set<() => void>
  } => ({
    bites: null,
    home: null,
    pairing: "pairing-1",
    heard: new Set(),
  })
)
vi.mock("@/lib/game-bites", () => ({
  phoneGameBites: (): GameBites | null => app.bites,
}))
vi.mock("@/lib/voice-home", () => ({
  phoneVoiceHome: (): VoiceHome | null => app.home,
}))
vi.mock("@/lib/home-link", async (actual) => ({
  ...(await actual<object>()),
  homeLink: (): unknown => ({
    subscribe: (listener: () => void): (() => void) => {
      app.heard.add(listener)
      return (): void => {
        app.heard.delete(listener)
      }
    },
    getSnapshot: () => ({ link: { kind: "paired" } }),
  }),
  pairing: (): unknown => ({ kind: "paired", id: app.pairing }),
}))
vi.mock("@some-ui/topik", () => ({}))
vi.mock("@some-ui/intent-kit", async (actual) => ({
  ...(await actual<object>()),
  reportFailure: vi.fn(),
}))

const FULL = {
  audio: { audio: true, storage: false },
  storage: { audio: false, storage: true },
  both: { audio: true, storage: true },
} as const

/** The device: what it keeps outlives a page, and either store can be full. */
type Device = {
  storage: MemoryStorage
  bites: Map<string, Blob>
  /** What sits beside each on the bites' shelf (KS1). */
  beside: Map<string, object>
  copies: Map<string, Blob>
  full: { audio: boolean; storage: boolean }
}

const shelfOver = (
  device: Device,
  audio: Map<string, Blob>,
  entries = new Map<string, object>()
): TakeShelf => {
  const shelf = memoryShelf({ audio, entries })
  return {
    ...shelf,
    put: (...put): Promise<void> =>
      device.full.audio
        ? Promise.reject(new ShelfFullError())
        : shelf.put(...put),
  }
}

type Page = {
  store: GameBites
  clock: ReturnType<typeof fakeClock>
  say: (id: string) => Promise<unknown>
  run: (home?: HomeCall) => Promise<unknown>
}

function open(device: Device, clock = fakeClock(T0)): Page {
  const storage = {
    getItem: (key: string): string | null => device.storage.getItem(key),
    setItem: (key: string, value: string): void => {
      if (device.full.storage)
        throw new DOMException("full", "QuotaExceededError")
      device.storage.setItem(key, value)
    },
    removeItem: (key: string): void => {
      device.storage.removeItem(key)
    },
  }
  const store = createGameBites({
    storage,
    shelf: shelfOver(device, device.bites, device.beside),
    now: clock.now,
    after: clock.after,
    onVisibility: () => (): void => undefined,
  })
  app.bites = store
  app.home = createVoiceHome({
    storage,
    shelf: shelfOver(device, device.copies),
    encode: async (blob): Promise<Encoded> => ({
      base64: await blob.text(),
      sha256: await blob.text(),
    }),
    now: clock.now,
  })
  return {
    store,
    clock,
    say: (id): Promise<unknown> => {
      const bite: KeptBite = {
        id,
        gameId: "401772981",
        at: new Date(T0).toISOString(),
        contentType: "audio/webm",
        durationMs: 4_000,
        fields: { how: "said-first", strip: "", watching: "1" },
        holdUntil: clock.now() + HOLD_MS,
      }
      // Refused by both stores, the keep throws: the screen says so.
      return store.keep(bite, new Blob([`audio of ${id}`])).catch(() => null)
    },
    run: (home = answering) => sendVoice(home, { pairing: app.pairing }),
  }
}

/** What home holds: each note's audio by its id. */
const onHome = new Map<string, string>()
const answering: HomeCall = (_method, path, body) => {
  const id = decodeURIComponent(path.split("/")[2]?.split("?")[0] ?? "")
  const audio = typeof body === "object" ? body.base64 : ""
  onHome.set(id, audio)
  return Promise.resolve({
    status: 200,
    body: JSON.stringify({ note: { id, sha256: audio } }),
  })
}
const away: HomeCall = () => Promise.reject(new Error("offline"))
/** Lets what the store queued run. */
const settle = async (): Promise<void> => {
  for (let tick = 0; tick < 50; tick++) await Promise.resolve()
}

const device = (full: Device["full"]): Device => ({
  storage: memoryStorage(),
  bites: new Map(),
  beside: new Map(),
  copies: new Map(),
  full: { ...full },
})

beforeEach(() => {
  onHome.clear()
  localStorage.clear()
  app.pairing = "pairing-1"
})

describe.each(["audio", "storage", "both"] as const)(
  "GWB30: a bite said on a phone whose %s is full",
  (which) => {
    it("goes home at the lane's next run, and leaves only once home has it", async () => {
      const page = open(device(FULL[which]))
      await page.say("b1")
      page.clock.pass(HOLD_MS)
      await settle()
      await page.run(away).catch(() => undefined)
      expect(onHome.size).toBe(0)
      expect(page.store.unkept() + page.store.parked()).toBe(1)

      await page.run()
      expect(onHome.get("b1")).toBe("audio of b1")
      const stop = watchVoiceNotes()
      await settle()
      stop()
      expect([page.store.unkept(), page.store.parked()]).toEqual([0, 0])
      expect(page.store.ready()).toEqual([])
      expect(page.store.places()).toMatchObject([{ kind: "home-holds" }])
    })

    it("isn't sent while its Undo is open, and never once undone", async () => {
      const page = open(device(FULL[which]))
      await page.say("b1")
      await page.say("b2")
      await page.run()
      expect(onHome.size).toBe(0)
      expect(await page.store.undo("b2")).toBe("undone")
      page.clock.pass(HOLD_MS)
      await page.run()
      expect([...onHome.keys()]).toEqual(["b1"])
    })

    it("can't be undone once its Undo closed, whatever the clock does after", async () => {
      const page = open(device(FULL[which]))
      await page.say("b1")
      page.clock.pass(HOLD_MS)
      page.clock.pass(-2 * HOLD_MS)
      expect(await page.store.undo("b1")).toBe("on-its-way")
      await page.run()
      expect([...onHome.keys()]).toEqual(["b1"])
    })

    it("is kept, and sent once, when room comes before home does", async () => {
      const phone = device(FULL[which])
      const page = open(phone)
      await page.say("b1")
      page.clock.pass(HOLD_MS)
      await page.run(away).catch(() => undefined)
      phone.full = { audio: false, storage: false }
      page.clock.pass(RETRY_MS)
      await settle()
      expect(page.store.isKept("b1")).toBe(true)
      let sent = 0
      const counting: HomeCall = (...call) => {
        sent += 1
        return answering(...call)
      }
      await page.run(counting)
      await page.run(counting)
      expect(sent).toBe(1)
      expect(onHome.get("b1")).toBe("audio of b1")
    })
  }
)

it("GWB30: one saved on the shelf goes home after a relaunch, and leaves once storage notes that home has it", async () => {
  const phone = device(FULL.storage)
  await open(phone).say("b1")
  expect([...phone.beside.keys()]).toEqual(["b1"])
  const page = open(phone, fakeClock(T0 + HOLD_MS))
  await settle()
  await page.run()
  expect(onHome.get("b1")).toBe("audio of b1")
  const stop = watchVoiceNotes()
  await settle()
  // Storage won't note that home has it: nothing leaves the shelf yet.
  expect(phone.bites.size).toBe(1)
  phone.full.storage = false
  await page.store.letGo(new Set(["b1"]))
  stop()
  expect(phone.bites.size).toBe(0)
  await settle()
  const again = open(phone, fakeClock(T0 + 2 * HOLD_MS))
  await settle()
  expect(again.store.places()).toMatchObject([{ kind: "home-holds" }])
  expect(again.store.ready()).toEqual([])
})

it("tells the game's rows whether the sound of a bite home holds is still here, not its stamp (#4348)", async () => {
  const phone = device({ audio: false, storage: false })
  const page = open(phone)
  await page.say("b1")
  expect(gameKept.getSnapshot()("b1").here).toBe(true)
  page.clock.pass(HOLD_MS)
  await page.run()
  const leaves = phone.bites.delete.bind(phone.bites)
  phone.bites.delete = (): never => {
    throw new Error("blocked")
  }
  let told = 0
  const stop = gameKept.subscribe(() => {
    told += 1
  })
  expect(await page.store.letGo(new Set(["b1"]))).toBe(false)
  const kept = gameKept.getSnapshot()
  expect(kept("b1")).toMatchObject({ kept: { place: "home" }, here: true })
  expect(gameKept.getSnapshot()).toBe(kept)
  phone.bites.delete = leaves
  told = 0
  expect(await page.store.letGo(new Set(["b1"]))).toBe(true)
  expect(told).toBeGreaterThan(0)
  expect(gameKept.getSnapshot()("b1").here).toBe(false)
  stop()
  // Not known until a new page load has read its shelf.
  open(phone, fakeClock(T0 + 2 * HOLD_MS))
  expect(gameKept.getSnapshot()("b1").here).toBeNull()
  await settle()
  expect(gameKept.getSnapshot()("b1").here).toBe(false)
})

it("a bite home refused, tried again, goes at the next launch, though its first pass comes before the bites are read", async () => {
  const phone = device({ audio: false, storage: false })
  const page = open(phone)
  await page.say("b1")
  page.clock.pass(HOLD_MS)
  await settle()
  await page.run(() =>
    Promise.resolve({ status: 422, body: JSON.stringify({ error: "fields" }) })
  )
  app.home?.retry("b1")
  const next = open(phone, fakeClock(T0 + 60_000))
  const stop = watchVoiceNotes()
  await settle()
  await copyRunning()
  stop()
  await next.run()
  expect([...onHome.keys()]).toEqual(["b1"])
})

it("GWB30: closing its Undo is enough: the lane is told there is something to send", async () => {
  const page = open(device(FULL.both))
  const stop = watchVoiceNotes()
  await page.say("b1")
  await settle()
  expect(voiceLane.revision()).toBe(0)
  expect(voiceLane.urgency()).toBe("awaited")
  page.clock.pass(HOLD_MS)
  await settle()
  await copyRunning()
  expect(voiceLane.revision()).toBe(1)
  expect(voiceLane.urgency()).toBe("losable")
  stop()
})

it.each([false, true])(
  "DHG1: a bite deleted for good whose audio wouldn't leave is never sent to another home, and goes once it can (app started again: %s)",
  async (restarted) => {
    const phone = device({ audio: false, storage: false })
    let page = open(phone)
    await page.say("b1")
    page.clock.pass(HOLD_MS)
    await settle()
    await page.run()
    expect(onHome.has("b1")).toBe(true)
    // Home A deletes it, and this phone can't remove its audio.
    const removing = vi.spyOn(phone.bites, "delete").mockImplementation(() => {
      throw new Error("idb")
    })
    expect(await letGoDeleted("game", ["b1"])).toBe(false)
    onHome.clear()
    app.pairing = "pairing-2"
    for (const listener of [...app.heard]) listener()
    if (restarted) page = open(phone, fakeClock(T0 + 2 * HOLD_MS))
    await settle()
    // Its audio is still here, and home B, which never had it, isn't sent it.
    expect(phone.bites.has("b1")).toBe(true)
    await page.run()
    expect(onHome.size).toBe(0)

    // As the app starts, it tries again by itself.
    removing.mockRestore()
    const stop = watchVoiceNotes()
    await vi.waitFor(() => {
      expect(phone.bites.has("b1")).toBe(false)
      expect(deletedHere()).toEqual([])
    })

    // And so it does once paired anew.
    noteDeleted("game", ["b2"], "pairing-1")
    app.pairing = "pairing-3"
    for (const listener of [...app.heard]) listener()
    await vi.waitFor(() => {
      expect(deletedHere()).toEqual([])
    })
    stop()
  }
)

it("AUL1: a bite deleted for good whose Undo is still open here isn't called gone until its sound is (#4422)", async () => {
  const phone = device({ audio: false, storage: false })
  const page = open(phone)
  await page.say("b1")
  expect(await letGoDeleted("game", ["b1"])).toBe(false)
  expect(phone.bites.has("b1")).toBe(true)
  expect(deletedHere().map(({ id }) => id)).toEqual(["b1"])
  page.clock.pass(HOLD_MS)
  await settle()
  expect(await letGoDeleted("game", ["b1"])).toBe(true)
  expect(phone.bites.has("b1")).toBe(false)
  expect(deletedHere()).toEqual([])
})

it.each(["goes", "goes only at a later try"])(
  "DHG1: a bite home deleted whose row an older build can't read %s, and a newer build never offers it to another home (#4422)",
  async (how) => {
    const phone = device({ audio: false, storage: false })
    const page = open(phone)
    await page.say("b1")
    page.clock.pass(HOLD_MS)
    await settle()
    await page.run()
    expect(onHome.has("b1")).toBe(true)
    // An older build, which can't read how the newer one wrote b1.
    const [key, newer] = [...phone.storage.map].find(
      ([, value]) => value.includes('"gameId"') && value.includes("b1")
    ) ?? ["", ""]
    const older = newer.replace('"gameId":"401772981"', '"gameId":401772981')
    expect(older).not.toBe(newer)
    phone.storage.setItem(key, older)
    phone.beside.clear()
    const old = open(phone, fakeClock(T0 + 2 * HOLD_MS))
    await settle()
    expect(old.store.getSnapshot()).toEqual([])
    expect(phone.bites.has("b1")).toBe(true)

    if (how !== "goes") {
      const removing = vi
        .spyOn(phone.bites, "delete")
        .mockImplementation(() => {
          throw new Error("idb")
        })
      expect(await letGoDeleted("game", ["b1"])).toBe(false)
      expect(deletedHere().map(({ id }) => id)).toEqual(["b1"])
      removing.mockRestore()
    }
    expect(await letGoDeleted("game", ["b1"])).toBe(true)
    expect(phone.bites.has("b1")).toBe(false)
    expect(deletedHere()).toEqual([])

    // The newer build again, reading the row moved aside, and another home.
    for (const [at, value] of phone.storage.map)
      if (value === older) phone.storage.setItem(at, newer)
    onHome.clear()
    app.pairing = "pairing-2"
    for (const listener of [...app.heard]) listener()
    const again = open(phone, fakeClock(T0 + 3 * HOLD_MS))
    await settle()
    expect(again.store.getSnapshot().map(({ id }) => id)).toEqual(["b1"])
    const heard: Array<string> = []
    await again.run((method, path, body) => {
      heard.push(method)
      return answering(method, path, body)
    })
    // Asked for by id at most, never sent.
    expect(heard).not.toContain("PUT")
  }
)

it("DHG1: home A's word that one was deleted, heard once the phone is paired with home B, is A's: B isn't sent it", async () => {
  const phone = device({ audio: false, storage: false })
  const page = open(phone)
  await page.say("b1")
  page.clock.pass(HOLD_MS)
  await settle()
  vi.spyOn(phone.bites, "delete").mockImplementation(() => {
    throw new Error("idb")
  })
  const deletedAtA: HomeCall = () => {
    app.pairing = "pairing-2"
    for (const listener of [...app.heard]) listener()
    return Promise.resolve({
      status: 409,
      body: JSON.stringify({ error: { code: "deleted_for_good" } }),
    })
  }
  await page.run(deletedAtA)
  expect(deletedHere()).toEqual([
    { id: "b1", of: "game", pairing: "pairing-1" },
  ])
  await page.run()
  expect(phone.bites.has("b1")).toBe(true)
  expect(onHome.size).toBe(0)
})

describe("HP1: a phone paired with another home (#2955)", () => {
  const pairAnew = async (): Promise<void> => {
    app.pairing = "pairing-2"
    for (const listener of [...app.heard]) listener()
    await settle()
  }

  it("no longer says a bite the first home holds is on home, its sound here or gone, until this one takes it", async () => {
    const phone = device({ audio: false, storage: false })
    const page = open(phone)
    const stop = watchVoiceNotes()
    await page.say("left")
    await page.say("here")
    page.clock.pass(HOLD_MS)
    await settle()
    await page.run()
    await page.store.letGo(new Set(["left"]))
    expect(gameOutbox.getSnapshot()).toMatchObject({
      waiting: 0,
      onHome: { count: 2 },
    })
    // The second's sound is still here as the phone is paired anew.
    phone.bites.set("here", new Blob(["audio of here"]))
    phone.bites.delete("left")
    await pairAnew()
    open(phone, page.clock)
    await settle()
    app.home?.follow({
      current: () => ({ kind: "paired", id: app.pairing }),
      subscribe: () => (): void => undefined,
    })
    expect(gameOutbox.getSnapshot()).toMatchObject({
      waiting: 1,
      onHome: null,
    })
    expect(gameKept.getSnapshot()("left").kept.place).not.toBe("home")
    onHome.clear()
    page.clock.pass(60_000)
    await copyRunning()
    await sendVoice(answering, { pairing: app.pairing })
    expect([...onHome.keys()]).toEqual(["here"])
    expect(gameOutbox.getSnapshot()).toMatchObject({
      waiting: 0,
      onHome: { count: 1, since: page.clock.now() },
    })
    stop()
  })

  it.each([409, 422])(
    "offers a bite the first home refused (%s) to this one, once",
    async (status) => {
      const phone = device({ audio: false, storage: false })
      const page = open(phone)
      const stop = watchVoiceNotes()
      await page.say("b1")
      page.clock.pass(HOLD_MS)
      await settle()
      let asked = 0
      const refusing: HomeCall = (): ReturnType<HomeCall> => {
        asked += 1
        return Promise.resolve({ status, body: JSON.stringify({ error: "x" }) })
      }
      await page.run(refusing)
      await page.run(refusing)
      expect(asked).toBe(1)
      expect(gameOutbox.getSnapshot()).toMatchObject({ refused: 1, waiting: 0 })
      await pairAnew()
      await copyRunning()
      expect(gameOutbox.getSnapshot()).toMatchObject({ refused: 0, waiting: 1 })
      // This one won't take it either: asked once, and no more.
      await page.run(refusing)
      await page.run(refusing)
      expect(asked).toBe(2)
      app.pairing = "pairing-3"
      for (const listener of [...app.heard]) listener()
      await settle()
      await copyRunning()
      await page.run()
      expect([...onHome.keys()]).toEqual(["b1"])
      stop()
    }
  )
})
