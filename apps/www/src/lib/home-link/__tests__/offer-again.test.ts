/**
 * SCF2 (#4243): a finish home lost to another phone's is offered again,
 * driven end to end: two phones set up from one backup, each with its own
 * storage, over the real copy, drain memory and read of home's sessions,
 * against one home (a device backend, which answers `/sessions` as
 * `file_host` does).
 */
import { openNodeSqlite } from "@/test-support/node-sqlite-driver"
import type { HomeCall } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import { beforeEach, describe, expect, it } from "vitest"

import { orderings } from "@/lib/clock/__tests__/world"
import { openDeviceBackend } from "@/lib/device-backend/backend"
import type { DeviceBackend } from "@/lib/device-backend/interceptor"
import { createDeviceFetch } from "@/lib/device-backend/interceptor"
import type { Pairing } from "@/lib/home-link/model"
import { offerAgain } from "@/lib/home-link/offer-again"
import {
  offeredIn,
  readSent,
  rememberSent,
  sessionsHeld,
  sessionsToSend,
} from "@/lib/home-link/sent"
import { homeTransport } from "@/lib/home-link/sessions"
import type { Asked } from "@/lib/home-link/while-busy"
import {
  heldAsIsOf,
  sessionsCopy,
  studySessions,
} from "@/lib/study-sessions/home"
import type { SessionRecord } from "@/lib/tenant"
import { RECEIPT_KEY } from "@/lib/tenant/copy-receipt"
import { createHttpSessionsRepository } from "@/lib/tenant/http-sessions-repository"
import { newSessionId } from "@/lib/tenant/session-id"
import { copySessionsTo } from "@/lib/tenant/sessions-copy"

const BASE = "https://home.example/api/v1"
const LOCAL = "session-on-both-phones00"

let backend: DeviceBackend
const send: HomeCall = async (method, path, given) => {
  const response = await createDeviceFetch(
    new URL(BASE),
    () => Promise.resolve(backend),
    () => Promise.reject(new TypeError("Failed to fetch"))
  )(`${BASE}${path}`, {
    method,
    ...(typeof given === "string"
      ? { body: given, headers: { "content-type": "application/json" } }
      : {}),
  })
  return { status: response.status, body: await response.text() }
}
const web = createHttpSessionsRepository(homeTransport(send))
const freshHome = async (): Promise<void> => {
  backend = await openDeviceBackend(openNodeSqlite(), () =>
    Date.parse("2026-12-23T18:00:00Z")
  )
}
beforeEach(freshHome)

/** The one session both phones hold, finished `minutes` after it was made. */
const finishedAfter = (minutes: number): SessionRecord => ({
  id: LOCAL,
  name: "Hangul",
  status: "completed",
  activities: [],
  scenes: [],
  layoutMode: "basic",
  totalDurationMs: 600_000,
  createdAt: "2026-12-23T09:00:00.000Z",
  startedAt: "2026-12-23T09:00:00.000Z",
  updatedAt: `2026-12-23T09:${String(minutes)}:00.000Z`,
  completedAt: `2026-12-23T09:${String(minutes)}:00.000Z`,
  finalElapsedMs: minutes * 60_000,
})
const A_RAN = 11
const B_RAN = 22

/** How long each session home lists ran, in minutes. */
const onHome = async (): Promise<Array<number>> =>
  (await web.list())
    .map((s) => (s.finalElapsedMs ?? 0) / 60_000)
    .sort((x, y) => x - y)
const deleteOnHome = async (minutes: number): Promise<void> => {
  for (const s of await web.list())
    if (s.finalElapsedMs === minutes * 60_000)
      await send("DELETE", `/sessions/${s.id}`)
}

type Phone = {
  own: Array<SessionRecord>
  storage: ReturnType<typeof inMemoryStorage>
  read: () => Promise<void>
  /** The Practice lane's sessions part; how many it copied. */
  run: () => Promise<number>
  sees: () => Array<number>
  asks: () => number
  /** Runs once, after home's next answer and before the phone hears it. */
  meanwhile: { now: (() => void | Promise<void>) | null }
  /** Runs once, as the phone reads its own sessions to look for a lost one. */
  looking: { now: (() => void) | null }
  /** A let go's copy, cut off as it sends its `cut`. */
  cutLetGo: (cut: "POST" | "PATCH", lands: boolean) => Promise<void>
}

