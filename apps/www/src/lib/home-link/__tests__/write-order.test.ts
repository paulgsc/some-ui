/**
 * WRO1 (#4431): a write that reaches home late never takes a newer one's
 * place. Home here handles writes as paulgsc/server's numbered routes do: in
 * the order they arrive, each kind's highest number held in memory, a number
 * no higher refused `412` with it, one without a number taken.
 */
import { fakeClock } from "@/test-support/fake-clock"
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { HomeRequest } from "@/lib/device-backend/native-http"
import type { HomeLink } from "@/lib/home-link/contract"
import { HOME_KINDS } from "@/lib/home-link/kinds"
import { emptyLogReport, sendEach } from "@/lib/home-link/leetype-log"
import { createHomeLink } from "@/lib/home-link/runtime"
import type { WriteOrder } from "@/lib/home-link/write-order"
import {
  createWriteOrder,
  ORDER,
  WRITE_ORDER_EPOCH,
} from "@/lib/home-link/write-order"

const BASE = "https://home.example/api/v1"
const NOW = String(WRITE_ORDER_EPOCH)

/** A home, what stands under each path, and how a request reaches it. */
function homeOf(): {
  /** Handles one, as it arrives. */
  take: (call: HomeRequest) => HomeAnswer
  stands: Map<string, unknown>
  /** Every request sent, in order. */
  sent: Array<HomeRequest>
  /** What becomes of the next request: answered; never heard, though it may arrive later; taken, its answer lost; or on its way until `arrive`. */
  next: { is: "answered" | "late" | "answer lost" | "on its way" }
  /** The first of those on their way arrives, and is answered. */
  arrive: () => void
  request: (call: HomeRequest) => Promise<HomeAnswer>
} {
  const highest = new Map<string, number>()
  const stands = new Map<string, unknown>()
  const sent: Array<HomeRequest> = []
  const next: ReturnType<typeof homeOf>["next"] = { is: "answered" }
  const onWay: Array<() => void> = []
  const take = ({ method, url, body, writeOrder }: HomeRequest): HomeAnswer => {
    const path = url.slice(BASE.length)
    if (method === "GET") return { status: 200, body: "{}" }
    const under = path.split("/")[1] ?? ""
    // One route module on home, and so one order.
    const kind = under === "idea-lists" ? "ideas" : under
    const had = highest.get(kind) ?? -1
    if (writeOrder !== undefined) {
      if (writeOrder <= had)
        return {
          status: 412,
          body: JSON.stringify({
            error: { code: "late_write", message: "late" },
            highest: had,
          }),
        }
      highest.set(kind, writeOrder)
    }
    if (method === "DELETE") stands.delete(path)
    else stands.set(path, body)
    return { status: 200, body: "{}" }
  }
  return {
    take,
    stands,
    sent,
    next,
    arrive: (): void => onWay.shift()?.(),
    request: (call): Promise<HomeAnswer> => {
      sent.push(call)
      const was = next.is
      next.is = "answered"
      if (was === "answered") return Promise.resolve(take(call))
      if (was === "on its way")
        return new Promise((resolve) => {
          onWay.push(() => {
            resolve(take(call))
          })
        })
      if (was === "answer lost") take(call)
      return Promise.reject(new Error("no answer"))
    },
  }
}

let home: ReturnType<typeof homeOf>
let storage: ReturnType<typeof inMemoryStorage>
let link: HomeLink

/** The app starts, over what the phone kept, with home saying it runs `version`. */
async function start(version: string | null = NOW): Promise<void> {
  const clock = fakeClock()
  link = createHomeLink({
    credential: {
      read: () =>
        Promise.resolve({
          record: JSON.stringify({ base: BASE, token: "t", id: "p" }),
          lost: false,
        }),
      write: () => Promise.resolve(),
      clear: () => Promise.resolve(),
    },
    request: (call) => home.request(call),
    onHidden: () => (): void => undefined,
    writeOrder: createWriteOrder(storage, () => version),
    now: clock.now,
    since: clock.now,
    after: clock.after,
  })
  await link.load()
}

beforeEach(async () => {
  home = homeOf()
  storage = inMemoryStorage()
  await start()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.doUnmock("@/lib/device-backend/native-http")
  vi.doUnmock("@/lib/home-link/credential")
})

