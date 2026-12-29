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
  lastSent,
  readSent,
  rememberHeld,
  rememberSent,
  sessionsHeld,
  sessionsToSend,
} from "@/lib/home-link/sent"
import { homeTransport } from "@/lib/home-link/sessions"
import type { Asked } from "@/lib/home-link/while-busy"
import type { Reflection } from "@/lib/session-reflection"
import { elsewhere, readHere } from "@/lib/session-reflection/read-here"
import { atHomeAs } from "@/lib/study-sessions/at-home"
import type { StudySessions } from "@/lib/study-sessions/home"
import {
  heldAsIsOf,
  sessionsCopy,
  studySessions,
} from "@/lib/study-sessions/home"
import {
  fillLetGo,
  noteLetGo,
  sessionsLetGo,
} from "@/lib/study-sessions/let-go"
import type { SessionRecord } from "@/lib/tenant"
import { RECEIPT_KEY } from "@/lib/tenant/copy-receipt"
import { createHttpSessionsRepository } from "@/lib/tenant/http-sessions-repository"
import { newSessionId } from "@/lib/tenant/session-id"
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

/** `session` as finished at `minute` past nine instead. */
const finishedAt = (session: SessionRecord, minute: number): SessionRecord => {
  const at = `2026-12-23T09:${String(minute)}:00.000Z`
  return { ...session, completedAt: at, updatedAt: at }
}

