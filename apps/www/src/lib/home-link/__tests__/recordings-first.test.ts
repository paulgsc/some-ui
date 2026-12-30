/**
 * @vitest-environment jsdom
 *
 * **RGF1: a recording home doesn't hold goes before records that can wait**
 * (#4285).
 *
 * - _Claim:_ in `lib/home-link`, once a lane that holds recordings home
 *   doesn't (`Lane`'s `goesFirst`, the voice lane's) is asked for a run, at
 *   most the one request already on its way goes before that run's own,
 *   whatever other lane runs or waits; and once it ends every other lane
 *   finishes, sending nothing home already took again.
 * - _Family:_ which lane was asked first (the backlog's, the recordings',
 *   both in one tick); what both waited on when they were asked (nothing, the
 *   pairing still being read or made again, a tap, home busy, home not
 *   reached); where the
 *   other's run was (not started, waiting its turn on the pace, a request
 *   out, its last one); how many lanes wait beside it (one, three); how long
 *   the other's backlog is; whether recordings come once or again while the
 *   others catch up; how the first lane's run ends (synced, refused by home,
 *   home silent or busy, once or each time);
 *   what a request waited on when the link turned it away unsent (home busy,
 *   home not reached); whether the app is in front, or behind meanwhile; whether home answers the other lane then (always, never, or from behind
 *   a door answering for it).
 * - _Proof:_ this file, over the real link, `./lanes`' wiring, watches and
 *   pace, on a fake clock; `drain-paced.test.ts` for a real Practice drain
 *   going on where it was stopped. "In any order" mixes the
 *   dimensions at random, by seed.
 * - _Tolerance:_ the voice lane's own ideas, marks and videos go in its run,
 *   after its recordings. A lane that reads home before it sends reads again
 *   when it goes on, so stepping aside can cost those reads once more. A
 *   recording not copied yet goes once its copy is made. After home was
 *   silent or busy at a recording, up to 16 of the others' requests go before
 *   it does again.
 */
import type { FakeClock } from "@/test-support/fake-clock"
import { fakeClock } from "@/test-support/fake-clock"
import type { HomeAnswer, HomeExchanged } from "@some-ui/core-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type * as HomeSyncModule from "@/lib/device-backend/home-sync"
import type { HomeRequest } from "@/lib/device-backend/native-http"
import type { HomeLink } from "@/lib/home-link/contract"
import type { KeptState } from "@/lib/home-link/kept-model"
import type * as LanesModule from "@/lib/home-link/lanes"
import type { Lane, LaneId } from "@/lib/home-link/lanes"
import type { HomeLinkState, Pairing } from "@/lib/home-link/model"

const BASE = "https://home.example/api/v1"

const made = vi.hoisted(
  (): { link: HomeLink | null; clock: FakeClock | null } => ({
    link: null,
    clock: null,
  })
)

function theLink(): HomeLink {
  if (made.link === null) throw new Error("no link made yet")
  return made.link
}

vi.mock("@/lib/home-link/index", async () => {
  const { pairingIn } = await import("@/lib/home-link/model")
  return {
    homeLink: theLink,
    pairing: (state?: HomeLinkState): Pairing =>
      pairingIn(state ?? theLink().getSnapshot()),
    LINK_CLOCK: {
      now: (): number => made.clock?.now() ?? 0,
      after: (ms: number, run: () => void): (() => void) =>
        made.clock?.after(ms, run) ?? ((): void => undefined),
    },
  }
})

const stops: Array<() => void> = []
/** The lanes' own wiring (`./lanes`), as one launch of the app makes it. */
let lanes: Pick<
  typeof LanesModule,
  "askLane" | "laneRun" | "watchLane" | "useHomePull"
>
/** What that launch's link throws for a run stopped. */
let stopped: Pick<typeof HomeSyncModule, "SyncStoppedError">
/** Puts the app in front, or behind another. */
let isFront = true
function show(front: boolean): void {
  isFront = front
  document.dispatchEvent(new Event("visibilitychange"))
}
beforeEach(() => {
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() =>
    isFront ? "visible" : "hidden"
  )
})
afterEach(() => {
  isFront = true
  for (const stop of stops.splice(0)) stop()
  made.link = null
  expect(spin.most).toBeLessThan(SPUN)
})

type Home = {
  /** Each request as it went, `<lane>/<item>`. */
  readonly sent: Array<string>
  /** How home answers a recording. */
  says: "yes" | "no" | "silent" | "busy"
  /** How it answers everything, recordings too, over `says`. */
  toAll: "no" | "busy" | "silent" | "door" | null
  /** How it answers everything but a recording. */
  toOthers: "yes" | "silent" | "busy" | "door"
  /** How it answers a screen's own read. */
  toScreen: "yes" | "busy"
  /** How it answers some lanes, over `says` and `toOthers`. */
  readonly toLane: Map<string, "silent" | "busy" | "door">
}

/** The most runs seen to start at one instant: lanes trading the link would never stop. */
const spin = { at: -1, runs: 0, most: 0 }
const SPUN = 100
/** Counts a run's start; one too many at an instant waits for good, so its test fails and doesn't hang. */
function hasSpun(): boolean {
  const now = made.clock?.now() ?? 0
  spin.runs = spin.at === now ? spin.runs + 1 : 1
  spin.at = now
  spin.most = Math.max(spin.most, spin.runs)
  return spin.runs > SPUN
}