function phone(
  own: Array<SessionRecord>,
  paired: { now: Pairing } = { now: { kind: "paired", id: "p-1" } }
): Phone {
  const storage = inMemoryStorage()
  const meanwhile: Phone["meanwhile"] = { now: null }
  const looking: Phone["looking"] = { now: null }
  const id = (): string => (paired.now.kind === "paired" ? paired.now.id : "")
  let asks = 0
  const copy = sessionsCopy({
    left: () => Promise.resolve([]),
    key: "copy",
    storage: () => storage,
    own: () => Promise.resolve([...own]),
    ask: async (): Promise<Asked> => {
      asks += 1
      const answer = await send("GET", "/sessions")
      const act = meanwhile.now
      meanwhile.now = null
      await act?.()
      return { kind: "answered", answer }
    },
    heard: (answer, under) =>
      offerAgain(answer, under, {
        own: () => {
          const act = looking.now
          looking.now = null
          act?.()
          return Promise.resolve([...own])
        },
        storage: () => storage,
        pairing: () => paired.now,
      }),
    heldAsIs: () => Promise.resolve(heldAsIsOf(own, readSent(storage, id()))),
    inFront: () => true,
    pairing: () => paired.now,
    watchPairing: () => (): void => undefined,
  })
  return {
    own,
    storage,
    meanwhile,
    looking,
    read: copy.refresh,
    asks: () => asks,
    sees: () =>
      studySessions(own, copy.docs(), readSent(storage, id()))
        .sessions.map((s) => (s.finalElapsedMs ?? 0) / 60_000)
        .sort((x, y) => x - y),
    cutLetGo: async (cut, lands): Promise<void> => {
      const { outcome } = await copySessionsTo(
        [...own],
        createHttpSessionsRepository(
          homeTransport(async (method, path, body) => {
            if (method !== cut) return send(method, path, body)
            if (lands) await send(method, path, body)
            throw new TypeError("Failed to fetch")
          })
        ),
        storage
      )
      expect(outcome.kind).toBe("partial")
    },
    run: async (): Promise<number> => {
      const going = sessionsToSend(own, readSent(storage, id()))
      const { outcome } = await copySessionsTo(
        going,
        createHttpSessionsRepository(homeTransport(send)),
        storage,
        offeredIn(going, readSent(storage, id()))
      )
      if (outcome.kind !== "copied") throw new Error(outcome.kind)
      rememberSent(storage, readSent(storage, id()), {
        sessions: sessionsHeld(going),
      })
      return outcome.copied
    },
  }
}

/**
 * Two phones that finished one session, B's written over A's on home, as a
 * build before SCF1 left them: one copy, under an id of home's (C2875 came
 * later), both receipts naming it, both remembering that home holds theirs.
 */
async function overwritten(paired?: { now: Pairing }): Promise<{
  a: Phone
  b: Phone
}> {
  const a = phone([finishedAfter(A_RAN)], paired)
  const b = phone([finishedAfter(B_RAN)])
  const id = newSessionId()
  await copySessionsTo([{ ...a.own[0], id }], web, inMemoryStorage())
  for (const p of [a, b])
    p.storage.setItem(
      RECEIPT_KEY,
      JSON.stringify({ [LOCAL]: [{ remoteId: id, complete: true }] })
    )
  await a.run()
  await overwrite(id, B_RAN)
  rememberSent(b.storage, readSent(b.storage, "p-1"), {
    sessions: sessionsHeld(b.own),
  })
  expect(await onHome()).toEqual([B_RAN])
  return { a, b }
}
async function overwrite(id: string, minutes: number): Promise<void> {
  const { completedAt, finalElapsedMs } = finishedAfter(minutes)
  await web.update(id, { completedAt, finalElapsedMs })
}

