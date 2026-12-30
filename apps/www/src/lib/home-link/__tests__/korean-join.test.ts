/**
 * HOME-STATE HS3 (#4050), KPT1: the run that joins home's paces and sentence
 * tally with the phone's (`joinKorean`), through the real drain and topik's
 * own stores, against a home that answers `/korean/:kind` as `file_host`
 * does. The orders are topik's (`adapter/read-aloud-home`).
 */
import type { HomeCall } from "@some-ui/core-utils"
import {
  fingerprintOf,
  inMemoryStorage,
  isRecord,
  jsonOf,
} from "@some-ui/core-utils"
import { beforeEach, expect, it, vi } from "vitest"

import { HomeNoAnswerError } from "@/lib/device-backend/native-http/no-answer"
import { drainHome } from "@/lib/home-link/drain"
import { koreanGoing } from "@/lib/home-link/going"
import { LINK_CLOCK } from "@/lib/home-link/index"
import {
  joinKorean,
  koreanJoinAgain,
  koreanJoinDue,
  koreanLeft,
  readPaces,
} from "@/lib/home-link/korean-record"
import { readSent, rememberSent } from "@/lib/home-link/sent"

import { FRESH_MS } from "@/lib/pull-refresh/policy"

import { koreanPorts } from "./korean-ports"

const PACES = "topik:read-aloud-paces"
const TALLY = "topik:read-aloud-tally"
const ROW = {
  first: "2026-12-20T09:00:00.000Z",
  last: "2026-12-21T09:00:00.000Z",
  shown: 4,
  read: 2,
}

let entries: Map<string, unknown>
let asked: Array<string>
let status: number
/** Home's answer to a write, in place of keeping it, while it isn't null. */
let onPut: ((key: string) => number | "away" | null) | null
/** Runs as home's next answers are on their way. */
let onGet: (() => void) | null
beforeEach(() => {
  entries = new Map()
  asked = []
  status = 200
  onPut = null
  onGet = null
  koreanJoinAgain()
})

const send: HomeCall = (method, path, body) => {
  asked.push(`${method} ${path}`)
  if (method === "GET") {
    onGet?.()
    const kind = `${path.split("/")[2] ?? ""}/`
    const standing = [...entries]
      .filter(([key]) => key.startsWith(kind))
      .map(([key, value]) => ({
        key,
        revision: 1,
        body: value,
        writtenAt: "t",
      }))
    return Promise.resolve({
      status,
      body: JSON.stringify({ entries: standing }),
    })
  }
  const refusal = onPut?.(path.replace("/korean/", "")) ?? null
  if (refusal === "away")
    return Promise.reject(
      new HomeNoAnswerError({
        kind: "unreachable",
        retryable: true,
        summary: "Couldn't reach the home server.",
        cause: null,
      })
    )
  if (refusal !== null) return Promise.resolve({ status: refusal, body: "" })
  const value = jsonOf(typeof body === "string" ? body : "")
  entries.set(path.replace("/korean/", ""), value)
  return Promise.resolve({
    status: 200,
    body: JSON.stringify({ change: "kept", entry: { body: value } }),
  })
}

const run = (
  storage: ReturnType<typeof inMemoryStorage>,
  pairing = "p",
  stands = (): boolean => true
): ReturnType<typeof drainHome> => {
  return drainHome(
    send,
    koreanPorts(
      { koreanGoing, koreanJoinDue, joinKorean },
      pairing,
      storage,
      stands
    )
  )
}

it("brings home's paces and rows to a phone with none, sends none of them back, and reads once while in front", async () => {
  entries.set("pace/juda", { wordId: "juda", factor: 1.2, seen: 3 })
  entries.set("tally/s~3a~1", { sentence: "s:1", ...ROW })
  const storage = inMemoryStorage()
  await expect(run(storage)).resolves.toEqual({ kind: "synced" })
  expect(jsonOf(storage.getItem(PACES) ?? "")).toEqual({
    juda: { factor: 1.2, seen: 3 },
  })
  expect(jsonOf(storage.getItem(TALLY) ?? "")).toEqual({
    version: 1,
    rows: { "s:1": ROW },
  })
  expect(asked).toEqual(["GET /korean/pace", "GET /korean/tally"])
  await run(storage)
  expect(asked).toHaveLength(2)
  // In front again, and under another pairing: read again.
  koreanJoinAgain()
  await run(storage)
  await run(storage, "another")
  expect(asked.filter((ask) => ask.startsWith("GET"))).toHaveLength(6)
})