/** How many of the other lanes' requests went before `id`'s first. */
const before = (sent: ReadonlyArray<string>, id: string): number =>
  sent.findIndex((each) => each.startsWith(id))

/** A pairing's answer; no lane here reads what home answers it. */
const PAIRED = JSON.stringify({ token: "t", expiresAt: 1 })
/** An app event is answered with itself, as home keeps it; nothing else here is read. */
const bodyFor = (item: string, { body }: HomeRequest): string =>
  item.startsWith("app-events/") && typeof body === "string"
    ? `{"change":"added","event":${body}}`
    : PAIRED
const STATUS = { yes: 200, no: 422, busy: 429, door: 502 } as const

/** Lets everything owed at this moment run. */
const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0))

/** The app opened, its link's record of the pairing not read yet. */
async function openedApp(): Promise<Home> {
  vi.resetModules()
  lanes = await import("@/lib/home-link/lanes")
  stopped = await import("@/lib/device-backend/home-sync")
  const { createHomeLink } = await import("@/lib/home-link/runtime")
  const { onHidden } = await import("@/lib/home-link/visibility")
  const { noAnswer } = await import("@/test-support/no-answer")
  const clock = fakeClock()
  made.clock = clock
  const home: Home = {
    sent: [],
    says: "yes",
    toAll: null,
    toOthers: "yes",
    toScreen: "yes",
    toLane: new Map(),
  }
  Object.assign(spin, { at: -1, runs: 0, most: 0 })
  let record: string | null = JSON.stringify({
    base: BASE,
    token: "t",
    id: "p",
  })
  made.link = createHomeLink({
    credential: {
      read: () => Promise.resolve({ record, lost: false }),
      write: (kept): Promise<void> => {
        record = kept
        return Promise.resolve()
      },
      clear: (): Promise<void> => {
        record = null
        return Promise.resolve()
      },
    },
    // Home takes a second over each.
    request: (call: HomeRequest): Promise<HomeAnswer> => {
      const item = call.url.replace(`${BASE}/`, "")
      home.sent.push(item)
      const says = item.endsWith("/look")
        ? home.toScreen
        : (home.toAll ??
          home.toLane.get(item.split("/")[0] ?? "") ??
          (item.startsWith("voice/") ? home.says : home.toOthers))
      return new Promise((resolve, reject) => {
        clock.after(1_000, () => {
          if (says === "silent") reject(noAnswer())
          else resolve({ status: STATUS[says], body: bodyFor(item, call) })
        })
      })
    },
    onHidden,
    now: clock.now,
    after: clock.after,
  })
  return home
}

async function pairedHome(): Promise<Home> {
  const home = await openedApp()
  await theLink().load()
  return home
}

type Backlog = {
  readonly run: () => KeptState
  /** Send now. */
  readonly tap: () => void
  /** Adds `count` items on this phone, as the owner makes them. */
  readonly add: (count: number) => void
  readonly left: () => number
  /** How many runs of it the link has started. */
  readonly runs: () => number
}

/**
 * A lane with items to send, one `PUT` each, watched as the app shell does;
 * one that `reads` asks home for something first, as Quickfire's does. Its
 * items are recordings, or only its first is and ideas and marks follow it.
 */
function backlog(
  id: LaneId,
  count: number,
  isRecordings: boolean | "its first" = false,
  carries?: Lane["carries"],
  reads = false,
  /** How its run ends before it asks home anything, if it does. */
  atOnce: "synced" | "refused" | "fault" | "stopped" | null = null
): Backlog {
  const { SyncStoppedError } = stopped
  let made_ = 0
  let runs = 0
  const waiting: Array<string> = []
  const listeners = new Set<() => void>()
  const put = (more: number): void => {
    for (let n = 0; n < more; n += 1) {
      waiting.push(`${id}/${String(made_)}`)
      made_ += 1
    }
  }
  put(count)
  const lane: Lane = {
    id,
    exchange: async (send): Promise<HomeExchanged> => {
      runs += 1
      if (hasSpun()) await new Promise<never>(() => undefined)
      if (atOnce === "synced") return { kind: "synced" }
      if (atOnce === "refused") return { kind: "failed", why: "refused" }
      if (atOnce === "fault") throw new Error("a fault on this phone")
      if (atOnce === "stopped") throw new SyncStoppedError()
      if (reads) await send("GET", `/${id}/look`)
      for (const item of [...waiting]) {
        const answer = await send("PUT", `/${item}`)
        if (answer.status !== 200)
          return { kind: "failed", why: "home refused it" }
        waiting.splice(waiting.indexOf(item), 1)
      }
      return { kind: "synced" }
    },
    ...(isRecordings === false
      ? {}
      : {
          goesFirst: (): boolean =>
            isRecordings === true
              ? waiting.length > 0
              : waiting.includes(`${id}/0`),
        }),
    ...(carries === undefined ? {} : { carries }),
    revision: () => made_,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    useCounts: () => {
      throw new Error("not shown here")
    },
  }
  stops.push(lanes.watchLane(lane))
  return {
    run: () => lanes.laneRun(lane).getSnapshot(),
    tap: (): void => {
      lanes.askLane(lane)
    },
    add: (more): void => {
      put(more)
      for (const listener of listeners) listener()
    },
    left: () => waiting.length,
    runs: () => runs,
  }
}

/** Passes time, from one thing owed to the next, until `done` or an hour. */
async function until(done: () => boolean): Promise<void> {
  const { clock } = made
  if (clock === null) throw new Error("no clock made yet")
  const end = clock.now() + 3_600_000
  await settle()
  while (clock.now() < end && !done()) {
    const owed = clock.nextAt()
    clock.pass(owed === null ? 500 : Math.max(owed - clock.now(), 0))
    await settle()
  }
  expect(done()).toBe(true)
}

