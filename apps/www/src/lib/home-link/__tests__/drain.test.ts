/**
 * The drain (LA15): only finished sessions and what changed since this home
 * last held it, nothing of home's taken in or let go, each part in order
 * (sessions, the shelf, LeetType, Studio), and a stop honoured before the
 * next request.
 */
import { createHash } from "node:crypto"
import { noAnswer } from "@/test-support/no-answer"
import { sessionRecord } from "@/test-support/session-record"
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import type { KoreanEntry } from "@some-ui/topik"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import { describe, expect, it, vi } from "vitest"

import type { Kept } from "@/lib/device-backend/handlers/shelf"
import { SyncStoppedError } from "@/lib/device-backend/home-sync"
import { FileHostUnreachableError } from "@/lib/file-host-config"
import { FileHostResponseError } from "@/lib/file-host-config/client"
import type { DrainPorts } from "@/lib/home-link/drain"
import { drainHome } from "@/lib/home-link/drain"
import { koreanToSend } from "@/lib/home-link/korean-record"
import type { LensEntry } from "@/lib/home-link/lens-record"
import { lensDigest, lensKey, lensToSend } from "@/lib/home-link/lens-record"
import { notesOnPhone } from "@/lib/home-link/notes"
import type { KeyedGoing } from "@/lib/home-link/sent"
import {
  SENT_KEY,
  digestOf,
  markOffered,
  readSent,
  rememberSent,
} from "@/lib/home-link/sent"
import type { SessionNote } from "@/lib/home-link/session-notes"
import { HomeUnansweredError } from "@/lib/home-link/shelf"
import type { StudioGoing } from "@/lib/home-link/studio-log"
import { NO_STUDIO } from "@/lib/home-link/studio-log"
import type { PathCounts } from "@/lib/session-stop"
import type { PendingHunch } from "@/lib/shop-home/outbox"
import type { CopyResult } from "@/lib/tenant/sessions-copy"
import { SessionNotFoundError } from "@/lib/tenant/sessions-repository"
import type { SessionRecord } from "@/lib/tenant/types"

import {
  echo,
  home as leetypeHome,
  session as leetypeSession,
} from "./fake-home"

const PAIRING = "pairing-1"

const session = (
  id: string,
  updatedAt: string,
  status: SessionRecord["status"] = "completed"
): SessionRecord => sessionRecord({ id, updatedAt, status })

const KEPT = [
  { activity: "topik", key: "a", body: '{"a":1}', savedAt: "t" },
  { activity: "leetype", key: "b", body: "[]", savedAt: "t" },
]

/** One sitting of Studio's time log, just opened, and its answer. */
const SITTING = {
  name: "s1-20261030T100000000Z",
  events: [
    {
      id: "e1",
      at: "2026-10-30T10:00:00.000Z",
      sitting: "s1-20261030T100000000Z",
      kind: "record" as const,
      type: "sitting_opened" as const,
      screen: null,
    },
  ],
}
const REPORT = {
  id: "s1-20261030T100000000Z",
  at: "2026-10-30T10:05:00.000Z",
  sitting: "s1-20261030T100000000Z",
  kind: "record" as const,
  how: "some_snags" as const,
  cause: "The microphone",
  shot: "path",
}

/** No notes or entries going, and every key `sent` remembers still on the phone. */
const nothingGoing = (): Promise<KeyedGoing<never>> =>
  Promise.resolve({ going: [], onPhone: () => true })

const copied = (n: number): CopyResult => ({
  outcome: { kind: "copied", copied: n },
  alreadyThere: 0,
})

function setup(
  over: {
    local?: ReadonlyArray<SessionRecord>
    kept?: ReadonlyArray<Kept>
    answers?: Array<HomeAnswer>
    copy?: DrainPorts["copy"]
    log?: DrainPorts["logGoing"]
    studio?: DrainPorts["studioGoing"]
    reflections?: DrainPorts["reflectionsGoing"]
    letGoHeld?: DrainPorts["letGoHeld"]
    prompts?: DrainPorts["promptsGoing"]
    letGoHeldPrompts?: DrainPorts["letGoHeldPrompts"]
    sessionNotes?: DrainPorts["sessionNotesGoing"]
    letGoHeldSessionNotes?: DrainPorts["letGoHeldSessionNotes"]
    hunchesGoing?: DrainPorts["hunchesGoing"]
    hunchesAnswered?: DrainPorts["hunchesAnswered"]
    notes?: DrainPorts["notesGoing"]
    holdNotes?: DrainPorts["holdNotes"]
    lens?: DrainPorts["lensGoing"]
    korean?: DrainPorts["koreanGoing"]
  } = {}
): {
  ports: DrainPorts
  send: HomeCall
  puts: Array<string>
  copies: Array<Array<string>>
} {
  const puts: Array<string> = []
  const copies: Array<Array<string>> = []
  const answers = over.answers ?? []
  const send: HomeCall = (method, path) => {
    // Home's shelf, read before anything is sent there: nothing on it.
    if (method === "GET" && path.startsWith("/shelf/"))
      return Promise.resolve({ status: 200, body: '{"items":[]}' })
    expect(method).toBe("PUT")
    puts.push(path)
    return Promise.resolve(
      answers.shift() ?? { status: 200, body: '{"change":"kept"}' }
    )
  }
  const ports: DrainPorts = {
    sendRemovals: (): Promise<void> => Promise.resolve(),
    read: () =>
      Promise.resolve({
        local: over.local ?? [session("s1", "t1"), session("s2", "t1")],
        kept: over.kept ?? KEPT,
        cached: [],
      }),
    logGoing: over.log ?? ((): Promise<Array<never>> => Promise.resolve([])),
    studioGoing:
      over.studio ?? ((): Promise<StudioGoing> => Promise.resolve(NO_STUDIO)),
    reflectionsGoing: over.reflections ?? ((): Array<never> => []),
    stands: () => true,
    letGoHeld: over.letGoHeld ?? ((): void => undefined),
    promptsGoing: over.prompts ?? ((): Array<never> => []),
    letGoHeldPrompts: over.letGoHeldPrompts ?? ((): void => undefined),
    sessionNotesGoing:
      over.sessionNotes ??
      ((): KeyedGoing<never> => ({ going: [], onPhone: () => true })),
    letGoHeldSessionNotes:
      over.letGoHeldSessionNotes ?? ((): void => undefined),
    hunchesGoing: over.hunchesGoing ?? ((): Array<PendingHunch> => []),
    hunchesAnswered: over.hunchesAnswered ?? ((): void => undefined),
    notesGoing: over.notes ?? nothingGoing,
    holdNotes: over.holdNotes ?? ((): void => undefined),
    lensGoing: over.lens ?? nothingGoing,
    koreanGoing: over.korean ?? nothingGoing,
    pairing: PAIRING,
    storage: memoryStorage(),
    copy:
      over.copy ??
      ((_, local): Promise<CopyResult> => {
        copies.push(local.map((s) => s.id))
        return Promise.resolve(copied(local.length))
      }),
  }
  return { ports, send, puts, copies }
}

