import { queryClient } from "@/providers/tanstack-query"
/**
 * @vitest-environment jsdom
 *
 * SOL1 in the app's own wiring: its read of home's sessions
 * (`homeSessionsReads`), over the phone's own database, storage, query cache
 * and receipt, with the link and home alone stood in for.
 */
import { openNodeSqlite } from "@/test-support/node-sqlite-driver"
import { QueryObserver } from "@tanstack/react-query"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { openDeviceBackend } from "@/lib/device-backend/backend"
import type { DeviceBackend } from "@/lib/device-backend/interceptor"
import { createDeviceFetch } from "@/lib/device-backend/interceptor"
import {
  notePairingScope,
  rememberSent,
  readSent,
  sessionsHeld,
} from "@/lib/home-link/sent"
import { homeTransport } from "@/lib/home-link/sessions"
import {
  clearDurableFailure,
  writeDurableFailure,
} from "@/lib/intent/durable-failure"
import { pathCounts, storeEffect } from "@/lib/session-stop"
import {
  homeSessionsCopy,
  homeSessionsReads,
  studySessionsUnder,
} from "@/lib/study-sessions/home"
import { KEPT_HERE } from "@/lib/study-sessions/leave"
import { sessionsLeft } from "@/lib/study-sessions/left"
import {
  oneRemoval,
  SESSIONS_LET_GO_KEY,
  sessionsLetGo,
} from "@/lib/study-sessions/let-go"
import type { SessionRecord } from "@/lib/tenant"
import { RECEIPT_KEY } from "@/lib/tenant/copy-receipt"
import { createHttpSessionsRepository } from "@/lib/tenant/http-sessions-repository"
import { sessionKey, sessionsKey } from "@/lib/tenant/queries"
import type { SessionsStore } from "@/lib/tenant/sessions-repository"

import { finished } from "./leaving-phone"

const phone = vi.hoisted(
  (): {
    backend: DeviceBackend | null
    store: SessionsStore | null
    home: Array<unknown>
    under: string
    asked: number
  } => ({ backend: null, store: null, home: [], under: "p1", asked: 0 })
)

vi.mock("@/lib/home-link/index", () => ({
  pairing: (): unknown => ({ kind: "paired", id: phone.under }),
  homeLink: (): unknown => ({ subscribe: () => (): void => undefined }),
}))
vi.mock("@/lib/home-link/sessions-read", () => ({
  askStudySessions: (): Promise<unknown> => {
    phone.asked += 1
    return Promise.resolve({
      kind: "answered",
      answer: { status: 200, body: JSON.stringify(phone.home) },
    })
  },
}))
vi.mock("@/lib/device-backend/boot", () => ({
  deviceBackend: (): Promise<unknown> => Promise.resolve(phone.backend),
}))
vi.mock("@/lib/tenant/queries", () => ({
  sessionsKey: ["tenant", "sessions"],
  sessionKey: (id: string): ReadonlyArray<string> => ["tenant", "sessions", id],
  sessionsRepository: {
    list: (): Promise<Array<SessionRecord>> | undefined => phone.store?.list(),
  },
}))

/** The phone's own store, through its own `/sessions`. */
async function keep(
  store: SessionsStore,
  session: SessionRecord
): Promise<SessionRecord> {
  // The store names its own.
  const { id: _id, ...plan } = session
  const made = await store.create(plan)
  return store.update(made.id, {
    status: session.status,
    startedAt: session.startedAt,
    completedAt: session.completedAt,
    totalDurationMs: session.totalDurationMs,
  })
}

const names = async (): Promise<ReadonlyArray<string>> =>
  (await phone.store?.list())?.map(({ name }) => name) ?? []
let kept: Array<SessionRecord> = []
/** The note of what was let go by hand, never saved. */
const noteLost = (): void => {
  localStorage.setItem(
    SESSIONS_LET_GO_KEY,
    JSON.stringify({ whole: true, made: [] })
  )
}

