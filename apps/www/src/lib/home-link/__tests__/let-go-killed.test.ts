/**
 * @vitest-environment jsdom
 *
 * SLG1: a finished study session let go by hand stays gone from this phone's
 * screens wherever the app is killed, over the phone's own database, whose
 * every write is kept, and its page storage, which a kill puts back as the
 * system last saved it. Home and the link alone are stood in for.
 */
import { openNodeSqlite } from "@/test-support/node-sqlite-driver"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { openDeviceBackend } from "@/lib/device-backend/backend"
import type { DeviceBackend } from "@/lib/device-backend/interceptor"
import { createDeviceFetch } from "@/lib/device-backend/interceptor"
import type { Leaving } from "@/lib/device-backend/sessions-left"
import { everyLeft, leaveUnchanged } from "@/lib/device-backend/sessions-left"
import type { SqlDriver } from "@/lib/device-backend/sql"
import { DeviceStorageError } from "@/lib/device-backend/sql"
import { deleteHere, letGoUnchanged } from "@/lib/home-link/let-go"
import { homeTransport } from "@/lib/home-link/sessions"
import {
  readDurableFailure,
  writeDurableFailure,
} from "@/lib/intent/durable-failure"
import { mapFileHostError } from "@/lib/intent/errors"
import { studySessionsUnder } from "@/lib/study-sessions/home"
import { fillLetGo, sessionsLetGo } from "@/lib/study-sessions/let-go"
import type { SessionRecord } from "@/lib/tenant"
import { readReceipt, RECEIPT_KEY } from "@/lib/tenant/copy-receipt"
import { createHttpSessionsRepository } from "@/lib/tenant/http-sessions-repository"
import type { SessionsStore } from "@/lib/tenant/sessions-repository"

type Phone = {
  backend: DeviceBackend | null
  store: SessionsStore | null
}
const phone = vi.hoisted((): Phone => ({ backend: null, store: null }))

vi.mock("@/lib/home-link/index", () => ({
  pairing: (): unknown => ({ kind: "paired", id: "p1" }),
  homeLink: (): unknown => ({ subscribe: () => (): void => undefined }),
}))
vi.mock("@/lib/device-backend/boot", () => ({
  deviceBackend: (): Promise<unknown> => Promise.resolve(phone.backend),
}))
vi.mock("@/lib/tenant/queries", () => ({
  sessionsKey: ["tenant", "sessions"],
  sessionKey: (id: string): ReadonlyArray<string> => ["tenant", "sessions", id],
  sessionsRepository: {
    list: (): Promise<Array<SessionRecord>> | undefined => phone.store?.list(),
    get: (id: string): Promise<SessionRecord | null> | undefined =>
      phone.store?.get(id),
  },
}))

let db: SqlDriver
let store: SessionsStore
/** How many of the database's writes still run before the app is killed. */
let writes = Infinity

async function make(
  name: string,
  status: SessionRecord["status"] = "completed"
): Promise<SessionRecord> {
  const made = await store.create({
    name,
    activities: [],
    scenes: [],
    layoutMode: "basic",
  })
  // The store dates each by its clock: apart, as any two are.
  const createdAt = new Date(
    Date.UTC(2026, 11, 20, 8, name.charCodeAt(0))
  ).toISOString()
  await db.run("UPDATE sessions SET created_at = ? WHERE id = ?", [
    createdAt,
    made.id,
  ])
  return store.update(made.id, {
    status,
    startedAt: createdAt,
    ...(status === "completed" ? { completedAt: "2026-12-20T18:00:00Z" } : {}),
  })
}

beforeEach(async () => {
  localStorage.clear()
  vi.restoreAllMocks()
  writes = Infinity
  const real = openNodeSqlite()
  db = {
    ...real,
    run: (sql, params): Promise<{ changes: number }> => {
      if (writes <= 0) return Promise.reject(new Error("killed"))
      writes -= 1
      return real.run(sql, params)
    },
  }
  const backend = await openDeviceBackend(db, () =>
    Date.parse("2026-12-26T18:00:00Z")
  )
  phone.backend = backend
  const base = "https://phone.example/api/v1"
  store = createHttpSessionsRepository(
    homeTransport(async (method, path, given) => {
      const response = await createDeviceFetch(
        new URL(base),
        () => Promise.resolve(backend),
        () => Promise.reject(new TypeError("Failed to fetch"))
      )(`${base}${path}`, {
        method,
        ...(typeof given === "string"
          ? { body: given, headers: { "content-type": "application/json" } }
          : {}),
      })
      return { status: response.status, body: await response.text() }
    })
  )
  phone.store = store
  // The record of what was let go before it is whole, as a read of home's leaves it.
  fillLetGo(localStorage, [], null)
})

/** The page's storage as it is now, put back by what it returns. */
function saved(): () => void {
  const was = Object.entries({ ...localStorage })
  return (): void => {
    localStorage.clear()
    for (const [key, value] of was) localStorage.setItem(key, String(value))
  }
}

