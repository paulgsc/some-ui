/**
 * @vitest-environment jsdom
 *
 * **KAA1 (promise): a run that ends part way keeps what home took.**
 *
 * - _Claim:_ where a lane's run is stopped, or home goes silent or busy, each
 *   record home took in it stays taken on this phone, so the next run goes on
 *   with what is left and home is sent none of those again (LA15).
 * - _Family:_ every lane (`LaneId`) × how the run ended (stopped, home silent,
 *   home busy) × the write it ended after, each run ended after its first
 *   until nothing is left.
 * - _Proof:_ this file, each lane's real run over what fits a fixture. A lane
 *   missing from `LANES` doesn't compile, but aph's, whose package is the phone
 *   build's alone: `packages/ui/aph`'s `lib/__tests__/sync.test.ts` holds it,
 *   stopped. Of the lanes with many kinds these are played: Practice's
 *   sessions, shelf, LeetType log and hunches; the Jobs log; voice's notes on
 *   episodes; Rust Rounds' rounds, pastes and work spans.
 * - _Tolerance:_ the kinds not played are held by reading alone. One the phone
 *   counts as home's only once read back (a sitting of Rust Rounds, a LeetType
 *   session, a reflection) goes again where the end came between the two, and
 *   so does the close of a span another device started, until its week is
 *   read; home answers each as unchanged. What home refused may be offered
 *   again: that is each kind's own.
 */
import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"
import { inMemoryStorage, inSteps, isRecord } from "@some-ui/core-utils"
import type { KeptItem, Round, SpanEvent } from "@some-ui/rust-rounds"
import {
  exchangeRounds,
  INDEXING_01,
  keptRounds,
  workSpans,
} from "@some-ui/rust-rounds"
import { beforeEach, describe, expect, it } from "vitest"

import { noAnswer } from "@/test-support/no-answer"
import { sessionRecord } from "@/test-support/session-record"
import { appEventsWaiting, recordEngagement } from "@/lib/app-events"
import { ONE_OF_EACH } from "@/lib/clock/__tests__/one-of-each"
import { SyncStoppedError } from "@/lib/device-backend/home-sync"
import { episodeFeedback } from "@/lib/episode-feedback"
import { exchangeAppEvents } from "@/lib/home-link/app-events-send"
import { sendClockRecords } from "@/lib/home-link/clock-send"
import { drainHome } from "@/lib/home-link/drain"
import {
  phoneEpisodeNotes,
  sendEpisodeNotes,
} from "@/lib/home-link/episode-notes"
import type { LaneId } from "@/lib/home-link/lanes"
import { sendRustKept } from "@/lib/home-link/rust-kept"
import { sendRustSpans } from "@/lib/home-link/rust-spans"
import { logToSend, readSent } from "@/lib/home-link/sent"
import { copyHome } from "@/lib/home-link/sessions"
import { NO_STUDIO } from "@/lib/home-link/studio-log"
import { digest, OPENED_AT, ports } from "@/lib/jobs/__tests__/fixture"
import { exchangeJobs } from "@/lib/jobs/home"
import { EMPTY, step } from "@/lib/jobs/model"
import { createJobsRuntime } from "@/lib/jobs/runtime"
import { writeStored } from "@/lib/jobs/stored"
import { TYPESCRIPT } from "@/lib/quickfire/__tests__/fixture"
import { sendPicks } from "@/lib/quickfire/home"
import { quickfireStore } from "@/lib/quickfire/store"
import { createHunchOutbox } from "@/lib/shop-home/outbox"

import { home as leetypeHome, session as leetypeSession } from "./fake-home"

/** The records each lane has waiting, at least. */
const MANY = 6
const PAIRING = "p1"
const AT = "2026-11-14T03:00:00.000Z"
const WEEK = "2026-w47"

type Went = { readonly method: string; readonly what: string }
type Home = {
  readonly send: HomeCall
  /** What each run asked, in order. */
  readonly runs: Array<Array<Went>>
}

/** What home answers each lane's lists, holding nothing the phone lacks. */
const LISTS: Readonly<Record<string, unknown>> = {
  "/jobs": { events: [] },
  "/jobs/runs": { runs: [] },
  "/jobs/digests": { digests: [] },
  "/jobs/briefs": { briefs: [] },
  "/rust-rounds": { rounds: [] },
}

/** How a run ends after its writes: as a request of it is answered then. */
const ENDS: Readonly<Record<string, HomeCall>> = {
  stopped: () => Promise.reject(new SyncStoppedError()),
  "home silent": () => Promise.reject(noAnswer()),
  "home busy": () => Promise.resolve({ status: 429, body: "{}" }),
}

