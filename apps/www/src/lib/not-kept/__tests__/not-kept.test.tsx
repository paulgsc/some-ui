/**
 * @vitest-environment jsdom
 *
 * A write this device refuses is said (#2122): each thing's store hands its
 * refusal to `reportNotKept`, and the shell's notice says it over the screen.
 */
import { stopRecord } from "@/test-support/session-stop"
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { MACHINERY } from "@/lib/home-link/__tests__/machinery"
import {
  HELD_WORDS,
  heldWords,
  NOT_KEPT_NO_ROOM,
  NOT_KEPT_WORDS,
} from "@/lib/not-kept/words"

beforeEach(() => {
  // What is told once is told once a page: each test is a fresh one.
  vi.resetModules()
  localStorage.clear()
  vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const refuseWrites = (): void => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError")
  })
}

/**
 * What writes each thing www keeps. Read aloud, a drama's place, what was
 * opened and the typing speed are held in their packages' tests, and home's
 * address in Settings › Home's.
 */
const STOP = stopRecord()
const WRITES = {
  stopReason: async (): Promise<void> => {
    const { updateStop } = await import("@/lib/session-stop")
    updateStop(stopRecord(), { reason: "call", reasonFrom: "stop" })
  },
  stopEnd: async (): Promise<void> => {
    const { updateStop } = await import("@/lib/session-stop")
    // Kept by the first write, so the refused one is of a stop kept.
    updateStop(STOP, { outcome: "lapsed" })
  },
  shared: async (): Promise<void> => {
    const { reflections } = await import("@/lib/session-reflection")
    reflections.markShared(["s1", "s2"])
  },
  choice: async (): Promise<void> => {
    const { ThemeProvider, useTheme } = await import("@/providers/theme")
    const { createElement } = await import("react")
    let choose: (() => void) | null = null
    const Chooser = (): null => {
      const { setPreference } = useTheme()
      choose = (): void => setPreference("system")
      return null
    }
    render(createElement(ThemeProvider, null, createElement(Chooser)))
    act(() => choose?.())
  },
  welcome: async (): Promise<void> => {
    const { rememberSeen } = await import("@/lib/home-link/first-run")
    rememberSeen("welcome")
  },
  usage: async (): Promise<void> => {
    const { storeEffect } = await import("@/lib/session-stop")
    storeEffect({ kind: "count", sessionId: "s1", path: "opens" })
  },
}
const things = Object.keys(WRITES).filter(
  (key): key is keyof typeof WRITES => key in WRITES
)

