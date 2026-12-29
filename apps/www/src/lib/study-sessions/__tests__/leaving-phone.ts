/**
 * A phone and a home for the tests of what leaves (`leave.test.ts`,
 * `leave-random.test.ts`): the app's own copy (`sessionsCopy`), leaver
 * (`createLeaver`), copy to home (`copySessionsTo`) and records of what was
 * let go, over a storage and a store that can refuse, or close, at any write.
 */
import { openNodeSqlite } from "@/test-support/node-sqlite-driver"
import type { HomeCall, KeyedStorage } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"

import { openDeviceBackend } from "@/lib/device-backend/backend"
import type { DeviceBackend } from "@/lib/device-backend/interceptor"
import { createDeviceFetch } from "@/lib/device-backend/interceptor"
import type { LeftSession } from "@/lib/device-backend/sessions-left"
import { movedBy } from "@/lib/device-backend/sessions-left"
import type { HomeDocs } from "@/lib/home-link/home-copy"
import type { Pairing } from "@/lib/home-link/model"
import {
  lastSent,
  readSent,
  rememberSent,
  SENT_KEY,
  sessionsHeld,
  sessionsToSend,
} from "@/lib/home-link/sent"
import { homeTransport } from "@/lib/home-link/sessions"
import type { Asked } from "@/lib/home-link/while-busy"
import type { StudySessions } from "@/lib/study-sessions/home"
import {
  heldAsIsOf,
  homeIdIn,
  sessionsCopy,
  studySessions,
} from "@/lib/study-sessions/home"
import { createLeaver } from "@/lib/study-sessions/leave"
import {
  fillLetGo,
  noteLetGo,
  SESSIONS_LET_GO_KEY,
  sessionsLetGo,
} from "@/lib/study-sessions/let-go"
import type { SessionRecord } from "@/lib/tenant"
import { readReceipt, RECEIPT_KEY } from "@/lib/tenant/copy-receipt"
import { createHttpSessionsRepository } from "@/lib/tenant/http-sessions-repository"
import { copySessionsTo } from "@/lib/tenant/sessions-copy"

const BASE = "https://home.example/api/v1"

/** Every key of the page's storage a phone here writes. */
const KEYS = ["copy", SENT_KEY, RECEIPT_KEY, SESSIONS_LET_GO_KEY]

/** The app closed: nothing after it runs. */
class Closed extends Error {}

export type Home = {
  /** Its clock, by which it dates each write. */
  readonly clock: { now: number }
  /**
   * Whether, of two made at one time, it lists the one it was sent first
   * last: its order says nothing of them (`ORDER BY created_at DESC`).
   */
  readonly ties: { isFirstLast: boolean }
  send: HomeCall
  list: () => Promise<Array<SessionRecord>>
  remove: (id: string) => Promise<void>
  patch: (id: string, patch: Partial<SessionRecord>) => Promise<void>
}

/** The list `body`, those made at one time the other way round. */
function tiesTurned(body: string): string {
  const all: Array<SessionRecord> = JSON.parse(body)
  return JSON.stringify(
    all.reverse().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  )
}

/** A home of its own: a second device backend, which answers `/sessions` as `file_host` does. */
export async function openHome(): Promise<Home> {
  const clock = { now: Date.parse("2026-12-27T18:00:00Z") }
  const ties = { isFirstLast: false }
  const backend: DeviceBackend = await openDeviceBackend(
    openNodeSqlite(),
    () => clock.now
  )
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
    const body = await response.text()
    return {
      status: response.status,
      body:
        method === "GET" && path === "/sessions" && ties.isFirstLast
          ? tiesTurned(body)
          : body,
    }
  }
  const web = createHttpSessionsRepository(homeTransport(send))
  return {
    clock,
    ties,
    send,
    list: () => web.list(),
    remove: async (id): Promise<void> => {
      await send("DELETE", `/sessions/${id}`)
    },
    patch: async (id, patch): Promise<void> => {
      await web.update(id, patch)
    },
  }
}