/** Sends one write by the link's `send`; its status, or null unanswered. */
async function write(
  method: "PUT" | "DELETE",
  path: string,
  body?: string
): Promise<number | null> {
  let status: number | null = null
  await link
    .send(async (send) => {
      status = (await send(method, path, body)).status
    })
    .catch(() => undefined)
  return status
}
const lastSent = (): HomeRequest => {
  const call = home.sent.at(-1)
  if (call === undefined) throw new Error("nothing sent")
  return call
}

const NUMBERED = Object.entries(ORDER).flatMap(([id, kind]) =>
  "under" in kind ? [{ id, under: kind.under }] : []
)
/** Every route of a numbered kind, as a path. */
const ROUTES = NUMBERED.flatMap(({ id, under }) =>
  Object.entries(HOME_KINDS)
    .filter(([name]) => name === id)
    .flatMap(([, { writes }]) => writes)
    .map((route) => {
      const [method = "", path = ""] = route.split(" ")
      return { under, method, path: path.replaceAll(/:[a-z]+/g, "x") }
    })
)

/** The number a write goes under, home answering `answer` to each try. */
async function numberOf(
  order: WriteOrder,
  method = "PUT",
  path = "/ideas/x",
  answer: HomeAnswer = { status: 200, body: "{}" }
): Promise<number | null> {
  const under: Array<number | null> = []
  await order.inOrder(method, path, (writeOrder) => {
    under.push(writeOrder)
    return Promise.resolve(answer)
  })
  return under[0] ?? null
}

describe("which writes carry a number", () => {
  it("is every write of a numbered kind, under home's one name for it, and none of another kind's", async () => {
    expect(ROUTES.length).toBeGreaterThan(NUMBERED.length)
    for (const { under, method, path } of ROUTES) {
      expect(path.split("/")[1], path).toBe(under)
      await write(method === "DELETE" ? "DELETE" : "PUT", path, "{}")
      expect(lastSent().writeOrder, `${method} ${path}`).toBeTypeOf("number")
    }
    const others = Object.entries(HOME_KINDS)
      .filter(([id]) => !NUMBERED.some((kind) => kind.id === id))
      .flatMap(([, { writes }]) => writes)
    // Asked of the rule itself: past the link's burst, its pace would wait.
    const order = createWriteOrder(inMemoryStorage(), () => NOW)
    for (const route of others) {
      const [method = "", path = ""] = route.split(" ")
      expect(await numberOf(order, method, path), route).toBeNull()
    }
  })

  it("is no read", async () => {
    await link.send((send) => send("GET", "/korean/tally"))
    expect(lastSent().writeOrder).toBeUndefined()
  })

  it("is none to a home that hasn't said it takes one, and each once it has, before it says so again", async () => {
    for (const version of [null, String(WRITE_ORDER_EPOCH - 1)]) {
      storage = inMemoryStorage()
      await start(version)
      await write("PUT", "/shelf/topik/a", "1")
      expect(lastSent().writeOrder).toBeUndefined()
    }
    await start(NOW)
    await write("PUT", "/shelf/topik/a", "1")
    await start(null)
    await write("PUT", "/shelf/topik/a", "2")
    expect(lastSent().writeOrder).toBeTypeOf("number")
  })
})

