/**
 * The work tracker's spans go home (RR26, #3250), against a home kept in
 * memory that answers as paulgsc/server#1008 does: each event written once
 * (the same again is 200 unchanged, compared by `at` as text), one span open
 * at a time (a 409 carrying it), and a start before the latest close a 409
 * for good. What home said is remembered under the pairing, and a refusal
 * is never sent again.
 */
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import type { SpanEvent } from "@some-ui/rust-rounds"
import { workSpans } from "@some-ui/rust-rounds"
import { describe, expect, it, vi } from "vitest"

import {
  onSpansHeard,
  sendRustSpans,
  spanAtHome,
  spansOpenAtHome,
} from "@/lib/home-link/rust-spans"
import { readSent, rememberSent } from "@/lib/home-link/sent"
import { homeWeekIn } from "@/lib/home-link/work-weeks-copy"

const PAIRING = "pairing-1"
vi.mock("@/lib/home-link/index", async (original) => ({
  ...(await original<object>()),
  pairing: (): unknown => ({ kind: "paired", id: "pairing-1" }),
}))
const WEEK = "2026-w47"
const AT = "2026-11-19T09:00:00.000Z"

const start = (id: string, at: string): SpanEvent => ({
  kind: "start",
  id,
  at,
  week: WEEK,
  ticket: "TB-101",
  step: "read",
  exercise: null,
  points: [1, 2],
  device: "Phone",
})
const close = (id: string, at: string, countedSeconds: number): SpanEvent => ({
  kind: "close",
  id,
  at,
  stoppedBy: "you",
  answer: "part",
  countedSeconds,
})

type Rec = Readonly<Record<string, unknown>>
type Kept = { start: Rec; close: Rec | null }

/** A home that keeps spans as paulgsc/server#1008's `work_span` does. */
function memoryHome(): { send: HomeCall; calls: Array<string> } {
  const spans = new Map<string, Kept>()
  const calls: Array<string> = []
  const json = (status: number, body: unknown): HomeAnswer => ({
    status,
    body: JSON.stringify(body),
  })
  const shown = ({ start: s, close: c }: Kept): unknown => ({
    id: s["id"],
    week: s["week"],
    ticket: s["ticket"],
    step: s["step"],
    exercise: s["exercise"],
    points: s["points"],
    device: s["device"],
    startedAt: s["at"],
    keptAt: s["at"],
    closed: c === null ? null : { ...c, id: undefined, keptAt: c["at"] },
  })
  const answer = (method: string, path: string, body: unknown): HomeAnswer => {
    if (method === "GET") {
      const open = [...spans.values()].find((each) => each.close === null)
      return json(200, {
        week: WEEK,
        spans: [...spans.values()].map(shown),
        open: open === undefined ? null : shown(open),
      })
    }
    const event: Rec = JSON.parse(String(body))
    const id = String(event["id"])
    const held = spans.get(id)
    if (path.endsWith("/start")) {
      if (held !== undefined) {
        return held.start["at"] === event["at"]
          ? json(200, { change: "unchanged", span: shown(held) })
          : json(409, { error: { code: "conflict" } })
      }
      const open = [...spans.values()].find((each) => each.close === null)
      if (open !== undefined) {
        return json(409, { error: { code: "conflict" }, open: shown(open) })
      }
      const latest = [...spans.values()]
        .flatMap((each) =>
          each.close === null ? [] : [String(each.close["at"])]
        )
        .sort()
        .at(-1)
      if (latest !== undefined && String(event["at"]) < latest) {
        return json(409, { error: { code: "conflict" } })
      }
      const kept: Kept = { start: event, close: null }
      spans.set(id, kept)
      return json(201, { change: "added", span: shown(kept) })
    }
    if (held === undefined) return json(404, {})
    if (held.close !== null) {
      return held.close["at"] === event["at"]
        ? json(200, { change: "unchanged", span: shown(held) })
        : json(409, { error: { code: "conflict" } })
    }
    held.close = event
    return json(201, { change: "added", span: shown(held) })
  }
  const send: HomeCall = async (method, path, body) => {
    calls.push(`${method} ${path}`)
    return Promise.resolve(answer(method, path, body))
  }
  return { send, calls }
}

