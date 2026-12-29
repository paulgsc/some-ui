/**
 * HOME-STATE HS3 (#4050), Korean's shelf: two phones, each with its own
 * database and storage, against one home (a third device backend, which
 * answers `/shelf` as `file_host` does). What one phone keeps shows and plays
 * on the other; what the owner removes by hand on one goes from home and the
 * other, now or once home is reached, and nothing else ever does (C2842,
 * C2843).
 */
import { openNodeSqlite } from "@/test-support/node-sqlite-driver"
import type { HomeCall } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import type { ShelfPort } from "@some-ui/shared"
import { beforeEach, describe, expect, it } from "vitest"

import { orderings } from "@/lib/clock/__tests__/world"
import { openDeviceBackend } from "@/lib/device-backend/backend"
import { everyKept } from "@/lib/device-backend/handlers/shelf"
import type { DeviceBackend } from "@/lib/device-backend/interceptor"
import { createDeviceFetch } from "@/lib/device-backend/interceptor"
import { everyCached, shelfCache } from "@/lib/device-backend/shelf-cache"
import { itemsRemoved } from "@/lib/device-backend/shelf-removed"
import { databaseBytes } from "@/lib/device-backend/storage"
import { drainHome } from "@/lib/home-link/drain"
import { readSent, rememberSent, SENT_KEY } from "@/lib/home-link/sent"
import {
  noteRemoved,
  onShelfRemoval,
  PAIRINGS_KEPT,
  removalNotes,
  removalsUnder,
  removalsWaiting,
  sendRemovals,
} from "@/lib/home-link/shelf-removals"
import { NO_STUDIO } from "@/lib/home-link/studio-log"
import { createShelfClient } from "@/lib/shelf-client"
import {
  removeEverywhere,
  shelfCopy,
  shelfHeldAsIs,
  shelfWithHome,
} from "@/lib/shelf-home"
import { createSettler } from "@/lib/shelf-home/settle"

const BASE = "https://home.example/api/v1"
let clock = Date.parse("2026-12-23T18:00:00Z")
const open = (): Promise<DeviceBackend> =>
  openDeviceBackend(openNodeSqlite(), () => (clock += 1_000))

const fetchOf = (backend: DeviceBackend): typeof fetch =>
  createDeviceFetch(
    new URL(BASE),
    () => Promise.resolve(backend),
    () => Promise.reject(new TypeError("Failed to fetch"))
  )

let home: DeviceBackend
let asked: Array<string>
/** Runs once, as home's next answer to a DELETE is on its way back. */
let deleting: (() => Promise<void>) | null = null
const send: HomeCall = async (method, path, given) => {
  asked.push(`${method} ${path}`)
  const response = await fetchOf(home)(`${BASE}${path}`, {
    method,
    ...(typeof given === "string"
      ? { body: given, headers: { "content-type": "application/json" } }
      : {}),
  })
  if (method === "DELETE") {
    const run = deleting
    deleting = null
    await run?.()
  }
  return {
    status: response.status,
    body: response.status === 204 ? "" : await response.text(),
  }
}
const onHome = async (): Promise<ReadonlyArray<string>> =>
  (await everyKept(home.context.db)).map((k) => `${k.key} ${k.body}`)

beforeEach(async () => {
  asked = []
  home = await open()
})

type Phone = {
  shelf: ShelfPort
  /** Remove on the row its list shows for `key`, as the screen hands it on. */
  removes: (key: string) => Promise<void>
  /** The practice lane's shelf part (`home-link/drain`). */
  drain: () => ReturnType<typeof drainHome>
  read: () => Promise<void>
  /** Hears home's list alone, its bodies still to come (`bodies`). */
  hears: () => Promise<void>
  bodies: () => Promise<void>
  sees: () => Promise<ReadonlyArray<string>>
  /** What it caches of home's, bodies included. */
  cached: () => Promise<ReadonlyArray<string>>
  /** What it keeps that home doesn't hold: its own rows. */
  rows: () => Promise<ReadonlyArray<string>>
  waiting: () => number
  storage: ReturnType<typeof inMemoryStorage>
  backend: DeviceBackend
  link: {
    isAway: boolean
    /** Runs once, as home's next kept body is on its way back. */
    meanwhile: (() => Promise<void>) | null
    /** Runs once, as the next body read is about to be cached. */
    caching: (() => Promise<void>) | null
    /** Runs once, as home's next list is on its way back. */
    listing: (() => Promise<void>) | null
  }
}

/** A phone paired as `pairing`; `was`, the same phone before, its app started again or paired anew. */
async function phone(pairing: string | null, was?: Phone): Promise<Phone> {
  const backend = was?.backend ?? (await open())
  const storage = was?.storage ?? inMemoryStorage()
  const link: Phone["link"] = {
    isAway: false,
    meanwhile: null,
    listing: null,
    caching: null,
  }
  const transport = fetchOf(backend)
  const own = createShelfClient("topik", (route, init) =>
    transport(`${BASE}${route}`, init)
  )
  if (own === undefined) throw new Error("no shelf")
  const id = pairing ?? "none"
  const kept = shelfCache(() => Promise.resolve(backend.context))
  const cache: typeof kept = {
    ...kept,
    keep: async (...item) => {
      const run = link.caching
      link.caching = null
      await run?.()
      return await kept.keep(...item)
    },
  }
  const bodyAtHome = async (key: string): Promise<string | null> => {
    if (link.isAway) return null
    const answer = await send("GET", `/shelf/topik/${key}`)
    const run = link.meanwhile
    link.meanwhile = null
    await run?.()
    return answer.status === 200 ? answer.body : null
  }
  const notes = removalNotes(
    () => storage,
    () => Promise.resolve(backend.context.db)
  )
  const settler = createSettler({
    cache,
    own: async () => (await own.list()).items,
    removals: (under) => removalsUnder(storage, under),
    recalled: notes.recall,
    bodyAtHome,
  })
  const copy = shelfCopy({
    key: "copy",
    storage: () => storage,
    ask: async () => {
      if (link.isAway) return { kind: "unreachable" }
      const answer = await send("GET", "/shelf/topik")
      const run = link.listing
      link.listing = null
      await run?.()
      return { kind: "answered", answer }
    },
    heard: settler.heard,
    heldAsIs: async () =>
      shelfHeldAsIs(
        (await own.list()).items,
        readSent(storage, id),
        pairing === null ? [] : await cache.items(id),
        pairing === null ? [] : await cache.waiting(id)
      ),
    inFront: () => true,
    pairing: () =>
      pairing === null ? { kind: "unpaired" } : { kind: "paired", id },
    watchPairing: () => (): void => undefined,
  })
  const shelf = shelfWithHome({
    own,
    storage: () => storage,
    notes,
    pairing: () => Promise.resolve(pairing),
    copy,
    cache,
    settler,
    body: bodyAtHome,
    removal: (key) => (pairing === null ? null : removeEverywhere(key)),
  })
  return {
    shelf,
    backend,
    link,
    removes: async (key): Promise<void> => {
      const row = (await shelf.list()).items.find((item) => item.key === key)
      await shelf.remove(key, row?.contentHash ?? "")
    },
    read: async (): Promise<void> => {
      await copy.refresh()
      await settler.read()
    },
    hears: copy.refresh,
    bodies: settler.read,
    cached: async () => (await cache.items(id)).map((item) => item.key),
    sees: async () => (await shelf.list()).items.map((item) => item.key).sort(),
    rows: async () => (await everyKept(backend.context.db)).map((k) => k.key),
    waiting: () => removalsWaiting(storage, id),
    storage,
    drain: (): ReturnType<typeof drainHome> => {
      const nothing = (): Promise<{ going: []; onPhone: () => boolean }> =>
        Promise.resolve({ going: [], onPhone: () => true })
      return drainHome(send, {
        sendRemovals: (call, report) =>
          sendRemovals(call, report, storage, notes, id),
        read: async () => ({
          local: [],
          kept: await everyKept(backend.context.db),
          cached: await everyCached(backend.context.db),
        }),
        logGoing: () => Promise.resolve([]),
        studioGoing: () => Promise.resolve(NO_STUDIO),
        reflectionsGoing: () => [],
        stands: () => true,
        letGoHeld: () => undefined,
        promptsGoing: () => [],
        letGoHeldPrompts: () => undefined,
        sessionNotesGoing: () => ({ going: [], onPhone: () => true }),
        letGoHeldSessionNotes: () => undefined,
        hunchesGoing: () => [],
        hunchesAnswered: () => undefined,
        notesGoing: nothing,
        holdNotes: () => undefined,
        lensGoing: nothing,
        koreanGoing: nothing,
        pairing: id,
        storage,
      })
    },
  }
}