/** A session made at `minute`, finished ten minutes on. */
export function finished(name: string, minute: number): SessionRecord {
  const at = (m: number): string =>
    new Date(Date.UTC(2026, 11, 20, 8, m)).toISOString()
  return {
    id: `session-${name.padEnd(16, "_")}`,
    name,
    status: "completed",
    activities: [],
    scenes: [{ scene_name: name, start_time: 0, duration: 600_000, ui: [] }],
    layoutMode: "basic",
    totalDurationMs: 600_000,
    createdAt: at(minute),
    startedAt: at(minute),
    updatedAt: at(minute + 11),
    completedAt: at(minute + 10),
  }
}

export class TestPhone {
  readonly kept = inMemoryStorage()
  /** Its database: its rows, and those that left (`device-backend/sessions-left`). */
  own: Array<SessionRecord> = []
  left: ReadonlyArray<LeftSession> = []
  pairing: Pairing
  home: Home
  /** Characters the page's storage still takes. */
  room = Infinity
  /** Writes, to storage or the store, until the app closes. */
  writes = Infinity
  isAway = false
  /** Run once home has answered a read, before the phone hears it. */
  onAnswer: () => Promise<void> | void = () => undefined
  /** Run as the phone hears home's answer. */
  onHeard: () => void = () => undefined
  readonly open = new Set<string>()
  /** The phone's clock: two days past home's, so what home has is settled. */
  now = Date.parse("2026-12-29T18:00:00Z")
  readonly storage: KeyedStorage
  private copy: HomeDocs

  constructor(
    home: Home,
    pairing = "p-1",
    private readonly keeps?: number
  ) {
    this.home = home
    this.pairing = { kind: "paired", id: pairing }
    this.storage = {
      getItem: (key): string | null => this.kept.getItem(key),
      removeItem: (key): void => {
        this.kept.removeItem(key)
      },
      setItem: (key, value): void => {
        this.write()
        const grows = value.length - (this.kept.getItem(key)?.length ?? 0)
        if (grows > this.room) throw new Error("quota")
        this.room -= grows
        this.kept.setItem(key, value)
      },
    }
    this.copy = this.start()
  }

  /** Counts a write; past the last, the app is closed. */
  private write(): void {
    if (this.writes <= 0) throw new Closed()
    this.writes -= 1
  }

  private sent(): ReturnType<typeof readSent> | null {
    return this.pairing.kind === "paired"
      ? readSent(this.storage, this.pairing.id)
      : null
  }

  /**
   * The page's storage as the system last saved it: killed, the app opens
   * again on that, while its database has every write (KS1).
   */
  private saved = new Map<string, string>()
  save(): void {
    this.saved = new Map(KEYS.map((key) => [key, this.kept.getItem(key) ?? ""]))
  }
  kill(): void {
    for (const key of KEYS) {
      const was = this.saved.get(key) ?? ""
      if (was === "") this.kept.removeItem(key)
      else this.kept.setItem(key, was)
    }
    this.start()
  }