describe("the drain", () => {
  it("sends everything once, then only what changed", async () => {
    const { ports, send, puts, copies } = setup()
    await expect(drainHome(send, ports)).resolves.toEqual({ kind: "synced" })
    expect(copies).toEqual([["s1"], ["s2"]])
    expect(puts).toEqual(["/shelf/topik/a", "/shelf/leetype/b"])

    await drainHome(send, ports)
    expect(copies).toHaveLength(2)
    expect(puts).toHaveLength(2)

    ports.read = (): ReturnType<DrainPorts["read"]> =>
      Promise.resolve({
        local: [session("s1", "t2"), session("s2", "t1")],
        kept: [KEPT[0], { ...KEPT[1], body: "[1]" }],
        cached: [],
      })
    await drainHome(send, ports)
    expect(copies.at(-1)).toEqual(["s1"])
    expect(puts.at(-1)).toBe("/shelf/leetype/b")
  })

  it("tells the copy which it sends only as home lost their finish, once (SCF2)", async () => {
    const offered: Array<Array<string>> = []
    const { ports, send } = setup({
      copy: (_, local, again) => {
        offered.push([...again])
        return Promise.resolve(copied(local.length))
      },
    })
    await drainHome(send, ports)
    markOffered(ports.storage, PAIRING, [session("s1", "t1")])
    // The study list reads when it was made off the entry's second word.
    expect(readSent(ports.storage, PAIRING).sessions["s1"]?.split(" ")[1]).toBe(
      session("s1", "t1").createdAt
    )
    await drainHome(send, ports)
    await drainHome(send, ports)
    // One copy for each session, s1 and s2, then s1 alone.
    expect(offered).toEqual([[], [], ["s1"]])
  })

  it("sends an item home was too busy for again next time", async () => {
    const busy = { status: 429, body: "" }
    const { ports, send, puts } = setup({ local: [], answers: [busy, busy] })
    await expect(drainHome(send, ports)).rejects.toBeInstanceOf(
      HomeUnansweredError
    )
    expect(puts).toHaveLength(1)
    expect(readSent(ports.storage, PAIRING).shelf).toEqual({})
    await expect(drainHome(send, ports)).rejects.toBeInstanceOf(
      HomeUnansweredError
    )
    expect(puts).toHaveLength(2)
  })

  it("keeps what home took when a later item is turned away", async () => {
    const { ports, send } = setup({
      local: [],
      answers: [
        { status: 200, body: '{"change":"kept"}' },
        { status: 409, body: "" },
      ],
    })
    await expect(drainHome(send, ports)).resolves.toEqual({
      kind: "failed",
      why: "full",
    })
    expect(Object.keys(readSent(ports.storage, PAIRING).shelf)).toEqual([
      "topik/a",
    ])
  })

  it("sends finished sessions only", async () => {
    const { ports, send, copies } = setup({
      local: [session("s1", "t1"), session("s2", "t1", "active")],
    })
    await drainHome(send, ports)
    expect(copies).toEqual([["s1"]])
  })

  it("offers an item home refused again only once it changes", async () => {
    const { ports, send, puts } = setup({
      local: [],
      answers: [{ status: 422, body: "" }],
    })
    await expect(drainHome(send, ports)).resolves.toEqual({
      kind: "failed",
      why: "refused",
    })
    await drainHome(send, ports)
    expect(puts).toEqual(["/shelf/topik/a", "/shelf/leetype/b"])
    ports.read = (): ReturnType<DrainPorts["read"]> =>
      Promise.resolve({
        local: [],
        kept: [{ ...KEPT[0], body: '{"a":2}' }, KEPT[1]],
        cached: [],
      })
    await drainHome(send, ports)
    expect(puts.at(-1)).toBe("/shelf/topik/a")
  })

  it("forgets a refusal once home takes the item, and counts one only while its item is kept", async () => {
    const { ports, send } = setup({
      local: [],
      answers: [{ status: 422, body: "" }],
    })
    await drainHome(send, ports)
    expect(Object.keys(readSent(ports.storage, PAIRING).refused)).toEqual([
      "topik/a",
    ])
    ports.read = (): ReturnType<DrainPorts["read"]> =>
      Promise.resolve({
        local: [],
        kept: [{ ...KEPT[0], body: '{"a":2}' }, KEPT[1]],
        cached: [],
      })
    await drainHome(send, ports)
    const sent = readSent(ports.storage, PAIRING)
    expect(sent.refused).toEqual({})
    expect(Object.keys(sent.shelf).sort()).toEqual(["leetype/b", "topik/a"])

    const { ports: again, send: sendAgain } = setup({
      local: [],
      answers: [{ status: 422, body: "" }],
    })
    await drainHome(sendAgain, again)
    again.read = (): ReturnType<DrainPorts["read"]> =>
      Promise.resolve({ local: [], kept: [KEPT[1]], cached: [] })
    await drainHome(sendAgain, again)
    expect(readSent(again.storage, PAIRING).refused).toEqual({})
  })

  it("sends nothing more once stopped, before the next request", async () => {
    const { ports, send, puts } = setup({ local: [] })
    let stopped = false
    const sendThenStop: HomeCall = (method, path, body) => {
      if (stopped) return Promise.reject(new SyncStoppedError())
      // At the first item sent: home's list, read before it, isn't one.
      stopped = method === "PUT"
      return send(method, path, body)
    }
    await expect(drainHome(sendThenStop, ports)).rejects.toBeInstanceOf(
      SyncStoppedError
    )
    expect(puts).toEqual(["/shelf/topik/a"])
  })

  it("sends nothing to Korean's shelf when its list can't be read, and goes on with the rest", async () => {
    const { ports, puts } = setup({ local: [] })
    const unlisted: HomeCall = (method, path) => {
      if (method === "PUT") puts.push(path)
      return Promise.resolve({ status: 500, body: "" })
    }
    await expect(drainHome(unlisted, ports)).resolves.toEqual({
      kind: "failed",
      why: "refused",
    })
    expect(puts).toEqual(["/shelf/leetype/b"])
    expect(readSent(ports.storage, PAIRING).shelf).toEqual({})
  })

  it("starts from nothing under another pairing", async () => {
    const { ports, send, copies } = setup({ kept: [] })
    await drainHome(send, ports)
    await drainHome(send, { ...ports, pairing: "pairing-2" })
    expect(copies).toEqual([["s1"], ["s2"], ["s1"], ["s2"]])
  })

  it("ends forgotten when home no longer knows this phone", async () => {
    const { ports, send } = setup({
      local: [],
      answers: [{ status: 401, body: "" }],
    })
    await expect(drainHome(send, ports)).resolves.toEqual({
      kind: "forgotten",
    })
  })

  it("throws when home stops answering a copy, keeping nothing as held", async () => {
    const lost = new FileHostUnreachableError("/sessions", noAnswer())
    const { ports, send } = setup({
      copy: () =>
        Promise.resolve({
          outcome: { kind: "partial", copied: 1, remaining: 1, error: lost },
          alreadyThere: 0,
        }),
    })
    await expect(drainHome(send, ports)).rejects.toBe(lost)
    expect(ports.storage?.getItem(SENT_KEY) ?? null).toBeNull()
  })

  it("says what home answered a copy with, keeping nothing as held", async () => {
    const { ports, send } = setup({
      copy: () =>
        Promise.reject(new FileHostResponseError(500, "/sessions", null)),
    })
    await expect(drainHome(send, ports)).resolves.toEqual({
      kind: "failed",
      why: "a session: home answered 500",
    })
    ports.copy = (): Promise<CopyResult> =>
      Promise.reject(new SessionNotFoundError("s1"))
    await expect(drainHome(send, ports)).resolves.toEqual({
      kind: "failed",
      why: "a session: home answered 404",
    })
    expect(readSent(ports.storage, PAIRING).sessions).toEqual({})
  })
})