const ofLane = (sent: ReadonlyArray<string>, id: LaneId): Array<string> =>
  sent.filter((each) => each.startsWith(`${id}/`))

/** Where a backlog's run is when a recording is made: how many it has sent. */
const WHERE = [0, 1, 7, 25, 39] as const

/** How many of the others' went from `from` until the first recording. */
const waitedBehind = (home: Home, from: number): number =>
  home.sent.slice(from).findIndex((each) => each.startsWith("voice/"))

describe("RGF1: a recording home doesn't hold goes before what can wait", () => {
  for (const at of WHERE)
    it(`goes next when another lane has sent ${String(at)} of 40, which then finishes, each once`, async () => {
      const home = await pairedHome()
      const practice = backlog("practice", 40)
      const voice = backlog("voice", 0, true)
      await until(() => home.sent.length >= at)
      const before = home.sent.length
      voice.add(5)
      await until(() => voice.left() === 0)
      const after = home.sent.slice(before)
      // The request already on its way, at most, and then the recordings.
      expect(after.findIndex((each) => each.startsWith("voice/"))).toBeLessThan(
        2
      )
      expect(ofLane(after, "practice").length).toBeLessThan(2)
      await until(() => practice.left() === 0)
      expect(new Set(home.sent).size).toBe(45)
      expect(home.sent).toHaveLength(45)
      expect(practice.run().last?.kind).toBe("synced")
    })

  it("goes first when every lane is asked at once, though it is asked last", async () => {
    const home = await pairedHome()
    const others = (["practice", "jobs", "clock"] as const).map((id) =>
      backlog(id, 10)
    )
    const voice = backlog("voice", 10, true)
    await until(() => others.every((lane) => lane.left() === 0))
    expect(voice.left()).toBe(0)
    // One of another's at most, and then the ten.
    expect(ofLane(home.sent.slice(0, 11), "voice")).toHaveLength(10)
    expect(home.sent).toHaveLength(40)
  })

  it("lets no lane in between when several wait on the one it stops", async () => {
    const home = await pairedHome()
    const others = (["practice", "jobs", "clock"] as const).map((id) =>
      backlog(id, 12)
    )
    const voice = backlog("voice", 0, true)
    await until(() => home.sent.length >= 5)
    const before = home.sent.length
    voice.add(6)
    await until(() => others.every((lane) => lane.left() === 0))
    const ours = home.sent
      .slice(before)
      .map((each) => each.startsWith("voice/"))
    const from = ours.indexOf(true)
    expect(from).toBeLessThan(2)
    expect(ours.slice(from, from + 6)).toEqual(Array(6).fill(true))
    expect(home.sent).toHaveLength(42)
    // Only the one stopped started twice: none began just to be stopped.
    expect(others.map((lane) => lane.runs())).toEqual([2, 1, 1])
  })

  it("keeps its place though another lane asks while it waits on the request under way", async () => {
    const home = await pairedHome()
    const others = (["practice", "jobs"] as const).map((id) => backlog(id, 20))
    const clock = backlog("clock", 0)
    const voice = backlog("voice", 0, true)
    await until(() => home.sent.length >= 3)
    voice.add(5)
    clock.add(1)
    const from = home.sent.length
    await until(() => voice.left() === 0)
    expect(waitedBehind(home, from)).toBeLessThan(2)
    await until(() => [...others, clock].every((lane) => lane.left() === 0))
    expect(home.sent).toHaveLength(46)
  })

  it("starves no one: recordings made again and again, and the others still finish", async () => {
    const home = await pairedHome()
    const practice = backlog("practice", 30)
    const voice = backlog("voice", 0, true)
    // One every ten seconds, for as long as the backlog takes.
    let made_ = 0
    for (let n = 0; practice.left() > 0 && n < 60; n += 1) {
      const goal = (made.clock?.now() ?? 0) + 10_000
      voice.add(1)
      made_ += 1
      await until(() => (made.clock?.now() ?? 0) >= goal)
    }
    expect(practice.left()).toBe(0)
    await until(() => voice.left() === 0)
    expect(home.sent).toHaveLength(30 + made_)
  })

  it("holds no one back when home refuses the recording, or goes silent on it", async () => {
    for (const says of ["no", "silent"] as const) {
      const home = await pairedHome()
      const practice = backlog("practice", 10)
      const voice = backlog("voice", 0, true)
      await until(() => home.sent.length >= 3)
      home.says = says
      voice.add(1)
      await until(() => practice.left() === 0)
      expect(ofLane(home.sent, "voice").length).toBeGreaterThan(0)
      expect(voice.left()).toBe(1)
      expect(theLink().getSnapshot().firstWaits).toBe(false)
      for (const stop of stops.splice(0)) stop()
    }
  })

  it("goes first as the app opens, watched before its pairing is read", async () => {
    const home = await openedApp()
    const practice = backlog("practice", 40)
    const voice = backlog("voice", 5, true)
    await theLink().load()
    await until(() => practice.left() === 0)
    expect(waitedBehind(home, 0)).toBe(0)
    expect(voice.left()).toBe(0)
    expect(home.sent).toHaveLength(45)
  })

  it("goes first once a tap both waited on is done", async () => {
    const home = await pairedHome()
    let done = (): void => undefined
    const tap = theLink().send(
      () =>
        new Promise<void>((resolve) => {
          done = resolve
        })
    )
    await settle()
    const practice = backlog("practice", 40)
    const voice = backlog("voice", 5, true)
    await settle()
    expect(home.sent).toEqual([])
    done()
    await tap
    await until(() => practice.left() === 0)
    expect(waitedBehind(home, 0)).toBe(0)
    expect(voice.left()).toBe(0)
  })

  for (const [toAll, name] of [
    ["busy", "is no longer busy"],
    ["silent", "is reached again"],
  ] as const)
    it(`goes next once home ${name}`, async () => {
      const home = await pairedHome()
      const practice = backlog("practice", 40)
      const voice = backlog("voice", 0, true)
      await until(() => home.sent.length >= 3)
      home.toAll = toAll
      voice.add(5)
      const goal = (made.clock?.now() ?? 0) + 300_000
      await until(() => (made.clock?.now() ?? 0) >= goal)
      expect(voice.left()).toBe(5)
      home.toAll = null
      const from = home.sent.length
      await until(() => voice.left() === 0)
      expect(waitedBehind(home, from)).toBeLessThan(3)
      expect(practice.left()).toBeGreaterThan(30)
      await until(() => practice.left() === 0)
    })

  for (const says of ["silent", "busy"] as const)
    it(`holds no one back while home is only ever ${says} on it, and goes within 16 once that ends`, async () => {
      const home = await pairedHome()
      const practice = backlog("practice", 60)
      const voice = backlog("voice", 0, true)
      await until(() => home.sent.length >= 3)
      home.says = says
      voice.add(1)
      await until(() => practice.left() === 0)
      // After 1, 2, 4, 8 and then each 16 answers, never one for one.
      expect(ofLane(home.sent, "voice").length).toBeLessThan(10)
      practice.add(60)
      await until(() => practice.left() < 55)
      home.says = "yes"
      const from = home.sent.length
      await until(() => voice.left() === 0)
      expect(waitedBehind(home, from)).toBeLessThan(18)
      // Answered, it is ahead at once again.
      const next = home.sent.length
      voice.add(1)
      await until(() => voice.left() === 0)
      expect(waitedBehind(home, next)).toBeLessThan(2)
    })

  for (const says of ["silent", "busy"] as const)
    it(`holds back no lane watched after it while home is ${says} on it`, async () => {
      const home = await pairedHome()
      const voice = backlog("voice", 0, true)
      const aph = backlog("aph", 60)
      await until(() => home.sent.length >= 3)
      home.says = says
      voice.add(1)
      await until(() => aph.left() === 0)
      expect(ofLane(home.sent, "voice").length).toBeLessThan(10)
    })

  for (const outage of ["silent", "door"] as const)
    for (const others of ["silent", "door"] as const)
      for (const order of ["before", "after"] as const)
        it(`goes, watched ${order} a lane home is only ever ${others} to, after an outage (${outage})`, async () => {
          const home = await pairedHome()
          home.toAll = outage
          const other = order === "after" ? backlog("aph", 1) : null
          const voice = backlog("voice", 1, true)
          const later = other ?? backlog("aph", 1)
          const goal = (made.clock?.now() ?? 0) + 100_000
          await until(() => (made.clock?.now() ?? 0) >= goal)
          home.toAll = null
          home.toOthers = others
          await until(() => voice.left() === 0)
          expect(later.left()).toBe(1)
        })

  it("goes within a few after outages that each came as it went", async () => {
    const home = await pairedHome()
    const practice = backlog("practice", 60)
    const voice = backlog("voice", 0, true)
    await until(() => home.sent.length >= 3)
    for (let outage = 0; outage < 2; outage += 1) {
      home.toAll = "silent"
      if (outage === 0) voice.add(5)
      const tried = ofLane(home.sent, "voice").length
      await until(() => ofLane(home.sent, "voice").length > tried)
      home.toAll = null
      const from = ofLane(home.sent, "practice").length
      if (outage === 0)
        await until(() => ofLane(home.sent, "practice").length > from)
    }
    const from = home.sent.length
    await until(() => voice.left() === 0)
    expect(waitedBehind(home, from)).toBeLessThan(6)
    await until(() => practice.left() === 0)
  })

  for (const toAll of ["silent", "busy"] as const)
    it(`goes first when made while home was ${toAll} to another lane`, async () => {
      const home = await pairedHome()
      const practice = backlog("practice", 40)
      const voice = backlog("voice", 0, true)
      home.toAll = toAll
      await until(() => home.sent.length > 0 && !practice.run().running)
      voice.add(5)
      await settle()
      home.toAll = null
      const from = home.sent.length
      await until(() => voice.left() === 0)
      expect(waitedBehind(home, from)).toBe(0)
      await until(() => practice.left() === 0)
    })

  it("waits for one answer alone after an outage it kept trying through", async () => {
    const home = await pairedHome()
    home.toAll = "silent"
    // Watched first, so it is the one that tries each time.
    const voice = backlog("voice", 5, true)
    const practice = backlog("practice", 40)
    await until(() => ofLane(home.sent, "voice").length >= 4)
    home.toAll = null
    await until(() => voice.left() === 0)
    expect(practice.left()).toBeGreaterThan(37)
    await until(() => practice.left() === 0)
  })

  it("goes first after the phone is unpaired and paired again", async () => {
    const home = await pairedHome()
    const voice = backlog("voice", 1, true)
    const practice = backlog("practice", 0)
    await until(() => voice.left() === 0 && !voice.run().running)
    void theLink().unpair()
    const linkIs = (): string => theLink().getSnapshot().link.kind
    await until(() => linkIs() === "unpaired")
    practice.add(40)
    voice.add(5)
    await settle()
    const from = home.sent.length
    void theLink().pair({ base: BASE, host: "home.example" }, "K7QF2M9X")
    await until(() => voice.left() === 0)
    const lanesOwn = home.sent
      .slice(from)
      .filter((each) => /^(voice|practice)/.test(each))
    expect(ofLane(lanesOwn.slice(0, 5), "voice")).toHaveLength(5)
    await until(() => practice.left() === 0)
  })

  it("sends nothing while the app is behind, and goes next once it is in front", async () => {
    const home = await pairedHome()
    const practice = backlog("practice", 40)
    const voice = backlog("voice", 0, true)
    await until(() => home.sent.length >= 3)
    show(false)
    voice.add(5)
    const from = home.sent.length
    const goal = (made.clock?.now() ?? 0) + 60_000
    await until(() => (made.clock?.now() ?? 0) >= goal)
    expect(home.sent).toHaveLength(from)
    show(true)
    await until(() => voice.left() === 0)
    expect(waitedBehind(home, from)).toBeLessThan(2)
    await until(() => practice.left() === 0)
  })

  it("is not asked by an answer that comes once the app is behind", async () => {
    const home = await pairedHome()
    const practice = backlog("practice", 40)
    const voice = backlog("voice", 0, true)
    await until(() => home.sent.length >= 3)
    home.says = "silent"
    voice.add(1)
    await until(() => ofLane(home.sent, "voice").length === 1)
    const from = ofLane(home.sent, "practice").length
    // Behind voice's miss, so the next answer to practice has voice asked.
    await until(() => ofLane(home.sent, "practice").length > from)
    show(false)
    const runs = voice.runs()
    await pass(30_000)
    expect(voice.runs()).toBe(runs)
    home.says = "yes"
    show(true)
    await until(() => voice.left() === 0 && practice.left() === 0)
  })

  it("loses no place to a request the link never sent, home busy to a screen meanwhile", async () => {
    const home = await pairedHome()
    const practice = backlog("practice", 60)
    // Past the first burst, so a lane's request waits its turn on the pace.
    await until(() => home.sent.length >= 45)
    const voice = backlog("voice", 0, true)
    voice.add(5)
    home.toScreen = "busy"
    await settle()
    let isAnswered = false
    void theLink()
      .look("/look")
      .then(() => {
        isAnswered = true
      })
    await until(() => isAnswered)
    home.toScreen = "yes"
    expect(voice.left()).toBeGreaterThan(0)
    const from = home.sent.length
    await until(() => voice.left() === 0)
    expect(waitedBehind(home, from)).toBe(0)
    await until(() => practice.left() === 0)
  })

  it("leaves the others free when a tap takes the link as it waits, and goes first after it", async () => {
    const home = await pairedHome()
    const practice = backlog("practice", 40)
    const voice = backlog("voice", 0, true)
    await until(() => home.sent.length >= 3)
    // It waits on the request under way, and the tap comes in between.
    voice.add(2)
    let isDone = false
    void theLink()
      .send((send) => send("POST", "/tap"))
      .then(() => {
        isDone = true
      })
    await until(() => isDone)
    const from = home.sent.length
    await until(() => voice.left() === 0)
    expect(waitedBehind(home, from)).toBeLessThan(1)
    await until(() => practice.left() === 0)
    expect(theLink().getSnapshot().firstWaits).toBe(false)
  })

  it("lets no lane start between its ask and its run", async () => {
    const home = await pairedHome()
    const practice = backlog("practice", 20)
    const jobs = backlog("jobs", 0)
    const voice = backlog("voice", 0, true)
    await until(() => home.sent.length >= 3)
    voice.add(2)
    const runs = jobs.runs()
    jobs.add(5)
    await until(() => voice.left() === 0)
    expect(jobs.runs()).toBe(runs)
    await until(() => jobs.left() === 0 && practice.left() === 0)
  })

  it("is not asked again for another lane's run once home refused what it holds", async () => {
    const home = await pairedHome()
    home.says = "no"
    const voice = backlog("voice", 1, true)
    const practice = backlog("practice", 0)
    await until(() => home.sent.length > 0 && !voice.run().running)
    for (let more = 0; more < 5; more += 1) {
      practice.add(1)
      await until(() => practice.left() === 0 && !practice.run().running)
    }
    expect(ofLane(home.sent, "voice")).toHaveLength(1)
  })

  it("with nothing recorded, takes its turn like any lane", async () => {
    const home = await pairedHome()
    const practice = backlog("practice", 10)
    const voice = backlog("voice", 0, true)
    await until(() => home.sent.length >= 3)
    voice.tap()
    await until(() => practice.left() === 0)
    expect(home.sent).toEqual(
      Array.from({ length: 10 }, (_, n) => `practice/${String(n)}`)
    )
  })
})

