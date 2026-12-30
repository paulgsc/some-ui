/**
 * A record this phone drains to home (LA15): one exchange at a time through
 * the link's `keep`, and how each ended; a lane's run goes under the pairing
 * the phone holds, and home being busy anywhere in a run is said as busy.
 * What an exchange sends is the record's own, tested with it
 * (`@some-ui/aph`'s `lib/__tests__/sync.test.ts`, www's
 * `lib/jobs/__tests__/home.test.ts`, `drain.test.ts`).
 */
import { noAnswer } from "@/test-support/no-answer"
import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"
import { addFailureSink } from "@some-ui/intent-kit"
import { describe, expect, it } from "vitest"

import { SyncStoppedError } from "@/lib/device-backend/home-sync"
import { FileHostUnreachableError } from "@/lib/file-host-config"
import type { HomeLink } from "@/lib/home-link/contract"
import type { KeptState } from "@/lib/home-link/kept-model"
import { INITIAL_KEPT, stepKept } from "@/lib/home-link/kept-model"
import type { Kept, KeptPorts } from "@/lib/home-link/kept-runtime"
import { createKept, laneExchange } from "@/lib/home-link/kept-runtime"
import type { Lane, LaneCounts } from "@/lib/home-link/lanes"
import { laneReading } from "@/lib/home-link/lanes"
import type { Pairing, Refusal } from "@/lib/home-link/model"
import {
  drainStopping,
  INITIAL,
  READING,
  step,
  UNPAIRED,
} from "@/lib/home-link/model"
import { HomeUnansweredError } from "@/lib/home-link/shelf"
import { ForeignCallError } from "@/lib/intent/foreign"

const send: HomeCall = () => Promise.resolve({ status: 200, body: "" })

/** The link's `drain`: runs `run` at once, or turns it away. */
function keep(turnedAway: Refusal | null = null): HomeLink["drain"] {
  return async (run) => {
    if (turnedAway !== null) return { kind: "refused", why: turnedAway }
    try {
      return { kind: "done", value: await run(send) }
    } catch (error) {
      if (error instanceof SyncStoppedError) return { kind: "stopped" }
      throw error
    }
  }
}

/** The pairing these lanes send under. */
const UNDER: Pairing = { kind: "paired", id: "p" }

function homeWith(over: Partial<KeptPorts>): Kept {
  return createKept({
    exchange: () => Promise.resolve<HomeExchanged>({ kind: "synced" }),
    keep: keep(),
    pairing: () => UNDER,
    homeBusy: () => false,
    now: () => 7,
    ...over,
  })
}

function settled(home: Kept): Promise<KeptState> {
  return new Promise((resolve) => {
    const check = (): void => {
      if (home.getSnapshot().running) return
      unsubscribe()
      resolve(home.getSnapshot())
    }
    const unsubscribe = home.subscribe(check)
    check()
  })
}

async function lastOf(over: Partial<KeptPorts>): Promise<unknown> {
  const home = homeWith(over)
  home.want()
  return (await settled(home)).last
}