describe("a write that reaches home late", () => {
  const between: ReadonlyArray<readonly [string, () => Promise<void>]> = [
    ["with the app open", (): Promise<void> => Promise.resolve()],
    ["with the app started again", (): Promise<void> => start()],
  ]
  for (const { under, method, path } of ROUTES)
    for (const [when, then] of between)
      it(`doesn't take the newer one's place: ${method} ${path} (${under}), ${when}`, async () => {
        home.next.is = "late"
        await write(method === "DELETE" ? "DELETE" : "PUT", path, "older")
        const late = lastSent()
        await then()
        expect(await write("PUT", path, "newer")).toBe(200)
        expect(home.take(late).status).toBe(412)
        expect(home.stands.get(path)).toBe("newer")
      })

  it("can, till the next, where home heard neither and the number was lost between them (Tolerance)", async () => {
    const path = "/shelf/topik/a"
    await start()
    home.next.is = "late"
    await write("PUT", path, "older")
    const late = lastSent()
    storage = inMemoryStorage()
    await start()
    expect(await write("PUT", path, "newer")).toBe(200)
    expect(home.take(late).status).toBe(200)
    // The next is called late once, which puts the number right.
    expect(await write("PUT", path, "newest")).toBe(412)
    expect(await write("PUT", path, "newest")).toBe(200)
    expect(home.stands.get(path)).toBe("newest")
  })

  it("doesn't, changed and then changed back", async () => {
    const path = "/session-notes/stop/s1"
    await write("PUT", path, "a")
    home.next.is = "late"
    await write("PUT", path, "b")
    const late = lastSent()
    await write("PUT", path, "a")
    home.take(late)
    expect(home.stands.get(path)).toBe("a")
  })

  it("doesn't, where a tap went ahead of one waiting its turn", async () => {
    // Asked of the link in this order; home hears the second first.
    await link.send(async (send) => {
      const drain = send("PUT", "/korean/tally/x", "older")
      const tap = send("PUT", "/korean/tally/x", "newer")
      await Promise.all([drain, tap])
    })
    const older = home.sent.at(0)
    const newer = home.sent.at(1)
    const other = homeOf()
    if (older === undefined || newer === undefined) throw new Error("not sent")
    other.take(newer)
    expect(other.take(older).status).toBe(412)
  })
})

