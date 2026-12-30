/**
 * One exchange with home: the outbox sent, home's record read back, and the
 * phone lets go of exactly what home answered with. Whatever ends it early
 * (a refusal, no answer, a stop) keeps on the phone everything home has not
 * confirmed.
 */
import type { AphSettings, Entry } from "@aph/lib/model"
import type { AphStore } from "@aph/lib/store"
import { createAphStore } from "@aph/lib/store"
import { EntrySchema, HOME_KEY, SettingsSchema } from "@aph/lib/stored"
import { exchangeWithHome as exchange, readFromHome } from "@aph/lib/sync"
import type { HomeCall } from "@some-ui/core-utils"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import { describe, expect, it, vi } from "vitest"

const SETTINGS: AphSettings = {
  checkpoints: [
    { id: "7", label: "7:00", minutes: 420, goal: 4100 },
    { id: "12", label: "12:00", minutes: 720, goal: 5100 },
  ],
  labels: ["no-bs"],
  step: 100,
  usualLow: 3000,
  usualHigh: 6500,
  tolerance: 100,
  since: "2026-10-01",
}

function entry(id: string, day: string): Entry {
  return {
    id,
    day,
    checkpoint: "7",
    time: null,
    mine: { value: 4300, approx: true },
    theirs: null,
    goal: 4100,
    labels: [],
    note: null,
    review: null,
  }
}

const ENTRIES = [
  entry("a", "2026-10-14"),
  entry("b", "2026-10-15"),
  entry("c", "2026-10-16"),
]

/** The exchange, under a pairing that stands unless `stands` says. */
const exchangeWithHome = (
  store: AphStore,
  send: HomeCall,
  stands = (): boolean => true
): ReturnType<typeof exchange> => exchange(store, send, stands)

class Stopped extends Error {}

/**
 * A home that keeps what it is sent, answering as paulgsc/server's
 * `handlers/aph.rs` does. It refuses the ids in `refuse`, and `fail` may
 * throw in place of the nth answer.
 */
function fakeHome(
  options: {
    refuse?: ReadonlySet<string>
    fail?: (n: number) => Error | null
  } = {}
): {
  send: HomeCall
  held: Map<string, Entry>
  settings: () => AphSettings | null
  requests: Array<string>
} {
  const held = new Map<string, Entry>()
  let settings: AphSettings | null = null
  const requests: Array<string> = []
  const answer = (
    status: number,
    body: unknown
  ): { status: number; body: string } => ({
    status,
    body: JSON.stringify(body),
  })
  const answering = (
    method: string,
    path: string,
    body: string | undefined
  ): { status: number; body: string } => {
    if (method === "GET" && path === "/aph") {
      return answer(200, { settings, entries: [...held.values()] })
    }
    if (path === "/aph/settings") {
      settings = SettingsSchema.parse(JSON.parse(body ?? "null"))
      return answer(200, { change: "kept", settings })
    }
    const id = decodeURIComponent(path.replace("/aph/entries/", ""))
    if (options.refuse?.has(id)) {
      return answer(422, {
        error: { details: { labels: ["another entry already stands plain"] } },
      })
    }
    const sent = EntrySchema.parse(JSON.parse(body ?? "null"))
    held.set(id, sent)
    return answer(200, { change: "kept", entry: sent })
  }
  const send: HomeCall = (method, path, body) => {
    const failure = options.fail?.(requests.length) ?? null
    requests.push(`${method} ${path}`)
    return failure === null
      ? Promise.resolve(
          answering(method, path, typeof body === "string" ? body : undefined)
        )
      : Promise.reject(failure)
  }
  return { send, held, settings: () => settings, requests }
}

function keptOnHome(): AphStore {
  const store = createAphStore(
    { settings: SETTINGS, entries: ENTRIES },
    memoryStorage()
  )
  expect(store.keepOnHome()).toBe(true)
  return store
}