beforeEach(async () => {
  localStorage.clear()
  queryClient.clear()
  Object.assign(phone, { under: "p1", asked: 0 })
  const backend = await openDeviceBackend(openNodeSqlite(), () =>
    Date.parse("2026-12-26T18:00:00Z")
  )
  phone.backend = backend
  const base = "https://phone.example/api/v1"
  const store = createHttpSessionsRepository(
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
  kept = []
  for (let i = 0; i < KEPT_HERE + 1; i += 1)
    kept.push(await keep(store, finished(`s${String(i)}`, i * 20)))
  phone.home = kept.map((s) => ({ ...s, updatedAt: "2026-12-27T00:00:00Z" }))
  localStorage.setItem(
    RECEIPT_KEY,
    JSON.stringify(
      Object.fromEntries(
        kept.map(({ id }) => [id, [{ remoteId: id, complete: true }]])
      )
    )
  )
  rememberSent(localStorage, readSent(localStorage, "p1"), {
    sessions: sessionsHeld(kept),
  })
})
afterEach(() => {
  vi.useRealTimers()
})

it("lets the oldest leave the phone's own store on the study screens' one read, and tells the lists", async () => {
  queryClient.setQueryData(sessionsKey, kept)
  await homeSessionsReads.refresh()
  expect(phone.asked).toBe(1)
  expect(await names()).toHaveLength(KEPT_HERE)
  expect(await names()).not.toContain("s0")
  expect(queryClient.getQueryState(sessionsKey)?.isInvalidated).toBe(true)
  const shown = studySessionsUnder(
    (await phone.store?.list()) ?? [],
    homeSessionsCopy(),
    { kind: "paired", id: "p1" },
    await sessionsLeft.every()
  )
  expect(shown.sessions).toHaveLength(KEPT_HERE + 1)
  expect([...shown.left]).toEqual([kept[0].id])
  // Its receipt went with it, and the others' stayed.
  const receipt: unknown = JSON.parse(localStorage.getItem(RECEIPT_KEY) ?? "")
  expect(receipt).not.toHaveProperty(kept[0].id)
  expect(receipt).toHaveProperty(kept[1].id)
})

it("keeps one home doesn't list, or lists otherwise", async () => {
  for (const home of [
    phone.home.slice(1),
    [{ ...kept[0], name: "renamed" }, ...phone.home.slice(1)],
    [{ ...kept[0], scenes: [] }, ...phone.home.slice(1)],
  ]) {
    phone.home = home
    await homeSessionsReads.refresh()
    expect(await names()).toHaveLength(KEPT_HERE + 1)
  }
})

it("keeps one whose page is open or was just now, whose save failed, or finished today", async () => {
  const [{ id }] = kept
  const stop = new QueryObserver(queryClient, {
    queryKey: sessionKey(id),
    queryFn: (): Promise<SessionRecord> => Promise.resolve(kept[0]),
  }).subscribe(() => undefined)
  await homeSessionsReads.refresh()
  expect(await names()).toContain("s0")
  // Closed, a change made there may be saved yet.
  stop()
  await homeSessionsReads.refresh()
  expect(await names()).toContain("s0")
  queryClient.removeQueries({ queryKey: sessionKey(id) })

  writeDurableFailure(id, { kind: "unreachable", summary: "not saved" })
  await homeSessionsReads.refresh()
  expect(await names()).toContain("s0")
  clearDurableFailure(id)

  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse(kept[0].createdAt) })
  await homeSessionsReads.refresh()
  expect(await names()).toContain("s0")
  vi.useRealTimers()

  await homeSessionsReads.refresh()
  expect(await names()).not.toContain("s0")
})

it("keeps the row where the phone's store fails as it goes, and lets it go at the next read", async () => {
  const { backend } = phone
  phone.backend = null
  await homeSessionsReads.refresh()
  expect(await names()).toHaveLength(KEPT_HERE + 1)
  phone.backend = backend
  await homeSessionsReads.refresh()
  expect(await names()).toHaveLength(KEPT_HERE)
})