/** A home that answers the shelf, LeetType and Studio as each expects. */
function fullHome(
  put: Array<HomeAnswer | Error> = [],
  back: Array<HomeAnswer> = []
): { send: HomeCall; calls: Array<[string, string]> } {
  const logs = leetypeHome(put, back)
  const calls: Array<[string, string]> = []
  const send: HomeCall = (method, path, body) => {
    calls.push([method, path])
    if (method === "GET" && path.startsWith("/shelf/"))
      return Promise.resolve({ status: 200, body: '{"items":[]}' })
    if (path.startsWith("/shelf/"))
      return Promise.resolve({ status: 200, body: '{"change":"kept"}' })
    if (path.startsWith("/studio/friction/")) {
      const report: unknown = JSON.parse(typeof body === "string" ? body : "{}")
      return Promise.resolve({
        status: 200,
        body: JSON.stringify({ change: "added", report }),
      })
    }
    return logs.send(method, path, body)
  }
  return { send, calls }
}

const logPuts = (calls: Array<[string, string]>): Array<string> =>
  calls
    .filter(
      ([method, path]) =>
        method === "PUT" && path.startsWith("/leetype/sessions/")
    )
    .map(([, path]) => path)

describe("the drain's LeetType and Studio parts", () => {
  it("sends no LeetType or Studio when the sessions copy is partial", async () => {
    const h = fullHome()
    const { ports } = setup({
      log: () => Promise.resolve([leetypeSession("a")]),
      copy: () =>
        Promise.resolve({
          outcome: {
            kind: "partial",
            copied: 0,
            remaining: 1,
            error: new SyncStoppedError(),
          },
          alreadyThere: 0,
        }),
    })
    await expect(drainHome(h.send, ports)).rejects.toBeInstanceOf(
      SyncStoppedError
    )
    expect(logPuts(h.calls)).toEqual([])
  })

  it("STEP1: sends the shelf and LeetType though home fails at a session's copy, and says that failure", async () => {
    const h = fullHome()
    const { ports } = setup({
      kept: [KEPT[0]],
      log: () => Promise.resolve([leetypeSession("a")]),
      copy: () =>
        Promise.resolve({
          outcome: {
            kind: "partial",
            copied: 0,
            remaining: 1,
            error: new FileHostResponseError(500, "/sessions", null),
          },
          alreadyThere: 0,
        }),
    })
    await expect(drainHome(h.send, ports)).resolves.toEqual({
      kind: "failed",
      why: "a session: home answered 500",
    })
    expect(h.calls).toContainEqual(["PUT", "/shelf/topik/a"])
    expect(logPuts(h.calls)).not.toEqual([])
  })

  it("ITEM1: copies the sessions behind one home fails at, remembers them, and next time copies only that one", async () => {
    const copies: Array<string> = []
    const { ports, send } = setup({
      kept: [],
      copy: (_, local) => {
        const [id = ""] = local.map((s) => s.id)
        copies.push(id)
        return id === "s1"
          ? Promise.reject(new FileHostResponseError(500, "/sessions", null))
          : Promise.resolve(copied(1))
      },
    })
    const failed = { kind: "failed", why: "a session: home answered 500" }
    expect(await drainHome(send, ports)).toEqual(failed)
    expect(Object.keys(readSent(ports.storage, PAIRING).sessions)).toEqual([
      "s2",
    ])
    expect(await drainHome(send, ports)).toEqual(failed)
    expect(copies).toEqual(["s1", "s2", "s1"])
  })

  it("STEP1: sends the sessions, the shelf and LeetType though home fails at a removal, and says so", async () => {
    const h = fullHome()
    const { ports, copies } = setup({
      local: [session("r1", "t1"), session("r2", "t1")],
      kept: [KEPT[0]],
      log: () => Promise.resolve([leetypeSession("a")]),
    })
    await expect(
      drainHome(h.send, {
        ...ports,
        sendRemovals: (_send, report) => {
          report.other += 1
          return Promise.resolve()
        },
      })
    ).resolves.toEqual({ kind: "failed", why: "refused" })
    expect(copies).toEqual([["r1"], ["r2"]])
    expect(h.calls).toContainEqual(["PUT", "/shelf/topik/a"])
    expect(logPuts(h.calls)).not.toEqual([])
  })

  it("sends no LeetType when the shelf ended forgotten or unreachable", async () => {
    for (const answer of [{ status: 401, body: "" }, noAnswer()]) {
      const { ports, send } = setup({
        local: [],
        kept: [KEPT[0]],
        log: () => Promise.resolve([leetypeSession("a")]),
        answers: answer instanceof Error ? [] : [answer],
      })
      const calls: Array<[string, string]> = []
      const through: HomeCall = (method, path, body) => {
        calls.push([method, path])
        return answer instanceof Error
          ? Promise.reject(answer)
          : send(method, path, body)
      }
      const ended = drainHome(through, ports)
      if (answer instanceof Error) {
        await expect(ended).rejects.toBeInstanceOf(HomeUnansweredError)
      } else {
        await expect(ended).resolves.toEqual({ kind: "forgotten" })
      }
      expect(logPuts(calls)).toEqual([])
    }
  })

  it("sends LeetType and Studio when home's shelf is full, then says the shelf was", async () => {
    const h = fullHome()
    const shelfFull: HomeCall = (method, path, body) =>
      method === "PUT" && path.startsWith("/shelf/")
        ? Promise.resolve({ status: 409, body: "" })
        : h.send(method, path, body)
    const { ports } = setup({
      local: [],
      kept: [KEPT[0]],
      log: () => Promise.resolve([leetypeSession("a")]),
      studio: () =>
        Promise.resolve({
          ...NO_STUDIO,
          sittings: [SITTING],
          reports: [REPORT],
        }),
    })
    await expect(drainHome(shelfFull, ports)).resolves.toEqual({
      kind: "failed",
      why: "full",
    })
    expect(logPuts(h.calls)).toEqual([
      "/leetype/sessions/a/events/a-1",
      "/leetype/sessions/a/events/a-2",
    ])
    const sent = readSent(ports.storage, PAIRING)
    expect(sent.shelf).toEqual({})
    expect(Object.keys(sent.leetype)).toEqual(["a"])
    expect(Object.keys(sent.studio)).toEqual([SITTING.name])
  })

  it("puts LeetType after a clean sessions copy and shelf, and remembers what home read back", async () => {
    const h = fullHome()
    const { ports } = setup({
      local: [],
      kept: [KEPT[0]],
      log: () => Promise.resolve([leetypeSession("a")]),
    })
    await expect(drainHome(h.send, ports)).resolves.toEqual({ kind: "synced" })
    expect(h.calls.slice(0, 2)).toEqual([
      ["GET", "/shelf/topik"],
      ["PUT", "/shelf/topik/a"],
    ])
    expect(logPuts(h.calls)).toEqual([
      "/leetype/sessions/a/events/a-1",
      "/leetype/sessions/a/events/a-2",
    ])
    expect(readSent(ports.storage, PAIRING).leetype["a"]).toBe(
      digestOf(leetypeSession("a"))
    )
  })

  it("puts Studio's sittings, then their answers, after LeetType, and remembers them", async () => {
    const h = fullHome()
    const { ports } = setup({
      local: [],
      kept: [],
      log: () => Promise.resolve([leetypeSession("a")]),
      studio: () =>
        Promise.resolve({
          ...NO_STUDIO,
          sittings: [SITTING],
          reports: [REPORT],
        }),
    })
    await expect(drainHome(h.send, ports)).resolves.toEqual({ kind: "synced" })
    expect(
      h.calls
        .filter(([method]) => method === "PUT")
        .map(([, path]) => path)
        .slice(-2)
    ).toEqual([
      "/studio/sittings/s1-20261030T100000000Z/events/e1",
      "/studio/friction/s1-20261030T100000000Z",
    ])
    expect(readSent(ports.storage, PAIRING).studio).toEqual({
      [SITTING.name]: digestOf(SITTING),
    })
  })

  it("puts each study note home lacks last, remembers only those home names the bytes of (HF5), and then tells their stores, however the part ended (OS1)", async () => {
    const puts: Array<string> = []
    let stopAt: string | null = null
    const send: HomeCall = (_method, path, body) => {
      puts.push(path)
      if (path === stopAt) return Promise.reject(noAnswer())
      const sent = typeof body === "string" ? body : ""
      const sha = createHash("sha256").update(sent).digest("hex")
      // Home holds the second note under other bytes.
      const said = path.endsWith("/n2") ? "0".repeat(64) : sha
      return Promise.resolve({
        status: 200,
        body: JSON.stringify({ change: "added", note: { sha256: said } }),
      })
    }
    // What `sent` remembers of the notes each time their stores are told.
    const told: Array<Readonly<Record<string, string>>> = []
    const { ports } = setup({
      local: [],
      kept: [],
      notes: () =>
        Promise.resolve({
          going: [
            { kind: "soundbite", id: "b1", body: { id: "b1", bytes: 3 } },
            { kind: "leetype", id: "n2", body: { id: "n2", ticks: [] } },
          ],
          onPhone: () => true,
        }),
      holdNotes: () => {
        told.push(readSent(ports.storage, PAIRING).notes)
      },
    })
    const b1 = {
      "soundbite:b1": createHash("sha256")
        .update('{"bytes":3,"id":"b1"}')
        .digest("hex"),
    }
    await expect(drainHome(send, ports)).resolves.toEqual({
      kind: "failed",
      why: "refused",
    })
    expect(puts).toEqual([
      "/study-notes/soundbite/b1",
      "/study-notes/leetype/n2",
    ])
    expect(readSent(ports.storage, PAIRING).notes).toEqual(b1)
    expect(told).toEqual([b1])

    // Home stops answering at the second note: the first is still told.
    ports.storage?.removeItem(SENT_KEY)
    told.length = 0
    stopAt = "/study-notes/leetype/n2"
    await expect(drainHome(send, ports)).rejects.toThrow(HomeUnansweredError)
    expect(told).toEqual([b1])
  })

  it("puts each grammar-lens entry home lacks as it is, and remembers those home read back (HF5)", async () => {
    const entry = (line: string, right: boolean): LensEntry => ({
      session: "2026-11-01T09:00:00.000Z",
      line,
      shownAt: "2026-11-01T09:01:00.000Z",
      closedAt: "2026-11-01T09:01:05.000Z",
      cue: null,
      shape: "judge-authored",
      answer: "looks right",
      right,
      expired: false,
      shown: [],
      chosen: null,
      answerMs: 4000,
      rushed: false,
      racing: false,
      stepDown: null,
      situation: null,
      take: null,
    })
    const puts: Array<string> = []
    const send: HomeCall = (_method, path, body) => {
      puts.push(path)
      const text = typeof body === "string" ? body : ""
      // Home keeps "cup" as sent, and reads "pot" back otherwise.
      const kept = path.includes("pot") ? "{}" : text
      return Promise.resolve({
        status: 200,
        body: `{"change":"kept","entry":{"key":"k","revision":1,"body":${kept},"writtenAt":"t"}}`,
      })
    }
    const sent = [entry("cup", true), entry("pot", false)]
    const { ports } = setup({
      local: [],
      kept: [],
      lens: () => Promise.resolve({ going: sent, onPhone: () => true }),
    })
    await expect(drainHome(send, ports)).resolves.toEqual({
      kind: "failed",
      why: "refused",
    })
    expect(puts).toEqual([
      `/korean/lens/${lensKey(sent[0])}`,
      `/korean/lens/${lensKey(sent[1])}`,
    ])
    expect(lensKey(sent[0])).toBe(
      "2026-11-01T09-00-00.000Z~cup~2026-11-01T09-01-00.000Z"
    )
    const held = readSent(ports.storage, PAIRING)
    expect(held.lens).toEqual({ [lensKey(sent[0])]: lensDigest(sent[0]) })
    expect(lensToSend(sent, held)).toEqual([sent[1]])
    expect(lensToSend([{ ...sent[0], right: false }], held)).toHaveLength(1)
  })

  it("puts each other Korean entry home lacks under its kind, and remembers those home read back (KH3)", async () => {
    const puts: Array<string> = []
    const send: HomeCall = (_method, path, body) => {
      puts.push(path)
      const text = typeof body === "string" ? body : ""
      return Promise.resolve({
        status: 200,
        body: `{"change":"kept","entry":{"key":"k","revision":1,"body":${text},"writtenAt":"t"}}`,
      })
    }
    const going: Array<KoreanEntry> = [
      { kind: "set", key: "everyday-2", body: { deck: { id: "everyday-2" } } },
      {
        kind: "pace",
        key: "juda",
        body: { wordId: "juda", factor: 1, seen: 2 },
      },
      { kind: "record", key: "phone", body: { version: 1, days: [] } },
    ]
    const { ports } = setup({
      local: [],
      kept: [],
      korean: () => Promise.resolve({ going, onPhone: () => true }),
    })
    await expect(drainHome(send, ports)).resolves.toEqual({ kind: "synced" })
    expect(puts).toEqual([
      "/korean/set/everyday-2",
      "/korean/pace/juda",
      "/korean/record/phone",
    ])
    const held = readSent(ports.storage, PAIRING)
    expect(Object.keys(held.korean)).toEqual([
      "set/everyday-2",
      "pace/juda",
      "record/phone",
    ])
    expect(koreanToSend(going, held)).toEqual([])
    const paced = { ...going[1], body: { wordId: "juda", factor: 1, seen: 3 } }
    expect(koreanToSend([paced], held)).toEqual([paced])
  })

  it("forgets the notes, grammar-lens and Korean entries no longer on the phone, keeping those still there (HF5, KH3)", async () => {
    const { ports, send } = setup({ local: [], kept: [] })
    ports.storage?.setItem(
      SENT_KEY,
      JSON.stringify({
        pairing: PAIRING,
        notes: { "soundbite:gone": "a", "leetype:kept": "b" },
        lens: { "let-go": "1:2", here: "3:4" },
        korean: { "pace/gone": "5:6", "set/here": "7:8" },
      })
    )
    ports.notesGoing = (): Promise<KeyedGoing<never>> =>
      Promise.resolve({ going: [], onPhone: (key) => key === "leetype:kept" })
    ports.lensGoing = (): Promise<KeyedGoing<never>> =>
      Promise.resolve({ going: [], onPhone: (key) => key === "here" })
    ports.koreanGoing = (): Promise<KeyedGoing<never>> =>
      Promise.resolve({ going: [], onPhone: (key) => key === "set/here" })
    await expect(drainHome(send, ports)).resolves.toEqual({ kind: "synced" })
    const held = readSent(ports.storage, PAIRING)
    expect(held.notes).toEqual({ "leetype:kept": "b" })
    expect(held.lens).toEqual({ here: "3:4" })
    expect(held.korean).toEqual({ "set/here": "7:8" })
  })

  it("counts every soundbite's note as still on the phone while their store is unread (HF5)", () => {
    const notes = [{ kind: "leetype" as const, id: "n1", body: {} }]
    expect(notesOnPhone(notes, true)("leetype:n1")).toBe(true)
    expect(notesOnPhone(notes, true)("soundbite:b1")).toBe(false)
    expect(notesOnPhone(notes, false)("soundbite:b1")).toBe(true)
    expect(notesOnPhone(notes, false)("leetype:n2")).toBe(false)
  })

  it("says a LeetType session home refused, and keeps it here for the next run", async () => {
    const h = fullHome([{ status: 422, body: "" }])
    const { ports } = setup({
      local: [],
      kept: [],
      log: () => Promise.resolve([leetypeSession("a")]),
    })
    await expect(drainHome(h.send, ports)).resolves.toEqual({
      kind: "failed",
      why: "refused",
    })
    expect(readSent(ports.storage, PAIRING).leetype).toEqual({})
  })

  it("keeps a LeetType session here, and says so, when home's read-back differs", async () => {
    const changed = {
      session: "a",
      events: [{ ...leetypeSession("a").events[0], declaredMinutes: 11 }],
    }
    const h = fullHome([], [{ status: 200, body: JSON.stringify(changed) }])
    const { ports } = setup({
      local: [],
      kept: [],
      log: () => Promise.resolve([leetypeSession("a")]),
    })
    await expect(drainHome(h.send, ports)).resolves.toEqual({
      kind: "failed",
      why: "refused",
    })
    expect(readSent(ports.storage, PAIRING).leetype).toEqual({})
  })
})

