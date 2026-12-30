/**
 * @vitest-environment jsdom
 *
 * #4345: the app shell's lanes tell home how this phone is running, against a
 * stand-in home over the real link: while a backlog of recordings holds the
 * drain, and with no room to keep anything.
 */
import { isRecord, jsonOf } from "@some-ui/core-utils"
import { act, cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { HomeRequest } from "@/lib/device-backend/native-http"
import type { HomeLinkState } from "@/lib/home-link/model"
import { INITIAL } from "@/lib/home-link/model"
import { SETTLED_MS, TRYING_MS, watchRunning } from "@/lib/home-link/running"
import type { Running } from "@/lib/phone-running/runtime"

import { biteOf } from "./phone-stores"

type Answer = { status: number; body: string }

const home = vi.hoisted(
  (): {
    base: string
    sent: Array<{ to: string; body: unknown }>
    /** The contract epoch home serves. */
    epoch: number
    /** Run as the report is out. */
    during: () => void
  } => ({
    base: "https://home.example/api/v1",
    sent: [],
    epoch: 0,
    during: () => undefined,
  })
)
vi.mock("@/lib/build-profile", async (original): Promise<object> => ({
  ...(await original<object>()),
  hasAudience: (audience: string): boolean => audience === "apk",
}))
vi.mock(
  "@/lib/device-backend/native-http",
  async (original): Promise<object> => ({
    ...(await original<object>()),
    homeRequest: (call: HomeRequest): Promise<Answer> => {
      const to = `${call.method} ${call.url.replace(home.base, "")}`
      home.sent.push({ to, body: call.body })
      if (to === "PUT /phone/running") {
        home.during()
        return Promise.resolve({ status: 204, body: "" })
      }
      // The recordings never get an answer: the drain is held for good.
      if (to.startsWith("PUT /voice-notes/"))
        return new Promise(() => undefined)
      return Promise.resolve({ status: 404, body: "{}" })
    },
  })
)
vi.mock("@/lib/home-link/credential", () => ({
  nativeCredential: {
    read: (): Promise<unknown> =>
      Promise.resolve({
        record: JSON.stringify({ base: home.base, token: "t", id: "p" }),
        lost: false,
      }),
    write: (): Promise<void> => Promise.resolve(),
    clear: (): Promise<void> => Promise.resolve(),
  },
}))
vi.mock("@/lib/home-link/home-takes", async (original): Promise<object> => ({
  ...(await original<object>()),
  homeTakes: (epoch: number): boolean => epoch <= home.epoch,
}))
vi.mock("@/lib/game-bites", async () =>
  (await import("./phone-stores")).gameBitesInMemory()
)
vi.mock("@/lib/voice-home", async () =>
  (await import("./phone-stores")).voiceHomeInMemory()
)
vi.mock("@/lib/tenant", async (original): Promise<object> => ({
  ...(await original<object>()),
  useSessions: (): unknown => ({ data: [] }),
}))

const reports = (): Array<unknown> =>
  home.sent
    .filter(({ to }) => to === "PUT /phone/running")
    .map(({ body }) => (typeof body === "string" ? jsonOf(body) : body))

beforeEach(() => {
  home.sent = []
  home.epoch = 0
  home.during = (): void => undefined
  localStorage.clear()
  vi.resetModules()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/** The app shell's lanes, over `bites` recordings home never answers for. */
async function openApp(bites: number): Promise<void> {
  const { phoneGameBites } = await import("@/lib/game-bites")
  for (let n = 0; n < bites; n += 1) {
    await phoneGameBites().keep(
      biteOf(`bite-${String(n)}`),
      new Blob([`said ${String(n)}`])
    )
  }
  const { HomeLanes } = await import("@/components/device-home-glyph")
  const { homeLink } = await import("@/lib/home-link")
  render(<HomeLanes />)
  await act(() => homeLink().load())
}

describe("home told how this phone is running", () => {
  // First: the recordings the others keep stay for the tests after them.
  it.each([
    [57, 0, undefined],
    [58, 0, {}],
    // Something waits, and it has only just begun to try.
    [58, 1, undefined],
  ])(
    "says what is left only to a home that takes it, once it knows: epoch %i, %i waiting (#4582)",
    async (epoch, bites, oldest) => {
      home.epoch = epoch
      await openApp(bites)
      await vi.waitFor(() => expect(reports()).toHaveLength(1), 10_000)
      const [report] = reports()
      expect(isRecord(report) ? report.oldest : null).toEqual(oldest)
    }
  )

  it("arrives while a backlog of recordings holds the drain, and counts it", async () => {
    const beside: Array<string> = []
    const { homeLink } = await import("@/lib/home-link")
    home.during = (): void => {
      const { activity, drain } = homeLink().getSnapshot()
      beside.push(`${activity.kind}, ${drain.kind}`)
    }
    await openApp(3)
    await vi.waitFor(() => expect(reports()).toHaveLength(1), 10_000)
    const [report] = reports()
    expect(report).toMatchObject({
      schema: "some-ui.phone-running/1",
      waiting: { "voiceNotes:game": 3 },
      refused: {},
      off: null,
    })
    expect(Object.keys(isRecord(report) ? report : {}).sort()).toEqual(
      [
        "build",
        "builtAt",
        "failures",
        "off",
        "refused",
        "room",
        "schema",
        "uncounted",
        "waiting",
      ].sort()
    )
    // It holds no one's place: a screen's read or a tap goes beside it.
    expect(beside).toEqual(["idle, draining"])
    // Nothing of a recording but its kind and how many.
    expect(JSON.stringify(report)).not.toMatch(/bite-|401772981|said/)
  })

  it("arrives on a phone that can keep nothing more", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError")
    })
    await openApp(0)
    await vi.waitFor(() => expect(reports()).toHaveLength(1), 10_000)
  })
})