/** What a study screen shows, home holding all of `home`: this phone's rows, and those shown from home. */
async function shows(home: ReadonlyArray<SessionRecord>): Promise<{
  rows: ReadonlyArray<string>
  fromHome: ReadonlyArray<string>
  missing: number
}> {
  const own = await store.list()
  const view = studySessionsUnder(
    own,
    { held: home.map((s) => ({ ...s })), over: {} },
    { kind: "paired", id: "p1" },
    await everyLeft(db)
  )
  const { fromHome, sessions } = view
  return {
    rows: own.map(({ name }) => name).sort(),
    fromHome: sessions.flatMap(({ id, name }) =>
      fromHome.has(id) ? [name] : []
    ),
    missing: view.missing.size,
  }
}

const full = (): void => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("quota")
  })
}

const leaving = (s: SessionRecord): Leaving => ({
  id: s.id,
  homeId: s.id,
  createdAt: s.createdAt,
  completedAt: s.completedAt ?? null,
  updatedAt: s.updatedAt,
})

const WAYS: ReadonlyArray<
  [string, (all: ReadonlyArray<SessionRecord>) => Promise<unknown>]
> = [
  ["on home's word", letGoUnchanged],
  [
    "on a phone that isn't paired",
    async (all): Promise<void> => {
      for (const { id } of all) await deleteHere(id)
    },
  ],
]

describe.each(WAYS)("SLG1: let go %s", (_way, letGo) => {
  it("shows from home nowhere, killed at any write of it", async () => {
    let atOnce = 0
    let after = 0
    // Two rows, each some writes: past the last, it all went through.
    for (let at = 0; at < 12; at += 1) {
      const all = [
        await make(String.fromCharCode(65 + at)),
        await make(String.fromCharCode(97 + at)),
      ]
      const before = (await store.list()).length
      const kill = saved()
      writes = at
      await letGo(all).catch(() => undefined)
      const isKilled = writes <= 0
      writes = Infinity
      kill()
      const { fromHome, missing } = await shows(all)
      expect(fromHome, `killed at write ${String(at)}`).toEqual([])
      expect(missing).toBe(0)
      const gone = before - (await store.list()).length
      if (gone === 0) atOnce += 1
      if (!isKilled) {
        expect(gone).toBe(2)
        after += 1
      }
    }
    // Both ends were reached: undone whole, and gone for good.
    expect(atOnce).toBeGreaterThan(0)
    expect(after).toBeGreaterThan(0)
  })

  it("goes, and stays gone, with no room in the page's storage", async () => {
    const one = await make("one")
    full()
    await letGo([one])
    expect(sessionsLetGo(localStorage).made).toEqual([])
    expect(await shows([one])).toEqual({ rows: [], fromHome: [], missing: 0 })
  })

  it("stays gone where it had left on its own, killed right after", async () => {
    const one = await make("one")
    const home = { pairing: "p1", scope: null }
    await leaveUnchanged(db, [leaving(one)], home, () => true)
    expect((await shows([one])).fromHome).toEqual(["one"])
    const kill = saved()
    await letGo([one])
    kill()
    expect(await shows([one])).toEqual({ rows: [], fromHome: [], missing: 0 })
  })

  it("clears its failed save and its copy's receipt with it (SL1)", async () => {
    const one = await make("one")
    writeDurableFailure(one.id, {
      kind: "unknown",
      summary: "not saved",
    })
    localStorage.setItem(
      RECEIPT_KEY,
      JSON.stringify({ [one.id]: [{ remoteId: "at-home", complete: true }] })
    )
    await letGo([one])
    expect(readDurableFailure(one.id)).toBeNull()
    expect(readReceipt(localStorage)).toEqual({})
  })

  it("notes none that isn't finished", async () => {
    await letGo([await make("draft", "paused")])
    expect(await store.list()).toEqual([])
    expect(await everyLeft(db)).toEqual([])
    expect(sessionsLetGo(localStorage).made).toEqual([])
  })
})

it("SLG1: keeps one saved since home read it, and one it couldn't delete, noting neither", async () => {
  const [changed, stuck] = [await make("changed"), await make("stuck")]
  expect(await letGoUnchanged([{ ...changed, updatedAt: "older" }])).toBe(0)
  writes = 0
  await expect(letGoUnchanged([stuck])).rejects.toThrow("killed")
  await expect(deleteHere(stuck.id)).rejects.toThrow("killed")
  writes = Infinity
  expect(await store.list()).toHaveLength(2)
  expect(await everyLeft(db)).toEqual([])
  expect(sessionsLetGo(localStorage).made).toEqual([])
})

it("says the phone's storage failed where a delete of its own doesn't finish", async () => {
  const one = await make("one")
  vi.spyOn(db, "run").mockRejectedValue(
    new DeviceStorageError({
      kind: "unreachable",
      retryable: true,
      summary: "timed out",
      cause: null,
    })
  )
  const failed: unknown = await deleteHere(one.id).catch(
    (error: unknown) => error
  )
  expect(mapFileHostError(failed).summary).toContain("This phone's storage")
})

it("SLG1: deletes one from a phone that isn't paired as it is by then", async () => {
  const one = await make("one")
  phone.store = {
    ...store,
    // Saved again right after it was read.
    get: async (id): Promise<SessionRecord | null> => {
      const read = await store.get(id)
      await db.run("UPDATE sessions SET updated_at = ? WHERE id = ?", [
        "2026-12-26T19:00:00Z",
        id,
      ])
      return read
    },
  }
  await deleteHere(one.id)
  expect(await store.list()).toEqual([])
  expect(await everyLeft(db)).toMatchObject([{ id: one.id, letGo: true }])
})
