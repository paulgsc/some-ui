/**
 * LG2 (HS8, #4277): a sitting of Rust Rounds' cards leaves the phone once
 * home holds it as it is, over a real log, copy and memory of what home
 * holds; and at every write the app may be closed on, each one is on the
 * phone or at home.
 */
import type { HomeCall, KeyedStorage } from "@some-ui/core-utils"
import {
  canonicalJson,
  fingerprintOf,
  inMemoryStorage,
} from "@some-ui/core-utils"
import type { Played, Session } from "@some-ui/rust-rounds"
import {
  keptGoing,
  keptRounds,
  NOTHING_PLAYED,
  sittingItem,
  UNHEARD,
} from "@some-ui/rust-rounds"
import { describe, expect, it, vi } from "vitest"

import type { HomeCopy } from "@/lib/home-link/home-copy"
import type { Pairing } from "@/lib/home-link/model"
import { roundLogCopy } from "@/lib/home-link/round-log-copy"
import { heldSitting, keptCounts } from "@/lib/home-link/rust-kept"
import { forgetSittings, readSent, rememberSent } from "@/lib/home-link/sent"
import type { SittingPorts } from "@/lib/home-link/sittings-let-go"
import {
  ASKED_A_RUN,
  askThenLetGo,
  leavable,
  letGoSittings,
} from "@/lib/home-link/sittings-let-go"

const LOG = "some-ui:rust-rounds.log"
const at = (n: number): string =>
  new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString()
const sitting = (n: number, note: string | null = null): Session => ({
  id: `s${String(n)}`,
  startedAt: at(n),
  cards: [
    {
      round: "indexing-01",
      card: `c${String(n)}`,
      at: at(n),
      picked: null,
      note,
      refines: null,
      skipped: false,
      rustc: null,
    },
  ],
  pinned: [],
  fromMyDesk: [],
  tutorGuessedWrong: [],
})
const many = (count: number): ReadonlyArray<Session> =>
  Array.from({ length: count }, (_, n) => sitting(n))

/** What home's answer says of `sessions`. */
const answer = (sessions: ReadonlyArray<Session>): Played => ({
  ...NOTHING_PLAYED,
  lastAt: new Map(
    sessions.flatMap(({ cards }) =>
      cards.map((each): [string, string] => [
        `${each.round}/${each.card}`,
        each.at,
      ])
    )
  ),
  notes: new Set(
    sessions.flatMap(({ cards }) =>
      cards.flatMap(({ note }) => (note === null ? [] : [note]))
    )
  ),
})

const PAIRED: Pairing = { kind: "paired", id: "p1" }

type Phone = {
  readonly storage: KeyedStorage
  readonly copy: HomeCopy
  readonly run: (over?: Partial<SittingPorts>) => void
  /** Whether one waits only for home's answer of what was played. */
  readonly waits: (over?: Partial<SittingPorts>) => boolean
  /** The lane's step: home asked again, then letting go; `during` as it is asked. */
  readonly ask: (
    home: Home,
    over?: Partial<SittingPorts>,
    standsNow?: () => boolean
  ) => Promise<unknown>
  readonly log: () => ReadonlyArray<string>
  readonly copied: () => ReadonlyArray<string>
  /** The sittings asked of home, one by one. */
  readonly asked: ReadonlyArray<string>
}

/** Home's log by what it answers: `drops` are never answered, from there on nothing is. */
class Home {
  readonly held = new Map<string, string>()
  readonly calls: Array<string> = []
  /** Answers its reading back with this instead. */
  misreads: string | null = null
  constructor(private readonly dropsAt: number | null = null) {}