it("sends only what the phone knows more of, joined, and again where home came to hold less", async () => {
  entries.set("pace/juda", { wordId: "juda", factor: 1.2, seen: 3 })
  const storage = inMemoryStorage()
  storage.setItem(
    PACES,
    JSON.stringify({
      juda: { factor: 1, seen: 1 },
      hana: { factor: 1, seen: 2 },
    })
  )
  await run(storage)
  expect(asked).toEqual([
    "GET /korean/pace",
    "GET /korean/tally",
    "PUT /korean/pace/hana",
  ])
  // The other phone, on an older build, sent its own lower one over it.
  entries.set("pace/juda", { wordId: "juda", factor: 1, seen: 2 })
  koreanJoinAgain()
  await run(storage)
  expect(entries.get("pace/juda")).toEqual({
    wordId: "juda",
    factor: 1.2,
    seen: 3,
  })
})

it("sends no pace or row until home has answered with them, and asks again on the next run", async () => {
  status = 500
  const storage = inMemoryStorage()
  storage.setItem(PACES, JSON.stringify({ hana: { factor: 1, seen: 2 } }))
  storage.setItem(
    "topik:read-aloud-record",
    JSON.stringify({
      version: 1,
      days: [{ day: "2026-12-23", reps: 1, sets: 0, practiceMs: 1 }],
      totals: { reps: 1, sets: 0, practiceMs: 1 },
    })
  )
  // Said as home not taking them, not as all of it being there.
  await expect(run(storage)).resolves.toMatchObject({ kind: "failed" })
  // What isn't joined goes as before.
  expect([...entries.keys()]).toEqual(["record/phone"])
  expect(koreanJoinDue("p")).toBe(true)
  status = 200
  await run(storage)
  expect(entries.has("pace/hana")).toBe(true)
})

it("never sends its own lower one over home's from a full phone, not after another rep either", async () => {
  entries.set("pace/juda", { wordId: "juda", factor: 1.2, seen: 30 })
  entries.set("tally/s~3a~1", { sentence: "s:1", ...ROW })
  const before = new Map(entries)
  const kept = inMemoryStorage()
  kept.setItem(PACES, JSON.stringify({ juda: { factor: 1, seen: 1 } }))
  const row = { ...ROW, shown: 1, read: 0 }
  const rows = (shown: number): string =>
    JSON.stringify({
      version: 1,
      rows: { "s:1": { ...row, shown }, "s:9": row },
    })
  kept.setItem(TALLY, rows(1))
  const full = {
    ...kept,
    getItem: (key: string): string | null => kept.getItem(key),
    setItem: (): void => {
      throw new Error("quota")
    },
  }
  await run(full)
  // Another showing, which fits where the joined rows didn't.
  kept.setItem(TALLY, rows(2))
  await run(full)
  // What home had none of goes all the same.
  before.set("tally/s~3a~9", { sentence: "s:9", ...row })
  expect(entries).toEqual(before)
  // Asked once while in front, though nothing was kept.
  expect(asked.filter((ask) => ask.startsWith("GET"))).toHaveLength(2)
})

it("reads home again where the app went away while it was being read", async () => {
  const storage = inMemoryStorage()
  onGet = koreanJoinAgain
  await run(storage)
  expect(koreanJoinDue("p")).toBe(true)
  onGet = null
  await run(storage)
  expect(koreanJoinDue("p")).toBe(false)
})

it("ends as before where home doesn't answer and the phone has none waiting", async () => {
  status = 500
  await expect(run(inMemoryStorage())).resolves.toEqual({ kind: "synced" })
})