const settle = async (...phones: ReadonlyArray<Phone>): Promise<void> => {
  for (const p of phones) await p.drain()
  for (const p of phones) await p.read()
}

it("keeps a removal made under the next pairing, whatever one from before it was still waiting on (#4399)", async () => {
  const p = await phone("a")
  await p.shelf.keep("cafe", '{"v":1}')
  await p.shelf.keep("park", '{"v":2}')
  await p.drain()
  await p.removes("cafe")
  const park = (await p.shelf.list()).items.find(({ key }) => key === "park")
  if (park === undefined) throw new Error("not kept")
  // Paired anew, and another item removed, as home answers the first.
  deleting = (): Promise<void> => {
    noteRemoved(p.storage, "b", park, true)
    return Promise.resolve()
  }
  await p.drain()
  expect(deleting).toBeNull()
  expect(removalsWaiting(p.storage, "a")).toBe(0)
  expect(removalsWaiting(p.storage, "b")).toBe(1)
  // A tap from before, noted only now.
  noteRemoved(p.storage, "a", park, true)
  expect(removalsWaiting(p.storage, "b")).toBe(1)
})

it("keeps the removals of the last few pairings alone, however often the phone pairs anew", async () => {
  const p = await phone("a")
  await p.shelf.keep("cafe", '{"v":1}')
  const [cafe] = (await p.shelf.list()).items
  const pairings = Array.from({ length: 8 }, (_, n) => `p${String(n)}`)
  for (const pairing of pairings) noteRemoved(p.storage, pairing, cafe, true)
  const waiting = pairings.filter((id) => removalsWaiting(p.storage, id) > 0)
  expect(waiting).toEqual(pairings.slice(-PAIRINGS_KEPT))
  // Two late ones from before never take this pairing's.
  noteRemoved(p.storage, "p5", cafe, true)
  noteRemoved(p.storage, "p6", cafe, true)
  expect(removalsWaiting(p.storage, "p7")).toBe(1)
})

