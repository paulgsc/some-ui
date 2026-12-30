/**
 * @vitest-environment jsdom
 *
 * HERD9 (`../beside`): what a screen brings waits on no lane's backlog, and
 * stays within home's limiter, over the real link, pace and lanes on a fake
 * clock. Home answers a second after each request.
 */
import type { FakeClock } from "@/test-support/fake-clock"
import { fakeClock } from "@/test-support/fake-clock"
import type { HomeAnswer, HomeCall, HomeExchanged } from "@some-ui/core-utils"
import { assertNever } from "@some-ui/core-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { HomeRequest } from "@/lib/device-backend/native-http"
import type * as BesideModule from "@/lib/home-link/beside"
import type { HomeLink } from "@/lib/home-link/contract"
import type * as LanesModule from "@/lib/home-link/lanes"
import type { LaneId } from "@/lib/home-link/lanes"
import type { HomeLinkState, Pairing } from "@/lib/home-link/model"
import { FRESH_MS } from "@/lib/pull-refresh/policy"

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

let isFront = true
const show = (front: boolean): void => {
  isFront = front
  document.dispatchEvent(new Event("visibilitychange"))
}
const stops: Array<() => void> = []
beforeEach(() => {
  isFront = true
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() =>
    isFront ? "visible" : "hidden"
  )
})
afterEach(() => {
  for (const stop of stops.splice(0)) stop()
  made.link = null
  vi.restoreAllMocks()
})

type Says = "missing" | "yes" | "silent" | "busy" | "fault"
type Home = {
  readonly sent: Array<string>
  /** How many home turned away as past its limit. */
  readonly refused: () => number
  /** The most of `/screen` requests out at once. */
  readonly together: () => number
  /** How it answers a screen's request. */
  says: Says
  /** How long it takes over one. */
  takesMs: number
  /** How long it takes to hear a sign-out. */
  signOutMs: number
  /** Whether the phone can read its record of the pairing, and how often it tried. */
  readonly record: { isLost: boolean; reads: number; isStuck: boolean }
  /** The pairing the phone holds, read as it is asked. */
  readonly repair: () => Promise<void>
}

let lanes: Pick<typeof LanesModule, "watchLane">
let createBeside: typeof BesideModule.createBeside

/** Home behind its default limiter: 60 at once, one more each second. */
async function pairedHome(isLoaded = true): Promise<Home> {
  vi.resetModules()
  lanes = await import("@/lib/home-link/lanes")
  ;({ createBeside } = await import("@/lib/home-link/beside"))
  const { createHomeLink } = await import("@/lib/home-link/runtime")
  const { onHidden } = await import("@/lib/home-link/visibility")
  const { noAnswer } = await import("@/test-support/no-answer")
  const clock = fakeClock()
  made.clock = clock
  let tokens = 60
  let filled = clock.now()
  let refused = 0
  let out = 0
  let together = 0
  let record: string | null = JSON.stringify({
    base: BASE,
    token: "t",
    id: "p",
  })
  const home: Home = {
    sent: [],
    refused: () => refused,
    together: () => together,
    says: "yes",
    takesMs: 1_000,
    signOutMs: 1_000,
    record: { isLost: false, reads: 0, isStuck: false },
    repair: async () => {
      await theLink().unpair()
      await theLink().pair({ base: BASE, host: "home.example" }, "code")
    },
  }
  const reply = (item: string): HomeAnswer | null => {
    const now = clock.now()
    tokens = Math.min(60, tokens + (now - filled) / 1_000)
    filled = now
    if (tokens < 1) {
      refused += 1
      return { status: 429, body: "", retryAfter: "1" }
    }
    tokens -= 1
    const body = JSON.stringify({ token: "t2", expiresAt: 1 })
    if (!item.startsWith("screen")) return { status: 200, body }
    switch (home.says) {
      case "yes": {
        return { status: 200, body }
      }
      case "missing": {
        return { status: 404, body: "not found" }
      }
      case "fault": {
        return { status: 500, body }
      }
      case "busy": {
        return { status: 429, body, retryAfter: "5" }
      }
      case "silent": {
        return null
      }
      default: {
        return assertNever(home.says)
      }
    }
  }
  made.link = createHomeLink({
    credential: {
      read: () => {
        home.record.reads += 1
        return home.record.isLost
          ? Promise.reject(new Error("the Keystore gave nothing"))
          : Promise.resolve({ record, lost: false })
      },
      write: (kept): Promise<void> => {
        record = kept
        return Promise.resolve()
      },
      clear: (): Promise<void> => {
        if (home.record.isStuck)
          return Promise.reject(new Error("the Keystore kept it"))
        record = null
        return Promise.resolve()
      },
    },
    request: ({ url }: HomeRequest): Promise<HomeAnswer> => {
      const item = url.replace(`${BASE}/`, "")
      home.sent.push(item)
      const isScreen = item.startsWith("screen")
      if (isScreen) {
        out += 1
        together = Math.max(together, out)
      }
      const answer = reply(item)
      return new Promise((resolve, reject) => {
        const ms = isScreen
          ? home.takesMs
          : item === "auth/sign-out"
            ? home.signOutMs
            : 1_000
        clock.after(ms, () => {
          if (isScreen) out -= 1
          if (answer === null) reject(noAnswer())
          else resolve(answer)
        })
      })
    },
    onHidden,
    now: clock.now,
    after: clock.after,
  })
  if (isLoaded) await theLink().load()
  return home
}

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0))
async function pass(ms: number): Promise<void> {
  const { clock } = made
  if (clock === null) throw new Error("no clock made yet")
  const end = clock.now() + ms
  await settle()
  while (clock.now() < end) {
    const owed = clock.nextAt()
    clock.pass(
      Math.min(
        owed === null ? 500 : Math.max(owed - clock.now(), 0),
        end - clock.now()
      )
    )
    await settle()
  }
}