describe("a record kept on home", () => {
  it("says when it synced, and how an exchange that got answers ended", async () => {
    expect(await lastOf({})).toEqual({ kind: "synced", at: 7 })
    expect(
      await lastOf({
        exchange: () => Promise.resolve<HomeExchanged>({ kind: "forgotten" }),
      })
    ).toEqual({ kind: "forgotten" })
    expect(
      await lastOf({
        exchange: () =>
          Promise.resolve<HomeExchanged>({ kind: "failed", why: "no" }),
      })
    ).toEqual({ kind: "failed", why: "no" })
  })

  it("says home was unreachable, or the run stopped, when the exchange throws", async () => {
    const timedOut = new FileHostUnreachableError(
      "/sessions",
      new DOMException("", "TimeoutError")
    )
    for (const silence of [
      noAnswer(),
      new FileHostUnreachableError("/sessions", noAnswer()),
      timedOut,
      new HomeUnansweredError(),
    ]) {
      expect(await lastOf({ exchange: () => Promise.reject(silence) })).toEqual(
        { kind: "unreachable", at: 7 }
      )
    }
    expect(
      await lastOf({
        exchange: () => Promise.reject(new SyncStoppedError()),
      })
    ).toEqual({ kind: "stopped" })
  })

  it("says a fault on this phone as one, and reports it, not as home's silence", async () => {
    const reported: Array<string> = []
    const stop = addFailureSink((failure) => reported.push(failure.port))
    const keystore = new ForeignCallError({
      kind: "unknown",
      retryable: false,
      summary: "The phone couldn't read or keep its pairing.",
      cause: null,
    })
    try {
      for (const fault of [new TypeError("x.y"), keystore]) {
        expect(await lastOf({ exchange: () => Promise.reject(fault) })).toEqual(
          { kind: "failed", why: "fault" }
        )
      }
    } finally {
      stop()
    }
    // The Keystore's own port reported its failure; this reports the rest.
    expect(reported).toEqual(["home server (kept)"])
  })

  it("says why the link turned it away", async () => {
    // A run asked for while the pairing is read waits for it in the link
    // (#3152), so the link's own reason is the whole answer.
    for (const why of ["busy", "pairing", "preempted"] as const) {
      expect(await lastOf({ keep: keep(why) })).toEqual({ kind: "busy" })
    }
    for (const why of ["unpaired", "gone"] as const) {
      expect(await lastOf({ keep: keep(why) })).toEqual({ kind: "unpaired" })
    }
    // While home waits out a busy, it was home's to turn away too (AD3).
    expect(await lastOf({ keep: keep("busy"), homeBusy: () => true })).toEqual({
      kind: "failed",
      why: "busy",
    })
  })

  it("runs once more for asks made while it ran, and not again after", async () => {
    let runs = 0
    let home: Kept | null = null
    home = homeWith({
      exchange: () => {
        runs += 1
        if (runs === 1) {
          home?.want()
          home?.want()
        }
        return Promise.resolve<HomeExchanged>({ kind: "synced" })
      },
    })
    home.want()
    await settled(home)
    expect(runs).toBe(2)
  })
})

describe("a pull's run (PULL3)", () => {
  it("asked while a run is under way with another wanted after it, is answered by the run under way", async () => {
    const ends: Array<HomeExchanged> = [
      { kind: "synced" },
      { kind: "failed", why: "full" },
    ]
    let runs = 0
    let pulled: Promise<unknown> | null = null
    let home: Kept | null = null
    home = homeWith({
      exchange: () => {
        runs += 1
        if (pulled === null) {
          // An edit on the phone asks for the run after this one.
          home?.want()
          pulled = home?.pull() ?? null
        }
        return Promise.resolve(ends.shift() ?? { kind: "synced" })
      },
    })
    home.want()
    await settled(home)
    await expect(pulled).resolves.toEqual({ kind: "synced", at: 7 })
    expect(runs).toBe(2)
  })

  it("asked while a run is under way that none follows, joins it: answered by that run, and no second run is asked (HERD1)", async () => {
    let runs = 0
    let pulled: Promise<unknown> | null = null
    let home: Kept | null = null
    home = homeWith({
      exchange: () => {
        runs += 1
        pulled ??= home?.pull() ?? null
        return Promise.reject(noAnswer())
      },
    })
    home.want()
    await expect(pulled).resolves.toEqual({ kind: "unreachable", at: 7 })
    expect(runs).toBe(1)
  })
})