/** Home, which keeps all it is sent, and ends a run by `end` after `most` writes. */
function home(
  most: number,
  end: HomeCall
): Home & {
  readonly isCut: () => boolean
  readonly again: () => void
} {
  const runs: Array<Array<Went>> = [[]]
  const kept = new Map<string, string>()
  const sessions = new Map<string, Record<string, unknown>>()
  const spans = new Map<string, Record<string, unknown>>()
  const log = leetypeHome()
  let left = most
  let isCut = false
  const answer = (
    status: number,
    body: unknown
  ): { status: number; body: string } => ({
    status,
    body: JSON.stringify(body),
  })
  const send: HomeCall = async (method, path, body) => {
    if (left === 0) {
      isCut = true
      return end(method, path, body)
    }
    const text = typeof body === "string" ? body : ""
    runs.at(-1)?.push({ method, what: `${method} ${path} ${text}` })
    if (method !== "GET") left -= 1
    if (path.startsWith("/leetype")) return log.send(method, path, body)
    const sent: unknown = text === "" ? {} : JSON.parse(text)
    if (path.startsWith("/sessions")) {
      const id =
        path.split("/")[2] ??
        (isRecord(sent) && typeof sent.id === "string" ? sent.id : "")
      if (method === "GET" && path === "/sessions")
        return answer(200, [...sessions.values()])
      const had = sessions.get(id)
      if (method === "GET")
        return had === undefined ? answer(404, {}) : answer(200, had)
      const held = {
        ...(had ?? sessionRecord({ id })),
        ...(isRecord(sent) ? sent : {}),
        id,
      }
      sessions.set(id, held)
      return answer(had === undefined ? 201 : 200, held)
    }
    if (path.startsWith("/rust-work-spans")) {
      if (method === "GET")
        return answer(200, { week: WEEK, spans: [], open: null })
      if (!isRecord(sent)) return answer(422, {})
      const { at, ...event } = sent
      const start = spans.get(String(event.id))
      if (start === undefined) spans.set(String(event.id), { ...event, at })
      const { at: startedAt, ...held } = start ?? { ...event, at }
      return answer(201, {
        change: "added",
        span: {
          ...held,
          startedAt,
          keptAt: startedAt,
          closed: start === undefined ? null : { ...sent, keptAt: at },
        },
      })
    }
    if (method === "GET") {
      const held = kept.get(path)
      if (held !== undefined) return { status: 200, body: held }
      if (path.startsWith("/shelf/")) return answer(200, { items: [] })
      const list = LISTS[path.split("?")[0]]
      return list === undefined ? answer(404, {}) : answer(200, list)
    }
    kept.set(path, text)
    // Each route echoes what it was sent, under a name of its own.
    return answer(200, {
      change: path.startsWith("/shelf/") ? "kept" : "added",
      ...Object.fromEntries(
        ["record", "event", "entry", "settings", "note", "paste", "prompt"].map(
          (name) => [name, sent]
        )
      ),
    })
  }
  return {
    send,
    runs,
    isCut: () => isCut,
    again: (): void => {
      runs.push([])
      left = most
      isCut = false
    },
  }
}

type Run = (send: HomeCall) => Promise<HomeExchanged>

const upTo = <T>(make: (n: number) => T): Array<T> =>
  Array.from({ length: MANY }, (_, n) => make(n))