  readonly call: HomeCall = (method, path, body) => {
    if (this.calls.length === this.dropsAt)
      return Promise.reject(new Error("no answer"))
    const id = path.split("/").at(-1) ?? ""
    this.calls.push(`${method} ${id}`)
    // Home's log only grows: another it can't go on from is refused.
    const was = this.held.get(id)
    if (method === "PUT" && was !== undefined && was !== body)
      return Promise.resolve({ status: 409, body: "{}" })
    if (method === "PUT") this.held.set(id, String(body))
    const text = this.misreads ?? this.held.get(id)
    return Promise.resolve(
      method === "PUT"
        ? { status: 201, body: JSON.stringify({ id }) }
        : text === undefined
          ? { status: 404, body: "" }
          : { status: 200, body: text }
    )
  }
}

/** The app opened on `storage`, home holding `held` of its sittings. */
function launch(
  storage: KeyedStorage,
  held: ReadonlyArray<Session>,
  pairing: Pairing = PAIRED
): Phone {
  const store = keptRounds(storage)
  const asked: Array<string> = []
  const log = (): ReadonlyArray<string> =>
    store.open().log.sessions.map(({ id }) => id)
  const copy = roundLogCopy({
    key: "copy",
    storage: () => storage,
    inFront: () => true,
    pairing: () => pairing,
    watchPairing: () => (): void => undefined,
    askList: () =>
      Promise.resolve({
        kind: "answered",
        answer: {
          status: 200,
          body: JSON.stringify({
            sessions: held.map(({ id, startedAt }) => ({
              id,
              startedAt,
              sha256: `sha-${id}`,
            })),
          }),
        },
      }),
    askOne: (id) => {
      asked.push(id)
      return Promise.resolve({ kind: "unreachable" })
    },
    own: () => new Set(log()),
  })
  const under = pairing.kind === "paired" ? pairing.id : ""
  const ports = (over: Partial<SittingPorts>): SittingPorts => {
    const sent = readSent(storage, under)
    return {
      store,
      homeHolds: (session) => heldSitting(sent, session),
      soundWaits: () => false,
      played: () => answer(held),
      adopt: (sessions) => copy.adopt(sessions.map((each) => ({ ...each }))),
      noteLeft: () => undefined,
      ...over,
    }
  }
  return {
    storage,
    copy,
    asked,
    log,
    copied: () => copy.held().map(({ id }) => id),
    run: (over = {}) => letGoSittings(ports(over)),
    waits: (over = {}) => leavable(ports(over)).waits,
    ask: (home, over = {}, standsNow = (): boolean => true) =>
      askThenLetGo(home.call, storage, under, () =>
        standsNow() ? ports(over) : null
      ),
  }
}

/** A phone's storage with `sessions` in its log, home remembered to hold `held`. */
function phoneWith(
  sessions: ReadonlyArray<Session>,
  held: ReadonlyArray<Session> = sessions,
  storage: KeyedStorage = inMemoryStorage()
): KeyedStorage {
  storage.setItem(
    LOG,
    JSON.stringify({ schema: "some-ui.rust-round-log/1", sessions })
  )
  remember(storage, held)
  return storage
}

/** Home remembered to hold `held`. */
function remember(storage: KeyedStorage, held: ReadonlyArray<Session>): void {
  rememberSent(storage, readSent(storage, "p1"), {
    roundLog: Object.fromEntries(
      held.map((each) => [each.id, fingerprintOf(sittingItem(each).wire)])
    ),
  })
}

const ids = (sessions: ReadonlyArray<Session>): ReadonlyArray<string> =>
  sessions.map(({ id }) => id)