/** The other phone cleared after this one's `ROW`, which home never had, and read "s:2" since. */
const CLEAR = { clearedAt: "2026-12-22T00:00:00.000Z" }
const SINCE = {
  ...ROW,
  first: "2026-12-22T09:00:00.000Z",
  last: "2026-12-22T09:00:00.000Z",
}
const cleared = (): ReturnType<typeof inMemoryStorage> => {
  entries.set("tally/cleared", CLEAR)
  entries.set("tally/s~3a~2", { sentence: "s:2", ...SINCE })
  const storage = inMemoryStorage()
  storage.setItem(
    TALLY,
    JSON.stringify({ version: 1, rows: { "s:1": ROW, "s:2": ROW } })
  )
  return storage
}
const rowsOf = (storage: ReturnType<typeof inMemoryStorage>): unknown => {
  const kept = jsonOf(storage.getItem(TALLY) ?? "null")
  return isRecord(kept) ? kept.rows : null
}
const cutOf = (sentence: string, row = ROW): unknown => ({
  cut: sentence,
  cutAt: CLEAR.clearedAt,
  ...row,
})

it("keeps on home what a clear on the other phone takes here, and puts nothing over what was read since", async () => {
  const storage = cleared()
  await expect(run(storage)).resolves.toEqual({ kind: "synced" })
  expect(rowsOf(storage)).toEqual({ "s:2": SINCE })
  expect(entries.get("tally/~cut~s~3a~1")).toEqual(cutOf("s:1"))
  expect(entries.get("tally/~cut~s~3a~2")).toEqual(cutOf("s:2"))
  expect(entries.get("tally/s~3a~2")).toEqual({ sentence: "s:2", ...SINCE })
  // Read back, they are no one's rows; and they go once.
  asked = []
  koreanJoinAgain()
  await run(storage)
  expect(rowsOf(storage)).toEqual({ "s:2": SINCE })
  expect(asked).toEqual(["GET /korean/pace", "GET /korean/tally"])
})

it("doesn't clear until home has every row, home going away or failing between two of them", async () => {
  for (const answer of ["away", 500] as const) {
    entries = new Map()
    koreanJoinAgain()
    const storage = cleared()
    onPut = (key): typeof answer | null =>
      key === "tally/~cut~s~3a~2" ? answer : null
    await run(storage).catch(() => undefined)
    expect(rowsOf(storage)).toEqual({ "s:1": ROW, "s:2": ROW })
    expect(storage.getItem("topik:read-aloud-tally-cleared")).toBeNull()
    expect(koreanJoinDue("p")).toBe(true)
    onPut = null
    asked = []
    await expect(run(storage)).resolves.toEqual({ kind: "synced" })
    expect(rowsOf(storage)).toEqual({ "s:2": SINCE })
    expect(entries.get("tally/~cut~s~3a~2")).toEqual(cutOf("s:2"))
    // It goes on from where it was cut short, never from the first again.
    expect(asked.filter((ask) => ask.startsWith("PUT"))).toEqual([
      "PUT /korean/tally/~cut~s~3a~2",
    ])
  }
})

it("clears nothing on what a home the phone signed out of answers, whichever answer comes after (LOA1)", async () => {
  for (const last of ["GET", "PUT"] as const) {
    entries = new Map()
    koreanJoinAgain()
    const storage = cleared()
    let isPaired = true
    // The tally is the second read.
    let reads = 0
    onGet = (): void => {
      reads += 1
      if (last === "GET" && reads === 2) isPaired = false
    }
    onPut = (): null => {
      isPaired = false
      return null
    }
    await run(storage, "p", () => isPaired).catch(() => undefined)
    expect(isPaired).toBe(false)
    expect(rowsOf(storage)).toEqual({ "s:1": ROW, "s:2": ROW })
    expect(storage.getItem("topik:read-aloud-tally-cleared")).toBeNull()
    expect(koreanJoinDue("p")).toBe(true)
    onGet = null
    onPut = null
  }
})

it("clears nothing while home answers a row it takes with another one", async () => {
  const storage = cleared()
  onPut = (key): number | null => (key === "tally/~cut~s~3a~1" ? 200 : null)
  const failed = vi.spyOn(console, "error").mockImplementation(() => undefined)
  await expect(run(storage)).resolves.toMatchObject({ kind: "failed" })
  expect(JSON.stringify(failed.mock.calls)).toContain(
    "the clear made on the other phone waits"
  )
  failed.mockRestore()
  expect(rowsOf(storage)).toEqual({ "s:1": ROW, "s:2": ROW })
  expect(koreanJoinDue("p")).toBe(true)
  onPut = null
  await run(storage)
  expect(rowsOf(storage)).toEqual({ "s:2": SINCE })
  expect(entries.get("tally/~cut~s~3a~1")).toEqual(cutOf("s:1"))
})

