/**
 * @vitest-environment jsdom
 *
 * Each screen that keeps to home's while it is open does so on the phone
 * (HS8, #4277): with the Android build's own wiring and a stand-in for the
 * page's `WebSocket`, a write by the other phone has the mounted screen read
 * its kind again, one that moves another kind doesn't, and the socket goes
 * with the screen.
 */
import { cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type * as BuildProfile from "@/lib/build-profile"
import type * as HomeRecords from "@/lib/clock/home-records"
import { createShown } from "@/lib/home-link/freshness"
import type * as HomeLink from "@/lib/home-link/index"
import type { Pairing } from "@/lib/home-link/model"
import { EVERY_MS } from "@/lib/home-link/moved"
import { FRESH_MS } from "@/lib/pull-refresh/policy"
import { useHomeRead } from "@/lib/study-sessions/device-hooks"
import type * as StudyHome from "@/lib/study-sessions/home"
import { useClockKnown } from "@/components/clock/use-known"

import messages from "./moved-messages.snapshot.json"

const reads = vi.hoisted(() => ({
  clock: vi.fn(),
  sessions: vi.fn(),
  /** How much longer the last read answers. */
  freshFor: 0,
}))

vi.mock("@/lib/build-profile", async (importOriginal) => ({
  ...(await importOriginal<typeof BuildProfile>()),
  MOBILE_APP: true,
}))
vi.mock("@/lib/home-link/live-pairing", () => ({
  livePairing: (): Promise<{ base: string; token: string }> =>
    Promise.resolve({ base: "https://home.example/api/v1", token: "tok" }),
}))
vi.mock("@/lib/home-link/index", async (importOriginal) => ({
  ...(await importOriginal<typeof HomeLink>()),
  pairing: (): Pairing => ({ kind: "paired", id: "p1" }),
}))
vi.mock("@/lib/clock/home-records", async (importOriginal) => ({
  ...(await importOriginal<typeof HomeRecords>()),
  homeRecordsCopy: {
    refresh: (): Promise<void> => {
      reads.clock()
      return Promise.resolve()
    },
    watch: (onLook: () => void): (() => void) =>
      watchOf(() => {
        onLook()
        reads.clock()
      }),
    freshFor: (): number => reads.freshFor,
  },
}))
vi.mock("@/lib/study-sessions/home", async (importOriginal) => ({
  ...(await importOriginal<typeof StudyHome>()),
  homeSessionsReads: {
    refresh: (): Promise<void> => {
      reads.sessions()
      return Promise.resolve()
    },
    watch: (onLook: () => void): (() => void) =>
      watchOf(() => {
        onLook()
        reads.sessions()
      }),
    freshFor: (): number => reads.freshFor,
  },
}))

/** A copy's own watch, over the freshness the test says. */
const watchOf = (look: () => void): (() => void) =>
  createShown(
    () => {
      look()
      return Promise.resolve()
    },
    () => reads.freshFor
  )()

class PageSocket {
  static readonly OPEN = 1
  static made: Array<PageSocket> = []
  readonly readyState = PageSocket.OPEN
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: ((event: { code: number }) => void) | null = null
  readonly close = vi.fn()
  readonly send = vi.fn()
  readonly url: string
  readonly protocols: ReadonlyArray<string>

  constructor(url: string, protocols: ReadonlyArray<string>) {
    this.url = url
    this.protocols = protocols
    PageSocket.made.push(this)
  }
}

beforeEach(() => {
  PageSocket.made = []
  reads.freshFor = 0
  vi.stubGlobal("WebSocket", PageSocket)
  vi.useFakeTimers()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe("a screen open on the phone reads its kind when the other phone writes it", () => {
  it.each([
    ["Clock", useClockKnown, reads.clock, "PUT /clock/records/:id"],
    ["the study list", useHomeRead, reads.sessions, "PATCH /sessions/:id"],
  ] as const)("%s", async (_, useScreen, read, route) => {
    const { unmount } = renderHook(() => {
      useScreen()
    })
    // Its own read, as it opens.
    expect(read).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(0)
    const [socket] = PageSocket.made
    expect(PageSocket.made).toHaveLength(1)
    expect(socket.url).toBe(`wss://home.example${messages.path}`)
    expect(socket.protocols).toEqual([messages.protocol, "bearer.tok"])
    socket.onopen?.()
    await vi.advanceTimersByTimeAsync(EVERY_MS * 2)
    read.mockClear()
    const says = async (moved: string): Promise<void> => {
      socket.onmessage?.({
        data: JSON.stringify({ type: "moved", v: 1, routes: [moved] }),
      })
      // The kinds' table is read the first time something moves.
      await vi.dynamicImportSettled()
      await vi.advanceTimersByTimeAsync(EVERY_MS)
    }
    await says("PUT /jobs/events/:id")
    expect(read).not.toHaveBeenCalled()
    await says(route)
    expect(read).toHaveBeenCalledTimes(1)
    // Back to the front: its own read, and the new socket's waits its turn.
    const show = (state: DocumentVisibilityState): void => {
      vi.spyOn(document, "visibilityState", "get").mockReturnValue(state)
      document.dispatchEvent(new Event("visibilitychange"))
    }
    show("hidden")
    await vi.advanceTimersByTimeAsync(60_000)
    read.mockClear()
    show("visible")
    await vi.advanceTimersByTimeAsync(0)
    const again = PageSocket.made.at(-1)
    expect(PageSocket.made).toHaveLength(2)
    again?.onopen?.()
    await vi.advanceTimersByTimeAsync(EVERY_MS - 1)
    expect(read).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(read).toHaveBeenCalledTimes(2)
    // Back again moments after a whole read: only once that stops answering.
    reads.freshFor = FRESH_MS
    show("hidden")
    show("visible")
    await vi.advanceTimersByTimeAsync(0)
    PageSocket.made.at(-1)?.onopen?.()
    await vi.advanceTimersByTimeAsync(FRESH_MS - 1)
    expect(read).toHaveBeenCalledTimes(2)
    reads.freshFor = 0
    await vi.advanceTimersByTimeAsync(1)
    expect(read).toHaveBeenCalledTimes(3)
    unmount()
    expect(PageSocket.made.at(-1)?.close).toHaveBeenCalled()
  })
})