describe("a write home calls late", () => {
  type Item = { id: string; now: string }
  /** One run of a lane that sends `item` as it is now. */
  async function run(item: Item, held: Set<string>): Promise<void> {
    const send = async (call: HomeCall): Promise<void> => {
      const report = emptyLogReport()
      await sendEach(
        [item],
        {
          path: ({ id }) => `/session-notes/stop/${id}`,
          body: ({ now }) => ({ now }),
          heldAs: ({ id, now }) => Promise.resolve([id, now]),
        },
        call,
        report,
        (_, as) => held.add(as)
      )
    }
    await link.send(send).catch(() => undefined)
  }

  it.each<[string, () => void]>([
    [
      "its number not kept",
      (): void => {
        storage = inMemoryStorage()
      },
    ],
    [
      "its number damaged",
      (): void => {
        storage.setItem("home-link:write-order", '{"launch":1e300}')
      },
    ],
    [
      "its number not one",
      (): void => {
        storage.setItem("home-link:write-order", "{")
      },
    ],
  ])(
    "leaves its record for the next run, or goes again at once where a tap keeps none, %s",
    async (_, lose) => {
      for (let n = 0; n < 3; n += 1) await start()
      const item = { id: "s1", now: "first" }
      const held = new Set<string>()
      await run(item, held)
      lose()
      await start()
      item.now = "second"
      await run(item, held)
      // Late, by the number the phone lost: not held, and sent once.
      expect(held).toEqual(new Set(["first"]))
      expect(home.stands.get("/session-notes/stop/s1")).toBe('{"now":"first"}')
      item.now = "third"
      await run(item, held)
      expect(held).toEqual(new Set(["first", "third"]))
      expect(home.stands.get("/session-notes/stop/s1")).toBe('{"now":"third"}')
      // And the number it was put right to is kept: the next start's go once.
      await start()
      const before = home.sent.length
      expect(await write("PUT", "/session-notes/stop/s1", "fourth")).toBe(200)
      expect(home.sent).toHaveLength(before + 1)
      await write("PUT", "/ideas/x", "idea")
      lose()
      await start()
      expect(await write("PUT", "/ideas/x/furnishing", "a")).toBe(200)
    }
  )

  it("goes again where another record's went ahead of it on the way, a tap's or a run's", async () => {
    await link.send(async (send) => {
      home.next.is = "on its way"
      const tap = send("PUT", "/idea-lists/topics/x")
      expect((await send("PUT", "/ideas/i1", "idea")).status).toBe(200)
      home.next.is = "on its way"
      const last = send("PUT", "/ideas/i1/furnishing", "marks")
      await vi.waitFor(() => {
        expect(home.sent).toHaveLength(3)
      })
      home.arrive()
      expect((await tap).status).toBe(200)
      home.arrive()
      expect((await last).status).toBe(200)
      // And an idea's own, its mark having gone ahead.
      home.next.is = "on its way"
      const drain = send("PUT", "/ideas/i1", "changed")
      expect((await send("PUT", "/ideas/i1/set-aside")).status).toBe(200)
      home.arrive()
      expect((await drain).status).toBe(200)
    })
    // No two went under one number.
    const under = home.sent.map(({ writeOrder }) => writeOrder)
    expect(new Set(under).size).toBe(under.length)
    expect(home.stands.has("/idea-lists/topics/x")).toBe(true)
    expect(home.stands.get("/ideas/i1")).toBe("changed")
  })

  it("goes over none asked for since, though one between them has ended", async () => {
    const path = "/ideas/i1"
    await link.send(async (send) => {
      const onWay: Array<Promise<HomeAnswer>> = []
      for (const body of ["a", "b"]) {
        home.next.is = "on its way"
        onWay.push(send("PUT", path, body))
        await vi.waitFor(() => {
          expect(home.sent).toHaveLength(onWay.length)
        })
      }
      home.arrive()
      await onWay[0]
      expect((await send("PUT", path, "c")).status).toBe(200)
      home.arrive()
      expect((await onWay[1]).status).toBe(412)
    })
    expect(home.stands.get(path)).toBe("c")
  })

  it("waits, whichever kind but Ideas it is of: a run looks at home again before it sends", async () => {
    for (const { under, method, path } of ROUTES) {
      const order = createWriteOrder(inMemoryStorage(), () => NOW)
      let sent = 0
      await order.inOrder(method, path, (writeOrder) => {
        sent += 1
        return Promise.resolve({
          status: 412,
          body: JSON.stringify({
            error: { code: "late_write" },
            highest: writeOrder,
          }),
        })
      })
      expect(sent, path).toBe(under.startsWith("idea") ? 3 : 1)
    }
  })

  it("isn't sent again once the run is stopped, which ends without waiting its turn", async () => {
    home.next.is = "on its way"
    let isSpent = false
    const drained = link.drain(async (send) => {
      const late = send("PUT", "/ideas/i1", "idea")
      await vi.waitFor(() => {
        expect(home.sent).toHaveLength(1)
      })
      const call = lastSent()
      home.take({ ...call, writeOrder: (call.writeOrder ?? 0) + 1 })
      // The rest of the pace's burst, and more: whatever is asked now waits.
      for (let n = 0; n < 200; n += 1)
        void send("GET", "/ideas").catch(() => undefined)
      isSpent = true
      await late
    })
    await vi.waitFor(() => {
      expect(isSpent).toBe(true)
    })
    const tap = link.send(() => Promise.resolve("tapped"))
    const ended: Array<string> = []
    void drained.then(({ kind }) => ended.push(kind))
    home.arrive()
    // No timer of the pace runs here: a run waiting its turn wouldn't end.
    for (let n = 0; n < 5; n += 1)
      await new Promise((done) => {
        setTimeout(done, 0)
      })
    expect(ended).toHaveLength(1)
    expect(ended).not.toContain("done")
    expect(await tap).toEqual({ kind: "done", value: "tapped" })
    expect(home.sent.filter(({ method }) => method === "PUT")).toHaveLength(1)
  })

  it("waits, not sent again, where a newer one of its own path was asked for since", async () => {
    const path = "/ideas/i1"
    await link.send(async (send) => {
      home.next.is = "on its way"
      const older = send("PUT", path, "older")
      expect((await send("PUT", path, "newer")).status).toBe(200)
      home.arrive()
      expect((await older).status).toBe(412)
    })
    expect(home.sent).toHaveLength(2)
    expect(home.stands.get(path)).toBe("newer")
    // That one has ended: the next is judged by those since alone.
    storage = inMemoryStorage()
    await start()
    expect(await write("PUT", path, "newest")).toBe(200)
  })

  it("ends as home's answer after three, though each is called late", async () => {
    const order = createWriteOrder(inMemoryStorage(), () => NOW)
    const under: Array<number> = []
    const answer = await order.inOrder("PUT", "/ideas/x", (writeOrder) => {
      under.push(writeOrder ?? 0)
      return Promise.resolve({
        status: 412,
        body: JSON.stringify({
          error: { code: "late_write" },
          highest: (writeOrder ?? 0) + 10,
        }),
      })
    })
    expect(answer.status).toBe(412)
    const [first = 0] = under
    expect(under).toEqual([first, first + 11, first + 22])
  })

  it("leaves its record waiting where home calls each of them late, held by nothing", async () => {
    const item = { id: "s1", now: "first" }
    const held = new Set<string>()
    const { request } = home
    home.request = (call): Promise<HomeAnswer> => {
      home.sent.push(call)
      return Promise.resolve({
        status: 412,
        body: JSON.stringify({
          error: { code: "late_write" },
          highest: (call.writeOrder ?? 0) + 10,
        }),
      })
    }
    await run(item, held)
    expect(held).toEqual(new Set())
    home.request = request
    item.now = "second"
    await run(item, held)
    expect(held).toEqual(new Set(["second"]))
  })

  it("is above every one of each launch before, and of a launch damaged to the most there can be", async () => {
    let above = 0
    for (let launch = 0; launch < 4; launch += 1) {
      await start()
      for (let n = 0; n < 5; n += 1) await write("PUT", "/ideas/x", "a")
      const under = home.sent.map(({ writeOrder }) => writeOrder ?? 0)
      expect(Math.min(...under.slice(-5))).toBeGreaterThan(above)
      above = Math.max(...under)
      expect(home.sent).toHaveLength((launch + 1) * 5)
    }
    for (const launch of [2 ** 31 - 1, 2 ** 32 - 1]) {
      storage.setItem(
        "home-link:write-order",
        JSON.stringify({ launch, isTaken: true })
      )
      for (let n = 0; n < 3; n += 1) {
        await start()
        expect(await write("PUT", "/ideas/x", "a")).toBe(200)
      }
    }
  })

  it("is not held by its number having been taken, its answer lost", async () => {
    home.next.is = "answer lost"
    await write("PUT", "/ideas/x", "a")
    const { writeOrder } = lastSent()
    // The very same request again, as a proxy might send it.
    const twice = home.take(lastSent())
    expect(twice.status).toBe(412)
    expect(twice.body).toContain(`"highest":${String(writeOrder)}`)
    // The phone never sends that number again.
    expect(await write("PUT", "/ideas/x", "b")).toBe(200)
    expect(lastSent().writeOrder).toBeGreaterThan(writeOrder ?? 0)
  })

  it("moves the number, and goes again, by no answer but home's own, nor past any it could have sent", async () => {
    const order = createWriteOrder(inMemoryStorage(), () => NOW)
    const first = (await numberOf(order)) ?? 0
    const late = (highest: unknown, code = "late_write"): string =>
      JSON.stringify({ error: { code }, highest })
    let sent = 0
    for (const [status, body] of [
      [412, late(first + 50, "precondition_failed")],
      [412, late("7")],
      [412, late(2 ** 53)],
      [412, late(2 ** 52.5)],
      [412, "not found"],
      [409, late(first + 50)],
    ] as const) {
      sent += 1
      expect(await numberOf(order, "PUT", "/ideas/x", { status, body })).toBe(
        first + sent
      )
    }
    expect(await numberOf(order)).toBe(first + sent + 1)
  })
})

