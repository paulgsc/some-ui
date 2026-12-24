/**
 * Everything the phone stores stays within one budget
 * (`device-backend/storage`): a save that would cross it is refused and
 * nothing the person made is deleted to make room. Run against a budget set
 * at what the database holds, so the bound is reached with a few rows.
 */
import { openNodeSqlite } from "@/test-support/node-sqlite-driver"
import { roomForTake, setStorageRoom, withRoom } from "@some-ui/voice-capture"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { ShelfCache } from "@/lib/device-backend/shelf-cache"
import { shelfCache } from "@/lib/device-backend/shelf-cache"

import { openDeviceBackend } from "@/lib/device-backend/backend"
import {
  oldestRemovable,
  removeUnchanged,
} from "@/lib/device-backend/handlers/sessions"
import type { DeviceBackend } from "@/lib/device-backend/interceptor"
import type { SqlDriver } from "@/lib/device-backend/sql"
import { num, one } from "@/lib/device-backend/sql"
import type { StorageBudget } from "@/lib/device-backend/storage"
import {
  budgeted,
  databaseBytes,
  fitsBesides,
  onSaveRefused,
  OverBudgetError,
  roomOn,
} from "@/lib/device-backend/storage"

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.parse("2026-10-05T12:00:00Z")
/** Big enough that each session spans pages of its own. */
const BULK = "x".repeat(20_000)

let db: SqlDriver
let backend: DeviceBackend
let quota = Number.POSITIVE_INFINITY
const budget: StorageBudget = {
  get quotaBytes() {
    return quota
  },
}

afterEach(() => {
  vi.unstubAllGlobals()
})

beforeEach(async () => {
  quota = Number.POSITIVE_INFINITY
  db = openNodeSqlite()
  backend = await openDeviceBackend(db, () => NOW, budget)
})

function call(method: string, path: string, body?: unknown): Promise<Response> {
  return backend.router.handle(
    method,
    path,
    new URLSearchParams(),
    body === undefined ? "" : JSON.stringify(body),
    backend.context
  )
}

const bulky = {
  layoutMode: "basic",
  activities: [{ activityId: "topik", config: { note: BULK } }],
}

async function create(name: string): Promise<string> {
  const response = await call("POST", "/sessions", { name, ...bulky })
  expect(response.status).toBe(200)
  const created: unknown = await response.json()
  if (typeof created !== "object" || created === null || !("id" in created)) {
    throw new Error("no id")
  }
  return String(created.id)
}

async function finish(id: string, at: number): Promise<void> {
  const stamp = new Date(at).toISOString()
  await call("PATCH", `/sessions/${id}`, {
    status: "completed",
    startedAt: stamp,
    completedAt: stamp,
  })
}

async function names(): Promise<Array<string>> {
  const rows = await db.all("SELECT name FROM sessions ORDER BY name")
  return rows.map((row) => String(row.name))
}

describe("sessions at the budget", () => {
  it("refuses a save that grows the phone past it, deletes nothing, and says so", async () => {
    const old = await create("old")
    await finish(old, NOW - 30 * DAY)
    quota = await databaseBytes(db)
    const spared: Array<string | null> = []
    const stop = onSaveRefused((spare) => spared.push(spare))

    const created = await call("POST", "/sessions", { name: "new", ...bulky })
    const duplicated = await call("POST", `/sessions/${old}/duplicate`)
    const grown = await call("PATCH", `/sessions/${old}`, {
      activities: [{ activityId: "topik", config: { note: BULK + BULK } }],
    })
    stop()

    for (const response of [created, duplicated, grown]) {
      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({
        error: { code: "max_record_limit_exceeded" },
      })
    }
    // The refused save's own session is never the one offered for removal.
    expect(spared).toEqual([null, old, old])
    await expect(oldestRemovable(db, NOW, old)).resolves.toBeNull()
    expect(await names()).toEqual(["old"])
  })

  it("still saves what grows nothing, on a phone already over", async () => {
    const draft = await create("draft")
    quota = (await databaseBytes(db)) - 1
    const response = await call("PATCH", `/sessions/${draft}`, {
      name: "renamed",
    })
    expect(response.status).toBe(200)
    expect(await names()).toEqual(["renamed"])
  })

  it("offers the oldest finished session, never today's or an unfinished one", async () => {
    await finish(await create("today"), NOW)
    await create("draft")
    await expect(oldestRemovable(db, NOW)).resolves.toBeNull()

    await finish(await create("older"), NOW - 10 * DAY)
    await finish(await create("oldest"), NOW - 20 * DAY)

    await expect(oldestRemovable(db, NOW)).resolves.toMatchObject({
      name: "oldest",
    })
  })

  it("removes only a session still exactly as the destination got it", async () => {
    const kept = await create("kept")
    const gone = await create("gone")
    const stamps = await db.all("SELECT id, updated_at FROM sessions")
    const asOf = stamps.map((row) => ({
      id: String(row.id),
      updatedAt: String(row.updated_at),
    }))
    // `kept` was saved again after the destination got its copy.
    const stale = asOf.map((s) =>
      s.id === kept ? { ...s, updatedAt: "2020-01-01T00:00:00Z" } : s
    )
    await expect(removeUnchanged(db, stale)).resolves.toEqual([gone])
    expect(await names()).toEqual(["kept"])
    expect(gone).not.toBe(kept)
  })

  it("runs FULL auto-vacuum, a database made before it included", async () => {
    const mode = async (): Promise<number> => {
      const row = await one(db, "PRAGMA auto_vacuum")
      return row === null ? -1 : num(row, "auto_vacuum")
    }
    expect(await mode()).toBe(1)
    await db.exec("PRAGMA auto_vacuum = NONE")
    await db.exec("VACUUM")
    expect(await mode()).toBe(0)
    backend = await openDeviceBackend(db, () => NOW, budget)
    expect(await mode()).toBe(1)
  })
})