describe("HS8: the phone keeps what home doesn't hold, and a cache of what it does", () => {
  it("never lets a kept item go before home has answered that it holds it, whatever comes first", async () => {
    const steps = ["reads", "sends", "other reads", "other sends"] as const
    for (const order of orderings<(typeof steps)[number]>(steps)) {
      const said = order.join(", ")
      home = await open()
      const [a, b] = [await phone("a"), await phone("b")]
      await a.shelf.keep("cafe", '{"v":1}')
      await b.shelf.keep("park", '{"v":2}')
      let isSent = false
      for (const step of order) {
        const p = step.startsWith("other") ? b : a
        await (step.endsWith("sends") ? p.drain() : p.read())
        isSent ||= step === "sends"
        expect(await a.shelf.read("cafe"), said).toEqual({ v: 1 })
        const here = [await a.rows(), await a.cached()].map((keys) =>
          keys.includes("cafe")
        )
        // In one place at any moment, and its own until home answered.
        expect(here.filter(Boolean), said).toHaveLength(1)
        if (!isSent) expect(here[0], said).toBe(true)
      }
      await settle(a, b)
      expect(await a.rows(), said).toEqual([])
      expect([...(await b.cached())].sort(), said).toEqual(["cafe", "park"])
    }
  })

  it("plays every kept item away from home, the other phone's too, and reads each from home once", async () => {
    const [a, b] = [await phone("a"), await phone("b")]
    await b.shelf.keep("cafe", '{"v":1}')
    await settle(b, a)
    await a.read()
    expect(asked.filter((ask) => ask === "GET /shelf/topik/cafe")).toHaveLength(
      1
    )
    asked = []
    expect(await a.shelf.read("cafe")).toEqual({ v: 1 })
    expect(asked).toEqual([])
  })

  it("leaves on home a body that isn't what home's list says it is", async () => {
    const [a, b] = [await phone("a"), await phone("b")]
    await b.shelf.keep("cafe", '{"v":1}')
    await b.drain()
    await home.context.db.run("UPDATE learner_shelf SET body = ?", ["{}"])
    await a.read()
    expect(await a.sees()).toEqual(["cafe"])
    expect(await a.cached()).toEqual([])
  })

  it("never shows, or keeps, one removed by hand while its body is read; and kept again, it stays", async () => {
    const [a, b] = [await phone("a"), await phone("b")]
    await b.shelf.keep("cafe", "{}")
    await b.drain()
    a.link.meanwhile = (): Promise<void> => a.removes("cafe")
    await a.read()
    expect(await a.cached()).toEqual([])
    expect(await a.sees()).toEqual([])
    await a.read()
    expect(await a.sees()).toEqual([])
    // Not listed, so keeping it again is a keep of its own, not "unchanged".
    await a.shelf.keep("cafe", "{}")
    expect(a.waiting()).toBe(0)
    await settle(a, b)
    expect(await onHome()).toEqual(["cafe {}"])
    expect(await a.sees()).toEqual(["cafe"])
  })

  it("removes one whichever moment it moves to the cache, and after an app closed halfway", async () => {
    for (let ticks = 0; ticks < 120; ticks += 1) {
      home = await open()
      const a = await phone("a")
      await a.shelf.keep("cafe", "{}")
      await a.drain()
      const reading = a.read()
      for (let i = 0; i < ticks; i += 1) await Promise.resolve()
      await a.removes("cafe")
      await reading
      expect(await a.sees(), String(ticks)).toEqual([])
      await settle(a)
      expect(await onHome(), String(ticks)).toEqual([])
      expect([await a.rows(), await a.cached()], String(ticks)).toEqual([
        [],
        [],
      ])
    }
    const a = await phone("a")
    await a.shelf.keep("cafe", "{}")
    await settle(a)
    const item = (await a.shelf.list()).items.find(({ key }) => key === "cafe")
    if (item === undefined) throw new Error("it is cached")
    // The app closed before the database had the removal: it was never made.
    noteRemoved(a.storage, "a", item, true)
    const again = await phone("a", a)
    expect(await again.sees()).toEqual(["cafe"])
    await settle(again)
    expect(await again.cached()).toEqual(["cafe"])
    expect(await onHome()).toEqual(["cafe {}"])
  })

  it("keeps, and sends, one removed and kept again while an older list of home's is on its way", async () => {
    const a = await phone("a")
    await a.shelf.keep("cafe", "{}")
    await settle(a)
    a.link.listing = async (): Promise<void> => {
      await a.removes("cafe")
      await a.drain()
      await a.shelf.keep("cafe", "{}")
    }
    await a.read()
    expect(await a.rows()).toEqual(["cafe"])
    await settle(a)
    await a.read()
    expect(await onHome()).toEqual(["cafe {}"])
    expect(await a.sees()).toEqual(["cafe"])
  })

  it("keeps one kept again as its own while home still lists what is being removed", async () => {
    const a = await phone("a")
    await a.shelf.keep("cafe", "{}")
    await settle(a)
    await a.removes("cafe")
    await a.shelf.keep("cafe", "{}")
    // Home lists the removed one yet, with the same bytes.
    await a.read()
    expect(await a.rows()).toEqual(["cafe"])
    await settle(a)
    expect(await a.cached()).toEqual(["cafe"])
    expect(await onHome()).toEqual(["cafe {}"])
  })

  it("shows the newer keep of a name, not what an older pairing cached under it", async () => {
    const a = await phone("a")
    await a.shelf.keep("cafe", '{"v":1}')
    await settle(a)
    const away = await phone(null, a)
    await away.shelf.keep("cafe", '{"v":2}')
    home = await open()
    const anew = await phone("anew", away)
    for (let i = 0; i < 3; i += 1) {
      await settle(anew)
      expect(await anew.shelf.read("cafe")).toEqual({ v: 2 })
    }
    expect(await onHome()).toEqual(['cafe {"v":2}'])
  })

  it("moves nothing on what it remembers alone, home not answering", async () => {
    const a = await phone("a")
    await a.shelf.keep("cafe", "{}")
    await a.drain()
    a.link.isAway = true
    await a.read()
    expect(await a.rows()).toEqual(["cafe"])
    // Home lost it, and answers: the phone's own stays, unsent as home sees it.
    home = await open()
    a.link.isAway = false
    await a.read()
    expect(await a.rows()).toEqual(["cafe"])
  })

  it("sends a home that doesn't have them the items cached under another pairing, and keeps the ones it has", async () => {
    const a = await phone("a")
    await a.shelf.keep("cafe", "{}")
    await a.shelf.keep("park", "{}")
    await settle(a)
    expect(await a.rows()).toEqual([])
    // Another home, holding one of the two.
    home = await open()
    const other = await phone("other")
    await other.shelf.keep("park", "{}")
    await other.drain()
    const anew = await phone("anew", a)
    anew.link.isAway = true
    await anew.read()
    // Nothing goes before that home has answered.
    expect(
      await a.backend.context.db.all("SELECT key FROM device_shelf_copy")
    ).toHaveLength(2)
    anew.link.isAway = false
    await anew.read()
    expect(await anew.rows()).toEqual(["cafe"])
    expect(await anew.cached()).toEqual(["park"])
    await settle(anew)
    expect([...(await onHome())].sort()).toEqual(["cafe {}", "park {}"])
  })

  it("asks for a body it has no room for once, until the app starts again", async () => {
    const [a, b] = [await phone("a"), await phone("b")]
    await b.shelf.keep("cafe", '{"v":1}')
    await b.drain()
    a.backend.context.budget = { quotaBytes: 1 }
    await a.read()
    await a.read()
    expect(asked.filter((ask) => ask === "GET /shelf/topik/cafe")).toHaveLength(
      1
    )
    expect(await a.sees()).toEqual(["cafe"])
    expect(await a.shelf.read("cafe")).toEqual({ v: 1 })
  })

  it("lets go of what home no longer lists", async () => {
    const [a, b] = [await phone("a"), await phone("b")]
    await a.shelf.keep("cafe", "{}")
    await a.shelf.keep("park", "{}")
    await settle(a, b)
    await b.removes("cafe")
    await settle(b, a)
    expect(await a.cached()).toEqual(["park"])
    await b.removes("park")
    await b.drain()
    // Away from home since: A still plays it until it hears.
    expect(await a.shelf.read("park")).toEqual({})
    await a.read()
    expect(await a.cached()).toEqual([])
  })

  it("follows home's version of a lesson it cached: another sent over it, or an older copy of home put back", async () => {
    const a = await phone("a")
    await a.shelf.keep("cafe", '{"v":1}')
    await a.shelf.keep("park", "{}")
    await settle(a)
    expect(await a.rows()).toEqual([])
    // As an older build on the other phone does, once A's has moved.
    await send("PUT", "/shelf/topik/cafe", '{"v":2}')
    await a.read()
    expect([...(await a.cached())].sort()).toEqual(["cafe", "park"])
    expect(await a.shelf.read("cafe")).toEqual({ v: 2 })
    // Home put back to a copy from before "park" was kept: it can't be told
    // from one removed on the other phone, so it leaves here too, and isn't
    // sent again.
    await home.context.db.run("DELETE FROM learner_shelf WHERE key = ?", [
      "park",
    ])
    await a.read()
    await settle(a)
    expect(await a.sees()).toEqual(["cafe"])
    expect([await a.cached(), await a.rows()]).toEqual([["cafe"], []])
    expect(await onHome()).toEqual(['cafe {"v":2}'])
  })

  it("shows its cached lessons again under a new pairing, having shown none while unpaired", async () => {
    const a = await phone("a")
    await a.shelf.keep("cafe", "{}")
    await settle(a)
    const out = await phone(null, a)
    expect(await out.sees()).toEqual([])
    const again = await phone("again", out)
    await again.read()
    expect(await again.sees()).toEqual(["cafe"])
    expect(await again.shelf.read("cafe")).toEqual({})
  })

  it("never holds more than twenty of its own: what a new pairing's home lacks waits, and each comes back as room frees", async () => {
    const twenty = (of: string): Array<string> =>
      Array.from({ length: 20 }, (_, i) => `${of}${String(i + 10)}`)
    const [old, fresh] = [twenty("old"), twenty("new")]
    const a = await phone("a")
    for (const key of old) await a.shelf.keep(key, JSON.stringify([key]))
    await settle(a)
    expect(await a.rows()).toEqual([])
    const out = await phone(null, a)
    for (const key of fresh) await out.shelf.keep(key, JSON.stringify([key]))

    // Paired with a home that has none of them.
    home = await open()
    const anew = await phone("anew", out)
    const holds = async (): Promise<number> => {
      const own = await anew.rows()
      expect(own.length).toBeLessThanOrEqual(20)
      const { db } = anew.backend.context
      const copies = await db.all("SELECT key FROM device_shelf_copy")
      // In one place each, and none in neither.
      const all = [...own, ...copies.map(({ key }) => String(key))]
      expect(new Set(all).size).toBe(all.length)
      return all.length
    }
    await anew.read()
    expect(await holds()).toBe(40)
    expect(await anew.sees()).toEqual(fresh)
    expect((await anew.shelf.list()).waiting).toBe(20)
    // Two removed: the newest two waiting come back.
    await anew.removes("new10")
    await anew.removes("new11")
    // Not read yet, as away from home: they are still said to wait.
    expect((await anew.shelf.list()).waiting).toBe(20)
    await anew.read()
    expect(await holds()).toBe(38)
    expect(await anew.sees()).toEqual([
      ...fresh.slice(2),
      ...["old28", "old29"],
    ])
    expect((await anew.shelf.list()).waiting).toBe(18)
    // The rest once home has taken those, each as it was kept.
    await settle(anew)
    expect(await holds()).toBe(38)
    expect((await anew.shelf.list()).waiting).toBeUndefined()
    expect(await anew.sees()).toEqual([...fresh.slice(2), ...old])
    for (const key of old) expect(await anew.shelf.read(key)).toEqual([key])
    // Home holds twenty: the others stay the phone's own, and go as it has room.
    await settle(anew)
    expect(await onHome()).toHaveLength(20)
    await anew.removes("new12")
    await settle(anew)
    await settle(anew)
    expect(await holds()).toBe(37)
    expect(await onHome()).toHaveLength(20)
  })

  it("never shows, at a first read under a new pairing with the same home, one that home let go of meanwhile", async () => {
    const [a, b] = [await phone("a"), await phone("b")]
    await a.shelf.keep("cafe", "{}")
    await a.shelf.keep("park", "{}")
    await settle(a, b)
    await b.removes("cafe")
    await settle(b)
    // Paired again: what this phone sent to that home is remembered (MP1).
    rememberSent(a.storage, readSent(a.storage, "again"), {
      shelf: readSent(a.storage, "a").shelf,
    })
    const again = await phone("again", a)
    for (let i = 0; i < 2; i += 1) {
      await again.read()
      expect(await again.sees(), String(i)).toEqual(["park"])
    }
    expect(await again.rows()).toEqual(["cafe"])
    await settle(again)
    expect(await onHome()).toEqual(["park {}"])
  })

  it("counts none as waiting that the same home let go of", async () => {
    const [a, b] = [await phone("a"), await phone("b")]
    await a.shelf.keep("cafe", "{}")
    await settle(a, b)
    const out = await phone(null, a)
    for (let i = 0; i < 20; i += 1) await out.shelf.keep(`k${String(i)}`, "{}")
    await b.removes("cafe")
    await settle(b)
    rememberSent(a.storage, readSent(a.storage, "again"), {
      shelf: readSent(a.storage, "a").shelf,
    })
    const again = await phone("again", out)
    await again.read()
    expect((await again.shelf.list()).waiting).toBeUndefined()
  })

  it("counts one that waits behind a newer keep of its name", async () => {
    const a = await phone("a")
    await a.shelf.keep("cafe", '{"v":1}')
    await settle(a)
    const out = await phone(null, a)
    await out.shelf.keep("cafe", '{"v":2}')
    home = await open()
    const anew = await phone("anew", out)
    await anew.read()
    expect(await anew.sees()).toEqual(["cafe"])
    expect(await anew.shelf.read("cafe")).toEqual({ v: 2 })
    expect((await anew.shelf.list()).waiting).toBe(1)
  })

  it("counts what waits under every older pairing in the phone's storage budget, and lets none of it go for room", async () => {
    const body = (size: number): string => JSON.stringify(["x".repeat(size)])
    const first = await phone("first")
    await first.shelf.keep("cafe", body(200_000))
    await settle(first)
    // Twenty of its own kept since, so what it cached has no room to go back to.
    const out = await phone(null, first)
    for (let i = 0; i < 20; i += 1) await out.shelf.keep(`k${String(i)}`, "{}")
    home = await open()
    const b = await phone("b")
    await b.shelf.keep("park", body(200_000))
    await b.drain()
    const second = await phone("second", out)
    await second.read()
    // A third home, neither of them on it.
    home = await open()
    const c = await phone("c")
    await c.shelf.keep("theirs", body(100_000))
    await c.drain()
    const { db } = first.backend.context
    const waiting = (): Promise<ReadonlyArray<unknown>> =>
      db.all("SELECT pairing, key FROM device_shelf_copy ORDER BY key")
    const third = await phone("third", second)
    const both = [
      { pairing: "first", key: "cafe" },
      { pairing: "second", key: "park" },
    ]
    expect(await waiting()).toEqual(both)
    third.backend.context.budget = {
      quotaBytes: (await databaseBytes(db)) + 50_000,
    }
    await third.read()
    expect(await waiting()).toEqual(both)
    // It was those two that took the room: without them, it fits.
    await db.run("DELETE FROM device_shelf_copy")
    const again = await phone("third", third)
    await again.read()
    expect(await again.cached()).toEqual(["theirs"])
  })

  it("caches what the newer list has, where one comes as a body is kept", async () => {
    for (const has of [false, true]) {
      home = await open()
      const [a, b] = [await phone("a"), await phone("b")]
      await b.shelf.keep("cafe", "{}")
      await b.drain()
      a.link.caching = async (): Promise<void> => {
        if (!has) await send("DELETE", "/shelf/topik/cafe")
        await a.hears()
      }
      await a.read()
      await a.bodies()
      expect(await a.cached(), String(has)).toEqual(has ? ["cafe"] : [])
    }
  })

  it("never brings back a removed lesson from what an older pairing cached of it, only another of its name", async () => {
    for (const again of ["{}", '{"v":2}']) {
      home = await open()
      const a = await phone("a")
      await a.shelf.keep("cafe", "{}")
      await settle(a)
      const out = await phone(null, a)
      await out.shelf.keep("cafe", again)
      home = await open()
      const anew = await phone("anew", out)
      await anew.read()
      await anew.removes("cafe")
      await settle(anew)
      await settle(anew)
      const left = again === "{}" ? [] : ["cafe {}"]
      expect(await onHome(), again).toEqual(left)
      expect(await anew.sees(), again).toHaveLength(left.length)
    }
  })
})

