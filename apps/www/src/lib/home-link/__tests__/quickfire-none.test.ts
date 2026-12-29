/**
 * @vitest-environment jsdom
 *
 * A screen with no Quickfire cards (C3075, #4471; LA15): it asks home as it
 * opens, once, and says why there are none, as home's last answer came to.
 * Over the real link, the lanes' wiring and the phone's own store, on a clock
 * moved by hand.
 */
import type { FakeClock } from "@/test-support/fake-clock"
import { fakeClock } from "@/test-support/fake-clock"
import type { HomeAnswer } from "@some-ui/core-utils"
import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import type * as HomeLinkModule from "@/lib/home-link"
import type { HomeLink } from "@/lib/home-link/contract"
import type { HomeLinkState, Pairing } from "@/lib/home-link/model"
import { NOW, TYPESCRIPT } from "@/lib/quickfire/__tests__/fixture"
import type { QuickfireStore } from "@/lib/quickfire/store"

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
function theClock(): FakeClock {
  if (made.clock === null) throw new Error("no clock made yet")
  return made.clock
}

vi.mock("@/lib/home-link/index", async (original): Promise<object> => {
  const { useSyncExternalStore } = await import("react")
  const { pairingIn } = await import("@/lib/home-link/model")
  const useHomeLink = (): HomeLinkState =>
    useSyncExternalStore(theLink().subscribe, theLink().getSnapshot)
  return {
    ...(await original<typeof HomeLinkModule>()),
    homeLink: theLink,
    useHomeLink,
    usePairing: (): Pairing => pairingIn(useHomeLink()),
    pairing: (state?: HomeLinkState): Pairing =>
      pairingIn(state ?? theLink().getSnapshot()),
    LINK_CLOCK: {
      now: (): number => theClock().now(),
      after: (ms: number, run: () => void): (() => void) =>
        theClock().after(ms, run),
    },
  }
})

const json = (body: unknown, status = 200): HomeAnswer => ({
  status,
  body: JSON.stringify(body),
})
const LIST = "GET /quickfire-sets"
const NONE = json({ sets: [] })
const YET = "This week's cards aren't on this phone yet. "

type Screen = {
  /** Draws it again, as its minute clock would. */
  readonly redraw: () => void
  readonly says: () => string | null
  readonly close: () => void
}

type World = {
  /** What home was asked, in order. */
  readonly asked: Array<string>
  /** How home answers a request; throws where it gives none. */
  answer: (asked: string) => HomeAnswer
  readonly store: QuickfireStore
  /** Home gives no answer from here on. */
  readonly away: () => void
  /** Opens a screen with no set open, once home's answers settle: what it says, and its closing. */
  readonly open: () => Promise<Screen>
}

/** Lets everything owed at this moment run, the link's pace too. */
async function settle(): Promise<void> {
  for (let n = 0; n < 30; n += 1)
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0)
      })
    })
}

/** Moves every clock on by `ms`. */
async function pass(ms: number): Promise<void> {
  const to = theClock().now() + ms
  vi.setSystemTime(to)
  act(() => {
    theClock().pass(ms)
    document.dispatchEvent(new Event("visibilitychange"))
  })
  await settle()
}

const stops: Array<() => void> = []

/** The app opened on a paired phone, its lane watched as the app shell does. */
async function opened(): Promise<World> {
  vi.resetModules()
  const { createHomeLink } = await import("@/lib/home-link/runtime")
  const { watchLane } = await import("@/lib/home-link/lanes")
  const { quickfireLane, useNoCards } =
    await import("@/lib/home-link/quickfire")
  const { phoneQuickfireStore } = await import("@/lib/quickfire")
  // Imported after the reset: the lane tells it by its class.
  const { noAnswer } = await import("@/test-support/no-answer")
  const clock = fakeClock(NOW)
  made.clock = clock
  const store = phoneQuickfireStore()
  const world: World = {
    asked: [],
    answer: () => NONE,
    store,
    away: (): void => {
      world.answer = (): never => {
        throw noAnswer()
      }
    },
    open: async (): Promise<Screen> => {
      const { result, unmount, rerender } = renderHook(() =>
        useNoCards(store.sets().length === 0)
      )
      await settle()
      return {
        redraw: rerender,
        says: (): string | null => result.current,
        close: unmount,
      }
    },
  }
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
    request: async (call): Promise<HomeAnswer> => {
      const asked = `${call.method} ${call.url.replace(BASE, "")}`
      world.asked.push(asked)
      await Promise.resolve()
      return world.answer(asked)
    },
    onHidden: () => (): void => undefined,
    now: clock.now,
    after: clock.after,
  })
  await theLink().load()
  stops.push(watchLane(quickfireLane))
  await settle()
  return world
}

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
})
afterEach(() => {
  cleanup()
  for (const stop of stops.splice(0)) stop()
  vi.useRealTimers()
})

const setAsked = (asked: string): HomeAnswer =>
  asked === LIST
    ? json({ sets: [{ id: TYPESCRIPT.id }] })
    : json({ id: TYPESCRIPT.id, set: TYPESCRIPT })