describe("an exchange with home", () => {
  it("goes on from where it was stopped after each write, sending none twice (KAA1)", async () => {
    const store = keptOnHome()
    let left = 1
    const home = fakeHome({
      fail: () => (left === 0 ? new Stopped() : null),
    })
    const answered: Array<string> = []
    const send: HomeCall = async (method, path, body) => {
      const answer = await home.send(method, path, body)
      answered.push(`${method} ${path}`)
      if (method !== "GET") left -= 1
      return answer
    }
    let ended: unknown = null
    for (let runs = 0; runs < 10 && ended === null; runs += 1) {
      left = 1
      ended = await exchangeWithHome(store, send).catch((error: unknown) => {
        if (error instanceof Stopped) return null
        throw error
      })
    }
    expect(ended).toEqual({ kind: "synced" })
    expect(answered).toEqual([
      "PUT /aph/settings",
      "PUT /aph/entries/a",
      "PUT /aph/entries/b",
      "PUT /aph/entries/c",
      "GET /aph",
    ])
  })

  it("sends the outbox, reads home back, and lets go of what home holds", async () => {
    const store = keptOnHome()
    const home = fakeHome()
    expect(await exchangeWithHome(store, home.send)).toEqual({ kind: "synced" })
    expect(home.requests).toEqual([
      "PUT /aph/settings",
      "PUT /aph/entries/a",
      "PUT /aph/entries/b",
      "PUT /aph/entries/c",
      "GET /aph",
    ])
    expect(home.settings()).toEqual(SETTINGS)
    expect([...home.held.values()]).toEqual(ENTRIES)
    expect(store.outbox()).toEqual({ settings: null, entries: [], by: null })
    expect(store.where()).toMatchObject({ pulled: true, unsent: 0 })
    expect(store.get().entries).toEqual(ENTRIES)
  })

  it("keeps a refused entry on the phone, says why, and does not send it again unchanged", async () => {
    const store = keptOnHome()
    const home = fakeHome({ refuse: new Set(["b"]) })
    await exchangeWithHome(store, home.send)
    expect(store.where()).toMatchObject({
      unsent: 1,
      refused: [{ id: "b", why: "labels another entry already stands plain" }],
    })
    expect(store.get().entries.map((e) => e.id)).toEqual(["a", "c", "b"])

    home.requests.length = 0
    await exchangeWithHome(store, home.send)
    expect(home.requests).toEqual(["GET /aph"])
  })

  it("sends a refused entry again once under each other version of home, till home takes it (RFA1)", async () => {
    const storage = memoryStorage()
    const open = (): AphStore =>
      createAphStore({ settings: SETTINGS, entries: ENTRIES }, storage)
    const store = open()
    store.homeIs("43")
    store.keepOnHome()
    const old = fakeHome({ refuse: new Set(["b"]) })
    const offered = async (from: AphStore, home = old): Promise<number> => {
      home.requests.length = 0
      await exchangeWithHome(from, home.send)
      return home.requests.filter((asked) => asked.endsWith("/b")).length
    }
    expect(await offered(store)).toBe(1)
    const edits = (): unknown => {
      const where = store.where()
      return where.kind === "home" ? where.edits : null
    }
    const before = edits()
    store.homeIs("43")
    expect(edits()).toBe(before)
    expect(await offered(store)).toBe(0)
    // The app closed between: the version that refused it is kept with it.
    const again = open()
    again.homeIs("43")
    expect(await offered(again)).toBe(0)
    store.homeIs("44")
    // Whoever sends hears of it.
    expect(edits()).not.toBe(before)
    expect(store.where()).toMatchObject({ unsent: 1, refused: [] })
    expect(await offered(store)).toBe(1)
    expect(await offered(store)).toBe(0)
    store.homeIs("45")
    expect(await offered(store, fakeHome())).toBe(1)
    expect(store.where()).toMatchObject({ unsent: 0, refused: [] })
  })

  it("counts as refused by no version one heard while the send went on (RFA1)", async () => {
    const store = keptOnHome()
    store.homeIs("43")
    const old = fakeHome({ refuse: new Set(["b"]) })
    const edits = (): unknown => {
      const where = store.where()
      return where.kind === "home" ? where.edits : null
    }
    const before = edits()
    await exchangeWithHome(store, (method, path, body) => {
      if (path.endsWith("/c")) store.homeIs("44")
      return old.send(method, path, body)
    })
    expect(store.where()).toMatchObject({ unsent: 1, refused: [] })
    expect(store.outbox()?.entries.map((e) => e.id)).toEqual(["b"])
    // Whoever sends hears that it waits.
    expect(edits()).not.toBe(before)
  })

  it("opens a record kept before it named a version, its refusals to go again (RFA1)", async () => {
    const storage = memoryStorage()
    const store = createAphStore(
      { settings: SETTINGS, entries: ENTRIES },
      storage
    )
    store.keepOnHome()
    await exchangeWithHome(store, fakeHome({ refuse: new Set(["b"]) }).send)
    const kept: unknown = JSON.parse(storage.getItem(HOME_KEY) ?? "{}")
    const { refusedBy: _by, ...older } = Object(kept)
    storage.setItem(HOME_KEY, JSON.stringify(older))
    const opened = createAphStore({ settings: SETTINGS, entries: [] }, storage)
    expect(opened.where()).toMatchObject({ unsent: 1, refused: [{ id: "b" }] })
    opened.homeIs("43")
    expect(opened.outbox()?.entries.map((e) => e.id)).toEqual(["b"])
  })

  it("counts a refused entry among the unsent, beside one still waiting (WOR1)", async () => {
    const store = keptOnHome()
    const home = fakeHome({
      refuse: new Set(["b"]),
      fail: (n) => (n === 3 ? new Stopped() : null),
    })
    await expect(exchangeWithHome(store, home.send)).rejects.toBeInstanceOf(
      Stopped
    )
    expect(store.where()).toMatchObject({ unsent: 2, refused: [{ id: "b" }] })
  })

  it("lets go of nothing when home does not answer", async () => {
    const store = keptOnHome()
    const home = fakeHome({ fail: () => new Error("no route to host") })
    await expect(exchangeWithHome(store, home.send)).rejects.toThrow(
      "no route to host"
    )
    expect(store.outbox()).toEqual({
      settings: SETTINGS,
      entries: ENTRIES,
      by: null,
    })
  })

  it.each(["PUT", "GET"])(
    "lets go of nothing where the phone signed out before home's answer to a %s (LOA1)",
    async (last) => {
      const store = keptOnHome()
      const before = store.outbox()
      const home = fakeHome()
      let isPaired = true
      await exchangeWithHome(
        store,
        async (method, path, body) => {
          const answer = await home.send(method, path, body)
          if (method === last) isPaired = false
          return answer
        },
        () => isPaired
      )
      expect(before?.entries.length).toBeGreaterThan(0)
      expect(store.outbox()).toEqual(before)
    }
  )

  it("keeps what home confirmed before a stop, and the rest waiting", async () => {
    const store = keptOnHome()
    const home = fakeHome({ fail: (n) => (n === 3 ? new Stopped() : null) })
    await expect(exchangeWithHome(store, home.send)).rejects.toBeInstanceOf(
      Stopped
    )
    expect(store.outbox()).toEqual({
      settings: null,
      entries: [ENTRIES[2]],
      by: null,
    })
  })

  it("sends no entry when home refuses the settings, and still reads home's record (STEP1)", async () => {
    const store = keptOnHome()
    const home = fakeHome()
    const refusing: HomeCall = async (method, path, body) =>
      path === "/aph/settings"
        ? {
            status: 422,
            body: JSON.stringify({
              error: { details: { checkpoints: ["drops a checkpoint"] } },
            }),
          }
        : home.send(method, path, body)
    expect(await exchangeWithHome(store, refusing)).toEqual({
      kind: "failed",
      why: "home refused the settings: checkpoints drops a checkpoint",
    })
    expect(home.requests).toEqual(["GET /aph"])
    expect(store.outbox()?.entries).toEqual(ENTRIES)
  })

  it("STEP1: keeps the entries behind one home fails at, in order, and still reads home's record", async () => {
    const store = keptOnHome()
    const home = fakeHome()
    const [first] = ENTRIES
    const failing: HomeCall = (method, path, body) =>
      path === `/aph/entries/${encodeURIComponent(first?.id ?? "")}`
        ? Promise.resolve({ status: 500, body: "" })
        : home.send(method, path, body)
    expect(await exchangeWithHome(store, failing)).toEqual({
      kind: "failed",
      why: "an entry: home answered 500",
    })
    expect(home.requests).toEqual(["PUT /aph/settings", "GET /aph"])
    expect(store.outbox()?.entries).toEqual(ENTRIES)
  })

  it("says home forgot the phone, keeping everything", async () => {
    const store = keptOnHome()
    const forgot: HomeCall = () => Promise.resolve({ status: 401, body: "" })
    expect(await exchangeWithHome(store, forgot)).toEqual({
      kind: "forgotten",
    })
    expect(store.outbox()).toEqual({
      settings: SETTINGS,
      entries: ENTRIES,
      by: null,
    })
  })

  it("sends nothing for a record kept on this phone", async () => {
    const store = createAphStore(
      { settings: SETTINGS, entries: ENTRIES },
      memoryStorage()
    )
    const home = fakeHome()
    expect(await exchangeWithHome(store, home.send)).toEqual({ kind: "synced" })
    expect(home.requests).toEqual([])
  })
})