describe("a write this device refuses (#2122)", () => {
  it.each(things)("is told, once for the one act: %s", async (thing) => {
    const { onNotKept } = await import("@some-ui/intent-kit")
    const told: Array<string> = []
    onNotKept((each) => told.push(each))
    await WRITES[thing]()
    expect(told).toEqual([])
    refuseWrites()
    await WRITES[thing]()
    expect(told).toEqual([thing])
  })

  it("tells of an event this device refuses, and not of one past the most that wait, which Settings says", async () => {
    const { onNotKept } = await import("@some-ui/intent-kit")
    const { APP_EVENTS_WAITING, keepAppEvent } =
      await import("@/lib/app-events")
    const told: Array<string> = []
    onNotKept((each) => told.push(each))
    const event = (id: string): Parameters<typeof keepAppEvent>[0] => ({
      family: "outcome",
      id,
      at: "2026-12-23T09:00:00.000Z",
      build: null,
      process: "phone-recording",
      screen: "s",
      ending: "kept",
      went: "worked",
      readyMs: null,
      durationMs: null,
      peak: null,
    })
    for (let n = 0; n < APP_EVENTS_WAITING; n += 1) keepAppEvent(event(`${n}`))
    expect(keepAppEvent(event("one-more"))).toBe(false)
    expect(told).toEqual([])
    localStorage.clear()
    vi.resetModules()
    const fresh = await import("@/lib/app-events")
    const kit = await import("@some-ui/intent-kit")
    kit.onNotKept((each) => told.push(each))
    refuseWrites()
    expect(fresh.keepAppEvent(event("e1"))).toBe(false)
    expect(told).toEqual(["usage"])
  })

  it("tells of a session left as its screen goes, or once it was away too long to pick up", async () => {
    const { onNotKept } = await import("@some-ui/intent-kit")
    const { createStopRuntime } = await import("@/lib/session-stop/runtime")
    const { latestStop } = await import("@/lib/session-stop")
    const told: Array<string> = []
    onNotKept((each) => told.push(each))
    let now = Date.parse("2026-12-23T09:00:00.000Z")
    const nothing = (): void => undefined
    const player = (): ReturnType<typeof createStopRuntime> =>
      createStopRuntime(
        "s1",
        {
          position: () => ({
            elapsedMs: 60_000,
            plannedMs: 600_000,
            scene: null,
            playing: true,
          }),
          pause: nothing,
          resume: nothing,
          start: nothing,
          restart: nothing,
          end: nothing,
        },
        () => new Date(now)
      )
    const shown = vi.spyOn(document, "visibilityState", "get")
    const turn = (state: DocumentVisibilityState): void => {
      shown.mockReturnValue(state)
      document.dispatchEvent(new Event("visibilitychange"))
    }
    const stops = player()
    const leave = stops.connect("phone")
    stops.begin()
    refuseWrites()
    told.length = 0
    // Away and back within a glance: it plays on, and nothing was lost.
    turn("hidden")
    now += 30_000
    turn("visible")
    // Away for longer: its dialog says it, and picking up loses nothing.
    turn("hidden")
    now += 5 * 60_000
    turn("visible")
    expect(stops.getState().kind).toBe("open")
    stops.pickUp()
    expect(told.filter((each) => each !== "usage")).toEqual([])
    leave()
    expect(told.filter((each) => each !== "usage")).toEqual(["stopLeft"])
    expect(latestStop("s1")).toBeNull()

    // Away past the pick-up: no dialog opens, so the shell says it, once.
    told.length = 0
    const away = player()
    const leaveAway = away.connect("phone")
    away.begin()
    turn("hidden")
    now += 31 * 60_000
    turn("visible")
    expect(away.getState().kind).toBe("closed")
    leaveAway()
    expect(told.filter((each) => each !== "usage")).toEqual(["stopLapsed"])

    // Hidden, then its screen gone while nobody looked (another wing's icon).
    told.length = 0
    const unseen = player()
    const leaveUnseen = unseen.connect("phone")
    unseen.begin()
    turn("hidden")
    leaveUnseen()
    expect(told.filter((each) => each !== "usage")).toEqual(["stopLeft"])
    turn("visible")

    // "Got to go" said it on its dialog: leaving adds nothing.
    told.length = 0
    const again = player()
    const leaveAgain = again.connect("phone")
    again.begin()
    again.tap()
    leaveAgain()
    expect(told.filter((each) => each !== "usage")).toEqual([])
  })

  it("is told of the account choice this browser won't remember", async () => {
    const { onNotKept } = await import("@some-ui/intent-kit")
    const { browserPorts } = await import("@/lib/authority/singleton")
    const told: Array<string> = []
    onNotKept((each) => told.push(each))
    browserPorts().writeChoice("local")
    expect(told).toEqual([])
    refuseWrites()
    browserPorts().writeChoice("account")
    browserPorts(null).writeChoice("account")
    expect(told).toEqual(["choice", "choice"])
  })

  it("isn't told of a pairing noted by itself, which nobody chose", async () => {
    const { onNotKept } = await import("@some-ui/intent-kit")
    const { watchPairing } = await import("@/lib/home-link/first-run")
    const { homeLink } = await import("@/lib/home-link")
    const told: Array<string> = []
    onNotKept((each) => told.push(each))
    refuseWrites()
    const now = homeLink().getSnapshot()
    watchPairing({
      getSnapshot: () => ({
        ...now,
        activity: { kind: "idle" },
        link: { kind: "unpaired", note: "unpaired" },
      }),
      subscribe: () => (): void => undefined,
    })()
    expect(told).toEqual([])
  })
})