it("brings the cards written since the app opened, as a screen opens", async () => {
  const world = await opened()
  expect(world.asked).toEqual([LIST])
  world.answer = setAsked
  await world.open()
  expect(world.store.sets()).toEqual([TYPESCRIPT])
})

it("asks once as it opens, and not again as minutes pass", async () => {
  const world = await opened()
  const { says } = await world.open()
  expect(world.asked).toEqual([LIST, LIST])
  // The app coming to the front asks by itself, so only the clock moves here.
  for (let n = 0; n < 5; n += 1) {
    vi.setSystemTime(NOW + n * 60_000)
    act(() => {
      theClock().pass(60_000)
    })
    await settle()
  }
  expect(world.asked).toHaveLength(2)
  expect(says()).toMatch(
    new RegExp(`^${YET}Home had none when it last answered: [\\d:]+.[AP]M\\.$`)
  )
})

it("says why, as home's last answer came to", async () => {
  const world = await opened()
  const why = async (answer: World["answer"]): Promise<string | undefined> => {
    world.answer = answer
    const { says, close } = await world.open()
    const said = says()?.replace(YET, "").replace(/: .*/, "")
    close()
    return said
  }
  expect(await why(() => json({}, 500))).toBe(
    "Home couldn't give them when it last answered"
  )
  // A pick home fails at is not the cards'.
  world.store.pick({
    set: "2027-w01-rust",
    card: "q1",
    choice: "A",
    at: new Date(NOW - 1000).toISOString(),
  })
  expect(await why((a) => (a === LIST ? NONE : json({}, 500)))).toBe(
    "Home had none when it last answered"
  )
  const full = vi.spyOn(Storage.prototype, "setItem")
  full.mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError")
  })
  expect(await why(setAsked)).toBe(
    "Home has them, and this phone had no room to keep them."
  )
  full.mockRestore()
  const garbled: World["answer"] = (a) =>
    a === LIST ? setAsked(a) : json({ id: TYPESCRIPT.id, set: { nope: 1 } })
  // Not asked for again until the app starts again, and still said.
  for (let n = 0; n < 2; n += 1)
    expect(await why(garbled)).toBe(
      "Home has some that this version of the app can't read."
    )
})

it("says home wasn't reached until it has answered once this week, and then its last answer", async () => {
  const world = await opened()
  world.away()
  const first = await world.open()
  expect(first.says()).toContain("Home had none when it last answered")
  first.close()
  // The next week, away from home: last week's answer says nothing of it.
  await pass(7 * 86_400_000)
  const next = await world.open()
  expect(next.says()).toBe(`${YET}It couldn't reach home when it last asked.`)
})

it("keeps home's last answer while home is busy, and gives up 'none' once it lists some", async () => {
  const world = await opened()
  const none = (await world.open()).says()
  cleanup()
  theClock().pass(5 * 60_000)
  vi.setSystemTime(theClock().now())
  world.answer = (): HomeAnswer => json({}, 429)
  for (let n = 0; n < 2; n += 1) {
    expect((await world.open()).says()).toBe(none)
    cleanup()
  }
  // Home free again: it lists a set, and gives no answer to the ask for it.
  world.away()
  const { answer: silent } = world
  world.answer = (asked): HomeAnswer =>
    asked === LIST ? setAsked(asked) : silent(asked)
  await pass(3_600_000)
  expect((await world.open()).says()).toBe(
    `${YET}Home has them, and this phone couldn't get them yet.`
  )
})

it("asks for the new week as it turns on an open screen", async () => {
  const world = await opened()
  const { redraw } = await world.open()
  const before = world.asked.length
  redraw()
  await settle()
  expect(world.asked).toHaveLength(before)
  vi.setSystemTime(NOW + 7 * 86_400_000)
  redraw()
  await settle()
  expect(world.asked).toHaveLength(before + 1)
})

it("gives the day of an answer that isn't today's", async () => {
  const world = await opened()
  world.away()
  await pass(26 * 3_600_000)
  const { says } = await world.open()
  expect(says()).toMatch(/last answered: [A-Z][a-z]{2} \d+, [\d:]+.[AP]M\.$/)
})

it("says home signed the phone out only until it is paired anew, and asks then", async () => {
  const world = await opened()
  // What this home answers is not the next one's.
  expect((await world.open()).says()).toContain("Home had none")
  cleanup()
  world.answer = (): HomeAnswer => json({}, 401)
  const { says } = await world.open()
  expect(says()).toBe(
    `${YET}Home no longer knows this phone. Pair it again in Settings.`
  )
  world.away()
  const { answer: silent } = world
  world.answer = (asked): HomeAnswer =>
    asked === LIST ? silent(asked) : json({ token: "t2", expiresAt: 1 })
  const before = world.asked.filter((asked) => asked === LIST).length
  await act(() =>
    theLink().pair({ base: BASE, host: "home.example" }, "123456", "phone")
  )
  await settle()
  expect(theLink().getSnapshot().link).toMatchObject({ kind: "paired" })
  expect(says()).toBe(`${YET}It couldn't reach home when it last asked.`)
  expect(world.asked.filter((asked) => asked === LIST).length).toBeGreaterThan(
    before
  )
})