describe("the drain's written reflections (LA23)", () => {
  const LINE = {
    id: "r1",
    sessionId: "s1",
    createdAt: "2026-10-30T10:06:00.000Z",
    atMs: 61_000,
    body: { kind: "text" as const, text: "More level two, please." },
  }
  it("puts each after Studio, remembers the ones home answers with as sent, then lets go only what home holds", async () => {
    const trims: Array<Readonly<Record<string, string>>> = []
    const { ports, send, puts } = setup({
      kept: [],
      answers: [echo(LINE)],
      reflections: () => [LINE],
      letGoHeld: (answers) => {
        trims.push(answers)
      },
    })
    await expect(drainHome(send, ports)).resolves.toEqual({ kind: "synced" })
    expect(puts).toEqual(["/routine/reflections/r1"])
    expect(Object.keys(readSent(ports.storage, PAIRING).reflections)).toEqual([
      "r1",
    ])
    expect(trims).toEqual([{ r1: expect.any(String) }])
  })

  it("lets nothing go for one home answers with other words", async () => {
    const trims: Array<Readonly<Record<string, string>>> = []
    const { ports, send } = setup({
      kept: [],
      answers: [echo({ ...LINE, body: { kind: "text", text: "other" } })],
      reflections: () => [LINE],
      letGoHeld: (answers) => {
        trims.push(answers)
      },
    })
    await drainHome(send, ports)
    expect(trims).toEqual([{}])
  })

  it("still lets go what home held when home stops answering partway", async () => {
    const trims: Array<Readonly<Record<string, string>>> = []
    const asks: Array<Readonly<Record<string, string>>> = []
    const { ports } = setup({
      kept: [],
      reflections: () => [LINE, { ...LINE, id: "r2" }],
      letGoHeld: (answers) => {
        trims.push(answers)
      },
      letGoHeldPrompts: (answers) => {
        asks.push(answers)
      },
    })
    let calls = 0
    const send: HomeCall = () => {
      calls += 1
      return calls === 1
        ? Promise.resolve(echo(LINE))
        : Promise.reject(noAnswer())
    }
    await expect(drainHome(send, ports)).rejects.toThrow(HomeUnansweredError)
    expect(trims).toEqual([{ r1: expect.any(String) }])
    // None was asked of home in this run, so none may leave on it.
    expect(asks).toEqual([])
  })
})

