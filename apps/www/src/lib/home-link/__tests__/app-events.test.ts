/**
 * @vitest-environment jsdom
 *
 * The app events' way home (CK2): each waiting event one PUT, oldest
 * first; one home holds exactly as sent leaves the phone, and nothing else
 * does.
 */
import type { HomeAnswer, HomeCall, HomeExchanged } from "@some-ui/core-utils"
import { isRecord } from "@some-ui/core-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { AppEvent, OutcomeEvent } from "@/lib/app-events"
import {
  appEventsWaiting,
  keepAppEvent,
  letGoHeldAppEvents,
  recordEngagement,
} from "@/lib/app-events"
import { exchangeAppEvents } from "@/lib/home-link/app-events-send"
import { homeIs } from "@/lib/home-link/home-version"
import { readSent, SENT_KEY } from "@/lib/home-link/sent"
import { HomeUnansweredError } from "@/lib/home-link/shelf"

const event = (id: string, at: string): OutcomeEvent => ({
  family: "outcome",
  id,
  at,
  build: null,
  process: "phone-recording",
  screen: "jobs.notes",
  ending: "kept",
  went: "worked",
  readyMs: 300,
  durationMs: 4_000,
  peak: 0.4,
})

/** The waiting event `id` names: what a send carried. */
function waitingById(id: string): AppEvent {
  const found = appEventsWaiting().find((e) => e.id === id)
  if (found === undefined) throw new Error(`${id} is not waiting`)
  return found
}

/** Home as `answer` says, recording each path put, in order. */
function home(answer: (event: AppEvent) => HomeAnswer | Error): {
  send: HomeCall
  puts: Array<string>
} {
  const puts: Array<string> = []
  const send: HomeCall = (method, path, body) => {
    expect(method).toBe("PUT")
    puts.push(path)
    const sent: unknown = JSON.parse(String(body))
    if (!isRecord(sent) || typeof sent.id !== "string") {
      return Promise.reject(new TypeError("not an event"))
    }
    const answered = answer(waitingById(sent.id))
    return answered instanceof Error
      ? Promise.reject(answered)
      : Promise.resolve(answered)
  }
  return { send, puts }
}

/** Each test's own: what its home refused is remembered for the page load. */
let pairing = "p1"
const sendEvents = (
  send: HomeCall,
  stands = (): boolean => true
): Promise<HomeExchanged> =>
  exchangeAppEvents(send, localStorage, { pairing, stands })

const holds = (sent: AppEvent): HomeAnswer => ({
  status: 200,
  body: JSON.stringify({ change: "added", event: sent }),
})

const ids = (): Array<string> => appEventsWaiting().map((e) => e.id)

afterEach(() => {
  letGoHeldAppEvents(new Set(ids()))
  localStorage.clear()
})