it("exports one that left, asks home once for it where its copy was lost, and lets it go by hand", async () => {
  await homeSessionsReads.refresh()
  const { hideLeft, ownStudySessions, leftSession } =
    await import("@/lib/study-sessions/own")
  const all = await ownStudySessions()
  expect(all.sessions.map(({ name }) => name).at(-1)).toBe("s0")
  expect(all).toMatchObject({ lacking: 0 })
  expect(phone.asked).toBe(1)
  // Paired with a home that has none of it: missing, whatever it answers.
  const there = phone.home
  Object.assign(phone, { under: "p2", home: [] })
  expect(await ownStudySessions()).toMatchObject({ lacking: 1 })
  // With the first again, under a pairing of its own.
  Object.assign(phone, { under: "p3", home: there })
  const again = await ownStudySessions()
  expect(again.lacking).toBe(0)
  expect(again.sessions).toHaveLength(KEPT_HERE + 1)
  await homeSessionsReads.refresh()
  const { id } = kept[0]
  expect(await leftSession(id)).toMatchObject({ name: "s0" })
  const left = await leftSession(id)
  if (left === null) throw new Error("not one that left")
  // The phone's store failing leaves it as it was, and a second tap lets it go.
  const { backend } = phone
  phone.backend = null
  expect(await hideLeft(left)).toBe(false)
  phone.backend = backend
  expect(await leftSession(id)).not.toBeNull()
  expect(await hideLeft(left)).toBe(true)
  expect(await leftSession(id)).toBeNull()
  // Killed right after, the page's storage put back without the note of it.
  noteLost()
  expect(await leftSession(id)).toBeNull()
  await homeSessionsReads.refresh()
  expect((await ownStudySessions()).sessions).toHaveLength(KEPT_HERE)
})

it("knows its home again by its address and account, and says nothing of one gone from it", async () => {
  notePairingScope(localStorage, "p1", "https://home#me")
  await homeSessionsReads.refresh()
  notePairingScope(localStorage, "p2", "https://home#me")
  Object.assign(phone, { under: "p2", home: phone.home.slice(1) })
  await homeSessionsReads.refresh()
  expect(await sessionsLeft.every()).toMatchObject([
    { pairing: "p2", listed: false },
  ])
})

it("names what is noted around one that left by when it was made, which its row can't say any more", async () => {
  storeEffect({ kind: "count", sessionId: kept[0].id, path: "opens" })
  await homeSessionsReads.refresh()
  expect(await names()).toHaveLength(KEPT_HERE)
  expect(pathCounts(kept[0].id)).toMatchObject({
    sessionCreatedAt: kept[0].createdAt,
    homeSessionIds: [kept[0].id],
  })
})

it("lets one that left go by hand in its turn, after a removal under way", async () => {
  await homeSessionsReads.refresh()
  const { hideLeft, leftSession } = await import("@/lib/study-sessions/own")
  const left = await leftSession(kept[0].id)
  if (left === null) throw new Error("none left")
  let end: () => void = () => undefined
  const first = oneRemoval(
    () =>
      new Promise<void>((done) => {
        end = done
      })
  )
  const hidden = hideLeft(left)
  await Promise.resolve()
  expect(sessionsLetGo(localStorage).made).toEqual([])
  end()
  await first
  expect(await hidden).toBe(true)
  expect(sessionsLetGo(localStorage).made).toHaveLength(1)
})

it("lets none go once the phone is paired anew while it waits its turn (LOA1)", async () => {
  let end: () => void = () => undefined
  const first = oneRemoval(
    () =>
      new Promise<void>((done) => {
        end = done
      })
  )
  const read = homeSessionsReads.refresh()
  await new Promise((done) => {
    setTimeout(done, 50)
  })
  phone.under = "p2"
  end()
  await Promise.all([first, read])
  expect(await names()).toHaveLength(KEPT_HERE + 1)
})