/** Each lane's records on this phone, and its run over them. */
const LANES: Readonly<Record<Exclude<LaneId, "aph">, () => Run>> = {
  practice: () => {
    const storage = inMemoryStorage()
    const local = upTo((n) =>
      sessionRecord({
        id: `s${String(n)}`,
        createdAt: `2026-10-24T20:00:0${String(n)}.000Z`,
        updatedAt: AT,
        status: "completed",
      })
    )
    const kept = upTo((n) => ({
      activity: "topik",
      key: `k${String(n)}`,
      body: `{"a":${String(n)}}`,
      savedAt: "t",
    }))
    const log = upTo((n) => leetypeSession(`l${String(n)}`))
    const hunches = createHunchOutbox({
      storage: () => storage,
      now: () => new Date(AT),
    })
    for (const n of upTo(String)) hunches.keep(`words ${n}`, `hunch ${n}`)
    const none = (): Promise<{ going: []; onPhone: () => boolean }> =>
      Promise.resolve({ going: [], onPhone: () => true })
    return (send) =>
      drainHome(send, {
        sendRemovals: () => Promise.resolve(),
        read: () => Promise.resolve({ local, kept, cached: [] }),
        logGoing: () =>
          Promise.resolve(logToSend(log, readSent(storage, PAIRING))),
        studioGoing: () => Promise.resolve(NO_STUDIO),
        reflectionsGoing: () => [],
        stands: () => true,
        letGoHeld: () => undefined,
        promptsGoing: () => [],
        letGoHeldPrompts: () => undefined,
        sessionNotesGoing: () => ({ going: [], onPhone: () => true }),
        letGoHeldSessionNotes: () => undefined,
        hunchesGoing: hunches.going,
        hunchesAnswered: hunches.answered,
        notesGoing: none,
        holdNotes: () => undefined,
        lensGoing: none,
        koreanGoing: none,
        pairing: PAIRING,
        storage,
        copy: copyHome,
      })
  },
  jobs: () => {
    const over = ports()
    const [pick] = digest("2026-10-18").picks
    const state = upTo((n) => n).reduce(
      (was, n) =>
        step(was, {
          type: "record",
          event: {
            type: "outcome",
            fingerprint: pick.fingerprint,
            event: "reply",
            on: "2026-10-20",
            note: String(n),
          },
          stamp: { id: `e${String(n)}`, at: `2026-10-18T16:0${String(n)}:00Z` },
        }),
      step(EMPTY, {
        type: "opened",
        digest: digest("2026-10-18"),
        at: OPENED_AT,
      })
    )
    expect(writeStored(over.storage, state)).toBe(true)
    const { keeping } = createJobsRuntime(over)
    return (send) => exchangeJobs(keeping, send)
  },
  voice: () => {
    for (const id of upTo(String))
      episodeFeedback.keep({
        id,
        feed: "call",
        episode: "2026-11-13",
        atMs: 134_000,
        categories: ["shallow"],
        writtenAt: AT,
      })
    const port = phoneEpisodeNotes(inMemoryStorage(), PAIRING)
    return (send) => sendEpisodeNotes(port, send)
  },
  "rust-rounds": () => {
    const rounds = keptRounds(inMemoryStorage())
    const pasted = upTo((n): Round => ({
      ...INDEXING_01,
      id: `indexing-0${String(n + 2)}`,
    }))
    rounds.hold({ ...rounds.held(), rounds: pasted })
    const storage = inMemoryStorage()
    const pastes = upTo((n): KeptItem => {
      const at = `2026-11-11T08:00:0${String(n)}.000Z`
      return {
        kind: "rustPastes",
        id: at,
        path: `/rust-weeks/2026-w46/pastes/${at}`,
        wire: { at, text: "error[E0499]", note: null },
      }
    })
    workSpans(storage).keep(() =>
      upTo((n) => n).flatMap((n): Array<SpanEvent> => [
        {
          kind: "start",
          id: `span-${String(n)}`,
          at: `2026-11-19T0${String(n)}:00:00.000Z`,
          week: WEEK,
          ticket: "TB-101",
          step: "read",
          exercise: null,
          points: [1, 2],
          device: "Phone",
        },
        {
          kind: "close",
          id: `span-${String(n)}`,
          at: `2026-11-19T0${String(n)}:30:00.000Z`,
          stoppedBy: "you",
          answer: "part",
          countedSeconds: 60,
        },
      ])
    )
    return (send) =>
      inSteps([
        (): Promise<HomeExchanged> => exchangeRounds(rounds, send),
        (): Promise<HomeExchanged> =>
          sendRustKept(send, pastes, storage, PAIRING),
        (): Promise<HomeExchanged> =>
          sendRustSpans(send, storage, PAIRING, WEEK),
      ])
  },
  "app-events": () => {
    for (const n of upTo((each) => each))
      recordEngagement(
        {
          kind: "passed-over",
          pipeline: "topik",
          affordance: "routine-lens",
          surface: "apk",
          at: `2026-11-03T09:05:0${String(n)}.000Z`,
          offeredAt: "2026-11-03T09:00:00.000Z",
          ending: "took-another",
        },
        null
      )
    expect(appEventsWaiting()).toHaveLength(MANY)
    return (send) =>
      exchangeAppEvents(send, localStorage, {
        pairing: PAIRING,
        stands: () => true,
      })
  },
  clock: () => {
    const storage = inMemoryStorage()
    return (send) => sendClockRecords(send, ONE_OF_EACH, storage, PAIRING)
  },
  quickfire: () => {
    const store = quickfireStore(inMemoryStorage())
    store.hold(TYPESCRIPT)
    for (const n of upTo((each) => each))
      store.pick({
        set: TYPESCRIPT.id,
        card: "q1",
        choice: "A",
        at: `2027-01-13T18:00:0${String(n)}.000Z`,
      })
    return (send) =>
      sendPicks(
        {
          store,
          home: () => [],
          now: () => Date.parse("2027-01-13T19:00:00Z"),
          stands: () => true,
          holds: () => undefined,
          untaken: () => undefined,
        },
        send
      )
  },
}

const writesOf = (run: ReadonlyArray<Went>): Array<string> =>
  run.flatMap(({ method, what }) => (method === "GET" ? [] : [what]))

beforeEach(() => {
  localStorage.clear()
})

describe("KAA1: a run ended after a write goes on from there", () => {
  const each = Object.entries(LANES).flatMap(([name, lane]) =>
    Object.entries(ENDS).map(([how, end]) => [name, how, lane, end] as const)
  )
  it.each(each)("%s, %s", async (_, _how, lane, end) => {
    const run = lane()
    const at = home(1, end)
    const going = (): Promise<HomeExchanged | null> =>
      run(at.send).catch((error: unknown) => {
        if (at.isCut()) return null
        throw error
      })
    let ended = await going()
    // Until a run goes through whole; a real one that heard busy says so.
    while (at.isCut() && at.runs.length < 100) {
      at.again()
      ended = await going()
    }
    expect(at.isCut()).toBe(false)
    expect(ended).toEqual({ kind: "synced" })
    const writes = at.runs.map(writesOf)
    expect(writes.flat().length).toBeGreaterThanOrEqual(MANY)
    // Something new each, but for the last run, which may only read.
    expect(writes.slice(0, -1).every((went) => went.length === 1)).toBe(true)
    expect(new Set(writes.flat()).size).toBe(writes.flat().length)
  })
})
