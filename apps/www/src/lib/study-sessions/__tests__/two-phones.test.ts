/**
 * HOME-STATE HS3 (#4050), study sessions: two phones, each with its own
 * store, its own storage and its own link, against one home (a second device
 * backend, which answers `/sessions` as `file_host` does). What one phone
 * finished shows on the other at its next read; a deletion on home holds on
 * both, whichever order the writes, sends, deletes and reads come in; a
 * session not sent yet, or changed since, is never hidden by a read; one let
 * go stays gone from the phone it left; and no phone's own store is touched.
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
import {
  readSent,
  rememberHeld,
  rememberSent,
  sessionsHeld,
  sessionsToSend,
} from "@/lib/home-link/sent"
import { homeTransport } from "@/lib/home-link/sessions"
import type { Asked } from "@/lib/home-link/while-busy"
import type { StudySessions } from "@/lib/study-sessions/home"
import {
  heldAsIsOf,
  sessionsCopy,
  studySessions,
} from "@/lib/study-sessions/home"
import type { SessionRecord } from "@/lib/tenant"
import { createHttpSessionsRepository } from "@/lib/tenant/http-sessions-repository"
import { copySessionsTo } from "@/lib/tenant/sessions-copy"

const BASE = "https://home.example/api/v1"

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
/** Home as the web's study list writes it. */
const web = createHttpSessionsRepository(homeTransport(send))
const onHome = async (name: string): Promise<SessionRecord | undefined> =>
  (await web.list()).find((s) => s.name === name)
/** The web's delete, which the phone never sends. */
const deleteOnHome = async (name: string): Promise<void> => {
  const there = await onHome(name)
  if (there !== undefined) await send("DELETE", `/sessions/${there.id}`)
}

beforeEach(async () => {
  backend = await openDeviceBackend(openNodeSqlite(), () =>
    Date.parse("2026-12-23T18:00:00Z")
  )
})

/** A session named `name`, made at `minute` past nine, as a phone keeps it. */
function made(
  name: string,
  minute = 0,
  status: SessionRecord["status"] = "completed"
): SessionRecord {
  const at = (m: number): string =>
    `2026-12-23T09:${String(m).padStart(2, "0")}:00.000Z`
  return {
    id: `session-${name.padEnd(16, "0")}`,
    name,
    status,
    activities: [],
    scenes: [],
    layoutMode: "basic",
    totalDurationMs: 600_000,
    createdAt: at(minute),
    updatedAt: at(minute + 10),
    ...(status === "completed"
      ? { startedAt: at(minute), completedAt: at(minute + 10) }
      : {}),
  }
}

type Phone = {
  own: Array<SessionRecord>
  /** The drain's sessions part (`home-link/drain`). */
  send: () => Promise<void>
  read: () => Promise<void>
  sees: () => ReadonlyArray<string>
  view: () => StudySessions
  /** Holds home's next answer, asked now, until the returned release. */
  slow: () => { asked: Promise<void>; release: () => void }
  storage: ReturnType<typeof inMemoryStorage>
}

function phone(
  name: string,
  paired: { now: Pairing } = { now: { kind: "paired", id: `${name}-1` } },
  away = { now: false }
): Phone {
  const storage = inMemoryStorage()
  const own: Array<SessionRecord> = []
  const pairingId = (): string =>
    paired.now.kind === "paired" ? paired.now.id : ""
  const sent = (): ReturnType<typeof readSent> => readSent(storage, pairingId())
  let gate: { asked: () => void; open: Promise<void> } | null = null
  const copy = sessionsCopy({
    key: `${name}:copy`,
    storage: () => storage,
    ask: async (): Promise<Asked> => {
      if (away.now) return { kind: "unreachable" }
      const answer = await send("GET", "/sessions")
      const waits = gate
      gate = null
      waits?.asked()
      await waits?.open
      return { kind: "answered", answer }
    },
    heldAsIs: () => Promise.resolve(heldAsIsOf(own, sent())),
    inFront: () => true,
    pairing: () => paired.now,
    watchPairing: () => (): void => undefined,
  })
  const view = (): StudySessions => studySessions(own, copy.docs(), sent())
  return {
    own,
    storage,
    view,
    read: copy.refresh,
    sees: () =>
      view()
        .sessions.map((s) => s.name)
        .sort(),
    send: async (): Promise<void> => {
      const going = sessionsToSend(own, sent())
      const { outcome } = await copySessionsTo(
        going,
        createHttpSessionsRepository(homeTransport(send)),
        storage
      )
      expect(outcome.kind).toBe("copied")
      rememberSent(storage, sent(), { sessions: sessionsHeld(going) })
    },
    slow: (): ReturnType<Phone["slow"]> => {
      let release = (): void => undefined
      const open = new Promise<void>((resolve) => {
        release = resolve
      })
      const asked = new Promise<void>((resolve) => {
        gate = { asked: resolve, open }
      })
      return { asked, release }
    },
  }
}