  /** The app opened anew over what is stored. */
  start(): HomeDocs {
    this.writes = Infinity
    this.copy = sessionsCopy({
      left: () => Promise.resolve([...this.left]),
      key: "copy",
      storage: () => this.storage,
      own: () => Promise.resolve([...this.own]),
      ask: async (): Promise<Asked> => {
        if (this.isAway) return { kind: "unreachable" }
        const answer = await this.home.send("GET", "/sessions")
        await this.onAnswer()
        return { kind: "answered", answer }
      },
      heard: (answer, under): Promise<void> => {
        fillLetGo(
          this.storage,
          [...this.own, ...this.left],
          lastSent(this.storage)
        )
        const moved = movedBy(this.left, homeIdIn(answer), {
          pairing: under,
          scope: null,
        })
        this.left = this.left.map(
          (row) => moved.find(({ id }) => id === row.id) ?? row
        )
        this.onHeard()
        return Promise.resolve()
      },
      heldAsIs: () => Promise.resolve(heldAsIsOf(this.own, this.sent())),
      inFront: () => true,
      pairing: () => this.pairing,
      watchPairing: () => (): void => undefined,
      leaves: createLeaver(
        {
          now: () => this.now,
          stands: (under) =>
            this.pairing.kind === "paired" && this.pairing.id === under,
          own: () => Promise.resolve([...this.own]),
          storage: () => this.storage,
          mayLeave: ({ id, status }) =>
            status === "completed" && !this.open.has(id),
          leave: (leaving, under, may) => {
            this.write()
            const going = leaving.filter(
              ({ id, updatedAt }) =>
                may(id) &&
                this.own.some((s) => s.id === id && s.updatedAt === updatedAt)
            )
            const ids = new Set(going.map(({ id }) => id))
            this.own = this.own.filter(({ id }) => !ids.has(id))
            this.left = [
              ...this.left.filter(({ id }) => !ids.has(id)),
              ...going.map((one) => ({
                ...one,
                pairing: under,
                scope: null,
                listed: true,
                letGo: false,
              })),
            ]
            return Promise.resolve([...ids])
          },
          forget: (left) => {
            this.forget(left.map(({ id }) => id))
          },
        },
        this.keeps
      ),
    })
    return this.copy
  }

  private forget(ids: ReadonlyArray<string>): void {
    const receipt = readReceipt(this.storage)
    for (const id of ids) Reflect.deleteProperty(receipt, id)
    this.storage.setItem(RECEIPT_KEY, JSON.stringify(receipt))
  }

  /** Reads home's list; an app closed on the way is opened again after. */
  async read(): Promise<void> {
    try {
      await this.copy.refresh()
    } catch (error) {
      if (!(error instanceof Closed)) throw error
    }
    if (this.writes <= 0) this.start()
  }

  /** The drain's sessions part (`home-link/drain`). */
  async send(): Promise<void> {
    const sent = this.sent()
    if (sent === null || this.isAway) return
    for (const session of sessionsToSend(this.own, sent)) {
      const { outcome } = await copySessionsTo(
        [session],
        createHttpSessionsRepository(homeTransport(this.home.send)),
        this.storage
      )
      const now = this.sent()
      if (outcome.kind === "copied" && now !== null)
        rememberSent(this.storage, now, { sessions: sessionsHeld([session]) })
    }
  }

  view(): StudySessions {
    return studySessions(
      this.own,
      this.copy.docs(),
      this.pairing.kind === "reading" ? "unread" : this.sent(),
      {
        letGo: sessionsLetGo(this.storage),
        left: this.left,
      }
    )
  }

  /** The names its copy of home's holds. */
  held(): ReadonlyArray<unknown> {
    return this.copy.docs().held.map(({ name }) => name)
  }

  sees(): ReadonlyArray<string> {
    return this.view()
      .sessions.map(({ name }) => name)
      .sort()
  }

  /**
   * "Let it go" of a session shown here (`home-link/study-let-go`), once home
   * holds it, noted in the database as its row goes (SLG1); false where the
   * list doesn't offer it.
   */
  letGo(name: string): boolean {
    const row = this.own.find((s) => s.name === name)
    if (row === undefined) {
      const { sessions, left } = this.view()
      const one = sessions.find((s) => s.name === name && left.has(s.id))
      if (one === undefined) return false
      this.left = this.left.map((each) =>
        each.id === one.id ? { ...each, letGo: true } : each
      )
      noteLetGo(this.storage, [one])
      return true
    }
    this.own = this.own.filter((s) => s !== row)
    this.left = [
      ...this.left.filter(({ id }) => id !== row.id),
      {
        id: row.id,
        homeId: row.id,
        createdAt: row.createdAt,
        completedAt: row.completedAt ?? null,
        updatedAt: row.updatedAt,
        pairing: "",
        scope: null,
        listed: false,
        letGo: true,
      },
    ]
    noteLetGo(this.storage, [row])
    this.forget([row.id])
    return true
  }
}