describe("sending the app events home (TE2)", () => {
  it("sends each oldest first, and lets go of each home holds as sent", async () => {
    keepAppEvent(event("e1", "2026-11-03T09:00:00.000Z"))
    keepAppEvent(event("e2", "2026-11-03T09:01:00.000Z"))
    const { send, puts } = home(holds)
    await expect(sendEvents(send)).resolves.toEqual({ kind: "synced" })
    expect(puts).toEqual(["/app-events/e1", "/app-events/e2"])
    expect(ids()).toEqual([])
  })

  it("lets go of none once the phone signed out of that home, or paired anew, before it answered (LOA1)", async () => {
    keepAppEvent(event("e1", "2026-11-03T09:00:00.000Z"))
    await sendEvents(home(holds).send, () => false)
    expect(ids()).toEqual(["e1"])
  })

  it("lets go of an engagement event home echoes as home writes it (ENG2)", async () => {
    recordEngagement(
      {
        kind: "passed-over",
        pipeline: "topik",
        affordance: "routine-lens",
        surface: "apk",
        at: "2026-11-03T09:05:00.000Z",
        offeredAt: "2026-11-03T09:00:00.000Z",
        ending: "took-another",
      },
      null,
      "g1"
    )
    // Home (paulgsc/server app_event_repo) writes `build` as null and
    // leaves out the extras of every other kind, as the phone sent it.
    const { send } = home(() => ({
      status: 200,
      body: `{"change":"added","event":{"family":"engagement","id":"g1","at":"2026-11-03T09:05:00.000Z","build":null,"kind":"passed-over","pipeline":"topik","affordance":"routine-lens","surface":"apk","offeredAt":"2026-11-03T09:00:00.000Z","ending":"took-another"}}`,
    }))
    await expect(sendEvents(send)).resolves.toEqual({ kind: "synced" })
    expect(ids()).toEqual([])
  })

  it("keeps one home refused or holds otherwise, and offers a refused one no more, but to another home", async () => {
    keepAppEvent(event("refused", "2026-11-03T09:00:00.000Z"))
    keepAppEvent(event("differs", "2026-11-03T09:01:00.000Z"))
    keepAppEvent(event("held", "2026-11-03T09:02:00.000Z"))
    const first = home((sent) =>
      sent.id === "refused"
        ? { status: 422, body: "{}" }
        : sent.id === "differs"
          ? holds({ ...sent, at: "2026-11-03T08:00:00.000Z" })
          : holds(sent)
    )
    await expect(sendEvents(first.send)).resolves.toEqual({
      kind: "failed",
      why: "refused",
    })
    expect(ids()).toEqual(["differs", "refused"])
    const again = home(holds)
    await expect(sendEvents(again.send)).resolves.toEqual({
      kind: "synced",
    })
    expect(again.puts).toEqual(["/app-events/differs"])
    expect(ids()).toEqual(["refused"])
    const other = home(holds)
    await exchangeAppEvents(other.send, localStorage, {
      pairing: "p2",
      stands: () => true,
    })
    expect(other.puts).toEqual(["/app-events/refused"])
    expect(ids()).toEqual([])
  })

  it("forgets a refusal once its event has left the phone, and writes nothing where nothing moved", async () => {
    keepAppEvent(event("gone", "2026-11-03T09:00:00.000Z"))
    await sendEvents(home(() => ({ status: 409, body: "{}" })).send)
    expect(readSent(localStorage, "p1").appEvents).toEqual({ gone: "refused" })
    letGoHeldAppEvents(new Set(["gone"]))
    await sendEvents(home(holds).send)
    expect(readSent(localStorage, "p1").appEvents).toEqual({})
    const wrote = vi.spyOn(Storage.prototype, "setItem")
    await sendEvents(home(holds).send)
    expect(wrote).not.toHaveBeenCalled()
    wrote.mockRestore()
  })

  it("says home forgot this phone, and keeps everything", async () => {
    keepAppEvent(event("e1", "2026-11-03T09:00:00.000Z"))
    const { send } = home(() => ({ status: 401, body: "" }))
    await expect(sendEvents(send)).resolves.toEqual({
      kind: "forgotten",
    })
    expect(ids()).toEqual(["e1"])
  })

  it("stops at the first send home does not answer, keeping what home held before it gone", async () => {
    keepAppEvent(event("e1", "2026-11-03T09:00:00.000Z"))
    keepAppEvent(event("e2", "2026-11-03T09:01:00.000Z"))
    const { send, puts } = home((sent) =>
      sent.id === "e1" ? holds(sent) : { status: 429, body: "" }
    )
    await expect(sendEvents(send)).rejects.toBeInstanceOf(HomeUnansweredError)
    expect(puts).toEqual(["/app-events/e1", "/app-events/e2"])
    expect(ids()).toEqual(["e2"])
  })

  it("lets go of what home held even when a fault on this phone ends the run", async () => {
    keepAppEvent(event("e1", "2026-11-03T09:00:00.000Z"))
    keepAppEvent(event("e2", "2026-11-03T09:01:00.000Z"))
    const { send } = home((sent) =>
      sent.id === "e1" ? holds(sent) : new TypeError("a fault here")
    )
    await expect(sendEvents(send)).rejects.toBeInstanceOf(TypeError)
    expect(ids()).toEqual(["e2"])
  })
})

