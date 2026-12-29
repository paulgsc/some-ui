/**
 * What a pull reads again in PULL0 (`lib/pull-refresh/reads`): the queries a
 * mounted screen shows, not the ones nothing shows, and the route's loaders;
 * a query that fails fails the check; and only a move to another route counts
 * as leaving the page.
 */
import {
  onlineManager,
  QueryClient,
  QueryObserver,
} from "@tanstack/react-query"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { PullRouter } from "@/lib/pull-refresh/reads"
import { readsOnScreen } from "@/lib/pull-refresh/reads"
import { createRefreshers } from "@/lib/pull-refresh/refreshers"
import { followWrites } from "@/lib/pull-refresh/written"

type Navigated = { pathChanged: boolean }

const fakeRouter = (): {
  router: PullRouter
  invalidate: () => Promise<void>
  navigate: (event: Navigated) => void
} => {
  const listeners = new Set<(event: Navigated) => void>()
  const invalidate = vi.fn(() => Promise.resolve())
  const router: PullRouter = {
    invalidate,
    subscribe: (_type, listener) => {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
  }
  return {
    router,
    invalidate,
    navigate: (event) => listeners.forEach((listener) => listener(event)),
  }
}

const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: Infinity } },
})
const stops: Array<() => void> = []
/** No screen has registered anything. */
const none = createRefreshers()

/** A query a mounted screen shows, until the test ends. */
function shown(key: string, read: () => Promise<string>): void {
  const observer = new QueryObserver(client, { queryKey: [key], queryFn: read })
  stops.push(observer.subscribe(() => undefined))
}

afterEach(() => {
  stops.splice(0).forEach((stop) => stop())
  client.clear()
  onlineManager.setOnline(true)
})

/** The network as the cache sees it, but told it is online regardless. */
const sayOnline = { isOnline: (): boolean => true }