/** A lane with `count` to send. */
function backlog(id: LaneId, count: number): { readonly left: () => number } {
  let left = count
  stops.push(
    lanes.watchLane({
      id,
      urgency: () => "awaited",
      exchange: async (send) => {
        while (left > 0) {
          const answer = await send("PUT", `/${id}/${String(left)}`)
          if (answer.status !== 200) return { kind: "failed", why: "refused" }
          left -= 1
        }
        return { kind: "synced" }
      },
      revision: () => 0,
      subscribe: () => (): void => undefined,
      useCounts: () => {
        throw new Error("not shown here")
      },
    })
  )
  return { left: () => left }
}

/** A screen's read of `count` requests. */
const screen = (name: string, count: number): BesideModule.Beside =>
  createBeside(() => [
    async (send: HomeCall): Promise<HomeExchanged> => {
      for (let n = 0; n < count; n += 1) {
        const { status } = await send("GET", `/screen/${name}/${String(n)}`)
        if (status !== 200) return { kind: "failed", why: `${String(status)}` }
      }
      return { kind: "synced" }
    },
  ])

const RECORDS = ["practice", "clock", "aph", "rust-rounds"] as const
const asked = (home: Home, name: string): number =>
  home.sent.filter((each) => each.startsWith(`screen/${name}/`)).length