/** Home's list the other way round. */
const backwards = (
  answer: Awaited<ReturnType<HomeCall>>
): Awaited<ReturnType<HomeCall>> => {
  const list: unknown = JSON.parse(answer.body)
  return Array.isArray(list)
    ? { ...answer, body: JSON.stringify([...list].reverse()) }
    : answer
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
  away = { now: false },
  listsBackwards = false
): Phone {
  const storage = inMemoryStorage()
  const own: Array<SessionRecord> = []
  const pairingId = (): string =>
    paired.now.kind === "paired" ? paired.now.id : ""
  const sent = (): ReturnType<typeof readSent> => readSent(storage, pairingId())
  let gate: { asked: () => void; open: Promise<void> } | null = null
  const copy = sessionsCopy({
    left: () => Promise.resolve([]),
    key: `${name}:copy`,
    storage: () => storage,
    own: () => Promise.resolve([...own]),
    ask: async (): Promise<Asked> => {
      if (away.now) return { kind: "unreachable" }
      const answer = await send("GET", "/sessions")
      const waits = gate
      gate = null
      waits?.asked()
      await waits?.open
      return {
        kind: "answered",
        answer: listsBackwards ? backwards(answer) : answer,
      }
    },
    heldAsIs: () => Promise.resolve(heldAsIsOf(own, sent())),
    inFront: () => true,
    pairing: () => paired.now,
    watchPairing: () => (): void => undefined,
  })
  const view = (): StudySessions =>
    studySessions(own, copy.docs(), sent(), {
      letGo: sessionsLetGo(storage),
      left: [],
    })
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

/** As a build before the record of what was let go did it. */
const letGo = (p: Phone, name: string): Array<SessionRecord> =>
  p.own.splice(
    p.own.findIndex((s) => s.name === name),
    1
  )
/** As `home-link/let-go` does it, the record whole as a read of home's leaves it (C3004). */
const letGoNoted = (p: Phone, name: string): void => {
  fillLetGo(p.storage, p.own, lastSent(p.storage))
  noteLetGo(p.storage, letGo(p, name))
}
const rename = (p: Phone, name: string, to: string): void => {
  const i = p.own.findIndex((s) => s.name === name)
  p.own[i] = {
    ...p.own[i],
    name: to,
    updatedAt: "2026-12-23T12:00:00.000Z",
  }
}

describe("RHW1: what either phone wrote about a session is read with it on both (C2875)", () => {
  const about = (session: SessionRecord | undefined): Reflection => ({
    id: `on-${session?.id ?? "none"}`,
    sessionId: session?.id ?? "",
    createdAt: "2026-12-23T10:00:00.000Z",
    atMs: null,
    body: { kind: "text", text: "It landed." },
  })

  it("meets on the session, whichever phone it was typed on", async () => {
    const a = phone("a")
    const b = phone("b")
    a.own.push(made("ay"))
    await a.send()
    await b.read()
    const [onA] = a.own
    const onB = b.view().sessions.at(0)
    // B reflects on A's session, and A on its own: each reads both.
    const written = [about(onB), { ...about(onA), id: "from-a" }]
    expect(readHere(onA.id, written)).toHaveLength(2)
    expect(readHere(onB?.id ?? "", written)).toHaveLength(2)
    expect(elsewhere(written, new Set([onA.id]))).toEqual([])
  })

  it("is read apart where the session was copied home before under another id", async () => {
    const a = phone("a")
    const b = phone("b")
    a.own.push(made("ay"))
    // As a build before C2875 copied it.
    const { id: minted } = await web.create({
      id: newSessionId(),
      name: "ay",
      activities: [],
      scenes: [],
      layoutMode: "basic",
      createdAt: a.own[0].createdAt,
    })
    a.storage.setItem(
      RECEIPT_KEY,
      JSON.stringify({ [a.own[0].id]: [{ remoteId: minted, complete: true }] })
    )
    await a.send()
    await b.read()
    // Not copied again: one session on home, and on each phone.
    expect(await web.list()).toHaveLength(1)
    expect(b.sees()).toEqual(["ay"])
    const fromB = about(b.view().sessions.at(0))
    expect(elsewhere([fromB], new Set([a.own[0].id]))).toEqual([fromB])
    const fromA = about(a.own[0])
    expect(elsewhere([fromA], new Set([minted]))).toEqual([fromA])
  })
})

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

  it.each([
    ["before the record of it", letGo],
    ["with it", letGoNoted],
  ])(
    "holds in every order of A's finish, send and let go (%s), the web's delete and B's read",
    async (_, letsGo) => {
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
          if (step === "let go") letsGo(a, "ay")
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
        expect((await onHome("ay")) !== undefined, order.join(", ")).toBe(
          stands
        )
      }
    }
  )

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
    const copy = { held: [{ ...made("lunch") }], over: {} }
    expect(studySessions([], copy, "unread").sessions).toEqual([])
  })

  it("keeps one let go gone under another pairing, and the next time under the first", async () => {
    const paired: { now: Pairing } = { now: { kind: "paired", id: "a-1" } }
    const a = phone("a", paired)
    a.own.push(made("ay", 1), made("bee", 2))
    await a.send()
    letGo(a, "ay")
    // Written down under the home paired with next, which was sent nothing.
    paired.now = { kind: "paired", id: "a-2" }
    fillLetGo(a.storage, a.own, lastSent(a.storage))
    for (const id of ["a-2", "a-1"]) {
      paired.now = { kind: "paired", id }
      await a.read()
      expect(a.sees(), id).toEqual(["bee"])
    }
  })

  it("gives no room to one let go here: another is kept whole in its place", async () => {
    const [a, b] = [phone("a"), phone("b")]
    for (let i = 0; i < 21; i += 1) a.own.push(made(`s${String(i)}`, i))
    await a.send()
    await b.read()
    const lines = (): number =>
      b.view().sessions.filter((s) => atHomeAs(s)?.isLine).length
    expect(lines()).toBe(1)
    noteLetGo(b.storage, [made("s20", 20)])
    await b.read()
    expect(b.view().sessions).toHaveLength(20)
    expect(lines()).toBe(0)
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
    // Copied again under another id, as a phone that lost its receipt was
    // before a copy kept the session's own (C2875).
    const again = (session: SessionRecord): Promise<unknown> =>
      copySessionsTo(
        [{ ...session, id: newSessionId() }],
        web,
        inMemoryStorage()
      )
    await again(made("ay"))
    await again(made("ay"))
    expect(await web.list()).toHaveLength(2)
    // One not finished, whichever home lists last, hides neither.
    for (const status of ["paused", "completed"] as const)
      await again(made("bee", 2, status))
    for (const status of ["completed", "paused"] as const)
      await again(made("sea", 3, status))
    await b.read()
    expect(b.sees()).toEqual(["ay", "bee", "sea"])
  })

  it("makes no second copy from a phone that lost its receipt (C2875)", async () => {
    await copySessionsTo([made("ay")], web, inMemoryStorage())
    await copySessionsTo([made("ay")], web, inMemoryStorage())
    expect(await web.list()).toHaveLength(1)
  })

  /**
   * B set up from A's backup, so with A's id for a session both finished,
   * and each sent before a copy kept that id (C2875): home keeps both
   * finishes (SCF1, `tenant/sessions-copy`), each under an id of home's.
   */
  const finishedTwice = async (): Promise<{ a: Phone; b: Phone }> => {
    const [a, b] = [phone("a"), phone("b")]
    a.own.push(made("ay", 1))
    b.own.push(finishedAt(made("ay", 1), 40))
    for (const p of [a, b]) {
      const id = newSessionId()
      const [own] = p.own
      await copySessionsTo([{ ...own, id }], web, inMemoryStorage())
      p.storage.setItem(
        RECEIPT_KEY,
        JSON.stringify({ [own.id]: [{ remoteId: id, complete: true }] })
      )
      await p.send()
    }
    expect(await web.list()).toHaveLength(2)
    return { a, b }
  }
  const finishes = (p: Phone): ReadonlyArray<string> =>
    p
      .view()
      .sessions.map((s) => String(s.completedAt).slice(14, 16))
      .sort()

  it("shows the other's finish of one noted as let go whose row is here still", async () => {
    // The app closed between the note and the row's going.
    const { a } = await finishedTwice()
    noteLetGo(a.storage, a.own)
    await a.read()
    expect(finishes(a)).toHaveLength(2)
  })

  it("shows both finishes of a session two phones each finished, each once, on both", async () => {
    const { a, b } = await finishedTwice()
    for (const p of [a, b]) {
      expect(finishes(p)).toHaveLength(1)
      await p.read()
      await p.read()
      expect(finishes(p)).toEqual(["11", "40"])
      expect(p.view().fromHome.size).toBe(1)
      expect(p.own).toHaveLength(1)
    }
    // Let go here, neither shows here: what was sent doesn't say which.
    letGo(a, "ay")
    expect(finishes(a)).toEqual([])
    expect(finishes(b)).toEqual(["11", "40"])
  })

  it("keeps this phone's finish on screen where home lists only the other's, until it lists neither", async () => {
    const { a } = await finishedTwice()
    const mine = (await web.list()).find((s) =>
      s.completedAt?.includes("09:11")
    )
    await send("DELETE", `/sessions/${String(mine?.id)}`)
    await a.read()
    expect(finishes(a)).toEqual(["11", "40"])
    await deleteOnHome("ay")
    await a.read()
    expect(finishes(a)).toEqual([])
    expect(a.own).toHaveLength(1)
    // The other's reaching home later brings this one's back beside it.
    await copySessionsTo(
      [{ ...finishedAt(made("ay", 1), 40), id: newSessionId() }],
      web,
      inMemoryStorage()
    )
    await a.read()
    expect(finishes(a)).toEqual(["11", "40"])
  })

  it("shows a phone its own of two finishes home keeps, where the other's is under its own id", async () => {
    const [a, b, c] = [phone("a"), phone("b"), phone("c")]
    a.own.push(made("ay", 1))
    b.own.push(finishedAt(made("ay", 1), 40))
    const { id } = made("ay", 1)
    await a.send()
    await b.send()
    expect((await web.list()).filter((s) => s.id === id)).toHaveLength(1)
    for (const p of [a, b, c]) await p.read()
    expect(finishes(a)).toEqual(["11", "40"])
    // By its id, a list and a session's page would take one for the other.
    expect(finishes(b)).toEqual(["40"])
    expect(b.view().fromHome.size).toBe(0)
    expect(finishes(c)).toEqual(["11", "40"])
  })

  it("shows the other phone's finish beside this one's session not finished yet", async () => {
    const a = phone("a")
    a.own.push(made("ay", 1, "paused"))
    await copySessionsTo(
      [{ ...made("ay", 1), id: newSessionId() }],
      web,
      inMemoryStorage()
    )
    await a.read()
    expect(
      a
        .view()
        .sessions.map((s) => s.status)
        .sort()
    ).toEqual(["completed", "paused"])
  })

  it("lets the sessions made first go where the copy is full, however home lists them", async () => {
    const big = (name: string, minute: number): SessionRecord => ({
      ...made(name, minute),
      name: name + "x".repeat(200_000),
    })
    for (const session of [big("new", 9), big("old", 1), big("mid", 5)])
      await copySessionsTo([session], web, inMemoryStorage())
    for (const listed of [1, -1]) {
      const b = phone(`b${String(listed)}`, undefined, undefined, listed === -1)
      await b.read()
      expect(b.view().sessions.map((s) => s.name.slice(0, 3))).toEqual([
        "new",
        "mid",
      ])
    }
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