describe("stepKept", () => {
  it("asks for one more run at most, after one that reached home or was turned away", () => {
    const running = stepKept(INITIAL_KEPT, { type: "wanted" })
    const again = stepKept(running, { type: "wanted" })
    expect(stepKept(again, { type: "wanted" })).toBe(again)
    expect(
      stepKept(again, { type: "ran", run: { kind: "synced", at: 1 } })
    ).toEqual({
      running: true,
      again: false,
      resume: false,
      last: { kind: "synced", at: 1 },
    })
    expect(
      stepKept(again, { type: "ran", run: { kind: "unreachable", at: 1 } })
    ).toMatchObject({ running: false, again: false })
    for (const kind of ["unpaired", "busy"] as const) {
      expect(stepKept(again, { type: "ran", run: { kind } })).toEqual({
        running: true,
        again: false,
        resume: false,
        last: { kind },
      })
      expect(stepKept(running, { type: "ran", run: { kind } })).toMatchObject({
        running: false,
      })
    }
  })
})

describe("a run the background stopped (HERD4, #3134)", () => {
  it("goes on once when the app came back while it was being stopped, and only then", () => {
    const running = stepKept(INITIAL_KEPT, { type: "wanted" })
    const resumed = stepKept(running, { type: "resumed" })
    expect(stepKept(resumed, { type: "resumed" })).toBe(resumed)
    expect(stepKept(INITIAL_KEPT, { type: "resumed" })).toBe(INITIAL_KEPT)
    expect(
      stepKept(resumed, { type: "ran", run: { kind: "stopped" } })
    ).toEqual({
      running: true,
      again: false,
      resume: false,
      last: { kind: "stopped" },
    })
    // The app went home again before it ended: it waits, and never resumes
    // behind; back in front, the next moment asks a fresh run.
    expect(
      stepKept(resumed, {
        type: "ran",
        run: { kind: "stopped" },
        inFront: false,
      })
    ).toMatchObject({ running: false, resume: false })
    // Stopped with nothing come back: it waits for the next moment, as before.
    expect(
      stepKept(running, { type: "ran", run: { kind: "stopped" } })
    ).toMatchObject({ running: false })
    // A resume asks nothing of a run that ended any other way.
    for (const run of [
      { kind: "synced", at: 1 },
      { kind: "unreachable", at: 1 },
    ] as const) {
      expect(stepKept(resumed, { type: "ran", run })).toMatchObject({
        running: false,
        resume: false,
      })
    }
  })

  it("is finished once the app is back: the moment that joins it while it stops runs it again, and a pull waiting on it is answered by that run", async () => {
    let stopping = false
    let runs = 0
    let release: () => void = () => undefined
    const home = homeWith({
      stopping: () => stopping,
      exchange: () => {
        runs += 1
        if (runs > 1) return Promise.resolve<HomeExchanged>({ kind: "synced" })
        return new Promise<HomeExchanged>((_, reject) => {
          release = (): void => reject(new SyncStoppedError())
        })
      },
    })
    home.want()
    await Promise.resolve()
    const pulled = home.pull()
    // The app went to the background: the link stops the run under way.
    stopping = true
    // Back in front while that run's request is still out: the watch nudges.
    home.nudge()
    stopping = false
    release()
    await expect(pulled).resolves.toEqual({ kind: "synced", at: 7 })
    expect(runs).toBe(2)
    expect((await settled(home)).last).toEqual({ kind: "synced", at: 7 })
  })

  it("joins a run that isn't being stopped, as HERD1 asks", async () => {
    let runs = 0
    let finish: () => void = () => undefined
    const home = homeWith({
      stopping: () => false,
      exchange: () => {
        runs += 1
        return new Promise<HomeExchanged>((resolve) => {
          finish = (): void => resolve({ kind: "synced" })
        })
      },
    })
    home.want()
    await Promise.resolve()
    home.nudge()
    finish()
    await settled(home)
    expect(runs).toBe(1)
  })
})

