/**
 * WRO1 (#4431): a write that reaches home late never takes a newer one's
 * place. Home here handles writes as paulgsc/server's numbered routes do: in
 * the order they arrive, each kind's highest number held in memory, a number
 * no higher refused `412` with it, one without a number taken.
 */
import { fakeClock } from "@/test-support/fake-clock"
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import { beforeEach, describe, expect, it } from "vitest"

import type { HomeRequest } from "@/lib/device-backend/native-http"
import type { HomeLink } from "@/lib/home-link/contract"
import { HOME_KINDS } from "@/lib/home-link/kinds"
import { emptyLogReport, sendEach } from "@/lib/home-link/leetype-log"
import { createHomeLink } from "@/lib/home-link/runtime"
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
  /** What becomes of the next request: answered; never heard, though it may arrive later; or taken, its answer lost. */
  next: { is: "answered" | "late" | "answer lost" }
  request: (call: HomeRequest) => Promise<HomeAnswer>
} {
  const highest = new Map<string, number>()
  const stands = new Map<string, unknown>()
  const sent: Array<HomeRequest> = []
  const next: ReturnType<typeof homeOf>["next"] = { is: "answered" }
  const take = ({ method, url, body, writeOrder }: HomeRequest): HomeAnswer => {
    const path = url.slice(BASE.length)
    if (method === "GET") return { status: 200, body: "{}" }
    const kind = path.split("/")[1] ?? ""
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
    request: (call): Promise<HomeAnswer> => {
      sent.push(call)
      const was = next.is
      next.is = "answered"
      if (was === "answered") return Promise.resolve(take(call))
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
      expect(order.next(method, path), route).toBeNull()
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
    "stays to be sent, and goes as it is by the next run, %s",
    async (_, lose) => {
      for (let n = 0; n < 3; n += 1) await start()
      const item = { id: "s1", now: "first" }
      const held = new Set<string>()
      await run(item, held)
      expect(held).toEqual(new Set(["first"]))
      lose()
      await start()
      item.now = "second"
      await run(item, held)
      // Late, by the number the phone lost: not held, and not on home.
      expect(held).toEqual(new Set(["first"]))
      item.now = "third"
      await run(item, held)
      expect(held).toEqual(new Set(["first", "third"]))
      expect(home.stands.get("/session-notes/stop/s1")).toBe('{"now":"third"}')
      // And the number it was put right to is kept.
      await start()
      item.now = "fourth"
      await run(item, held)
      expect(held).toContain("fourth")
    }
  )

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

  it("moves the number by no answer but home's own, nor past any it could have sent", () => {
    const order = createWriteOrder(inMemoryStorage(), () => NOW)
    const first = order.next("PUT", "/ideas/x") ?? 0
    const late = (highest: unknown, code = "late_write"): string =>
      JSON.stringify({ error: { code }, highest })
    for (const [status, body] of [
      [412, late(first + 50, "precondition_failed")],
      [412, late("7")],
      [412, late(2 ** 53)],
      [412, late(2 ** 52.5)],
      [412, "not found"],
      [409, late(first + 50)],
      [412, late(first)],
    ] as const)
      order.heard({ status, body })
    expect(order.next("PUT", "/ideas/x")).toBe(first + 1)
    order.heard({ status: 412, body: late(first + 50) })
    expect(order.next("PUT", "/ideas/x")).toBe(first + 51)
  })
})