/** Numbers from 0 to 1, the same for the same seed. */
function numbers(seed: number): () => number {
  let at = seed
  return () => {
    at = (at * 48_271) % 2_147_483_647
    return at / 2_147_483_647
  }
}

/** Passes `ms`, stopping at each thing owed on the way. */
async function pass(ms: number): Promise<void> {
  const { clock } = made
  if (clock === null) throw new Error("no clock made yet")
  const goal = clock.now() + ms
  await settle()
  for (;;) {
    const at = clock.nextAt()
    if (at === null || at > goal) break
    clock.pass(Math.max(0, at - clock.now()))
    await settle()
  }
  clock.pass(goal - clock.now())
  await settle()
}

const ANSWERS = ["yes", "yes", "silent", "busy"] as const

describe("CBU1: what a screen waits for doesn't wait on a backlog", () => {
  for (const [ahead, behind] of [
    ["content", undefined],
    ["content", "usage"],
    [undefined, "usage"],
  ] as const)
    for (const at of WHERE)
      it(`${ahead ?? "a record"} goes next when ${behind ?? "a record"}'s lane has sent ${String(at)} of 40, which then finishes, each once`, async () => {
        const home = await pairedHome()
        const long = backlog("practice", 40, false, behind)
        const short = backlog("quickfire", 0, false, ahead)
        await until(() => home.sent.length >= at)
        const from = home.sent.length
        short.add(5)
        await until(() => short.left() === 0)
        const since = home.sent.slice(from)
        // The request already on its way, at most, and then all five.
        expect(before(since, "quickfire/")).toBeLessThan(2)
        expect(ofLane(since, "practice").length).toBeLessThan(2)
        await until(() => long.left() === 0)
        expect(new Set(home.sent).size).toBe(45)
        expect(home.sent).toHaveLength(45)
      })

  for (const toAll of ["silent", "busy"] as const)
    for (const made of ["before", "during"] as const)
      for (const [ahead, behind] of [
        ["content", "usage"],
        ["content", undefined],
        [undefined, "usage"],
      ] as const)
        it(`${ahead ?? "a record"} made ${made} home was ${toAll} goes next once that ends, before ${behind ?? "a record"}'s`, async () => {
          const home = await pairedHome()
          const long = backlog("practice", 60, false, behind)
          const short = backlog("quickfire", 0, false, ahead)
          await until(() => home.sent.length >= 3)
          if (made === "before") short.add(3)
          home.toAll = toAll
          await pass(30_000)
          if (made === "during") short.add(3)
          await pass(600_000)
          expect(short.left()).toBe(3)
          home.toAll = null
          const from = home.sent.length
          await until(() => short.left() === 0)
          // One of the other's may find home there again, and one be on its way.
          expect(before(home.sent.slice(from), "quickfire/")).toBeLessThan(3)
          await until(() => long.left() === 0)
          expect(long.run().last?.kind).toBe("synced")
        })

  // Home answers "voice" alone so; here it is content's, not recordings.
  for (const says of ["busy", "silent"] as const)
    for (const reads of [false, true])
      for (const watched of ["first", "last"] as const)
        it(`holds back no lane though home is only ever ${says} at content${reads ? " it was asked for after a read" : ""}, watched ${watched}`, async () => {
          const home = await pairedHome()
          home.says = says
          const content = (): Backlog =>
            backlog("voice", 1, false, "content", reads)
          const early = watched === "first" ? content() : null
          const record = backlog("practice", 40)
          const usage = backlog("app-events", 40, false, "usage")
          const failing = early ?? content()
          const all = [record, usage]
          await pass(1_200_000)
          expect(all.map((lane) => lane.left())).toEqual([0, 0])
          expect(failing.left()).toBe(1)
          home.says = "yes"
          await until(() => failing.left() === 0)
        })

  for (const says of ["busy", "silent"] as const)
    it(`tries a recording home is only ever ${says} at less and less, while usage goes (RGF1)`, async () => {
      const home = await pairedHome()
      home.says = says
      const usage = backlog("app-events", 60, false, "usage")
      backlog("voice", 1, true)
      await until(() => usage.left() === 0)
      // After 1, 2, 4, 8, 16 and 16 more of the others'.
      expect(ofLane(home.sent, "voice").length).toBeLessThan(10)
    })

  it("steps aside for nothing as pressing as itself, or less", async () => {
    for (const carries of [undefined, "content", "usage"] as const) {
      const home = await pairedHome()
      const first = backlog("practice", 20, false, carries)
      const second = backlog("clock", 20, false, carries)
      const usage = backlog("app-events", 20, false, "usage")
      const all = [first, second, usage]
      await until(() => all.every((lane) => lane.left() === 0))
      expect(all.map((lane) => lane.runs())).toEqual([1, 1, 1])
      expect(home.sent).toHaveLength(60)
      for (const stop of stops.splice(0)) stop()
    }
  })

  it("lets each that waits go, the most pressing first, before it goes on", async () => {
    const home = await pairedHome()
    const usage = backlog("app-events", 40, false, "usage")
    const others = [
      backlog("clock", 0),
      backlog("quickfire", 0, false, "content"),
      backlog("jobs", 0),
    ]
    await until(() => home.sent.length >= 3)
    const from = home.sent.length
    for (const lane of others) lane.add(4)
    await until(() => others.every((lane) => lane.left() === 0))
    const since = home.sent.slice(from)
    expect(ofLane(since, "app-events").length).toBeLessThan(2)
    expect(before(since, "quickfire/")).toBeLessThan(2)
    await until(() => usage.left() === 0)
    expect(home.sent).toHaveLength(52)
  })

  for (const at of [0, 1, 2, 20])
    it(`goes next when a recording's run has sent ${String(at)}, but never before the recording`, async () => {
      const home = await pairedHome()
      const record = backlog("practice", 0)
      const content = backlog("quickfire", 0, false, "content")
      const voice = backlog("voice", 40, "its first")
      await until(() => home.sent.length >= at)
      const from = home.sent.length
      content.add(3)
      record.add(3)
      await until(() => content.left() === 0)
      expect(home.sent[0]).toBe("voice/0")
      expect(before(home.sent.slice(from), "quickfire/")).toBeLessThan(2)
      await until(() => voice.left() + record.left() === 0)
      expect(new Set(home.sent).size).toBe(46)
      expect(home.sent).toHaveLength(46)
    })

  for (const ends of ["synced", "refused", "fault", "stopped"] as const)
    for (const sent of [0, 1, 20])
      it(`goes on where the one it stepped aside for ends ${ends}, asking nothing, ${String(sent)} sent`, async () => {
        const home = await pairedHome()
        const usage = backlog("app-events", 40, false, "usage")
        await until(() => home.sent.length >= sent)
        const content = backlog("quickfire", 1, false, "content", false, ends)
        content.tap()
        await until(() => usage.left() === 0)
        expect(home.sent).toHaveLength(40)
        // Asked a few times at most, never turn about with the other.
        expect(content.runs()).toBeLessThan(5)
        expect(usage.runs()).toBeLessThan(5)
      })

  it("sends nothing and settles when the phone is unpaired as a lane steps aside, and goes on once paired again", async () => {
    const home = await pairedHome()
    const usage = backlog("app-events", 40, false, "usage")
    const content = backlog("quickfire", 0, false, "content")
    await until(() => home.sent.length >= 5)
    content.add(2)
    const gone = theLink().unpair()
    await pass(60_000)
    await gone
    const from = home.sent.length
    await pass(600_000)
    expect(home.sent).toHaveLength(from)
    expect([usage, content].some((lane) => lane.run().running)).toBe(false)
    const paired = theLink().pair(
      { base: BASE, host: "home.example" },
      "K7QF2M9X"
    )
    await pass(10_000)
    await paired
    await until(() => usage.left() + content.left() === 0)
  })

  it("finishes every lane on a phone opened a minute at a time", async () => {
    const home = await pairedHome()
    const all = [
      backlog("app-events", 60, false, "usage"),
      backlog("clock", 60),
      backlog("practice", 60),
      backlog("quickfire", 3, false, "content"),
    ]
    let opened = 0
    for (; all.some((lane) => lane.left() > 0) && opened < 60; opened += 1) {
      show(true)
      await pass(60_000)
      show(false)
      await pass(600_000)
    }
    show(true)
    expect(all.map((lane) => lane.left())).toEqual([0, 0, 0, 0])
    // Its turns are never spent on being turned away: 183 requests, some 20 to 50 an opening.
    expect(opened).toBeLessThan(10)
    expect(new Set(home.sent).size).toBe(183)
  })

  it("keeps recordings ahead of content, both made while usage goes", async () => {
    const home = await pairedHome()
    const usage = backlog("app-events", 40, false, "usage")
    const content = backlog("quickfire", 0, false, "content")
    const voice = backlog("voice", 0, true)
    await until(() => home.sent.length >= 3)
    const from = home.sent.length
    content.add(3)
    voice.add(3)
    await until(() => usage.left() === 0)
    const since = home.sent.slice(from)
    expect(before(since, "voice/")).toBeLessThan(2)
    expect(before(since, "quickfire/")).toBeLessThan(6)
    expect(home.sent).toHaveLength(46)
  })

  it("reads the week's cards within a request though the owner's records wait", async () => {
    const home = await pairedHome()
    const { quickfireLane } = await import("@/lib/home-link/quickfire")
    localStorage.clear()
    const record = backlog("practice", 40)
    await until(() => home.sent.length >= 3)
    const from = home.sent.length
    stops.push(lanes.watchLane(quickfireLane))
    await until(() => home.sent.includes("quickfire-sets"))
    expect(before(home.sent.slice(from), "quickfire-sets")).toBeLessThan(2)
    await until(() => record.left() === 0)
  })

  for (const says of ["yes", "no"] as const)
    it(`reads the week's cards within two requests though 500 app events wait, home answering each ${says}`, async () => {
      const home = await pairedHome()
      const { keepAppEvent, takeEventOf } = await import("@/lib/app-events")
      const { appEventsLane } = await import("@/lib/home-link/app-events")
      const { quickfireLane } = await import("@/lib/home-link/quickfire")
      localStorage.clear()
      for (let n = 0; n < 500; n += 1)
        keepAppEvent(
          takeEventOf(
            {
              screen: "jobs.notes",
              ended: {
                seq: n,
                answers: "",
                ending: "kept",
                id: null,
                reason: null,
                unheard: false,
                left: false,
              },
              startedAt: n,
              readyMs: 1,
              durationMs: 1,
              peak: null,
            },
            `e${String(n)}`,
            null,
            0
          )
        )
      home.toAll = says === "no" ? "no" : null
      stops.push(lanes.watchLane(appEventsLane))
      await until(() => home.sent.length >= 30)
      const from = home.sent.length
      stops.push(lanes.watchLane(quickfireLane))
      await until(() => home.sent.includes("quickfire-sets"))
      expect(before(home.sent.slice(from), "quickfire-sets")).toBeLessThan(2)
      // And again by a pull, further on.
      const { renderHook } = await import("@testing-library/react")
      const { screenRefreshers } = await import("@/lib/pull-refresh/refreshers")
      const shown = renderHook(() => lanes.useHomePull())
      stops.push(shown.unmount)
      // The owner's records go ahead of them too.
      const record = backlog("clock", 0)
      const kept = home.sent.length
      record.add(1)
      await until(() => ofLane(home.sent, "clock").length > 0)
      expect(before(home.sent.slice(kept), "clock/")).toBeLessThan(2)
      await until(() => home.sent.length >= 60)
      const pulled = home.sent.length
      void screenRefreshers.checkAll()
      await until(() => home.sent.slice(pulled).includes("quickfire-sets"))
      expect(before(home.sent.slice(pulled), "quickfire-sets")).toBeLessThan(3)
      await until(() => ofLane(home.sent, "app-events").length >= 500)
      // Each once: none home answered goes again for the stops between.
      expect(new Set(ofLane(home.sent, "app-events")).size).toBe(500)
      expect(ofLane(home.sent, "app-events")).toHaveLength(500)
      localStorage.clear()
    })
})