describe("HERD9: what a screen brings waits on no lane's backlog", () => {
  it("reads a screen's five requests while four lanes have 200 each to send", async () => {
    const home = await pairedHome()
    const queue = RECORDS.map((id) => backlog(id, 200))
    // Past the first burst, so each waits its turn on the pace.
    await pass(60_000)
    const jobs = screen("jobs", 5)
    const from = home.sent.length
    stops.push(jobs.watch())
    await pass(15_000)
    expect(jobs.stands()).toBe(true)
    const until = home.sent.lastIndexOf("screen/jobs/4")
    // One of the queue's at most between two of its own.
    expect(until - from).toBeLessThanOrEqual(10)
    expect(queue.every((lane) => lane.left() > 0)).toBe(true)
  })

  it("every screen opened and pulled over and over beside a full queue never passes home's limit, one request at a time", async () => {
    const home = await pairedHome()
    const queue = RECORDS.map((id) => backlog(id, 150))
    const screens = ["jobs", "weeks", "rounds", "cards", "aph"].map((name) =>
      screen(name, 6)
    )
    for (let round = 0; round < 12; round += 1) {
      for (const each of screens) {
        const stop = each.watch()
        void each.ask()
        void each.ask()
        stop()
      }
      show(false)
      show(true)
      await pass(5_000)
    }
    for (const each of screens) stops.push(each.watch())
    await pass(120_000)
    expect(home.refused()).toBe(0)
    expect(home.together()).toBe(1)
    expect(screens.every((each) => each.stands())).toBe(true)
    // And what waits still gets home.
    await pass(1_800_000)
    expect(queue.map((lane) => lane.left())).toEqual([0, 0, 0, 0])
  })

  it("one that finds nothing to ask doesn't count as read: coming back just after asks", async () => {
    const home = await pairedHome()
    let hasIt = false
    const read = createBeside(() => [
      async (send: HomeCall): Promise<HomeExchanged> => {
        if (!hasIt) await send("GET", "/screen/paces/0")
        return { kind: "synced" }
      },
    ])
    stops.push(read.watch())
    await pass(3_000)
    const at = read.lastRead()
    expect(at).not.toBeNull()
    hasIt = true
    await pass(FRESH_MS)
    window.dispatchEvent(new Event("online"))
    await pass(3_000)
    expect([read.stands(), read.lastRead()]).toEqual([true, at])
    hasIt = false
    show(false)
    show(true)
    await pass(3_000)
    expect(asked(home, "paces")).toBe(2)
  })

  it("keeps when it was last read whole through a read that failed, for that pairing alone", async () => {
    const home = await pairedHome()
    const jobs = screen("jobs", 2)
    expect(jobs.lastRead()).toBeNull()
    await Promise.all([jobs.ask(), pass(3_000)])
    const at = jobs.lastRead()
    expect(at).not.toBeNull()
    home.says = "silent"
    await Promise.all([jobs.ask(), pass(60_000)])
    expect([jobs.stands(), jobs.lastRead()]).toEqual([false, at])
    home.says = "yes"
    await Promise.all([theLink().unpair(), pass(60_000)])
    expect(jobs.lastRead()).toBeNull()
  })

  it("coming back again and again reads once every FRESH_MS (#4572)", async () => {
    const home = await pairedHome()
    stops.push(screen("jobs", 2).watch())
    await pass(3_000)
    for (let n = 0; n < 5; n += 1) {
      show(false)
      show(true)
      window.dispatchEvent(new Event("online"))
      await pass(2_000)
    }
    expect(asked(home, "jobs")).toBe(2)
    await pass(FRESH_MS)
    show(false)
    show(true)
    await pass(3_000)
    expect(asked(home, "jobs")).toBe(4)
  })

  it("looked at again moments after a whole read, reads once more as that stops answering, and not once nothing watches (#4572)", async () => {
    const home = await pairedHome()
    const jobs = screen("jobs", 1)
    const first = jobs.watch()
    await pass(3_000)
    expect(asked(home, "jobs")).toBe(1)
    // The app's own watch and a screen's, over one read.
    const second = jobs.watch()
    show(false)
    show(true)
    window.dispatchEvent(new Event("online"))
    await pass(10_000)
    expect(asked(home, "jobs")).toBe(1)
    await pass(FRESH_MS)
    expect(asked(home, "jobs")).toBe(2)
    await pass(FRESH_MS * 3)
    expect(asked(home, "jobs")).toBe(2)
    show(false)
    show(true)
    await pass(3_000)
    expect(asked(home, "jobs")).toBe(3)
    window.dispatchEvent(new Event("online"))
    first()
    second()
    await pass(FRESH_MS * 2)
    expect(asked(home, "jobs")).toBe(3)
  })

  it.each(["silent", "busy"] as const)(
    "home %s at it: it reads again by itself once home can be asked",
    async (says) => {
      const home = await pairedHome()
      home.says = says
      const jobs = screen("jobs", 2)
      stops.push(jobs.watch())
      await pass(2_000)
      expect(jobs.stands()).toBe(false)
      home.says = "yes"
      await pass(120_000)
      expect(jobs.stands()).toBe(true)
    }
  )

  it("home at fault: it asks no more until its next moment", async () => {
    const home = await pairedHome()
    home.says = "fault"
    const jobs = screen("jobs", 2)
    stops.push(jobs.watch())
    await pass(120_000)
    expect(asked(home, "jobs")).toBe(1)
    home.says = "yes"
    show(false)
    show(true)
    await pass(5_000)
    expect(jobs.stands()).toBe(true)
  })

  it("paired anew part way: the rest isn't asked for, and all of it is read under the new pairing", async () => {
    const home = await pairedHome()
    const jobs = screen("jobs", 4)
    stops.push(jobs.watch())
    await pass(1_500)
    expect(asked(home, "jobs")).toBe(2)
    const paired = home.repair()
    await pass(10_000)
    await paired
    await pass(20_000)
    expect(jobs.stands()).toBe(true)
    // The two before it, one that may have been on its way, and all four anew.
    expect(asked(home, "jobs")).toBeLessThanOrEqual(3 + 4)
    expect(home.sent.filter((each) => each === "screen/jobs/3")).toHaveLength(1)
  })

  it("takes no other read's or tap's place, however long it goes on", async () => {
    await pairedHome()
    backlog("clock", 200)
    await pass(60_000)
    const long = screen("jobs", 15)
    stops.push(long.watch())
    await pass(3_000)
    // One turned away is asked again by nobody here: each must go at once.
    const kept = theLink().keep((send) => send("GET", "/studio"))
    await pass(10_000)
    expect((await kept).kind).toBe("done")
    const tapped = theLink().send((send) => send("POST", "/tap"))
    await pass(10_000)
    expect((await tapped).kind).toBe("done")
    expect(long.stands()).toBe(false)
    await pass(60_000)
    expect(long.stands()).toBe(true)
  })

  it("asks no more by itself, two reads side by side, while the phone can't read its pairing", async () => {
    const home = await pairedHome()
    home.record.isLost = true
    stops.push(screen("jobs", 2).watch(), screen("weeks", 2).watch())
    await pass(5_000)
    const { reads } = home.record
    await pass(600_000)
    expect(home.record.reads).toBe(reads)
    home.record.isLost = false
    show(false)
    show(true)
    await pass(5_000)
    expect(asked(home, "jobs") + asked(home, "weeks")).toBe(4)
  })

  it("asks nothing once the app is left, though its turn comes then", async () => {
    const home = await pairedHome()
    backlog("clock", 200)
    await pass(60_000)
    stops.push(screen("jobs", 2).watch())
    await settle()
    show(false)
    await pass(30_000)
    expect(asked(home, "jobs")).toBe(0)
    show(true)
    await pass(15_000)
    expect(asked(home, "jobs")).toBe(2)
  })

  it.each([false, true])(
    "keeps nothing of a home unpaired from before it answered, paired anew then: %s",
    async (isAnew) => {
      const home = await pairedHome()
      home.takesMs = 8_000
      const kept: Array<string> = []
      const read = createBeside(() => [
        async (send: HomeCall): Promise<HomeExchanged> => {
          await send("GET", "/screen/first")
          kept.push("first")
          return { kind: "synced" }
        },
      ])
      const end = read.ask()
      await pass(100)
      const gone = theLink().unpair()
      if (isAnew)
        void gone.then(() =>
          theLink().pair({ base: BASE, host: "home.example" }, "code")
        )
      await pass(30_000)
      expect(await end).toEqual({ kind: "unpaired" })
      expect(kept).toEqual([])
    }
  )

  it("asked for before the pairing is read, it reads once it is", async () => {
    const home = await pairedHome(false)
    const jobs = screen("jobs", 2)
    stops.push(jobs.watch())
    const end = jobs.ask()
    await pass(5_000)
    expect(await end).toEqual({ kind: "synced" })
    expect(asked(home, "jobs")).toBe(2)
  })

  it("a request waiting its turn goes neither during an Unpair nor under the home paired since", async () => {
    const home = await pairedHome()
    backlog("clock", 200)
    await pass(60_000)
    const waiting = theLink().read("/screen/first")
    await settle()
    void theLink()
      .unpair()
      .then(() => theLink().pair({ base: BASE, host: "home.example" }, "code"))
    await pass(30_000)
    expect((await waiting).kind).toBe("refused")
    expect(home.sent).not.toContain("screen/first")
  })

  it("tells of a route home doesn't have", async () => {
    const home = await pairedHome()
    home.says = "missing"
    const missing = vi.fn()
    stops.push(theLink().onMissing(missing))
    const read = theLink().read("/screen/first")
    await pass(2_000)
    await read
    expect(missing).toHaveBeenCalledTimes(1)
  })

  it("reads by itself after an Unpair, home slow to hear of it, that then fails", async () => {
    const home = await pairedHome()
    home.record.isStuck = true
    home.signOutMs = 20_000
    const jobs = screen("jobs", 2)
    void theLink().unpair()
    await pass(100)
    stops.push(jobs.watch())
    await pass(15_000)
    expect(asked(home, "jobs")).toBe(0)
    await pass(30_000)
    expect(jobs.stands()).toBe(true)
  })

  it.each([200, 900, 1_700, 4_000, 8_000, 8_900, 9_500, 9_900])(
    "reads by itself after an Unpair that fails %s ms into the read, its last wait included",
    async (into) => {
      const home = await pairedHome()
      home.record.isStuck = true
      home.signOutMs = into
      const jobs = screen("jobs", 2)
      void theLink().unpair()
      await settle()
      const weeks = screen("weeks", 2)
      // Held twice over, as the app shell and an open screen hold one.
      stops.push(jobs.watch(), jobs.watch(), weeks.watch())
      await pass(60_000)
      expect([jobs.stands(), weeks.stands()]).toEqual([true, true])
      expect([asked(home, "jobs"), asked(home, "weeks")]).toEqual([2, 2])
    }
  )

  it("a check waiting its turn under a home unpaired from says nothing to the one paired since", async () => {
    const home = await pairedHome()
    // The burst spent, and no lane running, whose stop lets every turn go.
    let isSpent = false
    void screen("jobs", 60)
      .ask()
      .then(() => {
        isSpent = true
      })
    while (!isSpent) await pass(100)
    const waiting = theLink().check()
    await settle()
    // The person's turns go before it, all through signing out and pairing.
    void theLink()
      .unpair()
      .then(() => theLink().pair({ base: BASE, host: "home.example" }, "code"))
    await pass(60_000)
    await waiting
    expect(home.sent.filter((each) => each === "auth/session")).toEqual([])
  })
})