describe("SHF1: the app killed, the page's storage put back as it was last saved (#4522)", () => {
  const KEYS = ["copy", SENT_KEY, "some-ui.home.shelf-removed.v1"]
  /** What puts the page's storage of `p` back as it is now, and starts its app again. */
  const saved = (p: Phone): (() => Promise<Phone>) => {
    const was = KEYS.map((key) => [key, p.storage.getItem(key)] as const)
    return () => {
      for (const [key, value] of was)
        if (value === null) p.storage.removeItem(key)
        else p.storage.setItem(key, value)
      return phone("a", p)
    }
  }
  /** Lets `p`'s database run `writes` more, then refuses each; `end` lets it run again. */
  const killedAfter = (p: Phone, writes: number): { end: () => boolean } => {
    const { db } = p.backend.context
    const { run } = db
    let left = writes
    db.run = (sql, params): ReturnType<typeof run> => {
      left -= 1
      return left < 0 ? Promise.reject(new Error("killed")) : run(sql, params)
    }
    return {
      end: (): boolean => {
        db.run = run
        return left < 0
      },
    }
  }

  const PLACES = [
    ["its own, home never having had it", "a", "unsent"],
    ["cached here", "a", "settled"],
    ["the other phone's, its body not read", "b", "heard"],
  ] as const

  it.each(PLACES)(
    "leaves an item whole everywhere, or gone everywhere, killed at any write of its removal: %s",
    async (_where, by, then) => {
      const ends = new Set<string>()
      for (let writes = 0; writes < 8; writes += 1) {
        const said = `killed after ${String(writes)}`
        home = await open()
        const [a, b] = [await phone("a"), await phone("b")]
        await (by === "a" ? a : b).shelf.keep("cafe", "{}")
        if (then === "settled") await settle(a, b)
        if (then === "heard") {
          await b.drain()
          await a.hears()
        }
        expect(await a.sees(), said).toEqual(["cafe"])
        const start = saved(a)
        const kill = killedAfter(a, writes)
        await a.removes("cafe").catch(() => undefined)
        const isKilled = kill.end()
        const again = await start()
        const shown = await again.sees()
        await settle(again, b)
        await settle(again, b)
        const isThere = shown.length > 0
        expect(await onHome(), said).toEqual(isThere ? ["cafe {}"] : [])
        expect(await again.sees(), said).toEqual(isThere ? ["cafe"] : [])
        expect(await b.sees(), said).toEqual(isThere ? ["cafe"] : [])
        // One that went through is never undone.
        if (!isKilled) expect(isThere, said).toBe(false)
        ends.add(isThere ? "there" : "gone")
      }
      expect(ends).toEqual(new Set(["there", "gone"]))
    }
  )

  it("counts one waiting, and sends it, before any screen opens the shelf", async () => {
    const a = await phone("a")
    await a.shelf.keep("cafe", "{}")
    await settle(a)
    const start = saved(a)
    await a.removes("cafe")
    const again = await start()
    await again.drain()
    expect(await onHome()).toEqual([])
    expect(again.waiting()).toBe(0)
  })

  it("never removes again what home answered for, though the other phone has kept it since", async () => {
    const [a, b] = [await phone("a"), await phone("b")]
    await a.shelf.keep("cafe", "{}")
    await settle(a, b)
    await a.removes("cafe")
    const start = saved(a)
    await a.drain()
    await b.read()
    await b.shelf.keep("cafe", "{}")
    await b.drain()
    const again = await start()
    await settle(again, b)
    expect(await onHome()).toEqual(["cafe {}"])
    expect(await again.sees()).toEqual(["cafe"])
  })

  it("never removes a newer keep of the other phone's, killed at any write of home's answer", async () => {
    const waited = new Set<boolean>()
    for (let writes = 0; writes < 5; writes += 1) {
      const said = `killed after ${String(writes)}`
      home = await open()
      const [a, b] = [await phone("a"), await phone("b")]
      await a.shelf.keep("cafe", "{}")
      await settle(a, b)
      await a.removes("cafe")
      const start = saved(a)
      const kill = killedAfter(a, writes)
      await a.drain().catch(() => undefined)
      kill.end()
      const isAsked = (await onHome()).length === 0
      if (isAsked) {
        await b.read()
        await b.shelf.keep("cafe", "{}")
        await b.drain()
      }
      const again = await start()
      await again.sees()
      waited.add(isAsked && again.waiting() === 1)
      await settle(again, b)
      expect(await onHome(), said).toEqual(isAsked ? ["cafe {}"] : [])
      expect(await again.sees(), said).toEqual(isAsked ? ["cafe"] : [])
      expect(again.waiting(), said).toBe(0)
    }
    // Home had answered, and the phone never noted it, at one of them.
    expect(waited).toEqual(new Set([true, false]))
  })

  it("asks again for the very copy it asked for, where home never heard", async () => {
    const a = await phone("a")
    await a.shelf.keep("cafe", "{}")
    await settle(a)
    await a.removes("cafe")
    const { run } = home.context.db
    home.context.db.run = (): ReturnType<typeof run> =>
      Promise.reject(new Error("home failed"))
    await a.drain()
    home.context.db.run = run
    expect(a.waiting()).toBe(1)
    await a.drain()
    expect(await onHome()).toEqual([])
    expect(a.waiting()).toBe(0)
  })

  it("leaves one kept again whole everywhere, or gone everywhere, killed at any write of that keep", async () => {
    for (let writes = 0; writes < 6; writes += 1) {
      const said = `killed after ${String(writes)}`
      home = await open()
      const a = await phone("a")
      await a.shelf.keep("cafe", "{}")
      await settle(a)
      await a.removes("cafe")
      const start = saved(a)
      const kill = killedAfter(a, writes)
      const isKept = await a.shelf.keep("cafe", "{}").then(
        () => true,
        () => false
      )
      kill.end()
      const again = await start()
      await settle(again)
      await settle(again)
      const there = await onHome()
      expect(await again.sees(), said).toEqual(there.length > 0 ? ["cafe"] : [])
      if (isKept) expect(there, said).toEqual(["cafe {}"])
    }
  })

  it("keeps one kept again while the page had no room to say it was removed", async () => {
    const a = await phone("a")
    await a.shelf.keep("cafe", "{}")
    await settle(a)
    const start = saved(a)
    await a.removes("cafe")
    const full = await start()
    const { setItem } = full.storage
    full.storage.setItem = (): void => {
      throw new Error("quota")
    }
    await full.read()
    expect(await full.sees()).toEqual(["cafe"])
    await full.shelf.keep("cafe", "{}")
    full.storage.setItem = setItem
    // Room again: it goes home, and is cached here.
    await settle(full)
    expect(await full.rows()).toEqual([])
    const again = await phone("a", full)
    await settle(again)
    await settle(again)
    expect(await onHome()).toEqual(["cafe {}"])
    expect(await again.sees()).toEqual(["cafe"])
  })

  it("asks home for none the phone is removing yet, or couldn't, and for one it has, once it says so", async () => {
    for (const isMade of [false, true]) {
      home = await open()
      const a = await phone("a")
      await a.shelf.keep("cafe", "{}")
      await settle(a)
      const { db } = a.backend.context
      /** What waited as the shelf last said a removal moved, since that run. */
      let told = 0
      const { transaction } = db
      // A run comes between the note of it and the phone's own delete.
      db.transaction = async <T>(write: () => Promise<T>): Promise<T> => {
        db.transaction = transaction
        await a.drain()
        told = 0
        if (!isMade) throw new Error("no store")
        return transaction(write)
      }
      const stop = onShelfRemoval(() => (told = a.waiting()))
      const removed = a.removes("cafe")
      await (isMade ? removed : expect(removed).rejects.toThrow("no store"))
      stop()
      expect(await onHome()).toEqual(["cafe {}"])
      expect(told).toBe(isMade ? 1 : 0)
      await settle(a)
      expect(await onHome()).toEqual(isMade ? [] : ["cafe {}"])
      expect(await a.sees()).toEqual(isMade ? [] : ["cafe"])
    }
  })

  it("brings back nothing home answered for as another of its name couldn't be removed", async () => {
    const a = await phone("a")
    await a.shelf.keep("cafe", '{"v":1}')
    await settle(a)
    await a.removes("cafe")
    await a.shelf.keep("cafe", '{"v":2}')
    const { db } = a.backend.context
    const { transaction } = db
    // The removal waits its turn behind home's answer, and then fails.
    db.transaction = async (): Promise<never> => {
      db.transaction = transaction
      await a.drain()
      throw new Error("no store")
    }
    await expect(a.removes("cafe")).rejects.toThrow("no store")
    expect(a.waiting()).toBe(0)
    expect(await a.sees()).toEqual(["cafe"])
    await settle(a)
    expect(await onHome()).toEqual(['cafe {"v":2}'])
  })

  it("keeps one kept again since it was removed", async () => {
    const a = await phone("a")
    await a.shelf.keep("cafe", "{}")
    await settle(a)
    await a.removes("cafe")
    const start = saved(a)
    await a.shelf.keep("cafe", "{}")
    const again = await start()
    expect(again.storage.getItem(KEYS[2])).toContain("cafe")
    await settle(again)
    expect(await onHome()).toEqual(["cafe {}"])
    expect(await again.sees()).toEqual(["cafe"])
    expect(again.waiting()).toBe(0)
  })

  it("sends what an older build noted in the page's storage alone", async () => {
    const a = await phone("a")
    await a.shelf.keep("cafe", "{}")
    await settle(a)
    const [cafe] = (await a.shelf.list()).items
    await a.backend.context.db.run("DELETE FROM device_shelf_removed")
    await a.backend.context.db.run("DELETE FROM device_shelf_copy")
    noteRemoved(a.storage, "a", cafe, true)
    const start = saved(a)
    const again = await phone("a", a)
    expect(await again.sees()).toEqual([])
    // Killed before it was sent, and once more after.
    await (await start()).drain()
    expect(await onHome()).toEqual([])
    expect((await start()).waiting()).toBe(1)
    const last = await start()
    await last.sees()
    expect(last.waiting()).toBe(0)
  })

  it("tells home nothing of one the phone couldn't remove, which shows as it was", async () => {
    const a = await phone("a")
    await a.shelf.keep("cafe", "{}")
    await settle(a)
    const kill = killedAfter(a, 1)
    await expect(a.removes("cafe")).rejects.toThrow("killed")
    kill.end()
    expect(await a.sees()).toEqual(["cafe"])
    await settle(a)
    expect(await onHome()).toEqual(["cafe {}"])
    await a.removes("cafe")
    await settle(a)
    expect(await onHome()).toEqual([])
  })

  it("remembers those of the last few pairings alone", async () => {
    const pairings = Array.from({ length: 6 }, (_, n) => `p${String(n)}`)
    let p = await phone("p")
    for (const pairing of pairings) {
      p = await phone(pairing, p)
      await p.shelf.keep(pairing, "{}")
      await p.removes(pairing)
    }
    const waiting = await itemsRemoved(p.backend.context.db)
    expect(waiting?.map((item) => item.pairing)).toEqual(
      pairings.slice(-PAIRINGS_KEPT)
    )
  })
})

