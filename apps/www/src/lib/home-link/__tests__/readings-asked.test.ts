/**
 * The look-back page asks home two things in one moment, what it heard and
 * what came of it, and the link takes one run at a time (#4697): each is
 * answered, whatever home has heard.
 */
import type { HomeCall } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { askHeard } from "@/lib/home-link/heard"
import { askCame } from "@/lib/home-link/readings-asked"
import { NO_HOME, NOW } from "@/lib/quickfire/__tests__/fixture"
import type { Quickfire } from "@/lib/quickfire/runtime"
import { createQuickfire } from "@/lib/quickfire/runtime"
import { quickfireStore } from "@/lib/quickfire/store"

const NOTE = "0b7c6a52-9d1f-4c1e-8a55-3f6f1f0f7a10"
const HOUR = 3_600_000

let isRunning = false
let isReached = true
let heard: string | null = null
let came: { at: string; outcome: string } | null = null
const sent: Array<string> = []

vi.mock("@/lib/home-link", () => ({
  homeLink: (): unknown => ({
    // As the link does: a run asked for while another goes is turned away.
    keep: async (
      run: (send: HomeCall) => Promise<unknown>
    ): Promise<
      { kind: "done"; value: unknown } | { kind: "refused"; why: string }
    > => {
      if (isRunning) return { kind: "refused", why: "busy" }
      isRunning = true
      try {
        const value = await run(async (_method, path) => {
          sent.push(path)
          await new Promise((resolve) => setTimeout(resolve, 50))
          if (!isReached) return { status: 500, body: "" }
          return {
            status: 200,
            body: JSON.stringify(
              path === "/readings/asked"
                ? { asked: [{ note: NOTE, saidAt: "", answer: came }] }
                : {
                    heard: heard === null ? null : { text: heard, heardAt: "" },
                  }
            ),
          }
        })
        return { kind: "done", value }
      } finally {
        isRunning = false
      }
    },
  }),
}))

let quickfire: Quickfire
const look = async (ms = 60_000): Promise<void> => {
  quickfire.hear(NOTE)
  quickfire.askCame(NOTE)
  // Asked twice in one moment is asked once.
  quickfire.askCame(NOTE)
  await vi.advanceTimersByTimeAsync(ms)
}
const asks = (): number =>
  sent.filter((path) => path === "/readings/asked").length

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  isRunning = false
  isReached = true
  heard = null
  came = null
  sent.length = 0
  quickfire = createQuickfire({
    ...NO_HOME,
    store: quickfireStore(inMemoryStorage()),
    hear: askHeard,
    came: askCame,
    write: () => Promise.resolve(),
    now: Date.now,
  })
})
afterEach(() => {
  vi.useRealTimers()
})

it.each([[null], [""], ["Explain satisfies."]])(
  "gets what came of it in the first look, when home heard %j",
  async (words) => {
    heard = words
    came = { at: "2027-01-14T10:20:00Z", outcome: "none" }
    await look()
    expect(quickfire.getSnapshot().came.get(NOTE)).toEqual({
      kind: "listed",
      came,
    })
    expect(asks()).toBe(1)
  }
)

it("asks each minute until home says, then hourly, and a miss costs no other hour", async () => {
  isReached = false
  await look()
  await look()
  expect(asks()).toBe(2)
  isReached = true
  await look()
  const waiting = { kind: "listed", came: null }
  expect(quickfire.getSnapshot().came.get(NOTE)).toEqual(waiting)
  await look()
  expect(asks()).toBe(3)
  isReached = false
  await vi.advanceTimersByTimeAsync(HOUR)
  await look()
  // What home said stands though it can't be reached now.
  expect(quickfire.getSnapshot().came.get(NOTE)).toEqual(waiting)
  isReached = true
  await look()
  expect(asks()).toBe(5)
  // A clock set back a day holds nothing up.
  vi.setSystemTime(Date.now() - 24 * HOUR)
  await look()
  expect(asks()).toBe(6)
})