describe("the drain's hunches home didn't answer (KP4)", () => {
  const PLUMBER = {
    hunch: "r-1",
    words: "I need a plumber",
    at: "2026-11-27T05:00:00.000Z",
  }
  const PHONE = {
    hunch: "r-2",
    words: "where's my phone",
    at: "2026-11-27T05:01:00.000Z",
  }

  const sending = (
    statuses: Array<number>
  ): { send: HomeCall; sent: Array<string> } => {
    const sent: Array<string> = []
    const send: HomeCall = (method, path, body) => {
      if (path !== "/phrases/lookup")
        return Promise.resolve({ status: 200, body: "{}" })
      expect(method).toBe("POST")
      sent.push(String(body))
      const status = statuses.shift() ?? 200
      return Promise.resolve({ status, body: '{"kind":"kept"}' })
    }
    return { send, sent }
  }

  it("sends each one's words and name, and lets go those home answered", async () => {
    const answered: Array<ReadonlySet<string>> = []
    const refusals: Array<ReadonlySet<string>> = []
    const { ports } = setup({
      kept: [],
      hunchesGoing: () => [PLUMBER, PHONE],
      hunchesAnswered: (hunches, refused) => {
        answered.push(hunches)
        refusals.push(refused)
      },
    })
    const { send, sent } = sending([200, 422])
    expect(await drainHome(send, ports)).toEqual({
      kind: "failed",
      why: "refused",
    })
    expect(sent).toEqual([
      JSON.stringify({ words: "I need a plumber", hunch: "r-1" }),
      JSON.stringify({ words: "where's my phone", hunch: "r-2" }),
    ])
    expect(answered).toEqual([new Set(["r-1"])])
    expect(refusals).toEqual([new Set(["r-2"])])
  })

  it("hears nothing of them once the phone signed out before home answered (LOA1)", async () => {
    const answered = vi.fn()
    const { ports } = setup({
      kept: [],
      hunchesGoing: () => [PLUMBER],
      hunchesAnswered: answered,
    })
    await drainHome(sending([200]).send, { ...ports, stands: () => false })
    expect(answered).not.toHaveBeenCalled()
  })

  it("asks for the hunches last, after Korean's record", async () => {
    const order: Array<string> = []
    const { ports } = setup({
      kept: [],
      korean: () => {
        order.push("korean")
        return nothingGoing()
      },
      hunchesGoing: () => {
        order.push("hunches")
        return []
      },
    })
    await drainHome(sending([]).send, ports)
    expect(order).toEqual(["korean", "hunches"])
  })

  it("ends the run as home forgetting this phone on a 401", async () => {
    const { ports } = setup({ kept: [], hunchesGoing: () => [PLUMBER] })
    expect(await drainHome(sending([401]).send, ports)).toEqual({
      kind: "forgotten",
    })
  })

  it("ITEM1: goes past a hunch home fails at, and leaves the rest where home has no route or is busy, never failing the run", async () => {
    for (const [status, asked] of [
      [404, 1],
      [429, 1],
      [500, 2],
      [503, 2],
    ] as const) {
      const answered: Array<ReadonlySet<string>> = []
      const { ports } = setup({
        kept: [],
        hunchesGoing: () => [PLUMBER, PHONE],
        hunchesAnswered: (hunches) => {
          answered.push(hunches)
        },
      })
      const { send, sent } = sending([status])
      expect(await drainHome(send, ports)).toEqual({ kind: "synced" })
      expect(sent).toHaveLength(asked)
      expect(answered.map(({ size }) => size)).toEqual([asked - 1])
    }
  })
})