describe("RGF1, in any order", () => {
  it.each(Array.from({ length: 40 }, (_, n) => n + 1))(
    "seed %i: records, recordings, taps, hiding and outages, and then home well",
    async (seed) => {
      const next = numbers(seed * 7_919)
      const upTo = (most: number): number => Math.floor(next() * most)
      const home = await pairedHome()
      const ids = (["practice", "jobs", "clock"] as const).slice(upTo(3))
      const others: Array<Backlog> = []
      const voiceAt = upTo(ids.length + 1)
      let voice: Backlog | null = null
      for (let n = 0; n <= ids.length; n += 1) {
        if (n === voiceAt) voice = backlog("voice", upTo(3), true)
        const id = ids.at(n)
        const carries = ([undefined, "content", "usage"] as const)[upTo(3)]
        if (id !== undefined) others.push(backlog(id, upTo(20), false, carries))
      }
      if (voice === null) throw new Error("voice is always watched")
      for (let moves = 0; moves < 25; moves += 1) {
        const move = upTo(7)
        if (move === 0) others[upTo(others.length)]?.add(1 + upTo(5))
        else if (move === 1) voice.add(1 + upTo(2))
        else if (move === 2) [voice, ...others][upTo(others.length + 1)]?.tap()
        else if (move === 3) show(!isFront)
        else if (move === 4) home.says = ANSWERS[upTo(4)] ?? "yes"
        else if (move === 5) home.toOthers = ANSWERS[upTo(4)] ?? "yes"
        else
          home.toAll =
            ([null, null, "silent", "busy"] as const)[upTo(4)] ?? null
        await pass([0, 100, 700, 3_000, 12_000, 60_000][upTo(6)] ?? 0)
        const { drain, firstWaits } = theLink().getSnapshot()
        expect(firstWaits && drain.kind === "idle").toBe(false)
      }
      home.says = "yes"
      home.toAll = null
      show(true)
      // On even seeds home first answers recordings alone, for an hour.
      if (seed % 2 === 0) {
        home.toOthers = "silent"
        voice.add(1)
        await pass(3_600_000)
        expect(voice.left()).toBe(0)
      }
      home.toOthers = "yes"
      for (const each of others) each.add(30)
      voice.add(1)
      const from = home.sent.length
      await pass(1_800_000)
      expect([voice, ...others].map((each) => each.left())).toEqual(
        [voice, ...others].map(() => 0)
      )
      expect(waitedBehind(home, from)).toBeLessThan(18)
    }
  )
})