describe("a sitting home holds", () => {
  it("leaves, the whole backlog at once, and stays readable here and counted", () => {
    const all = many(30)
    const storage = phoneWith(all)
    const phone = launch(storage, all)
    phone.run()
    expect(phone.log()).toEqual([])
    expect(phone.copied()).toEqual(ids(all))
    expect(launch(storage, all).copied()).toEqual(ids(all))
    const going = keptGoing(storage, 0, true)
    expect(going).toEqual([])
    expect(keptCounts(going, readSent(storage, "p1"))).toMatchObject({
      held: { roundLog: 30 },
      waiting: { roundLog: 0 },
    })
  })

  it("leaves alone: what home hasn't, refused, or holds an earlier version of stays", () => {
    const [a, b, c] = [sitting(0), sitting(1), sitting(2)]
    const grown = { ...b, pinned: [{ round: "indexing-01", card: "c1" }] }
    const phone = launch(phoneWith([a, grown, c], [a, b]), [a, b, c])
    phone.run()
    expect(phone.log()).toEqual(["s1", "s2"])
    expect(phone.copied()).toEqual(["s0"])
  })

  it("stays on a phone unpaired, or paired with another home", () => {
    const all = many(2)
    for (const pairing of [
      { kind: "unpaired" },
      { kind: "paired", id: "p2" },
    ] satisfies ReadonlyArray<Pairing>) {
      const phone = launch(phoneWith(all), all, pairing)
      phone.run()
      expect(phone.log()).toEqual(ids(all))
      expect(phone.copied()).toEqual([])
    }
  })

  it("is noted as left on the room it made, before the copy takes that", () => {
    const all = many(2)
    const phone = launch(phoneWith(all), all)
    const order: Array<string> = []
    phone.run({
      adopt: () => order.push(`adopt, ${String(phone.log().length)} here`),
      noteLeft: () => order.push("noted"),
    })
    expect(order).toEqual(["adopt, 2 here", "noted", "adopt, 0 here"])
    order.length = 0
    phone.run({ noteLeft: () => order.push("noted") })
    expect(order).toEqual([])
  })

  it("stays while a recording it names waits to go", () => {
    const all = [sitting(1, "n1"), sitting(2, "n2")]
    const phone = launch(phoneWith(all), all)
    phone.run({ soundWaits: (id) => id === "n1" })
    expect(phone.log()).toEqual(["s1"])
  })

  it("waits for home's answer to say what it does, and says it waits", () => {
    const all = many(3)
    const phone = launch(phoneWith(all), all)
    expect(phone.waits({ played: () => UNHEARD })).toBe(true)
    phone.run({ played: () => UNHEARD })
    expect(phone.log()).toEqual(ids(all))
    const some = { played: (): Played => answer(all.slice(0, 2)) }
    expect(phone.waits(some)).toBe(true)
    phone.run(some)
    expect(phone.log()).toEqual(["s2"])
    expect(phone.waits()).toBe(false)
    phone.run()
    expect(phone.log()).toEqual([])
  })

  it("keeps the newest here past the copy's room, the rest being at home", async () => {
    const rustc = {
      toolchain: "1.90.0",
      outcome: "prints" as const,
      stdout: "x".repeat(4_000),
      compileStderr: "",
    }
    const all = many(300).map((each) => ({
      ...each,
      cards: each.cards.map((card) => ({ ...card, rustc })),
    }))
    const storage = phoneWith(all)
    const before = keptRounds(storage).open().log.sessions.length
    expect(before).toBe(300)
    const phone = launch(storage, all)
    phone.run()
    expect(phone.log()).toEqual([])
    const kept = phone.copied()
    expect(kept.length).toBeGreaterThan(50)
    expect(kept.length).toBeLessThan(300)
    expect(kept).toEqual(ids(all).slice(-kept.length))
    // None is asked back: neither those kept nor those there was no room for.
    const next = launch(storage, all)
    await next.copy.refresh()
    expect(next.asked).toEqual([])
    // Once the copy has gone, they are read from home again, newest first.
    storage.removeItem("copy")
    const emptied = launch(storage, all)
    await emptied.copy.refresh()
    expect(emptied.asked).toEqual(["s299"])
  })
})