describe("the drain's asks for the next scene (LA23)", () => {
  const ASK = {
    stamp: "drama-20261031T071503120Z",
    at: "2026-10-31T07:15:03.120Z",
    text: "Write the next scene.",
    notes: ["n1"],
  }
  const echo = (prompt: unknown): HomeAnswer => ({
    status: 200,
    body: JSON.stringify({ change: "added", prompt }),
  })

  it("puts each after the reflections, remembers the ones home answers with as sent, then lets go only what home holds", async () => {
    const lets: Array<Readonly<Record<string, string>>> = []
    const { ports, send, puts } = setup({
      kept: [],
      answers: [echo({ stamp: ASK.stamp, text: ASK.text })],
      prompts: () => [ASK],
      letGoHeldPrompts: (answers) => {
        lets.push(answers)
      },
    })
    await expect(drainHome(send, ports)).resolves.toEqual({ kind: "synced" })
    expect(puts).toEqual(["/routine/prompts/drama-20261031T071503120Z"])
    const held = readSent(ports.storage, PAIRING).prompts
    expect(Object.keys(held)).toEqual([ASK.stamp])
    expect(lets).toEqual([{ [ASK.stamp]: expect.any(String) }])
  })

  it("keeps one home answers with other words, and says the run fell short", async () => {
    const lets: Array<Readonly<Record<string, string>>> = []
    const { ports, send } = setup({
      kept: [],
      answers: [echo({ stamp: ASK.stamp, text: "other" })],
      prompts: () => [ASK],
      letGoHeldPrompts: (answers) => {
        lets.push(answers)
      },
    })
    await expect(drainHome(send, ports)).resolves.toEqual({
      kind: "failed",
      why: "refused",
    })
    expect(readSent(ports.storage, PAIRING).prompts).toEqual({})
    expect(lets).toEqual([{}])
  })

  it("still lets go what home held when home stops answering partway", async () => {
    const lets: Array<Readonly<Record<string, string>>> = []
    const second = { ...ASK, stamp: "drama-20261031T081503120Z" }
    const { ports } = setup({
      kept: [],
      prompts: () => [ASK, second],
      letGoHeldPrompts: (answers) => {
        lets.push(answers)
      },
    })
    let calls = 0
    const send: HomeCall = () => {
      calls += 1
      return calls === 1
        ? Promise.resolve(echo({ stamp: ASK.stamp, text: ASK.text }))
        : Promise.reject(noAnswer())
    }
    await expect(drainHome(send, ports)).rejects.toThrow(HomeUnansweredError)
    expect(lets).toEqual([{ [ASK.stamp]: expect.any(String) }])
  })
})