/**
 * **AR1: aph's screens show home's record while the drain waits.**
 *
 * - _Claim:_ aph's read while its screens are open (`readFromHome`, through
 *   www's `watchAphScreens`, beside the queue: HERD9) sends nothing, lays
 *   what this phone holds unsent over home's record, and never lays a record
 *   a send's receipt or another read overtook over what shows: it is asked
 *   for once more, by the read and by the lane's own exchange. So home's
 *   history shows before the lane's exchange has run, and never over a newer
 *   record.
 * - _Family:_ the outbox (empty, entries waiting, settings waiting) ×
 *   home's record (many entries, none) × aph kept on home or not yet × the
 *   link's drain idle or held by another lane's run × the read's answer
 *   landing before, between or after aph's own exchange's receipt and read,
 *   that exchange whole or ending part way.
 * - _Proof:_ this describe over the store (the late answer over an
 *   exchange, with entries and with settings waiting); apps/www
 *   `lib/home-link/__tests__/aph-read.test.ts` for the read going beside a
 *   drain run that is held; `components/__tests__/device-home-glyph.test.tsx`
 *   for aph's screens asking it once as they mount.
 * - _Tolerance:_ when it reads, and again, is HERD9's to say; until home has
 *   answered, the outbox alone is shown. A record is not asked for again
 *   within `FRESH_MS` though aph's screens closed between, so what another
 *   phone sent in those shows at the next pull. A read overtaken twice, the
 *   lane's included, shows nothing new until that lane's next run, a pull,
 *   or a read once `FRESH_MS` have passed. The time a pull gives as the last
 *   read is this read's; the lane's own may be later. Before aph is kept on
 *   home, which its lane's first run does in its turn, nothing of home's shows.
 */