describe("what home refused, once it is another version (RFA1, HERD12)", () => {
  let version = 0
  let homes = 1
  beforeEach(() => {
    homes += 1
    pairing = `p${String(homes)}`
  })
  const nextVersion = (): void => {
    version += 1
    homeIs(String(version))
  }
  const refuses = (): HomeAnswer => ({ status: 422, body: "" })
  const engaged = (id: string, pipeline: "topik" | "jobs"): AppEvent => ({
    family: "engagement",
    id,
    build: null,
    kind: "passed-over",
    pipeline,
    affordance: "x",
    surface: "apk",
    at: "2026-11-03T09:05:00.000Z",
    offeredAt: "2026-11-03T09:00:00.000Z",
    ending: "took-another",
  })
  const at = (n: number): string =>
    new Date(Date.parse("2026-11-03T09:00:00.000Z") + n * 1_000).toISOString()
  /** Of `count` takes and, of each other kind, a few: all refused by one version, and home now the next. */
  const refused = async (count: number, others = false): Promise<void> => {
    nextVersion()
    for (let n = 0; n < count; n += 1)
      keepAppEvent(event(`t${String(n)}`, at(n)))
    if (others)
      for (const id of ["k0", "k1", "k2"]) keepAppEvent(engaged(id, "topik"))
    await sendEvents(home(refuses).send)
    nextVersion()
  }

  it("all 450 go in one run once home takes them, each sent once", async () => {
    await refused(450)
    const { send, puts } = home(holds)
    await expect(sendEvents(send)).resolves.toEqual({ kind: "synced" })
    expect(ids()).toEqual([])
    expect(new Set(puts).size).toBe(450)
    expect(puts).toHaveLength(450)
  })

  it("asks once where home still refuses them, and not again till the next version", async () => {
    await refused(450)
    const still = home(refuses)
    await sendEvents(still.send)
    await sendEvents(still.send)
    expect(still.puts).toEqual(["/app-events/t449"])
    expect(ids()).toHaveLength(450)
    nextVersion()
    await sendEvents(home(holds).send)
    expect(ids()).toEqual([])
  })

  it("one kind refused again holds back no other's, nor what is new", async () => {
    await refused(3, true)
    keepAppEvent(event("new", at(9)))
    const { send, puts } = home((sent) =>
      sent.family === "engagement" ? refuses() : holds(sent)
    )
    await sendEvents(send)
    expect(ids()).toEqual(["k2", "k1", "k0"])
    expect(puts[0]).toBe("/app-events/new")
    expect(puts.filter((path) => path.includes("/k"))).toHaveLength(1)
  })

  it("a take with a part of a millisecond in it, which no home takes, holds back no whole one", async () => {
    nextVersion()
    keepAppEvent(event("t0", at(0)))
    keepAppEvent({ ...event("t1", at(1)), readyMs: 0.5 })
    await sendEvents(home(refuses).send)
    nextVersion()
    await sendEvents(
      home((sent) => (sent.id === "t1" ? refuses() : holds(sent))).send
    )
    expect(ids()).toEqual(["t1"])
  })

  it("the newest refused for itself alone, another goes first at the version after", async () => {
    await refused(5)
    const but = (sent: AppEvent): HomeAnswer =>
      sent.id === "t4" ? refuses() : holds(sent)
    await sendEvents(home(but).send)
    expect(ids()).toHaveLength(5)
    nextVersion()
    await sendEvents(home(but).send)
    expect(ids()).toEqual(["t4"])
  })

  it("two of them, the newest never taken: the other goes home at the next turn it has, however many versions on", async () => {
    await refused(2)
    const from = version + 3
    // Home takes t0 only from the third version on, when t1's turn has come again.
    const but = (sent: AppEvent): HomeAnswer =>
      sent.id === "t0" && version >= from ? holds(sent) : refuses()
    const firsts: Array<string> = []
    for (let n = 0; n < 5 && ids().includes("t0"); n += 1) {
      const { send, puts } = home(but)
      await sendEvents(send)
      firsts.push(...puts)
      nextVersion()
    }
    expect(firsts).toEqual([
      "/app-events/t1",
      "/app-events/t0",
      "/app-events/t1",
      "/app-events/t0",
      "/app-events/t1",
    ])
    expect(ids()).toEqual(["t1"])
  })

  it("one home had no word on goes no second time in that run", async () => {
    await refused(3)
    const { send, puts } = home((sent) =>
      sent.id === "t2" ? { status: 500, body: "" } : holds(sent)
    )
    await sendEvents(send)
    expect(puts.filter((path) => path.endsWith("t2"))).toHaveLength(1)
    expect(ids()).toEqual(["t2"])
  })

  it("cut off once home has taken the first, the rest go as new ones do: one refused stops no other", async () => {
    await refused(6)
    let taken = 0
    const cut = home((sent) => {
      taken += 1
      return taken > 2 ? new HomeUnansweredError() : holds(sent)
    })
    await sendEvents(cut.send).catch(() => undefined)
    // t5 went first and t0 after it; t4 would be first of what is left.
    await sendEvents(
      home((sent) => (sent.id === "t4" ? refuses() : holds(sent))).send
    )
    expect(ids()).toEqual(["t4"])
  })

  it("refused as another version is heard, they are offered to that one", async () => {
    await refused(5)
    await sendEvents(
      home(() => {
        nextVersion()
        return refuses()
      }).send
    )
    await sendEvents(home(holds).send)
    expect(ids()).toEqual([])
  })

  it("with nothing of it written down, as on a full phone, one goes, then all of them once home takes it", async () => {
    await refused(4)
    localStorage.removeItem(SENT_KEY)
    const still = home(refuses)
    await sendEvents(still.send)
    expect(still.puts).toHaveLength(1)
    nextVersion()
    localStorage.removeItem(SENT_KEY)
    await sendEvents(home(holds).send)
    expect(ids()).toEqual([])
  })

  it.each(["500", "away"] as const)(
    "a first one home answers with %s settles nothing: they are offered at the next run",
    async (how) => {
      await refused(5)
      const fails = home(() =>
        how === "500" ? { status: 500, body: "" } : new HomeUnansweredError()
      )
      await sendEvents(fails.send).catch(() => undefined)
      // No word on one: two more are tried, unless home doesn't answer.
      expect(fails.puts).toHaveLength(how === "500" ? 3 : 1)
      const { send } = home(holds)
      await sendEvents(send)
      expect(ids()).toEqual([])
    }
  )

  it("one refused among the rest once the first is taken stays alone", async () => {
    await refused(5)
    await sendEvents(
      home((sent) => (sent.id === "t2" ? refuses() : holds(sent))).send
    )
    expect(ids()).toEqual(["t2"])
  })
})