describe("the app's own link", () => {
  it("numbers its writes once home says it takes them", async () => {
    storage = inMemoryStorage()
    const sent: Array<HomeRequest> = []
    vi.stubGlobal(
      "window",
      Object.assign(new EventTarget(), { localStorage: storage })
    )
    vi.stubGlobal("document", new EventTarget())
    vi.doMock("@/lib/device-backend/native-http", () => ({
      homeRequest: (call: HomeRequest): Promise<HomeAnswer> => {
        sent.push(call)
        return Promise.resolve({ status: 200, body: "{}" })
      },
    }))
    vi.doMock("@/lib/home-link/credential", () => ({
      nativeCredential: {
        read: (): Promise<object> =>
          Promise.resolve({
            record: JSON.stringify({ base: BASE, token: "t", id: "p" }),
            lost: false,
          }),
      },
    }))
    vi.resetModules()
    const { homeLink } = await import("@/lib/home-link")
    const { homeIs } = await import("@/lib/home-link/home-version")
    const put = (): Promise<unknown> =>
      homeLink().send((send) => send("PUT", "/ideas/x", "{}"))
    await put()
    homeIs(NOW)
    await put()
    expect(sent.map(({ writeOrder }) => typeof writeOrder)).toEqual([
      "undefined",
      "number",
    ])
    // Where each launch begins is kept with the app's own.
    expect(storage.getItem("home-link:write-order")).not.toBeNull()
  })
})
