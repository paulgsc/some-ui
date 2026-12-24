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
import { drainHome } from "@/lib/home-link/drain"
import { readSent, rememberSent } from "@/lib/home-link/sent"
import { removalsWaiting, sendRemovals } from "@/lib/home-link/shelf-removals"
import { NO_STUDIO } from "@/lib/home-link/studio-log"
import { createShelfClient } from "@/lib/shelf-client"
import {
  removeEverywhere,
  shelfCopy,
  shelfHeldAsIs,
  shelfWithHome,
} from "@/lib/shelf-home"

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
  sees: () => Promise<ReadonlyArray<string>>
  /** The rows this phone's own database holds. */
  rows: () => Promise<ReadonlyArray<string>>
  waiting: () => number
  storage: ReturnType<typeof inMemoryStorage>
}

async function phone(pairing: string | null): Promise<Phone> {
  const backend = await open()
  const storage = inMemoryStorage()
  const transport = fetchOf(backend)
  const own = createShelfClient("topik", (route, init) =>
    transport(`${BASE}${route}`, init)
  )
  if (own === undefined) throw new Error("no shelf")
  const id = pairing ?? "none"
  const copy = shelfCopy({
    key: "copy",
    storage: () => storage,
    ask: async () => ({
      kind: "answered",
      answer: await send("GET", "/shelf/topik"),
    }),
    heldAsIs: async () =>
      shelfHeldAsIs((await own.list()).items, readSent(storage, id)),
    inFront: () => true,
    pairing: () =>
      pairing === null ? { kind: "unpaired" } : { kind: "paired", id },
    watchPairing: () => (): void => undefined,
  })
  const shelf = shelfWithHome({
    own,
    storage: () => storage,
    pairing: () => Promise.resolve(pairing),
    copy,
    body: async (key) => {
      const answer = await send("GET", `/shelf/topik/${key}`)
      if (answer.status !== 200) throw new Error("not given")
      const body: unknown = JSON.parse(answer.body)
      return body
    },
    removal: (key) => (pairing === null ? null : removeEverywhere(key)),
  })
  return {
    shelf,
    removes: async (key): Promise<void> => {
      const row = (await shelf.list()).items.find((item) => item.key === key)
      await shelf.remove(key, row?.contentHash ?? "")
    },
    read: copy.refresh,
    sees: async () => (await shelf.list()).items.map((item) => item.key).sort(),
    rows: async () => (await everyKept(backend.context.db)).map((k) => k.key),
    waiting: () => removalsWaiting(storage, id),
    storage,
    drain: (): ReturnType<typeof drainHome> => {
      const nothing = (): Promise<{ going: []; onPhone: () => boolean }> =>
        Promise.resolve({ going: [], onPhone: () => true })
      return drainHome(send, {
        sendRemovals: (call, report) => sendRemovals(call, report, storage, id),
        read: async () => ({
          local: [],
          kept: await everyKept(backend.context.db),
        }),
        logGoing: () => Promise.resolve([]),
        studioGoing: () => Promise.resolve(NO_STUDIO),
        reflectionsGoing: () => [],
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
    // Neither phone took the other's into its own database.
    expect(await b.rows()).toEqual(["picnic"])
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
    await settle(a)
    // As an older build on the other phone did: home holds its item instead.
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
    expect(await a.rows()).toEqual(["cafe"])
    // A still has the row; keeping it again is a keep of its own.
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