describe("the link's drain", () => {
  it("runs one lane at a time, beside a read or a sync, and never beside a send or an Unpair", () => {
    const paired = step(INITIAL, {
      type: "read",
      found: {
        base: "https://home.example/api/v1",
        id: "pairing-1",
        since: null,
        name: null,
      },
    })
    const draining = step(paired, { type: "drainStarted" })
    expect(draining.drain).toEqual({ kind: "draining", stopping: false })
    // A second lane waits for this one.
    expect(step(draining, { type: "drainStarted" })).toBe(draining)
    // A read or a sync goes beside it.
    for (const pressed of ["keepStarted", "syncPressed"] as const) {
      const both = step(draining, { type: pressed })
      expect(both.activity.kind).not.toBe("idle")
      expect(both.drain.kind).toBe("draining")
    }
    // A send or an Unpair may be pressed (the runtime stops the run first),
    // and no run starts while one goes.
    for (const pressed of ["sendPressed", "unpairPressed"] as const) {
      const writer = step(paired, { type: pressed })
      expect(step(draining, { type: pressed }).activity.kind).not.toBe("idle")
      expect(step(writer, { type: "drainStarted" })).toBe(writer)
    }
    expect(step(INITIAL, { type: "drainStarted" })).toBe(INITIAL)
  })

  it("says it is stopping only while a run it stopped is still out (HERD4's port)", () => {
    const paired = step(INITIAL, {
      type: "read",
      found: {
        base: "https://home.example/api/v1",
        id: "p1",
        since: null,
        name: null,
      },
    })
    const draining = step(paired, { type: "drainStarted" })
    expect(drainStopping(paired)).toBe(false)
    expect(drainStopping(draining)).toBe(false)
    const stopping = step(draining, { type: "drainStopped" })
    expect(drainStopping(stopping)).toBe(true)
    expect(drainStopping(step(stopping, { type: "drainEnded" }))).toBe(false)
  })
})

describe("the link's keep lane", () => {
  it("starts only when paired and idle", () => {
    const paired = step(INITIAL, {
      type: "read",
      found: {
        base: "https://home.example/api/v1",
        id: "pairing-1",
        since: null,
        name: null,
      },
    })
    const keeping = step(paired, { type: "keepStarted" })
    expect(keeping.activity).toEqual({ kind: "keeping", stopping: false })
    expect(step(keeping, { type: "sendPressed" })).toBe(keeping)
    expect(step(keeping, { type: "keepStarted" })).toBe(keeping)
    const unpaired = step(INITIAL, { type: "read", found: null })
    expect(step(unpaired, { type: "keepStarted" })).toBe(unpaired)
  })
})

/** A lane whose exchange makes `requests` requests, then ends as `ends`. */
function lane(requests: number, ends: HomeExchanged): Lane {
  const declared: Lane = {
    id: "jobs",
    urgency: () => "awaited",
    exchange: async (send) => {
      for (let i = 0; i < requests; i += 1) await send("PUT", `/jobs/${i}`)
      return ends
    },
    revision: () => 0,
    subscribe: () => () => undefined,
    useCounts: () => {
      throw new Error("unused")
    },
  }
  return declared
}

/** Home answering each request with the next of `statuses`, then 200. */
function home(statuses: Array<number> = []): {
  send: HomeCall
  sent: Array<string>
} {
  const sent: Array<string> = []
  const send: HomeCall = (_, path) => {
    sent.push(path)
    return Promise.resolve({ status: statuses.shift() ?? 200, body: "" })
  }
  return {
    sent,
    send,
  }
}

const SYNCED: HomeExchanged = { kind: "synced" }