describe("the first launch with a backlog", () => {
  const all = many(12)

  /** `inner`'s storage, which holds at most `room` characters. */
  function bounded(inner: KeyedStorage, room: number): KeyedStorage {
    const sizes = new Map<string, number>()
    const total = (but: string): number =>
      [...sizes].reduce((sum, [key, n]) => (key === but ? sum : sum + n), 0)
    return {
      ...inner,
      getItem: (key) => inner.getItem(key),
      removeItem: (key): void => {
        sizes.delete(key)
        inner.removeItem(key)
      },
      setItem: (key, value): void => {
        const next = key.length + value.length
        if (total(key) + next > room) throw new Error("QuotaExceededError")
        sizes.set(key, next)
        inner.setItem(key, value)
      },
    }
  }

  it("leaves a full phone, and is kept in the room that makes", () => {
    const measured = phoneWith(all)
    const log = measured.getItem(LOG) ?? ""
    const sent = measured.getItem("some-ui.home.sent.v1") ?? ""
    // Room for what is there and a few words, never a second copy of the log.
    const room = log.length + sent.length + 250
    expect(room).toBeLessThan(2 * log.length + sent.length)
    const storage = phoneWith(all, all, bounded(inMemoryStorage(), room))
    const phone = launch(storage, all)
    phone.run()
    expect(phone.log()).toEqual([])
    expect(launch(storage, all).copied()).toEqual(ids(all))
  })

  it("loses nothing with the app closed at any write, and finishes at the next start", () => {
    let closedAt = 0
    for (; closedAt < 20; closedAt += 1) {
      const inner = phoneWith(all)
      let writes = 0
      const closing: KeyedStorage = {
        getItem: (key) => inner.getItem(key),
        removeItem: (key) => inner.removeItem(key),
        // Closed: nothing from here on is written.
        setItem: (key, value): void => {
          writes += 1
          if (writes <= closedAt) inner.setItem(key, value)
        },
      }
      launch(closing, all).run()
      const next = launch(inner, all)
      const here = new Set([...next.log(), ...next.copied()])
      const atHome = readSent(inner, "p1").roundLog
      for (const { id } of all) {
        expect(here.has(id), `${id} after ${String(closedAt)}`).toBe(true)
        expect(atHome[id]).toBeDefined()
      }
      next.run()
      expect(next.log()).toEqual([])
      expect(next.copied()).toEqual(ids(all))
      if (writes <= closedAt) break
    }
    // Every write the first run makes was tried.
    expect(closedAt).toBeGreaterThan(2)
    expect(closedAt).toBeLessThan(20)
  })
})