describe("the shell's notice", () => {
  it("says each thing that wasn't kept, two at once too, until it is closed, and again when it is refused again", async () => {
    const { NotKeptNotice } = await import("@/components/not-kept-notice")
    const { reportNotKept } = await import("@some-ui/intent-kit")
    render(<NotKeptNotice />)
    const said = (): Array<string | null> =>
      screen.queryAllByRole("status").map((each) => each.textContent)
    expect(said()).toEqual([])
    act(() => {
      reportNotKept("choice")
      reportNotKept("usage")
      reportNotKept("choice")
    })
    expect(said()).toEqual([NOT_KEPT_WORDS.choice, NOT_KEPT_WORDS.usage])
    act(() => screen.getAllByRole("button")[0]?.click())
    expect(said()).toEqual([NOT_KEPT_WORDS.usage])
    act(() => reportNotKept("choice"))
    expect(said()).toEqual([NOT_KEPT_WORDS.usage, NOT_KEPT_WORDS.choice])
  })

  it("VC6: says a take lost for want of room with the way to make some, and drops it once that is not why", async () => {
    const { NotKeptNotice } = await import("@/components/not-kept-notice")
    const { reportNotKept } = await import("@some-ui/intent-kit")
    const { ROOM_PAGE_WORDS, RoomPagesProvider } =
      await import("@some-ui/shared")
    const open = vi.fn()
    render(
      <RoomPagesProvider open={open}>
        <NotKeptNotice />
      </RoomPagesProvider>
    )
    const thing = "take:interview-week"
    act(() => reportNotKept(thing, "full"))
    const key = { name: ROOM_PAGE_WORDS.phoneStorage.label }
    act(() => reportNotKept("take:soundbites", "full"))
    // Six soundbites are the most the phone holds: home makes room, not storage.
    act(() =>
      screen
        .getByRole("button", { name: ROOM_PAGE_WORDS.sendHome.label })
        .click()
    )
    expect(open).toHaveBeenCalledExactlyOnceWith("sendHome")
    open.mockClear()
    act(() =>
      within(screen.getAllByRole("status")[1])
        .getByRole("button", { name: "Dismiss" })
        .click()
    )
    expect(screen.getByRole("status").textContent).toContain(
      `${NOT_KEPT_WORDS[thing]} ${NOT_KEPT_NO_ROOM}`
    )
    act(() => screen.getByRole("button", key).click())
    expect(open).toHaveBeenCalledExactlyOnceWith("phoneStorage")
    act(() => reportNotKept(thing, "failed"))
    expect(screen.getByRole("status").textContent).toBe(NOT_KEPT_WORDS[thing])
    expect(screen.queryByRole("button", key)).toBeNull()
  })

  it("offers Try again for the takes held, with the way to make room, and says once they are kept, beside one lost (#4224)", async () => {
    const { NotKeptNotice } = await import("@/components/not-kept-notice")
    const { reportNotKept } = await import("@some-ui/intent-kit")
    const { heldOrLost } = await import("@some-ui/voice-capture")
    const { ROOM_PAGE_WORDS, RoomPagesProvider } =
      await import("@some-ui/shared")
    const { TAKES_UNREAD_KEY } = await import("@/lib/not-kept")
    const open = vi.fn()
    render(
      <RoomPagesProvider open={open}>
        <NotKeptNotice />
      </RoomPagesProvider>
    )
    const ends: Array<"failed" | "kept"> = ["failed", "kept", "kept"]
    const refuse = (): unknown =>
      heldOrLost("reflection.voice", {
        outcome: "full",
        again: () => Promise.resolve(ends.shift() ?? "failed"),
      })
    const said = (): Array<string | null> =>
      screen.queryAllByRole("status").map((each) => each.textContent)
    const press = (name: string): Promise<void> =>
      act(async () => {
        screen.getByRole("button", { name }).click()
        await Promise.resolve()
      })
    act(refuse)
    expect(said()[0]).toContain(NOT_KEPT_NO_ROOM)
    expect(said()[0]).toContain(HELD_WORDS.until(1))
    expect(said()[0]).not.toContain("say it again")
    act(refuse)
    expect(said()[0]).toContain(HELD_WORDS.until(2))
    expect(localStorage.getItem(TAKES_UNREAD_KEY)).toContain("reflection.voice")
    await press(ROOM_PAGE_WORDS.reflections.label)
    expect(open).toHaveBeenCalledExactlyOnceWith("reflections")
    await press(HELD_WORDS.tryAgain)
    await waitFor(() => expect(said()[0]).toContain(HELD_WORDS.still))
    expect(said()[0]).toContain(HELD_WORDS.until(1))
    await press(HELD_WORDS.tryAgain)
    await waitFor(() => expect(said()).toEqual([HELD_WORDS.kept]))
    // Kept: a later start has nothing to say of them.
    expect(localStorage.getItem(TAKES_UNREAD_KEY)).toBeNull()
    // One lost in recording is its own, never hidden behind those kept.
    act(() => reportNotKept("take:reflection.voice", "failed"))
    expect(new Set(said())).toEqual(
      new Set([NOT_KEPT_WORDS["take:reflection.voice"], HELD_WORDS.kept])
    )
    act(() => {
      for (const button of screen.getAllByRole("button", { name: "Dismiss" }))
        button.click()
    })
    expect(said()).toEqual([])
  })

  it("says a take nobody read of again at the next start, as lost, until it is closed (#4224)", async () => {
    const start = async (): Promise<void> => {
      cleanup()
      vi.resetModules()
      const { NotKeptNotice } = await import("@/components/not-kept-notice")
      render(<NotKeptNotice />)
    }
    await start()
    const { reportNotKept } = await import("@some-ui/intent-kit")
    const { heldOrLost } = await import("@some-ui/voice-capture")
    act(() => {
      reportNotKept("choice")
      heldOrLost("reflection.voice", {
        outcome: "failed",
        again: () => Promise.resolve("failed"),
      })
    })
    await start()
    expect(screen.getByRole("status").textContent).toBe(
      NOT_KEPT_WORDS["take:reflection.voice"]
    )
    act(() => screen.getByRole("button", { name: "Dismiss" }).click())
    await start()
    expect(screen.queryByRole("status")).toBeNull()
    // A note this build can't read says nothing, and stops nothing.
    localStorage.setItem("some-ui.takes-not-kept.v1", "{torn")
    await start()
    expect(screen.queryByRole("status")).toBeNull()
  })

  it("has words for each, in the person's terms", () => {
    const takes = {
      held: 1,
      trying: false,
      why: "full",
      refusedAgain: true,
      kept: 0,
      dropped: 1,
    } as const
    // One that went, with none held or kept, is lost as any other.
    expect(heldWords("jobs.notes", { ...takes, held: 0 })).toBe(
      NOT_KEPT_WORDS["take:jobs.notes"]
    )
    for (const [thing, words] of Object.entries(NOT_KEPT_WORDS))
      if (thing.startsWith("take:"))
        expect(words).toMatch(/, so you'd have to say it again\.$/)
    for (const said of [
      ...Object.values(NOT_KEPT_WORDS),
      NOT_KEPT_NO_ROOM,
      heldWords("jobs.notes", takes),
      heldWords("jobs.notes", { ...takes, held: 0, kept: 1 }),
    ])
      expect(said.match(MACHINERY)).toBeNull()
  })
})