describe("a pull's reads", () => {
  it("reads again what is on screen, fresh or not, and runs the loaders", async () => {
    const onScreen = vi.fn(() => Promise.resolve("a"))
    const offScreen = vi.fn(() => Promise.resolve("b"))
    shown("on", onScreen)
    await client.query({ queryKey: ["off"], queryFn: offScreen })
    await vi.waitFor(() => expect(onScreen).toHaveBeenCalledTimes(1))
    const { router, invalidate } = fakeRouter()

    expect(
      await readsOnScreen(client, router, onlineManager, none).readAgain()
    ).toEqual({
      kind: "read",
    })

    expect(onScreen).toHaveBeenCalledTimes(2)
    expect(offScreen).toHaveBeenCalledTimes(1)
    expect(invalidate).toHaveBeenCalledTimes(1)
  })

  it("names a failed query and a failed refresher together", async () => {
    let fail = false
    shown("flaky", () =>
      fail ? Promise.reject(new Error("down")) : Promise.resolve("ok")
    )
    await vi.waitFor(() => expect(client.getQueryData(["flaky"])).toBe("ok"))
    fail = true
    const refreshers = createRefreshers()
    stops.push(
      refreshers.register({
        what: "today’s digest",
        checkAgain: () => Promise.reject(new Error("mailbox down")),
      }),
      refreshers.register({
        what: "the morning run",
        checkAgain: () => Promise.resolve(),
      }),
      // Another screen over the same source: named once.
      refreshers.register({
        what: "today’s digest",
        checkAgain: () => Promise.reject(new Error("mailbox down")),
      })
    )
    const { router } = fakeRouter()

    expect(
      await readsOnScreen(client, router, onlineManager, refreshers).readAgain()
    ).toEqual({ kind: "unread", what: ["this page", "today’s digest"] })
  })

  it("lets each screen's hold go before the page or any screen reads again (HERD2)", async () => {
    const order: Array<string> = []
    shown("on", () => {
      order.push("page read")
      return Promise.resolve("a")
    })
    await vi.waitFor(() => expect(client.getQueryData(["on"])).toBe("a"))
    order.splice(0)
    const refreshers = createRefreshers()
    stops.push(
      refreshers.register({
        what: "home",
        before: () => order.push("hold let go"),
        checkAgain: () => {
          order.push("home read")
          return Promise.resolve()
        },
      })
    )
    const { router } = fakeRouter()
    await readsOnScreen(client, router, onlineManager, refreshers).readAgain()
    expect(order[0]).toBe("hold let go")
    expect(order).toContain("page read")
    expect(order).toContain("home read")
  })

  it("reads nothing, and says so, with no connection", async () => {
    const read = vi.fn(() => Promise.resolve("a"))
    shown("on", read)
    await vi.waitFor(() => expect(client.getQueryData(["on"])).toBe("a"))
    onlineManager.setOnline(false)
    const { router, invalidate } = fakeRouter()

    expect(
      await readsOnScreen(client, router, onlineManager, none).readAgain()
    ).toEqual({
      kind: "offline",
    })
    expect(read).toHaveBeenCalledTimes(1)
    expect(invalidate).not.toHaveBeenCalled()
  })

  it("does not take a read the cache paused for a connection as read, nor as failed", async () => {
    // The cache resolves `refetchQueries` at once for a query it paused, as
    // when the connection drops between the check's start and its reads; a
    // paused query whose last read failed keeps that error beside its data.
    const read = vi.fn(() => Promise.resolve("a"))
    shown("on", read)
    let fail = false
    shown("flaky", () =>
      fail ? Promise.reject(new Error("earlier")) : Promise.resolve("ok")
    )
    await vi.waitFor(() => expect(client.getQueryData(["flaky"])).toBe("ok"))
    fail = true
    await client.refetchQueries({ queryKey: ["flaky"] })
    expect(client.getQueryState(["flaky"])?.status).toBe("error")
    onlineManager.setOnline(false)
    const { router } = fakeRouter()

    expect(
      await readsOnScreen(client, router, sayOnline, none).readAgain()
    ).toEqual({
      kind: "offline",
    })
    expect(read).toHaveBeenCalledTimes(1)
  })

  it("leaves the page only when the route's path changes", () => {
    const { router, navigate } = fakeRouter()
    const left = vi.fn()
    const stop = readsOnScreen(client, router, onlineManager, none).onLeave(
      left
    )
    navigate({ pathChanged: false })
    expect(left).not.toHaveBeenCalled()
    navigate({ pathChanged: true })
    expect(left).toHaveBeenCalledTimes(1)
    stop()
    navigate({ pathChanged: true })
    expect(left).toHaveBeenCalledTimes(1)
  })

  it("leaves a query just read over the network, unless it brought no answer, was marked old or the phone wrote to home since (HERD5)", async () => {
    const answers: Array<{
      readonly name: string
      readonly data: unknown
      readonly networkMode: "online" | "always"
      readonly after?: (refreshers: ReturnType<typeof createRefreshers>) => void
      readonly reads: number
    }> = [
      { name: "read", data: { kind: "read" }, networkMode: "online", reads: 1 },
      {
        name: "a list",
        data: [{ kind: "frame" }],
        networkMode: "online",
        reads: 1,
      },
      { name: "the phone's own", data: "a", networkMode: "always", reads: 2 },
      { name: "away", data: { kind: "away" }, networkMode: "online", reads: 2 },
      {
        name: "a part away",
        data: [{ kind: "frame" }, { kind: "busy" }],
        networkMode: "online",
        reads: 2,
      },
      {
        name: "marked old",
        data: "a",
        networkMode: "online",
        after: () =>
          void client.invalidateQueries({
            queryKey: ["marked old"],
            refetchType: "none",
          }),
        reads: 2,
      },
      {
        name: "wrote since",
        data: "a",
        networkMode: "online",
        after: (refreshers) => refreshers.changed(),
        reads: 2,
      },
    ]
    for (const { name, data, networkMode, after, reads } of answers) {
      const read = vi.fn(() => Promise.resolve(data))
      const observer = new QueryObserver(client, {
        queryKey: [name],
        queryFn: read,
        networkMode,
      })
      const stop = observer.subscribe(() => undefined)
      await vi.waitFor(() =>
        expect(client.getQueryState([name])?.fetchStatus).toBe("idle")
      )
      const refreshers = createRefreshers()
      stops.push(followWrites(client.getQueryCache(), refreshers))
      after?.(refreshers)
      const { router } = fakeRouter()
      const { readAgain } = readsOnScreen(
        client,
        router,
        onlineManager,
        refreshers
      )
      expect(await readAgain()).toEqual({ kind: "read" })
      expect(read, name).toHaveBeenCalledTimes(reads)
      stop()
    }
  })

  it("asks again a query whose read was out as the phone wrote to home, though it landed after, and not a third time (HERD5)", async () => {
    const refreshers = createRefreshers()
    stops.push(followWrites(client.getQueryCache(), refreshers))
    let land: (value: string) => void = () => undefined
    const read = vi
      .fn(() => Promise.resolve("after the write"))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            land = resolve
          })
      )
    const observer = new QueryObserver(client, {
      queryKey: ["overlapped"],
      queryFn: read,
      networkMode: "online",
    })
    stops.push(observer.subscribe(() => undefined))
    refreshers.changed()
    land("before the write")
    await vi.waitFor(() =>
      expect(client.getQueryData(["overlapped"])).toBe("before the write")
    )
    const { router } = fakeRouter()
    const pull = readsOnScreen(client, router, onlineManager, refreshers)
    await pull.readAgain()
    expect(client.getQueryData(["overlapped"])).toBe("after the write")
    await pull.readAgain()
    expect(read).toHaveBeenCalledTimes(2)
  })
})