/** A link whose state the test moves, and a teller that counts. */
function stand(): {
  told: () => number
  /** Whether each telling came after a try to send. */
  tried: () => ReadonlyArray<boolean>
  owes: (now: ReturnType<Running["owes"]>) => void
  link: (over: Partial<HomeLinkState>) => void
  version: () => void
  /** Home answers something. */
  answer: () => void
  stop: () => void
} {
  const listeners = new Set<() => void>()
  const versions = new Set<() => void>()
  const answers = new Set<() => void>()
  let answered: number | null = null
  let owed: ReturnType<Running["owes"]> = null
  const tried: Array<boolean> = []
  let state: HomeLinkState = {
    ...INITIAL,
    link: {
      kind: "paired",
      base: home.base,
      id: "p",
      notForgotten: false,
      since: null,
      name: null,
      standing: { kind: "unchecked" },
    },
  }
  const stop = watchRunning(
    {
      tell: (hasTried = false): Promise<void> => {
        tried.push(hasTried)
        return Promise.resolve()
      },
      owes: () => owed,
    },
    {
      link: {
        getSnapshot: () => state,
        subscribe: (listener): (() => void) => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
      },
      now: () => Date.now(),
      lastAnswer: () => answered,
      onAnswer: (listener): (() => void) => {
        answers.add(listener)
        return () => answers.delete(listener)
      },
      doc: document,
      onVersion: (listener): (() => void) => {
        versions.add(listener)
        return () => versions.delete(listener)
      },
    }
  )
  return {
    told: () => tried.length,
    tried: () => tried,
    owes: (now): void => {
      owed = now
    },
    link: (over): void => {
      state = { ...state, ...over }
      for (const listener of listeners) listener()
    },
    version: (): void => {
      for (const listener of versions) listener()
    },
    answer: (): void => {
      answered = Date.now()
      for (const listener of answers) listener()
    },
    stop,
  }
}

const DRAINING = { kind: "draining", stopping: false } as const
const IDLE = { kind: "idle" } as const