/** The lanes as the app shell mounts them, and what each carries. */
const SHELL = [
  ["quickfire", "content"],
  ["practice", undefined],
  ["aph", undefined],
  ["jobs", undefined],
  ["voice", undefined],
  ["rust-rounds", undefined],
  ["clock", undefined],
  ["app-events", "usage"],
] as const

describe("CBU1: several lanes home fails at, each its own way", () => {
  it.each(Array.from({ length: 16 }, (_, n) => n + 1))(
    "seed %i: the others finish, and then these do",
    async (seed) => {
      const next = numbers(seed * 7_919)
      const upTo = (most: number): number => Math.floor(next() * most)
      const home = await pairedHome()
      const order =
        seed % 3 === 0
          ? [...SHELL]
          : SHELL.map((each) => ({ each, at: next() }))
              .sort((a, b) => a.at - b.at)
              .map(({ each }) => each)
      const failing = 2 + upTo(4)
      const ids = new Set<string>()
      while (ids.size < failing) ids.add(SHELL[upTo(SHELL.length)]?.[0] ?? "")
      for (const id of ids)
        home.toLane.set(
          id,
          (["silent", "busy", "door"] as const)[upTo(3)] ?? "busy"
        )
      const all = order.map(([id, carries]) => ({
        id,
        lane: backlog(id, 1 + upTo(40), id === "voice", carries),
      }))
      const well = all.filter(({ id }) => !ids.has(id))
      // More comes to the failing and the well alike, meanwhile.
      for (let n = 0; n < 60; n += 1) {
        await pass(1 + upTo(60_000))
        all[upTo(all.length)]?.lane.add(1 + upTo(4))
      }
      // Five of eight failing take most of the turns, so some take hours.
      for (let h = 0; h < 8 && well.some(({ lane }) => lane.left() > 0); h += 1)
        await pass(3_600_000)
      expect(well.map(({ lane }) => lane.left())).toEqual(well.map(() => 0))
      home.toLane.clear()
      await pass(3_600_000)
      expect(all.map(({ lane }) => lane.left())).toEqual(all.map(() => 0))
    }
  )
})