it("counts one let go by hand that left on its own meanwhile as gone, and keeps it off the list", async () => {
  await homeSessionsReads.refresh()
  const { letGoUnchanged } = await import("@/lib/home-link/let-go")
  // Home read both back for the person before the one left.
  expect(await letGoUnchanged([kept[0], kept[1]])).toBe(2)
  const { ownStudySessions } = await import("@/lib/study-sessions/own")
  const { sessions, lacking } = await ownStudySessions()
  expect(sessions.map(({ name }) => name)).not.toContain("s0")
  expect(lacking).toBe(0)
  // One changed since is here still.
  expect(await letGoUnchanged([{ ...kept[2], updatedAt: "older" }])).toBe(0)
})

it("keeps one while its write waits behind another, once the phone is paired anew, its page opened or its save failed", async () => {
  const [{ id }] = kept
  const db = phone.backend?.context.db
  if (db === undefined) throw new Error("no store")
  const meanwhile: ReadonlyArray<readonly [string, () => () => void]> = [
    [
      "paired anew",
      () => {
        phone.under = "p2"
        return () => {
          phone.under = "p1"
        }
      },
    ],
    [
      "its page opened",
      () => {
        queryClient.setQueryData(sessionKey(id), kept[0])
        return () => {
          queryClient.removeQueries({ queryKey: sessionKey(id) })
        }
      },
    ],
    [
      "its save failed",
      () => {
        writeDurableFailure(id, { kind: "unreachable", summary: "not saved" })
        return () => {
          clearDurableFailure(id)
        }
      },
    ],
  ]
  const real = db.transaction.bind(db)
  for (const [what, happens] of meanwhile) {
    const undo: Array<() => void> = []
    const waits = vi.spyOn(db, "transaction").mockImplementation((write) =>
      // Behind a write that takes a while.
      real(() => {
        if (undo.length === 0) undo.push(happens())
        return write()
      })
    )
    await homeSessionsReads.refresh()
    expect(waits, what).toHaveBeenCalled()
    waits.mockRestore()
    for (const back of undo) back()
    expect(await names(), what).toHaveLength(KEPT_HERE + 1)
  }
  await homeSessionsReads.refresh()
  expect(await names()).toHaveLength(KEPT_HERE)
})

it("exports all, and tells the lists, where a leaving read part-way through is undone", async () => {
  const db = phone.backend?.context.db
  if (db === undefined) throw new Error("no store")
  // The list, loading for the first time, slowly.
  const list = new QueryObserver(queryClient, {
    queryKey: sessionsKey,
    queryFn: async (): Promise<Array<SessionRecord>> => {
      const rows = (await phone.store?.list()) ?? []
      await new Promise((later) => {
        setTimeout(later, 60)
      })
      return rows
    },
  })
  let stop = (): void => undefined
  const { ownStudySessions } = await import("@/lib/study-sessions/own")
  const real = db.run.bind(db)
  const exports: Array<ReturnType<typeof ownStudySessions>> = []
  const run = vi.spyOn(db, "run").mockImplementation(async (sql, params) => {
    const done = await real(sql, params)
    if (exports.length === 0 && sql.startsWith("DELETE FROM sessions")) {
      // Its row is gone, and not yet for good, as the export is made.
      exports.push(ownStudySessions())
      stop = list.subscribe(() => undefined)
      await new Promise((later) => {
        setTimeout(later, 20)
      })
      phone.under = "p2"
    }
    return done
  })
  await homeSessionsReads.refresh()
  run.mockRestore()
  phone.under = "p1"
  expect(await names()).toHaveLength(KEPT_HERE + 1)
  await vi.waitFor(() => {
    expect(list.getCurrentResult().data).toHaveLength(KEPT_HERE + 1)
  })
  stop()
  const made = await Promise.all(exports)
  expect(
    made.map(({ sessions, lacking }) => ({ of: sessions.length, lacking }))
  ).toEqual([{ of: KEPT_HERE + 1, lacking: 0 }])
})