describe("when a phone's report is due", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("is told as the app opens, and once a run of lanes has been quiet a while", () => {
    const at = stand()
    expect(at.told()).toBe(1)
    for (let lane = 0; lane < 3; lane += 1) {
      at.link({ drain: DRAINING })
      vi.advanceTimersByTime(SETTLED_MS * 2)
      at.link({ drain: IDLE })
      vi.advanceTimersByTime(SETTLED_MS / 2)
    }
    expect(at.told()).toBe(1)
    vi.advanceTimersByTime(SETTLED_MS)
    expect(at.told()).toBe(2)
    vi.advanceTimersByTime(SETTLED_MS * 100)
    expect(at.told()).toBe(2)
    at.stop()
  })

  it("goes again once home's busy ends, only while one is owed", () => {
    const at = stand()
    at.link({ homeBusyUntil: Number.MAX_SAFE_INTEGER })
    at.link({ homeBusyUntil: null })
    expect(at.told()).toBe(1)
    at.owes("send")
    at.link({ homeBusyUntil: Number.MAX_SAFE_INTEGER })
    expect(at.told()).toBe(1)
    at.link({ homeBusyUntil: null })
    expect(at.told()).toBe(2)
    // Nothing moved for it: no ask.
    at.link({ firstWaits: false })
    expect(at.told()).toBe(2)
    at.stop()
  })

  it("is never what looks for home while away, and goes once home has answered (AW1)", () => {
    const at = stand()
    const away = { since: 0, heldUntil: null, tries: 1 }
    at.link({ away })
    // Back in front, and a hold's end: something else's try, not this one's.
    document.dispatchEvent(new Event("visibilitychange"))
    at.link({ awayReleases: 1 })
    expect(at.told()).toBe(1)
    at.link({ away: null })
    expect(at.told()).toBe(2)
    at.stop()
  })

  /** The app put away or brought to the front. */
  const turn = (to: DocumentVisibilityState): void => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue(to)
    document.dispatchEvent(new Event("visibilitychange"))
  }
  const AWAY = { since: 0, heldUntil: null, tries: 1 }

  it("has tried to send once a lane has run with home answering and been quiet, since the app came to the front (#4582)", () => {
    const at = stand()
    const run = (): void => {
      at.link({ drain: DRAINING })
      vi.advanceTimersByTime(1)
      at.answer()
      at.link({ drain: IDLE })
      vi.advanceTimersByTime(SETTLED_MS)
    }
    run()
    expect(at.tried()).toEqual([false, true])
    vi.advanceTimersByTime(1)
    turn("hidden")
    turn("visible")
    expect(at.tried()).toEqual([false, true, false])
    // Only quiet once it was put away again.
    at.link({ drain: DRAINING })
    at.answer()
    at.link({ drain: IDLE })
    turn("hidden")
    vi.advanceTimersByTime(SETTLED_MS)
    turn("visible")
    expect(at.tried().at(-1)).toBe(false)
    run()
    expect(at.tried().at(-1)).toBe(true)
    at.stop()
  })

  it("has not tried by a run the app was put away in, however long ago (#4582)", () => {
    const at = stand()
    at.answer()
    at.link({ drain: DRAINING })
    turn("hidden")
    // The link stops its run once the app is hidden.
    at.link({ drain: { kind: "draining", stopping: true } })
    at.answer()
    at.link({ drain: IDLE })
    vi.advanceTimersByTime(TRYING_MS * 2)
    turn("visible")
    expect(at.tried().at(-1)).toBe(false)
    at.stop()
  })

  it("has not tried by a run away from home, once it is back there (#4582)", () => {
    const at = stand()
    // Not found away until its first request gets no answer.
    at.link({ drain: DRAINING })
    at.link({ away: AWAY })
    at.link({ drain: IDLE })
    vi.advanceTimersByTime(SETTLED_MS)
    at.answer()
    at.link({ away: null })
    expect(at.tried()).toEqual([false, false])
    at.stop()
  })

  it("has tried where home answers other things and never what it sends (#4582)", () => {
    const at = stand()
    at.answer()
    at.link({ away: null })
    at.link({ drain: DRAINING })
    at.link({ away: AWAY })
    at.link({ drain: IDLE })
    vi.advanceTimersByTime(SETTLED_MS)
    expect(at.told()).toBe(1)
    at.answer()
    at.link({ away: null })
    expect(at.tried()).toEqual([false, true])
    at.stop()
  })

  it.each([
    ["one run that never ends", false],
    ["turns that never leave it quiet", true],
  ])("has tried after a while of %s (#4582)", (_, isInTurns) => {
    const at = stand()
    // Under way before the app was put away, too.
    at.link({ drain: DRAINING })
    turn("hidden")
    turn("visible")
    at.answer()
    const tellings = at.told()
    for (let ms = 0; ms < TRYING_MS; ms += SETTLED_MS / 2) {
      expect(at.told()).toBe(tellings)
      if (isInTurns) {
        at.link({ drain: IDLE })
        at.link({ drain: DRAINING })
      }
      vi.advanceTimersByTime(SETTLED_MS / 2)
    }
    expect(at.told()).toBe(tellings + 1)
    expect(at.tried().at(-1)).toBe(true)
    at.stop()
  })

  it("goes again to another version of home only after a refusal", () => {
    const at = stand()
    at.version()
    expect(at.told()).toBe(1)
    at.owes("version")
    at.version()
    expect(at.told()).toBe(2)
    at.stop()
    at.version()
    at.link({ awayReleases: 9 })
    expect(at.told()).toBe(2)
  })
})