describe("SCF2: a finish home lost is offered again", () => {
  it("goes home beside the other's at the next run, and nothing goes from the read", async () => {
    const { a } = await overwritten()
    expect(await a.run()).toBe(0)
    await a.read()
    expect(await onHome()).toEqual([B_RAN])
    // Its own again on this phone, waiting to go.
    expect(a.sees()).toContain(A_RAN)
    expect(await a.run()).toBe(1)
    expect(await onHome()).toEqual([A_RAN, B_RAN])
  })

  it("settles at one record each, in every order of both phones' reads and runs", async () => {
    const steps = ["a reads", "a runs", "b reads", "b runs"] as const
    for (const order of orderings<(typeof steps)[number]>(steps)) {
      await freshHome()
      const { a, b } = await overwritten()
      const act = {
        "a reads": a.read,
        "a runs": a.run,
        "b reads": b.read,
        "b runs": b.run,
      }
      for (let round = 0; round < 2; round++)
        for (const step of order) await act[step]()
      const said = order.join(", ")
      expect(await onHome(), said).toEqual([A_RAN, B_RAN])
      const asked = a.asks() + b.asks()
      for (let round = 0; round < 3; round++) {
        await a.read()
        await b.read()
        expect(await a.run(), said).toBe(0)
        expect(await b.run(), said).toBe(0)
      }
      // One ask a read: nothing found, so nothing read again.
      expect(a.asks() + b.asks(), said).toBe(asked + 6)
      expect(await onHome(), said).toEqual([A_RAN, B_RAN])
    }
  })

  it("settles when both phones lost theirs to a third", async () => {
    const { a, b } = await overwritten()
    const [copy] = await web.list()
    await overwrite(copy.id, 33)
    for (let round = 0; round < 3; round++) {
      await a.read()
      await b.read()
      await a.run()
      await b.run()
    }
    expect(await onHome()).toEqual([A_RAN, B_RAN, 33])
  })

  it("goes once from two phones that hold the same finish, the second reading after", async () => {
    const { a } = await overwritten()
    const c = phone([finishedAfter(A_RAN)])
    c.storage.setItem(RECEIPT_KEY, a.storage.getItem(RECEIPT_KEY) ?? "")
    rememberSent(c.storage, readSent(c.storage, "p-1"), {
      sessions: sessionsHeld(c.own),
    })
    await a.read()
    await a.run()
    await c.read()
    expect(await c.run()).toBe(0)
    expect(await onHome()).toEqual([A_RAN, B_RAN])
  })

  it("takes the offer back once home lists the finish, sent by a phone that never read", async () => {
    const { a } = await overwritten()
    await a.read()
    const c = phone([finishedAfter(A_RAN)])
    c.storage.setItem(RECEIPT_KEY, a.storage.getItem(RECEIPT_KEY) ?? "")
    await c.run()
    await a.read()
    expect(await a.run()).toBe(0)
    expect(await onHome()).toEqual([A_RAN, B_RAN])
  })

  it("finishes a copy home lists as not finished, once", async () => {
    const a = phone([])
    const { completedAt: _, finalElapsedMs: __, ...rest } = finishedAfter(A_RAN)
    const paused: SessionRecord = { ...rest, status: "paused" }
    await copySessionsTo([paused], web, a.storage)
    // Finished and sent here; home then restored from before that.
    a.own.push(finishedAfter(A_RAN))
    rememberSent(a.storage, readSent(a.storage, "p-1"), {
      sessions: sessionsHeld(a.own),
    })
    await a.read()
    await a.run()
    await a.read()
    expect(await a.run()).toBe(0)
    expect(await onHome()).toEqual([A_RAN])
  })

  it("never repeats one whose finish names no instant", async () => {
    const a = phone([{ ...finishedAfter(A_RAN), completedAt: "nope" }])
    for (let round = 0; round < 3; round++) {
      await a.run()
      await a.read()
    }
    expect(await onHome()).toEqual([A_RAN])
  })

  it("goes once however many reads come before the run", async () => {
    const { a } = await overwritten()
    await a.read()
    await a.read()
    expect(await a.run()).toBe(1)
    expect(await a.run()).toBe(0)
    expect(await onHome()).toEqual([A_RAN, B_RAN])
  })

  it("offers again only when its second copy is written over too", async () => {
    const { a } = await overwritten()
    await a.read()
    await a.run()
    const mine = (await web.list()).find(
      (s) => s.finalElapsedMs === A_RAN * 60_000
    )
    await overwrite(mine?.id ?? "", 44)
    await a.read()
    await a.run()
    expect(await onHome()).toEqual([A_RAN, B_RAN, 44])
  })
})

describe("SCF2: never undoes the owner's delete on home", () => {
  it.each([
    ["its second copy", [A_RAN], [B_RAN]],
    ["the other phone's", [B_RAN], [A_RAN]],
    ["both", [A_RAN, B_RAN], []],
  ])("of %s, on either phone", async (_, deleted, left) => {
    const { a, b } = await overwritten()
    await a.read()
    await a.run()
    for (const minutes of deleted) await deleteOnHome(minutes)
    for (let round = 0; round < 2; round++)
      for (const p of [a, b]) {
        await p.read()
        expect(await p.run()).toBe(0)
      }
    expect(await onHome()).toEqual(left)
  })

  it.each(["before the read", "after the read", "after a second read"])(
    "of the session before the run, %s",
    async (when) => {
      const { a, b } = await overwritten()
      if (when !== "before the read") await a.read()
      await deleteOnHome(B_RAN)
      if (when === "after a second read") await a.read()
      for (let round = 0; round < 2; round++)
        for (const p of [a, b]) {
          expect(await p.run()).toBe(0)
          await p.read()
        }
      expect(await onHome()).toEqual([])
    }
  )

  it("hides it on the study list, marked or not", async () => {
    const { a } = await overwritten()
    await a.read()
    expect(a.sees()).toEqual([A_RAN, B_RAN])
    await deleteOnHome(B_RAN)
    await a.read()
    expect(a.sees()).toEqual([])
    expect(await a.run()).toBe(0)
    await a.read()
    expect(a.sees()).toEqual([])
  })

  it("still sends one changed before home was read, whose copy was deleted since", async () => {
    const { a } = await overwritten()
    a.own[0] = { ...a.own[0], updatedAt: "2026-12-23T12:00:00.000Z" }
    await a.read()
    await deleteOnHome(B_RAN)
    expect(await a.run()).toBe(1)
    expect(await onHome()).toEqual([A_RAN])
  })

  it("yet sends one changed since it was offered, as any change is sent", async () => {
    const { a } = await overwritten()
    await a.read()
    await deleteOnHome(B_RAN)
    a.own[0] = { ...a.own[0], updatedAt: "2026-12-23T12:00:00.000Z" }
    expect(await a.run()).toBe(1)
    expect(await onHome()).toEqual([A_RAN])
  })
})