describe("a lane's run", () => {
  it("sends nothing unpaired", async () => {
    const { send, sent } = home()
    await expect(
      laneExchange(lane(2, SYNCED), () => UNPAIRED)(send)
    ).resolves.toEqual(SYNCED)
    expect(sent).toEqual([])
    // Nor while the pairing is still being read.
    await expect(
      laneExchange(lane(2, SYNCED), () => READING)(send)
    ).resolves.toEqual(SYNCED)
    expect(sent).toEqual([])
  })

  it("sends the record under the pairing the phone holds", async () => {
    const under: Array<string> = []
    const { send, sent } = home()
    const declared: Lane = {
      ...lane(1, SYNCED),
      exchange: async (through, at) => {
        under.push(at.pairing)
        await through("PUT", "/jobs/0")
        return SYNCED
      },
    }
    await expect(laneExchange(declared, () => UNDER)(send)).resolves.toEqual(
      SYNCED
    )
    expect(sent).toEqual(["/jobs/0"])
    expect(under).toEqual(["p"])
  })

  it("tells the exchange whether that pairing still stands (LOA1)", async () => {
    let now: Pairing = UNDER
    const told: Array<boolean> = []
    const declared: Lane = {
      ...lane(1, SYNCED),
      exchange: (_, { stands }) => {
        for (const then of [
          UNDER,
          { kind: "paired", id: "other" } as const,
          UNPAIRED,
          READING,
        ]) {
          now = then
          told.push(stands())
        }
        return Promise.resolve(SYNCED)
      },
    }
    await laneExchange(declared, () => now)(home().send)
    expect(told).toEqual([true, false, false, false])
  })

  it("says home was busy, however the exchange ended after it", async () => {
    const busy = { kind: "failed", why: "busy" }
    const failed: HomeExchanged = { kind: "failed", why: "home answered 429" }
    for (const ends of [SYNCED, failed]) {
      const { send } = home([429])
      await expect(
        laneExchange(lane(2, ends), () => UNDER)(send)
      ).resolves.toEqual(busy)
    }
    const throwing: Lane = {
      ...lane(0, SYNCED),
      exchange: async (send) => {
        await send("PUT", "/jobs/0")
        throw new Error("home did not answer")
      },
    }
    await expect(
      laneExchange(throwing, () => UNDER)(home([429]).send)
    ).resolves.toEqual(busy)
  })

  it("says forgotten, a stop, or no answer as they were when home was not busy", async () => {
    const forgotten: HomeExchanged = { kind: "forgotten" }
    await expect(
      laneExchange(lane(1, forgotten), () => UNDER)(home([429]).send)
    ).resolves.toEqual(forgotten)
    const throwing: Lane = {
      ...lane(0, SYNCED),
      exchange: () => Promise.reject(new Error("home did not answer")),
    }
    await expect(
      laneExchange(throwing, () => UNDER)(home().send)
    ).rejects.toThrow("home did not answer")
    const stopping: Lane = {
      ...lane(0, SYNCED),
      exchange: () => Promise.reject(new SyncStoppedError()),
    }
    await expect(
      laneExchange(stopping, () => UNDER)(home([429]).send)
    ).rejects.toBeInstanceOf(SyncStoppedError)
  })
})

describe("Send now", () => {
  const PAIRED = step(INITIAL, {
    type: "read",
    found: { base: "https://home.lan", id: "p", since: null, name: null },
  })
  const NOTHING_WAITS: LaneCounts = {
    held: { sessions: 2 },
    refused: {},
    waiting: 0,
    hidden: 0,
    pulled: false,
  }
  const after = (last: KeptState["last"]): KeptState => ({
    ...INITIAL_KEPT,
    last,
  })
  const offered = (run: KeptState): boolean =>
    laneReading("practice", NOTHING_WAITS, run, PAIRED, null).sendNow

  it("is offered with nothing counted waiting after a run that didn't get everything home", () => {
    for (const why of ["full", "refused", "busy", "fault"]) {
      expect(offered(after({ kind: "failed", why }))).toBe(true)
    }
    expect(offered(after({ kind: "unreachable", at: 1 }))).toBe(true)
  })

  it("is not offered after a clean run, while sending, or unpaired", () => {
    expect(offered(after({ kind: "synced", at: 1 }))).toBe(false)
    expect(offered(INITIAL_KEPT)).toBe(false)
    expect(
      offered({ ...after({ kind: "failed", why: "full" }), running: true })
    ).toBe(false)
    expect(
      laneReading(
        "practice",
        NOTHING_WAITS,
        after({ kind: "failed", why: "full" }),
        INITIAL,
        null
      ).sendNow
    ).toBe(false)
  })
})