const letGo = (p: Phone, name: string): void => {
  p.own.splice(
    p.own.findIndex((s) => s.name === name),
    1
  )
}
const rename = (p: Phone, name: string, to: string): void => {
  const i = p.own.findIndex((s) => s.name === name)
  p.own[i] = {
    ...p.own[i],
    name: to,
    updatedAt: "2026-12-23T12:00:00.000Z",
  }
}

describe("HS3: a session one phone finished shows on the other", () => {
  it("shows both phones' on both, each once, newest first, and keeps neither's own twice", async () => {
    const a = phone("a")
    const b = phone("b")
    a.own.push(made("ay", 1))
    b.own.push(made("bee", 2))
    await a.send()
    await b.send()
    await a.read()
    await b.read()
    expect(a.view().sessions.map((s) => s.name)).toEqual(["bee", "ay"])
    expect(b.view().sessions.map((s) => s.name)).toEqual(["bee", "ay"])
    expect([...b.view().fromHome]).toEqual([(await onHome("ay"))?.id])
    expect(b.storage.getItem("b:copy")).not.toContain('"bee"')
    // It last moved when it finished, not when home took the copy.
    expect(b.view().sessions[1]?.updatedAt).toContain("2026-12-23T09:11")
  })

  it("holds in every order of A's finish, send and let go, the web's delete and B's read", async () => {
    type Step = "finish" | "send" | "let go" | "delete" | "read"
    const steps: ReadonlyArray<Step> = [
      "finish",
      "send",
      "let go",
      "delete",
      "read",
    ]
    for (const order of orderings<Step>(steps)) {
      const before = (x: Step, y: Step): boolean =>
        order.indexOf(x) < order.indexOf(y)
      // Only a finished session can be let go, and only once home has it.
      if (!before("finish", "send") || !before("send", "let go")) continue
      backend = await openDeviceBackend(openNodeSqlite(), () =>
        Date.parse("2026-12-23T18:00:00Z")
      )
      const a = phone("a")
      const b = phone("b")
      for (const step of order) {
        if (step === "finish") a.own.push(made("ay"))
        if (step === "send") await a.send()
        if (step === "let go") letGo(a, "ay")
        if (step === "delete") await deleteOnHome("ay")
        if (step === "read") {
          await a.read()
          await b.read()
          const there = (await onHome("ay")) !== undefined
          expect(b.sees(), order.join(", ")).toEqual(there ? ["ay"] : [])
          // Home never told A of one it doesn't have yet, so A's stays.
          const unsent = before("read", "send") && before("finish", "read")
          const here = before("finish", "read") && before("read", "let go")
          expect(a.sees(), order.join(", ")).toEqual(
            here && (there || unsent) ? ["ay"] : []
          )
        }
      }
      await a.send()
      await a.read()
      await b.read()
      const stands = before("delete", "send")
      expect(b.sees(), order.join(", ")).toEqual(stands ? ["ay"] : [])
      expect(a.sees(), order.join(", ")).toEqual([])
      expect((await onHome("ay")) !== undefined, order.join(", ")).toBe(stands)
    }
  })

  it("keeps a deletion on home on both phones, never sent again, while A keeps its own row", async () => {
    const a = phone("a")
    const b = phone("b")
    a.own.push(made("ay"))
    await a.send()
    await b.read()
    expect(b.sees()).toEqual(["ay"])
    await deleteOnHome("ay")
    await a.read()
    await b.read()
    expect(a.sees()).toEqual([])
    expect(b.sees()).toEqual([])
    await a.send()
    await b.send()
    expect(await web.list()).toEqual([])
    expect(a.own.map((s) => s.name)).toEqual(["ay"])
  })

  it("shows a session changed since home deleted it, as the phone has it", async () => {
    const a = phone("a")
    a.own.push(made("ay"))
    await a.send()
    await deleteOnHome("ay")
    await a.read()
    expect(a.sees()).toEqual([])
    rename(a, "ay", "ay again")
    expect(a.sees()).toEqual(["ay again"])
    await a.read()
    expect(a.sees()).toEqual(["ay again"])
  })

  it("never hides a session finished, sent or changed while home answers", async () => {
    const a = phone("a")
    a.own.push(made("before", 1))
    await a.send()
    const { asked, release } = a.slow()
    const reading = a.read()
    await asked
    // Home has answered without it; this phone hears that only after.
    a.own.push(made("during", 2))
    await a.send()
    await deleteOnHome("before")
    rename(a, "before", "changed")
    release()
    await reading
    expect(a.sees()).toEqual(["changed", "during"])
    await a.read()
    expect(a.sees()).toEqual(["changed", "during"])
  })

  it("shows nothing of a session another phone hasn't finished", async () => {
    const a = phone("a")
    const b = phone("b")
    // Home holds one let go unfinished, which the drain never sends.
    await copySessionsTo([made("paused", 1, "paused")], web, a.storage)
    a.own.push(made("running", 2, "active"))
    await a.send()
    await b.read()
    expect(b.sees()).toEqual([])
    a.own[0] = made("running", 2)
    await a.send()
    await b.read()
    expect(b.sees()).toEqual(["running"])
  })

  it("shows a phone what home last gave while it is away, and its own", async () => {
    const away = { now: false }
    const a = phone("a")
    const b = phone("b", undefined, away)
    a.own.push(made("ay", 1))
    await a.send()
    await b.read()
    away.now = true
    b.own.push(made("bee", 2))
    await b.read()
    expect(b.sees()).toEqual(["ay", "bee"])
  })

  it("shows only its own once unpaired, and starts again under another pairing", async () => {
    const paired: { now: Pairing } = { now: { kind: "paired", id: "a-1" } }
    const a = phone("a", paired)
    const b = phone("b")
    a.own.push(made("ay", 1))
    b.own.push(made("bee", 2))
    await a.send()
    await b.send()
    await deleteOnHome("ay")
    await a.read()
    expect(a.sees()).toEqual(["bee"])
    paired.now = { kind: "unpaired" }
    expect(a.sees()).toEqual(["ay"])
    // Another home, holding nothing: this phone's own all show.
    paired.now = { kind: "paired", id: "a-2" }
    backend = await openDeviceBackend(openNodeSqlite(), () =>
      Date.parse("2026-12-23T18:00:00Z")
    )
    await a.read()
    expect(a.sees()).toEqual(["ay"])
  })

  it("knows one let go that the drain never sent, and shows none of home's while the pairing is read", async () => {
    const paired: { now: Pairing } = { now: { kind: "paired", id: "a-1" } }
    const a = phone("a", paired)
    const b = phone("b")
    const lunch = made("lunch")
    // Let it go sends it, reads it back and remembers it, then lets it go.
    a.own.push(lunch)
    await copySessionsTo([lunch], web, a.storage)
    rememberHeld(a.storage, paired.now, [lunch])
    letGo(a, "lunch")
    b.own.push(made("bee", 2))
    await b.send()
    await a.read()
    await b.read()
    expect(a.sees()).toEqual(["bee"])
    expect(b.sees()).toEqual(["bee", "lunch"])
    // The app starting: the copy is there, and what it let go isn't known.
    const { held, over } = { held: [{ ...made("lunch") }], over: {} }
    expect(studySessions([], { held, over }, "unread").sessions).toEqual([])
  })

  it("remembers no unfinished session as let go", () => {
    const storage = inMemoryStorage()
    rememberHeld(storage, { kind: "paired", id: "a-1" }, [
      made("paused", 1, "paused"),
    ])
    expect(readSent(storage, "a-1").sessions).toEqual({})
  })

  it("shows a session home holds twice once", async () => {
    const b = phone("b")
    await copySessionsTo([made("ay")], web, inMemoryStorage())
    await copySessionsTo([made("ay")], web, inMemoryStorage())
    expect(await web.list()).toHaveLength(2)
    // One not finished, whichever home lists last, hides neither.
    for (const status of ["paused", "completed"] as const)
      await copySessionsTo([made("bee", 2, status)], web, inMemoryStorage())
    for (const status of ["completed", "paused"] as const)
      await copySessionsTo([made("sea", 3, status)], web, inMemoryStorage())
    await b.read()
    expect(b.sees()).toEqual(["ay", "bee", "sea"])
  })

  it("gives a reset phone its sessions back from home", async () => {
    const a = phone("a")
    a.own.push(made("ay"))
    await a.send()
    const reset = phone("a-again")
    await reset.read()
    expect(reset.sees()).toEqual(["ay"])
  })
})