it("clears all the same where home refuses a row for good, and reports it", async () => {
  const storage = cleared()
  onPut = (key): number | null => (key === "tally/~cut~s~3a~1" ? 422 : null)
  const failed = vi.spyOn(console, "error").mockImplementation(() => undefined)
  await run(storage)
  expect(rowsOf(storage)).toEqual({ "s:2": SINCE })
  expect(entries.get("tally/~cut~s~3a~2")).toEqual(cutOf("s:2"))
  expect(JSON.stringify(failed.mock.calls)).toContain("a row a clear takes")
  failed.mockRestore()
})

it("sends no row that what stands on home says all of", async () => {
  const storage = cleared()
  entries.set("tally/s~3a~1", { sentence: "s:1", ...ROW, shown: 9 })
  entries.set("tally/s~3a~2", { sentence: "s:2", ...ROW })
  await run(storage)
  expect(rowsOf(storage)).toBeNull()
  expect(asked.filter((ask) => ask.startsWith("PUT"))).toEqual([])
})

it("counts no row as home's by one an earlier clear took", async () => {
  const storage = cleared()
  const before = { cut: "s:1", cutAt: "2026-12-19T00:00:00.000Z" }
  entries.set("tally/~cut~s~3a~1", {
    ...before,
    shown: 10,
    read: 9,
    first: "2026-12-01T00:00:00.000Z",
    last: "2026-12-30T00:00:00.000Z",
  })
  await run(storage)
  expect(entries.get("tally/~cut~s~3a~1")).toEqual(cutOf("s:1"))
})

it("keeps on home a row it remembers sending that home has lost since", async () => {
  const storage = cleared()
  // It was sent at two showings, then at four; the backup had the two.
  entries.set("tally/s~3a~1", { sentence: "s:1", ...ROW, shown: 2 })
  const rows = { "tally/s~3a~1": fingerprintOf({ sentence: "s:1", ...ROW }) }
  rememberSent(storage, readSent(storage, "p"), { korean: rows })
  await run(storage)
  expect(entries.get("tally/~cut~s~3a~1")).toEqual(cutOf("s:1"))
  expect(rowsOf(storage)).toEqual({ "s:2": SINCE })
})

it("keeps on home what was shown while the rows a clear takes were going", async () => {
  const storage = cleared()
  const more = { ...ROW, shown: 5, last: "2026-12-21T10:00:00.000Z" }
  onPut = (key): null => {
    if (key === "tally/~cut~s~3a~2")
      storage.setItem(
        TALLY,
        JSON.stringify({ version: 1, rows: { "s:1": more, "s:2": ROW } })
      )
    return null
  }
  await run(storage)
  expect(entries.get("tally/~cut~s~3a~1")).toEqual(cutOf("s:1", more))
  expect(rowsOf(storage)).toEqual({ "s:2": SINCE })
})

it("reports once while in front that home's couldn't be read, though nothing waits here", async () => {
  const failed = vi.spyOn(console, "error").mockImplementation(() => undefined)
  const said = (): number =>
    failed.mock.calls.filter((call) =>
      JSON.stringify(call).includes("read back")
    ).length
  status = 500
  const storage = inMemoryStorage()
  await run(storage)
  await run(storage)
  expect(said()).toBe(2)
  koreanJoinAgain()
  await run(storage)
  expect(said()).toBe(4)
  failed.mockRestore()
})

const PAIRED = { kind: "paired", id: "p" } as const
const beside = (
  storage: ReturnType<typeof inMemoryStorage>
): ReturnType<typeof readPaces> => readPaces(send, storage, PAIRED)