describe("one budget, shared with the WebView's storage", () => {
  const audio = (bytes: number) => (): Promise<number> => Promise.resolve(bytes)

  it("counts what the audio stores hold against a save, and reserves nothing", async () => {
    await db.exec("CREATE TABLE grow (x TEXT)")
    const write = async (): Promise<void> => {
      await db.run("INSERT INTO grow VALUES (?)", [BULK + BULK])
    }
    quota = (await databaseBytes(db)) + 200_000
    await expect(budgeted(db, budget, write, audio(0))).resolves.toBeUndefined()
    await expect(
      budgeted(db, budget, write, audio(200_000))
    ).rejects.toBeInstanceOf(OverBudgetError)
  })

  it("lets an audio write through while it fits, and asks to make room when not", async () => {
    quota = (await databaseBytes(db)) + 1_000
    const spared: Array<string | null> = []
    const stop = onSaveRefused((spare) => spared.push(spare))
    await expect(fitsBesides(db, budget, 600, audio(300))).resolves.toBe(true)
    await expect(fitsBesides(db, budget, 600, audio(500))).resolves.toBe(false)
    stop()
    expect(spared).toEqual([null])
  })

  it("refuses a take before it starts without offering anything up (FP1)", async () => {
    vi.stubGlobal("navigator", {
      storage: { estimate: () => Promise.resolve({ usage: 0 }) },
    })
    roomOn(() => Promise.resolve(db), budget)
    const spared: Array<string | null> = []
    const stop = onSaveRefused((spare) => spared.push(spare))
    quota = (await databaseBytes(db)) + 299_999
    expect(await roomForTake(60_000)).toBe(false)
    quota += 1
    expect(await roomForTake(60_000)).toBe(true)
    stop()
    setStorageRoom(null)
    expect(spared).toEqual([])
  })

  it("counts an audio write that settles while the WebView is measured", async () => {
    await db.exec("CREATE TABLE grow (x TEXT)")
    quota = (await databaseBytes(db)) + 200_000
    let settle: () => void = () => undefined
    const audioWrite = withRoom(
      200_000,
      () =>
        new Promise<void>((resolve) => {
          settle = resolve
        }),
      () => new Error("full")
    )
    vi.stubGlobal("navigator", {
      storage: {
        estimate: async (): Promise<StorageEstimate> => {
          settle()
          await audioWrite
          // Measured before the audio write's bytes landed.
          return { usage: 0 }
        },
      },
    })
    await Promise.resolve()
    await expect(
      budgeted(db, budget, async () => {
        await db.run("INSERT INTO grow VALUES (?)", [BULK])
      })
    ).rejects.toBeInstanceOf(OverBudgetError)
  })
})

describe("the shelf at the budget", () => {
  it("refuses a keep as a full phone, and asks to make room", async () => {
    expect((await call("PUT", "/shelf/topik/first", { BULK })).status).toBe(200)
    quota = await databaseBytes(db)
    let refused = 0
    const stop = onSaveRefused(() => (refused += 1))
    const second = await call("PUT", "/shelf/topik/second", { BULK })
    stop()
    expect(second.status).toBe(400)
    expect(refused).toBe(1)
    const kept = await db.all("SELECT key FROM learner_shelf")
    expect(kept.map((row) => row.key)).toEqual(["first"])
  })
})