describe("HS3: Korean's shelf across two phones", () => {
  it("shows and plays on one phone what the other kept", async () => {
    const [a, b] = [await phone("a"), await phone("b")]
    await a.shelf.keep("cafe", '{"at":"the cafe"}')
    await b.shelf.keep("picnic", '{"at":"the park"}')
    await settle(a, b)
    expect(await a.sees()).toEqual(["cafe", "picnic"])
    expect(await b.sees()).toEqual(["cafe", "picnic"])
    expect(await b.shelf.read("cafe")).toEqual({ at: "the cafe" })
    asked = []
    expect(await a.shelf.read("cafe")).toEqual({ at: "the cafe" })
    expect(asked).toEqual([])
    // Home holds both, so neither phone keeps one of its own; both are cached.
    for (const p of [a, b]) {
      expect(await p.rows()).toEqual([])
      expect([...(await p.cached())].sort()).toEqual(["cafe", "picnic"])
      // What Settings counts of its own on home still counts it.
      await p.drain()
      expect(
        Object.keys(readSent(p.storage, p === a ? "a" : "b").shelf)
      ).toHaveLength(1)
    }
  })

  it("holds a removal on home and both phones, whichever phone made it and in every order", async () => {
    type Step = "a sends" | "b sends" | "a reads" | "b reads"
    const steps: ReadonlyArray<Step> = [
      "a sends",
      "b sends",
      "a reads",
      "b reads",
    ]
    for (const by of ["a", "b"] as const)
      for (const order of orderings<Step>(steps)) {
        const said = `${by} removes, then ${order.join(", ")}`
        home = await open()
        const [a, b] = [await phone("a"), await phone("b")]
        await a.shelf.keep("cafe", "{}")
        await a.shelf.keep("stays", "{}")
        await settle(a, b)
        const remover = by === "a" ? a : b
        await remover.removes("cafe")
        expect(await remover.sees(), said).toEqual(["stays"])
        for (const step of order) {
          if (step === "a sends") await a.drain()
          if (step === "b sends") await b.drain()
          if (step === "a reads") await a.read()
          if (step === "b reads") await b.read()
          // Never back on the phone it was removed on, at any step.
          expect(await remover.sees(), said).toEqual(["stays"])
        }
        await settle(a, b)
        expect(await a.sees(), said).toEqual(["stays"])
        expect(await b.sees(), said).toEqual(["stays"])
        expect(await onHome(), said).toEqual(["stays {}"])
        expect(remover.waiting(), said).toBe(0)
      }
  })

  it("removes what shows alone, never this phone's own of that name an older build sent over", async () => {
    const a = await phone("a")
    await a.shelf.keep("cafe", '{"v":1}')
    await a.drain()
    // As an older build on the other phone did, before A read home again:
    // home holds its item instead.
    await send("PUT", "/shelf/topik/cafe", '{"v":2}')
    await a.read()
    expect(await a.shelf.read("cafe")).toEqual({ v: 2 })
    await a.removes("cafe")
    expect(await a.sees()).toEqual([])
    await settle(a)
    expect(await onHome()).toEqual([])
    // What A kept itself was never on screen to remove: its row stays.
    expect(await a.rows()).toEqual(["cafe"])
    expect(await a.sees()).toEqual([])
  })

  it("removes nothing but the item that was on screen, where another takes its name before the yes", async () => {
    for (const by of ["home", "this phone"] as const) {
      home = await open()
      const [a, b] = [await phone("a"), await phone("b")]
      await b.shelf.keep("cafe", '{"v":1}')
      await settle(b, a)
      const shown = (await a.shelf.list()).items.find((i) => i.key === "cafe")
      // The sheet is open on A; the item under that name changes.
      if (by === "home") {
        await b.removes("cafe")
        await b.drain()
        await b.shelf.keep("cafe", '{"v":2}')
        await settle(b, a)
      } else await a.shelf.keep("cafe", '{"v":2}')
      await expect(
        a.shelf.remove("cafe", String(shown?.contentHash)),
        by
      ).rejects.toMatchObject({ reason: "changed" })
      expect(a.waiting(), by).toBe(0)
      await settle(a, b)
      expect(await a.shelf.read("cafe"), by).toEqual({ v: 2 })
      expect(
        asked.filter((ask) => ask.startsWith("DELETE")),
        by
      ).toHaveLength(by === "home" ? 1 : 0)
      asked = []
    }
  })

  it("leaves what the other phone kept since under the same name", async () => {
    const [a, b] = [await phone("a"), await phone("b")]
    await a.shelf.keep("cafe", '{"v":1}')
    await settle(a, b)
    await a.removes("cafe")
    // Before A's removal is sent, the other phone keeps something else there.
    await b.shelf.keep("cafe", '{"v":2}')
    await b.drain()
    await settle(a, b)
    expect(await onHome()).toEqual(['cafe {"v":2}'])
    expect(await a.sees()).toEqual(["cafe"])
    expect(await a.shelf.read("cafe")).toEqual({ v: 2 })
  })

  it("shows and sends again what is kept again after it was removed everywhere, on either phone", async () => {
    const [a, b] = [await phone("a"), await phone("b")]
    await a.shelf.keep("cafe", "{}")
    await settle(a, b)
    await b.removes("cafe")
    await settle(b, a)
    expect(await a.sees()).toEqual([])
    expect(await a.rows()).toEqual([])
    expect(await a.cached()).toEqual([])
    await a.shelf.keep("cafe", "{}")
    expect(await a.sees()).toEqual(["cafe"])
    await settle(a, b)
    expect(await onHome()).toEqual(["cafe {}"])
    expect(await a.sees()).toEqual(["cafe"])
    expect(await b.sees()).toEqual(["cafe"])
  })

  it("sends no removal but the tap's: not one kept again first, one home never had, or a row missing here", async () => {
    const [a, b] = [await phone("a"), await phone("b")]
    await a.shelf.keep("cafe", "{}")
    await settle(a, b)
    await a.removes("cafe")
    await a.shelf.keep("cafe", "{}")
    await a.shelf.keep("unsent", "{}")
    await a.removes("unsent")
    // A reset phone, holding nothing, removes nothing by that.
    const reset = await phone("a-again")
    asked = []
    await settle(a, b, reset)
    expect(asked.filter((call) => call.startsWith("DELETE"))).toEqual([])
    expect(await onHome()).toEqual(["cafe {}"])
    expect(await reset.sees()).toEqual(["cafe"])
  })

  it("is full at what it shows of both phones, and removing any one makes room, never what shows", async () => {
    const [a, b] = [await phone("a"), await phone("b")]
    await b.shelf.keep("theirs", "{}")
    for (let i = 0; i < 19; i += 1)
      await a.shelf.keep(`k${String(i).padStart(2, "0")}`, "{}")
    await settle(b, a)
    await b.read()
    expect(await a.sees()).toHaveLength(20)
    await expect(a.shelf.keep("more", "{}")).rejects.toMatchObject({
      reason: "full",
    })
    await a.removes("theirs")
    await a.shelf.keep("more", "{}")
    await settle(a, b)
    // A's own twenty rows now; one goes on B, and A's row of it makes room.
    await b.removes("k03")
    await settle(b, a)
    await a.shelf.keep("another", "{}")
    expect(await a.rows()).not.toContain("k03")
    expect(await a.sees()).toHaveLength(20)
    await expect(a.shelf.keep("over", "{}")).rejects.toMatchObject({
      reason: "full",
    })
  })

  it("keeps two phones' different items of one name, each on its own, and removes only the one shown", async () => {
    const [a, b] = [await phone("a"), await phone("b")]
    await a.shelf.keep("cafe", '{"v":1}')
    await b.shelf.keep("cafe", '{"v":2}')
    await b.drain()
    // A knows home's before its own has gone, and shows its own.
    await a.read()
    expect(await a.shelf.read("cafe")).toEqual({ v: 1 })
    await a.removes("cafe")
    await settle(a, b)
    expect(await onHome()).toEqual(['cafe {"v":2}'])
    expect(await b.shelf.read("cafe")).toEqual({ v: 2 })

    const [c, d] = [await phone("c"), await phone("d")]
    await c.shelf.keep("park", '{"v":1}')
    await d.shelf.keep("park", '{"v":2}')
    await settle(c, d)
    await settle(c, d)
    // The one home had first stays there; neither phone's is lost or hidden.
    expect(await onHome()).toContain('park {"v":1}')
    expect(await c.shelf.read("park")).toEqual({ v: 1 })
    expect(await d.shelf.read("park")).toEqual({ v: 2 })
    // Once the name is free, the other goes there.
    await c.removes("park")
    await settle(c, d)
    await c.read()
    expect(await onHome()).toContain('park {"v":2}')
    expect(await c.shelf.read("park")).toEqual({ v: 2 })
  })

  it("shows the new item of a removed one's name on both phones, whether or not the other read in between", async () => {
    for (const reads of [true, false]) {
      home = await open()
      const [a, b] = [await phone("a"), await phone("b")]
      await b.shelf.keep("cafe", '{"v":1}')
      await settle(b, a)
      await a.removes("cafe")
      await a.drain()
      if (reads) await b.read()
      await a.shelf.keep("cafe", '{"v":2}')
      await settle(a, b)
      await settle(a, b)
      expect(await onHome(), String(reads)).toEqual(['cafe {"v":2}'])
      expect(await b.sees(), String(reads)).toEqual(["cafe"])
      expect(await b.shelf.read("cafe"), String(reads)).toEqual({ v: 2 })
    }
  })

  it("shows nothing again of what both phones removed, or of two things removed under a name, before home is read again", async () => {
    const [a, b] = [await phone("a"), await phone("b")]
    await b.shelf.keep("cafe", "{}")
    await settle(b, a)
    await b.removes("cafe")
    await b.drain()
    await a.removes("cafe")
    await a.drain()
    expect(await a.sees()).toEqual([])
    await settle(a, b)

    await b.shelf.keep("park", '{"v":1}')
    await settle(b, a)
    await a.removes("park")
    await a.drain()
    await a.shelf.keep("park", '{"v":2}')
    await a.removes("park")
    expect(await a.sees()).toEqual([])
    await settle(a, b)
    expect(await onHome()).toEqual([])
    // Read since, nothing is kept of it.
    expect(await a.sees()).toEqual([])
    expect(a.storage.getItem("some-ui.home.shelf-removed.v1")).toBe("[]")
  })

  it("sends a removal still waiting though something else is kept under its name, and both where that goes too", async () => {
    for (const removesBoth of [false, true]) {
      home = await open()
      const [a, b] = [await phone("a"), await phone("b")]
      await b.shelf.keep("cafe", '{"v":1}')
      await settle(b, a)
      // Away from home: removed, something else kept there, maybe that too.
      await a.removes("cafe")
      await a.shelf.keep("cafe", '{"v":2}')
      expect(await a.shelf.read("cafe")).toEqual({ v: 2 })
      if (removesBoth) await a.removes("cafe")
      await settle(a, b)
      await settle(a, b)
      const stands = removesBoth ? [] : ['cafe {"v":2}']
      expect(await onHome(), String(removesBoth)).toEqual(stands)
      expect(await a.sees(), String(removesBoth)).toHaveLength(stands.length)
      expect(await b.sees(), String(removesBoth)).toHaveLength(stands.length)
    }
  })

  it("never sends over what the other phone kept again under a name this one once sent", async () => {
    const [a, b] = [await phone("a"), await phone("b")]
    await a.shelf.keep("cafe", '{"v":1}')
    await settle(a, b)
    await b.removes("cafe")
    await settle(b, a)
    await b.shelf.keep("cafe", '{"v":1}')
    await b.drain()
    // A hasn't read that, and keeps something else there.
    await a.shelf.keep("cafe", '{"v":2}')
    expect(await a.drain()).toEqual({ kind: "failed", why: "name-taken" })
    expect(await onHome()).toEqual(['cafe {"v":1}'])
    expect(await a.shelf.read("cafe")).toEqual({ v: 2 })
  })

  it("sends again what is kept again, though an older build still remembers home having it", async () => {
    const [a, b] = [await phone("a"), await phone("b")]
    await a.shelf.keep("cafe", "{}")
    await settle(a, b)
    // Removed on this phone alone, as the older build did: home keeps it.
    const sent = readSent(a.storage, "a")
    const bytes = sent.shelf["topik/cafe"]?.split(" ")[0] ?? ""
    await a.removes("cafe")
    a.storage.removeItem("some-ui.home.shelf-removed.v1")
    rememberSent(a.storage, sent, { shelf: { "topik/cafe": bytes } })
    await settle(a, b)
    expect(await a.sees()).toEqual(["cafe"])
    await a.removes("cafe")
    await settle(a, b)
    expect(await onHome()).toEqual([])
    await a.shelf.keep("cafe", "{}")
    await settle(a, b)
    expect(await onHome()).toEqual(["cafe {}"])
    expect(await a.sees()).toEqual(["cafe"])
    expect(await b.sees()).toEqual(["cafe"])
  })

  it("sends one removed and kept again while home answers the removal, though an older build remembered its bytes alone", async () => {
    const a = await phone("a")
    await a.shelf.keep("cafe", "{}")
    await settle(a)
    const sent = readSent(a.storage, "a")
    rememberSent(a.storage, sent, {
      shelf: { "topik/cafe": sent.shelf["topik/cafe"]?.split(" ")[0] ?? "" },
    })
    await a.removes("cafe")
    deleting = async (): Promise<void> => {
      await a.shelf.keep("cafe", "{}")
    }
    await settle(a)
    await settle(a)
    expect(await onHome()).toEqual(["cafe {}"])
    expect(await a.sees()).toEqual(["cafe"])
  })

  it("isn't undone by a phone updated later, whose older build remembered the bytes alone", async () => {
    const [a, b] = [await phone("a"), await phone("b")]
    await b.shelf.keep("cafe", "{}")
    await settle(b, a)
    const sent = readSent(b.storage, "b")
    rememberSent(b.storage, sent, {
      shelf: { "topik/cafe": sent.shelf["topik/cafe"]?.split(" ")[0] ?? "" },
    })
    await a.removes("cafe")
    await settle(a, b)
    expect(await onHome()).toEqual([])
    await settle(b, a)
    expect(await a.sees()).toEqual([])
    expect(await b.sees()).toEqual([])
  })

  it("removes from this phone alone, at once, where there is no home", async () => {
    const alone = await phone(null)
    await alone.shelf.keep("cafe", "{}")
    expect(alone.shelf.removal?.("cafe")).toBeNull()
    await alone.removes("cafe")
    expect(await alone.sees()).toEqual([])
    expect(alone.waiting()).toBe(0)
  })
})