it("shows the other phone's paces and rows before the lane has run, which then asks for neither (HERD9)", async () => {
  entries.set("pace/juda", { wordId: "juda", factor: 1.2, seen: 3 })
  entries.set("tally/s~3a~1", { sentence: "s:1", ...ROW })
  const storage = inMemoryStorage()
  storage.setItem(PACES, JSON.stringify({ hana: { factor: 1, seen: 2 } }))
  await expect(beside(storage)).resolves.toEqual({ kind: "synced" })
  expect(rowsOf(storage)).toEqual({ "s:1": ROW })
  asked = []
  await expect(run(storage)).resolves.toEqual({ kind: "synced" })
  expect(asked).toEqual(["PUT /korean/pace/hana"])
  // Joined while in front: nothing is asked again until it comes back.
  await beside(storage)
  expect(asked).toHaveLength(1)
})

it("leaves a clear that takes rows home lacks to the lane, which keeps them on home first (HERD9)", async () => {
  const { practiceLane } = await import("@/lib/home-link/practice")
  const storage = cleared()
  const was = practiceLane.revision()
  const hears = vi.fn()
  const stop = koreanLeft.subscribe(hears)
  await beside(storage)
  // Nothing written here says so, and a lane in step moments ago isn't run as
  // the app comes back (HERD5): this asks it for a run.
  expect(hears).toHaveBeenCalledTimes(1)
  expect(practiceLane.revision()).not.toBe(was)
  stop()
  expect(rowsOf(storage)).toEqual({ "s:1": ROW, "s:2": ROW })
  expect(asked.every((ask) => ask.startsWith("GET"))).toBe(true)
  await run(storage)
  expect(rowsOf(storage)).toEqual({ "s:2": SINCE })
  expect(entries.get("tally/~cut~s~3a~1")).toEqual(cutOf("s:1"))
})

it("asks the lane for a run where home holds less than this phone last heard, not for what it has yet to send (HERD9)", async () => {
  const storage = inMemoryStorage()
  storage.setItem(PACES, JSON.stringify({ juda: { factor: 1.2, seen: 3 } }))
  const was = koreanLeft.getSnapshot()
  await beside(storage)
  expect(koreanLeft.getSnapshot()).toBe(was)
  await run(storage)
  // The other phone, a little behind, wrote over it.
  entries.set("pace/juda", { wordId: "juda", factor: 1, seen: 1 })
  koreanJoinAgain()
  await beside(storage)
  expect(koreanLeft.getSnapshot()).toBe(was + 1)
  await run(storage)
  expect(entries.get("pace/juda")).toMatchObject({ seen: 3 })
})

it("lets go of an answer that comes once the app has gone away, or the lane has joined that kind (HERD9)", async () => {
  entries.set("pace/juda", { wordId: "juda", factor: 1.2, seen: 3 })
  const storage = inMemoryStorage()
  // Away and back while the first answer is out: all of it is read anew.
  onGet = (): void => {
    onGet = null
    koreanJoinAgain()
  }
  await beside(storage)
  expect(asked).toEqual([
    "GET /korean/pace",
    "GET /korean/pace",
    "GET /korean/tally",
  ])
  expect(storage.getItem(PACES)).not.toBeNull()
  koreanJoinAgain()
  // The lane joins the paces while they are on their way here, and home
  // fails it at the tally, so its next run reads home again.
  let isLaneIn = false
  await readPaces(
    async (method, path) => {
      const answer = await send(method, path)
      if (isLaneIn) return { status: 500, body: "" }
      isLaneIn = true
      onGet = (): void => {
        status = asked.at(-1) === "GET /korean/tally" ? 500 : 200
      }
      await run(storage)
      onGet = null
      status = 200
      return answer
    },
    storage,
    PAIRED
  )
  asked = []
  await run(storage)
  expect(asked).toEqual(["GET /korean/pace", "GET /korean/tally"])
})

it("asks home itself for what was read beside it a while ago (HERD9)", async () => {
  const storage = inMemoryStorage()
  await beside(storage)
  asked = []
  const now = vi.spyOn(LINK_CLOCK, "now")
  now.mockReturnValue(LINK_CLOCK.now() + FRESH_MS)
  await run(storage)
  now.mockRestore()
  expect(asked).toEqual(["GET /korean/pace", "GET /korean/tally"])
})