describe("aph's read of home as its screens open (AR1)", () => {
  it("shows home's history with what waits laid over it, sending nothing", async () => {
    const home = fakeHome()
    // Home holds a's and b's day already; this phone kept c unsent.
    await exchangeWithHome(keptOnHome(), home.send)
    home.held.delete("c")
    const store = createAphStore(
      { settings: SETTINGS, entries: [] },
      memoryStorage()
    )
    expect(store.keepOnHome()).toBe(true)
    const before = home.requests.length
    expect(await readFromHome(store, home.send)).toEqual({ kind: "synced" })
    expect(home.requests.slice(before)).toEqual(["GET /aph"])
    expect(store.where()).toMatchObject({ pulled: true })
    expect(store.get().entries.map(({ id }) => id)).toEqual(["a", "b"])
  })

  it("lays the outbox over home's record", async () => {
    const home = fakeHome()
    const store = keptOnHome()
    home.held.set("z", entry("z", "2026-09-16"))
    await readFromHome(store, home.send)
    expect(
      store
        .get()
        .entries.map(({ id }) => id)
        .sort()
    ).toEqual(["a", "b", "c", "z"])
    // Still waiting: nothing was sent.
    expect(store.outbox()?.entries.map(({ id }) => id)).toEqual(["a", "b", "c"])
  })

  /**
   * The read's `GET /aph` answered before the lane's exchange, its answer
   * landing after the exchange's own receipt and read (the review of
   * c8f18c62): what it found is older than what shows, and is dropped.
   */
  async function lateRead(
    store: AphStore,
    home = fakeHome()
  ): Promise<ReturnType<typeof fakeHome>> {
    const held: { release: (() => void) | null } = { release: null }
    const late: HomeCall = async (method, path, body) => {
      const answer = await home.send(method, path, body)
      if (held.release === null)
        await new Promise<void>((resolve) => {
          held.release = resolve
        })
      return answer
    }
    const landed = readFromHome(store, late)
    // Home answered the read before anything was sent.
    await vi.waitFor(() => expect(held.release).not.toBeNull())
    expect(await exchangeWithHome(store, home.send)).toEqual({ kind: "synced" })
    held.release?.()
    await landed
    return home
  }

  it("drops a record read before the exchange and landing after it: no entry vanishes", async () => {
    const store = keptOnHome()
    await lateRead(store)
    expect(store.get().entries.map(({ id }) => id)).toEqual(["a", "b", "c"])
    expect(store.where()).toMatchObject({ pulled: true, unsent: 0 })
  })

  it("drops it too when the settings changed: home's new settings stand", async () => {
    const store = keptOnHome()
    // A first exchange, so home holds the settings; then one changed here.
    const home = fakeHome()
    await exchangeWithHome(store, home.send)
    expect(store.editSettings({ tolerance: 200 })).toBe(true)
    await lateRead(store, home)
    expect(home.settings()?.tolerance).toBe(200)
    expect(store.get().settings.tolerance).toBe(200)
    expect(store.outbox()?.settings ?? null).toBeNull()
  })

  it("asks once more where a send's receipt overtook it, so home's history shows though that send ended part way", async () => {
    const home = fakeHome()
    home.held.set("z", entry("z", "2026-09-16"))
    const store = keptOnHome()
    let isFirst = true
    const overtaken: HomeCall = async (method, path, body) => {
      const answer = await home.send(method, path, body)
      if (isFirst) {
        isFirst = false
        await exchangeWithHome(store, (how, to, what) =>
          to === "/aph" || to.endsWith("/b")
            ? Promise.reject(new Stopped())
            : home.send(how, to, what)
        ).catch(() => undefined)
      }
      return answer
    }
    expect(await readFromHome(store, overtaken)).toEqual({ kind: "synced" })
    expect(store.get().entries.map(({ id }) => id)).toContain("z")
    expect(store.where()).toMatchObject({ pulled: true })
  })

  it.each([
    ["once", ["y"]],
    ["twice", ["y", "z"]],
  ])(
    "the lane's own read, overtaken %s by another, never takes away what that one brought",
    async (_, theirs) => {
      const home = fakeHome()
      const store = keptOnHome()
      const coming = [...theirs]
      await exchangeWithHome(store, async (method, path, body) => {
        const answer = await home.send(method, path, body)
        const id = path === "/aph" ? coming.shift() : undefined
        if (id !== undefined) {
          // Another phone's, read by a pull while this answer is on its way.
          home.held.set(id, entry(id, id === "y" ? "2026-09-16" : "2026-09-17"))
          await readFromHome(store, home.send)
        }
        return answer
      })
      expect(store.get().entries.map(({ id }) => id)).toEqual(
        expect.arrayContaining(["a", "b", "c", ...theirs])
      )
      expect(store.where()).toMatchObject({ unsent: 0 })
    }
  )

  const lane: typeof readFromHome = (store, send) =>
    exchangeWithHome(store, send, () => true)

  it.each([
    ["the newer first, both beside the queue", 1, readFromHome, readFromHome],
    ["the older first, both beside the queue", 0, readFromHome, readFromHome],
    ["the newer first, the lane's own", 1, readFromHome, lane],
    ["the older first, the newer the lane's", 0, readFromHome, lane],
    ["the newer first, the older the lane's", 1, lane, readFromHome],
    ["the older first, the lane's own", 0, lane, readFromHome],
  ] as const)(
    "two answers landing together never leave the older one shown: %s",
    async (_, first, askOlder, askNewer) => {
      // Each head start, in promise steps, one may have on the other.
      for (let steps = 0; steps < 12; steps += 1) {
        const home = fakeHome()
        const store = keptOnHome()
        await exchangeWithHome(store, home.send)
        const landing: Array<() => void> = []
        const held: HomeCall = async (method, path, body) => {
          const answer = await home.send(method, path, body)
          await new Promise<void>((resolve) => landing.push(resolve))
          return answer
        }
        const older = askOlder(store, held)
        await vi.waitFor(() => expect(landing).toHaveLength(1))
        home.held.set("z", entry("z", "2026-09-16"))
        const newer = askNewer(store, held)
        await vi.waitFor(() => expect(landing).toHaveLength(2))
        landing[first]?.()
        for (let n = 0; n < steps; n += 1) await Promise.resolve()
        landing[1 - first]?.()
        await new Promise((resolve) => setTimeout(resolve, 0))
        // One asked for once more is let through as well.
        landing[2]?.()
        await Promise.all([older, newer])
        expect(store.get().entries.map(({ id }) => id)).toContain("z")
      }
    }
  )

  it("with nothing waiting, shows home's record and takes home's settings", async () => {
    const home = fakeHome()
    const store = keptOnHome()
    // An exchange empties the outbox; home's settings then change elsewhere.
    await exchangeWithHome(store, home.send)
    expect(store.outbox()).toEqual({ settings: null, entries: [], by: null })
    const elsewhere = { ...SETTINGS, tolerance: 300 }
    await home.send("PUT", "/aph/settings", JSON.stringify(elsewhere))
    home.held.set("z", entry("z", "2026-09-16"))
    expect(await readFromHome(store, home.send)).toEqual({ kind: "synced" })
    expect(store.get().settings.tolerance).toBe(300)
    expect(
      store
        .get()
        .entries.map(({ id }) => id)
        .sort()
    ).toEqual(["a", "b", "c", "z"])
  })

  it("with home holding nothing, shows only what waits here", async () => {
    const home = fakeHome()
    const store = keptOnHome()
    expect(await readFromHome(store, home.send)).toEqual({ kind: "synced" })
    expect(store.where()).toMatchObject({ pulled: true })
    expect(store.get().entries.map(({ id }) => id)).toEqual(["a", "b", "c"])
    expect(store.get().settings).toEqual(SETTINGS)
  })

  it("reads nothing before aph is kept on home", async () => {
    const home = fakeHome()
    const store = createAphStore(
      { settings: SETTINGS, entries: ENTRIES },
      memoryStorage()
    )
    expect(await readFromHome(store, home.send)).toEqual({ kind: "synced" })
    expect(home.requests).toEqual([])
  })
})