describe("the drain's notes around a session (C2927)", () => {
  const counts = (sessionId: string): PathCounts => ({
    sessionId,
    opens: 1,
    glances: 0,
    takenBack: 0,
    pickUps: 0,
  })
  const note = (sessionId: string): SessionNote => ({
    kind: "paths",
    key: sessionId,
    as: `as ${sessionId}`,
    note: counts(sessionId),
  })
  const echo = (sessionId: string): HomeAnswer => ({
    status: 200,
    body: JSON.stringify({ entry: { body: counts(sessionId) } }),
  })
  const LINE: KeyedGoing<SessionNote> = {
    going: [note("s1"), note("s2")],
    onPhone: () => true,
  }

  it("lets go by what home answered in this run alone, however the part ends, given this phone's sessions", async () => {
    const lets: Array<unknown> = []
    const local = [session("s1", "t1")]
    const { ports } = setup({
      kept: [],
      local,
      sessionNotes: () => LINE,
      letGoHeldSessionNotes: (answers, sessions) => {
        lets.push([Object.keys(answers), sessions])
      },
    })
    rememberSent(ports.storage, readSent(ports.storage, PAIRING), {
      sessionNotes: { "paths/earlier": "held" },
    })
    let calls = 0
    const send: HomeCall = () => {
      calls += 1
      return calls === 1
        ? Promise.resolve(echo("s1"))
        : Promise.reject(noAnswer())
    }
    await expect(drainHome(send, ports)).rejects.toThrow(HomeUnansweredError)
    expect(lets).toEqual([[["paths/s1"], local]])
  })

  it("forgets what home held of one before sending it again, so an answer lost leaves it waiting", async () => {
    const { ports, send } = setup({ kept: [], sessionNotes: () => LINE })
    rememberSent(ports.storage, readSent(ports.storage, PAIRING), {
      sessionNotes: { "paths/s1": "as it was", "paths/other": "as it is" },
    })
    const kept: Array<unknown> = []
    const lost: HomeCall = (method, path, body) => {
      if (!path.startsWith("/session-notes/")) return send(method, path, body)
      kept.push(readSent(ports.storage, PAIRING).sessionNotes)
      return Promise.reject(noAnswer())
    }
    await expect(drainHome(lost, ports)).rejects.toThrow(HomeUnansweredError)
    expect(kept).toEqual([{ "paths/other": "as it is" }])
    expect(readSent(ports.storage, PAIRING).sessionNotes).toEqual(kept[0])
  })

  it("goes on to what follows, and isn't short, when home keeps none yet", async () => {
    const answered: Array<ReadonlySet<string>> = []
    const { ports, send, puts } = setup({
      kept: [],
      answers: [{ status: 404, body: "" }],
      sessionNotes: () => LINE,
      hunchesAnswered: (hunches) => {
        answered.push(hunches)
      },
    })
    await expect(drainHome(send, ports)).resolves.toEqual({ kind: "synced" })
    expect(puts).toEqual(["/session-notes/paths/s1"])
    expect(answered).toHaveLength(1)
  })
})