describe("the tracker's spans, sent home", () => {
  it("sends a span made offline, start then close, and reads the week back", async () => {
    const storage = inMemoryStorage()
    workSpans(storage).keep(() => [
      start("a", "2026-11-19T09:40:00.000Z"),
      close("a", "2026-11-19T10:40:00.000Z", 1800),
    ])
    const home = memoryHome()
    const done = await sendRustSpans(home.send, storage, PAIRING, WEEK)
    expect(done).toEqual({ kind: "synced" })
    expect(home.calls).toEqual([
      "POST /rust-work-spans/start",
      "POST /rust-work-spans/close",
      `GET /rust-work-spans?week=${WEEK}`,
    ])
    expect(readSent(storage, PAIRING).rustSpans).toEqual({
      "a/start": "held",
      "a/close": "held",
    })
    expect(homeWeekIn(storage, { kind: "paired", id: PAIRING }, WEEK)).toEqual([
      expect.objectContaining({ id: "a" }),
    ])
    expect(spansOpenAtHome()).toBeNull()

    // Nothing goes twice.
    home.calls.length = 0
    await sendRustSpans(home.send, storage, PAIRING, WEEK)
    expect(home.calls).toEqual([`GET /rust-work-spans?week=${WEEK}`])
  })

  it("doesn't know what home has open once a run stops after a start home took (KAA1)", async () => {
    const storage = inMemoryStorage()
    const home = memoryHome()
    await sendRustSpans(home.send, storage, PAIRING, WEEK)
    expect(spansOpenAtHome()).toBeNull()

    workSpans(storage).keep(() => [start("a", "2026-11-19T09:40:00.000Z")])
    const stopped: HomeCall = (method, path, body) =>
      method === "GET"
        ? Promise.reject(new Error("stopped"))
        : home.send(method, path, body)
    await expect(
      sendRustSpans(stopped, storage, PAIRING, WEEK)
    ).rejects.toThrow("stopped")
    expect(readSent(storage, PAIRING).rustSpans).toEqual({ "a/start": "held" })
    // Null would read as the owner's own span closed.
    expect(spansOpenAtHome()).toBeUndefined()

    home.calls.length = 0
    await sendRustSpans(home.send, storage, PAIRING, WEEK)
    expect(home.calls).toEqual([`GET /rust-work-spans?week=${WEEK}`])
    expect(spansOpenAtHome()).toMatchObject({ id: "a" })
  })

  it.each([
    ["the run stopped", (): Promise<HomeAnswer> => Promise.reject(new Error())],
    [
      "home was busy",
      (): Promise<HomeAnswer> => Promise.resolve({ status: 429, body: "{}" }),
    ],
  ])(
    "reads the week of another device's span it closed, though %s first (KAA1)",
    async (_, end) => {
      const storage = inMemoryStorage()
      const home = memoryHome()
      const { kind: _kind, ...theirs } = start("b", "2026-11-19T09:00:00.000Z")
      await home.send("POST", "/rust-work-spans/start", JSON.stringify(theirs))
      workSpans(storage).keep(() => [
        close("b", "2026-11-19T10:00:00.000Z", 60),
      ])
      const ended: HomeCall = (method, path, body) =>
        method === "GET" ? end() : home.send(method, path, body)
      // This phone is in the week after.
      await sendRustSpans(ended, storage, PAIRING, "2026-w48").catch(() => null)
      expect(readSent(storage, PAIRING).rustSpans).toEqual({})
      home.calls.length = 0
      await sendRustSpans(home.send, storage, PAIRING, "2026-w48")
      expect(home.calls).toContain(`GET /rust-work-spans?week=${WEEK}`)
      expect(readSent(storage, PAIRING).rustSpans).toEqual({
        "b/close": "held",
      })
    }
  )

  it("keeps a past week home gave though the read of another then stopped (KAA1)", async () => {
    const storage = inMemoryStorage()
    const weekOf: Readonly<Record<string, string>> = {
      b: "2026-w47",
      c: "2026-w46",
    }
    const closes = [
      close("b", "2026-11-19T10:00:00.000Z", 60),
      close("c", "2026-11-19T11:00:00.000Z", 60),
    ]
    workSpans(storage).keep(() => closes)
    const span = (id: string, week: string): Rec => {
      const { kind: _kind, at, ...theirs } = start(id, AT)
      const closed = closes.find((each) => each.id === id)
      return {
        ...theirs,
        week,
        startedAt: at,
        keptAt: at,
        closed: { ...closed, keptAt: at },
      }
    }
    const send: HomeCall = (method, path, body) => {
      const week = path.split("week=")[1] ?? ""
      if (week === "2026-w46") return Promise.reject(new Error("stopped"))
      const sent: Rec = method === "GET" ? {} : JSON.parse(String(body))
      const id = String(sent["id"])
      const spans = week === "2026-w47" ? [span("b", week)] : []
      return Promise.resolve({
        status: method === "GET" ? 200 : 201,
        body: JSON.stringify(
          method === "GET"
            ? { week, spans, open: null }
            : { change: "added", span: span(id, weekOf[id] ?? "") }
        ),
      })
    }
    await expect(
      sendRustSpans(send, storage, PAIRING, "2026-w48")
    ).rejects.toThrow("stopped")
    // The one whose week it lacks still goes again, for that.
    expect(readSent(storage, PAIRING).rustSpans).toEqual({ "b/close": "held" })
    expect(
      homeWeekIn(storage, { kind: "paired", id: PAIRING }, "2026-w47")
    ).toEqual([expect.objectContaining({ id: "b" })])
  })

  it("keeps a start before the latest close on the phone, refused for good with its close", async () => {
    const storage = inMemoryStorage()
    const home = memoryHome()
    // Another device's span, closed at 10:40.
    await home.send(
      "POST",
      "/rust-work-spans/start",
      JSON.stringify({
        ...start("b", "2026-11-19T09:00:00.000Z"),
        kind: undefined,
      })
    )
    await home.send(
      "POST",
      "/rust-work-spans/close",
      JSON.stringify({
        ...close("b", "2026-11-19T10:40:00.000Z", 60),
        kind: undefined,
      })
    )
    workSpans(storage).keep(() => [
      start("a", "2026-11-19T10:00:00.000Z"),
      close("a", "2026-11-19T10:30:00.000Z", 600),
    ])
    home.calls.length = 0
    await sendRustSpans(home.send, storage, PAIRING, WEEK)
    expect(home.calls).toEqual([
      "POST /rust-work-spans/start",
      `GET /rust-work-spans?week=${WEEK}`,
    ])
    const memory = readSent(storage, PAIRING)
    expect(spanAtHome(memory)("a/start")).toBe("refused")
    expect(spanAtHome(memory)("a/close")).toBe("refused")
    expect(workSpans(storage).list()).toHaveLength(2)

    home.calls.length = 0
    await sendRustSpans(home.send, storage, PAIRING, WEEK)
    expect(home.calls).toEqual([`GET /rust-work-spans?week=${WEEK}`])
  })

  it("tells who shows the week what home gave of it, though the run then fails", async () => {
    const storage = inMemoryStorage()
    workSpans(storage).keep(() => [
      start("a", "2026-11-19T09:00:00.000Z"),
      close("a", "2026-11-19T09:30:00.000Z", 600),
    ])
    rememberSent(storage, readSent(storage, PAIRING), {
      rustSpans: { "a/start": "again", "a/close": "again" },
    })
    const home = memoryHome()
    const send: HomeCall = async (method, path, body) => {
      if (method === "POST") throw new Error("no answer")
      return home.send(method, path, body)
    }
    const told = vi.fn()
    const stop = onSpansHeard(told)
    await expect(sendRustSpans(send, storage, PAIRING, WEEK)).rejects.toThrow(
      "no answer"
    )
    stop()
    expect(told).toHaveBeenCalledOnce()
  })

  it("tells who listens once a run, with the span open as home now has it", async () => {
    const storage = inMemoryStorage()
    const home = memoryHome()
    await sendRustSpans(home.send, storage, PAIRING, WEEK)
    expect(spansOpenAtHome()).toBeNull()
    workSpans(storage).keep(() => [start("a", "2026-11-19T09:00:00.000Z")])
    const told: Array<[string, string | null | undefined]> = []
    const stop = onSpansHeard(() => {
      const said = spanAtHome(readSent(storage, PAIRING))("a/start")
      const open = spansOpenAtHome()
      told.push([said, open === null ? null : open?.id])
    })
    await sendRustSpans(home.send, storage, PAIRING, WEEK)
    stop()
    expect(told).toEqual([["held", "a"]])
  })

  it("says nothing of what is open while this phone's start waits on another span", async () => {
    const storage = inMemoryStorage()
    const home = memoryHome()
    await home.send(
      "POST",
      "/rust-work-spans/start",
      JSON.stringify({
        ...start("b", "2026-11-19T09:00:00.000Z"),
        kind: undefined,
      })
    )
    workSpans(storage).keep(() => [start("a", "2026-11-19T09:10:00.000Z")])
    await sendRustSpans(home.send, storage, PAIRING, WEEK)
    expect(readSent(storage, PAIRING).rustSpans).toEqual({})
    expect(spansOpenAtHome()).toBeUndefined()
  })
})