describe("SCF2: what the receipt names and what moves while home answers", () => {
  it("offers past an earlier home's copy, which this one doesn't list", async () => {
    const { a } = await overwritten()
    const [copy] = await web.list()
    a.storage.setItem(
      RECEIPT_KEY,
      JSON.stringify({
        [LOCAL]: [
          { remoteId: "session-an-earlier-homes", complete: true },
          { remoteId: copy.id, complete: true },
        ],
      })
    )
    await a.read()
    expect(await a.run()).toBe(1)
  })

  it("offers nothing when it names no copy", async () => {
    const { a } = await overwritten()
    a.storage.setItem(RECEIPT_KEY, "{}")
    await a.read()
    expect(await a.run()).toBe(0)
  })

  it.each([
    ["POST", false],
    ["POST", true],
    ["PATCH", false],
    ["PATCH", true],
  ] as const)(
    "gives home the finish once after a let go cut off at its %s (landed: %s)",
    async (cut, lands) => {
      const { a } = await overwritten()
      await a.cutLetGo(cut, lands)
      for (let round = 0; round < 3; round++) {
        await a.read()
        await a.run()
      }
      expect(await onHome()).toEqual([A_RAN, B_RAN])
    }
  )

  it("offers only the one home lost, whatever else finished as it did", async () => {
    const { a } = await overwritten()
    // Finished as the lost one did, but another session; home holds it.
    const other = {
      ...finishedAfter(A_RAN),
      id: "session-another-of-the-same",
      createdAt: "2026-12-23T08:00:00.000Z",
    }
    a.own.push(other)
    await a.run()
    await a.read()
    expect(await a.run()).toBe(1)
    expect(await onHome()).toEqual([A_RAN, A_RAN, B_RAN])
  })

  it("offers nothing when the phone can't read its own, and finds it next time", async () => {
    const { a } = await overwritten()
    a.looking.now = (): void => {
      throw new Error("the store is closed")
    }
    await a.read()
    expect(await a.run()).toBe(0)
    await a.read()
    expect(await a.run()).toBe(1)
  })

  it.each(["meanwhile", "looking"] as const)(
    "offers nothing once the pairing it read under has gone (%s)",
    async (moment) => {
      const paired: { now: Pairing } = { now: { kind: "paired", id: "p-1" } }
      const { a } = await overwritten(paired)
      a[moment].now = (): void => {
        paired.now = { kind: "paired", id: "p-2" }
      }
      await a.read()
      paired.now = { kind: "paired", id: "p-1" }
      expect(await a.run()).toBe(0)
    }
  )

  it("offers nothing of a session sent again while home answered", async () => {
    const { a } = await overwritten()
    await a.read()
    // This answer lacks the copy the run makes before it is heard.
    a.meanwhile.now = async (): Promise<void> => {
      await a.run()
    }
    await a.read()
    expect(await a.run()).toBe(0)
    expect(await onHome()).toEqual([A_RAN, B_RAN])
  })

  it("offers nothing of a session let go while home answered", async () => {
    const { a } = await overwritten()
    a.meanwhile.now = (): void => {
      a.own.length = 0
    }
    await a.read()
    expect(await a.run()).toBe(0)
    expect(readSent(a.storage, "p-1").sessions).toHaveProperty(LOCAL)
  })

  it("stops when the phone is too full to forget, and finds it at the next read", async () => {
    const { a } = await overwritten()
    const keep = a.storage.setItem.bind(a.storage)
    a.storage.setItem = (): void => {
      throw new DOMException("full", "QuotaExceededError")
    }
    await a.read()
    expect(a.asks()).toBe(1)
    a.storage.setItem = keep
    await a.read()
    expect(await a.run()).toBe(1)
  })
})