describe("Korean's shelf cached from home (#4277)", () => {
  it("leaves on home what the phone, or the cache, has no room for", async () => {
    const item = (key: string): Parameters<ShelfCache["keep"]>[1] => ({
      key,
      contentHash: key,
      savedAt: "2026-12-23T09:00:00.000Z",
    })
    const cache = (quotaBytes: number): ShelfCache =>
      shelfCache(() => Promise.resolve({ db, budget: { quotaBytes } }))
    expect(await cache(1).keep("p1", item("big"), "x".repeat(50_000))).toBe(
      false
    )
    const roomy = cache(100 * 1024 * 1024)
    const body = "x".repeat(256 * 1024)
    for (let i = 0; i < 20; i += 1)
      expect(await roomy.keep("p1", item(`k${String(i)}`), body)).toBe(true)
    expect(await roomy.keep("p1", item("more"), body)).toBe(false)
    expect(await roomy.items("p1")).toHaveLength(20)
    // Another pairing's is not this one's.
    expect(await roomy.items("p2")).toEqual([])
  })
})

describe("the phone's copy of home's rounds, dropped", () => {
  it("goes at the start that reaches migration 7", async () => {
    // A phone at migration 6: home's rounds copied, and a round's runs and a
    // lesson's tag kept by the sync.
    await db.exec(`
      CREATE TABLE leetype_round (id TEXT PRIMARY KEY, body TEXT NOT NULL);
      CREATE TABLE leetype_round_witness (round_id TEXT NOT NULL REFERENCES leetype_round(id) ON DELETE CASCADE);
      CREATE TABLE leetype_round_run (round_id TEXT NOT NULL REFERENCES leetype_round(id) ON DELETE CASCADE);
      CREATE TABLE device_round_from_home (round_id TEXT PRIMARY KEY REFERENCES leetype_round(id) ON DELETE CASCADE);
      INSERT INTO leetype_round (id, body) VALUES ('home-round', '{}');
      INSERT INTO leetype_round_witness (round_id) VALUES ('home-round');
      INSERT INTO leetype_round_run (round_id) VALUES ('home-round');
      INSERT INTO device_round_from_home (round_id) VALUES ('home-round');
      INSERT INTO device_home_answer (url, etag, hash, body) VALUES
        ('http://home/leetype/rounds/home-round/runs', '"runs"', NULL, '{}'),
        ('http://home/curriculum/lesson-01', '"lesson"', 'abc', NULL);
      CREATE TABLE device_storage_notice (id INTEGER PRIMARY KEY);
      PRAGMA user_version = 6;
    `)

    backend = await openDeviceBackend(db, () => NOW, budget)

    const version = await one(db, "PRAGMA user_version")
    expect(version === null ? null : num(version, "user_version")).toBe(10)
    const left = await db.all(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND (name LIKE 'leetype_round%' OR name = 'device_round_from_home')"
    )
    expect(left).toEqual([])
    const answers = await db.all("SELECT url FROM device_home_answer")
    expect(answers).toEqual([{ url: "http://home/curriculum/lesson-01" }])
  })
})

describe("the phone's presence leases, dropped", () => {
  it("goes at the start that reaches migration 8", async () => {
    // A phone at migration 7, holding a lease nothing ever read.
    await db.exec(`
      CREATE TABLE presence_leases (subject_id TEXT NOT NULL, context_key TEXT NOT NULL, observed_at TEXT NOT NULL, PRIMARY KEY (subject_id, context_key));
      INSERT INTO presence_leases (subject_id, context_key, observed_at)
      VALUES ('device', 'session-01', '2026-12-01T00:00:00Z');
      CREATE TABLE device_storage_notice (id INTEGER PRIMARY KEY);
      PRAGMA user_version = 7;
    `)

    backend = await openDeviceBackend(db, () => NOW, budget)

    const version = await one(db, "PRAGMA user_version")
    expect(version === null ? null : num(version, "user_version")).toBe(10)
    const left = await db.all(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'presence_leases'"
    )
    expect(left).toEqual([])
  })
})

describe("the notice of rounds an earlier start removed, dropped", () => {
  it("goes at the start that reaches migration 9, one not shown included", async () => {
    await db.exec(`
      CREATE TABLE device_storage_notice (
          id     INTEGER PRIMARY KEY CHECK (id = 1),
          rounds INTEGER NOT NULL
      );
      INSERT INTO device_storage_notice (id, rounds) VALUES (1, 2);
      PRAGMA user_version = 8;
    `)

    backend = await openDeviceBackend(db, () => NOW, budget)

    const version = await one(db, "PRAGMA user_version")
    expect(version === null ? null : num(version, "user_version")).toBe(10)
    const left = await db.all(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'device_storage_notice'"
    )
    expect(left).toEqual([])
  })
})