describe("home asked again in the run they leave in", () => {
  const atHome = (phone: Phone): ReadonlyArray<string> =>
    Object.keys(readSent(phone.storage, "p1").roundLog)

  it("has back what it lost, though the copy here has no room for it", async () => {
    const all = many(3)
    const phone = launch(phoneWith(all), all)
    const home = new Home()
    expect(await phone.ask(home, { adopt: () => undefined })).toEqual({
      kind: "synced",
    })
    expect([...home.held.keys()]).toEqual(ids(all))
    expect(phone.log()).toEqual([])
    expect(phone.copied()).toEqual([])
    expect(atHome(phone)).toEqual(ids(all))
  })

  it("takes a few a run, the first logged first, and asks nothing with none left", async () => {
    const all = many(ASKED_A_RUN + 3)
    const phone = launch(phoneWith(all), all)
    const home = new Home()
    const writes = vi.spyOn(phone.storage, "setItem")
    await phone.ask(home)
    expect(phone.log()).toEqual(ids(all).slice(ASKED_A_RUN))
    // A run's leave the log together, in one write.
    expect(writes.mock.calls.filter(([key]) => key === LOG)).toHaveLength(1)
    expect(home.calls).toHaveLength(2 * ASKED_A_RUN)
    await phone.ask(home)
    expect(phone.log()).toEqual([])
    const made = home.calls.length
    await phone.ask(home)
    expect(home.calls).toHaveLength(made)
  })

  it("goes on from where a run was cut short, at whichever call", async () => {
    const all = many(4)
    for (let dropsAt = 0; dropsAt < 8; dropsAt += 1) {
      const phone = launch(phoneWith(all), all)
      const cut = new Home(dropsAt)
      await phone.ask(cut).catch(() => undefined)
      const answered = Math.floor(dropsAt / 2)
      expect(phone.log(), String(dropsAt)).toEqual(ids(all).slice(answered))
      // The one asked and not answered waits to go, as one never sent does.
      expect([...atHome(phone)].sort()).toEqual(
        ids(all).filter((_, n) => n !== answered)
      )
      for (const { id } of all)
        expect(phone.log().includes(id) || cut.held.has(id)).toBe(true)
    }
  })

  it("asks for no more once home says it doesn't know the phone", async () => {
    const all = many(3)
    const phone = launch(phoneWith(all), all)
    const home = new Home()
    const call = vi.fn(() => Promise.resolve({ status: 401, body: "" }))
    await phone.ask(Object.assign(home, { call }))
    expect(call).toHaveBeenCalledTimes(1)
    expect(phone.log()).toEqual(ids(all))
  })

  it("leaves one home has more of, on a phone put back from an older backup, and not one gone another way", async () => {
    const all = many(2)
    const more = { pinned: [{ round: "indexing-01", card: "c1" }] }
    const ahead = { ...sitting(0), ...more }
    const apart = { ...sitting(1), ...more, startedAt: at(99) }
    const text = (each: Session): string =>
      canonicalJson(sittingItem(each).wire)
    const phone = launch(phoneWith(all), all)
    const home = new Home()
    home.held.set("s0", text(ahead)).set("s1", text(apart))
    expect(await phone.ask(home)).toEqual({ kind: "failed", why: "refused" })
    expect(phone.log()).toEqual(["s1"])
    expect(atHome(phone)).toEqual(["s0"])
    expect(home.held.get("s0")).toBe(text(ahead))
  })

  it("stays where its home was found to have lost it since it answered, and leaves the next run", async () => {
    const all = many(2)
    const phone = launch(phoneWith(all), all)
    const home = new Home()
    const { call } = home
    // Home's list, read before the first was sent again, lacks it.
    const listed: HomeCall = (method, path, body) => {
      if (path.endsWith("/s1")) forgetSittings(phone.storage, "p1", ["s0"])
      return call(method, path, body)
    }
    await phone.ask(Object.assign(home, { call: listed }))
    expect(phone.log()).toEqual(["s0"])
    expect(atHome(phone)).toEqual(["s1"])
    remember(phone.storage, all)
    await phone.ask(new Home())
    expect(phone.log()).toEqual([])
    expect([...atHome(phone)].sort()).toEqual(ids(all))
  })

  it("stays where it grew while home was asked", async () => {
    const first = sitting(0)
    const phone = launch(phoneWith([first]), [first])
    const home = new Home()
    const letGo = vi.fn(() => true)
    const grown = { ...first, pinned: [{ round: "indexing-01", card: "c1" }] }
    const settled = (): ReadonlyArray<Session> =>
      home.calls.length === 0 ? [first] : [grown]
    await phone.ask(home, { store: { settled, letGo } })
    expect(home.calls).toHaveLength(2)
    expect(letGo).not.toHaveBeenCalled()
  })

  it("stays where home gives back another, or the pairing is another by then", async () => {
    const all = many(2)
    const other = launch(phoneWith(all), all)
    const home = new Home()
    home.misreads = "{}"
    await other.ask(home)
    expect(other.log()).toEqual(ids(all))
    expect(atHome(other)).toEqual([])

    const moved = launch(phoneWith(all), all)
    const answers = new Home()
    await moved.ask(answers, {}, () => answers.calls.length === 0)
    expect(answers.calls).toHaveLength(4)
    expect(moved.log()).toEqual(ids(all))
  })
})
