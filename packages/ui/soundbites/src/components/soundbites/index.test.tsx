import type { JSX } from "react"
import { StrictMode } from "react"
import { PLACE_WORDS } from "@some-ui/core-utils"
import type { HomeHolds, MicOwner } from "@some-ui/voice-capture"
import { heldTakes, microphoneOwner, TAKE_WORDS } from "@some-ui/voice-capture"
import type {
  SimulatedMicrophone,
  SimulatedPlayer,
} from "@some-ui/voice-capture/testing"
import {
  simulatedMicrophone,
  simulatedPlayer,
  SPEAKING,
} from "@some-ui/voice-capture/testing"
import type { SoundbitesProps } from "@soundbites/components/soundbites"
import { Soundbites } from "@soundbites/components/soundbites"
import { soundbitesOweMarks } from "@soundbites/lib/aside-marks"
import { formatWhen } from "@soundbites/lib/format"
import {
  soundbiteAudioFrom,
  soundbitesAtHome,
  soundbitesKeptWhere,
} from "@soundbites/lib/home-held"
import type { SoundbiteSituation } from "@soundbites/lib/machine"
import { bite, memoryStore } from "@soundbites/lib/memory-store"
import { TAKE_TICK_MS } from "@soundbites/lib/policy"
import type { SoundbitesPorts } from "@soundbites/lib/runtime"
import type { Soundbite, SoundbiteContext } from "@soundbites/lib/types"
import { SOUNDBITE_WORDS as SB } from "@soundbites/lib/words"
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const SITUATION: SoundbiteSituation = {
  lastSessionAt: "2026-09-29T08:00:00.000Z",
  openSessions: 1,
  timeZone: "UTC",
}

/** What a take kept on arrival from the sessions list notes. */
const CONTEXT: SoundbiteContext = { ...SITUATION, source: "sessions" }

const W = TAKE_WORDS

/**
 * The phone the page records on: the shared simulated microphone, hearing
 * five seconds of speech a take unless scripted otherwise, a player, and a
 * microphone of its own, so a take one test leaves holds no other's.
 */
type Phone = {
  readonly mic: SimulatedMicrophone
  readonly player: SimulatedPlayer
  readonly owner: MicOwner
}

function phone(): Phone {
  return {
    mic: simulatedMicrophone({
      now: Date.now,
      fallback: { ...SPEAKING, durationMs: 5_000 },
    }),
    player: simulatedPlayer(),
    owner: microphoneOwner(),
  }
}

function portsOn(
  on: Phone,
  store: SoundbitesPorts["store"]
): Partial<SoundbitesPorts> {
  return {
    store,
    startRecording: on.mic.startRecording,
    player: on.player,
    owner: on.owner,
  }
}

function setup(
  options: {
    kept?: Parameters<typeof memoryStore>[0]
    on?: Phone
    autoStart?: boolean
    onAutoStart?: () => void
    source?: SoundbiteContext["source"]
    footer?: SoundbitesProps["footer"]
    tickMs?: number
  } = {}
): ReturnType<typeof memoryStore> & ReturnType<typeof render> & { on: Phone } {
  const on = options.on ?? phone()
  const memory = memoryStore(options.kept)
  const view = render(
    <Soundbites
      situation={() => SITUATION}
      source={options.source ?? "sessions"}
      ports={{ ...portsOn(on, memory.store), tickMs: options.tickMs }}
      autoStart={options.autoStart}
      onAutoStart={options.onAutoStart}
      footer={options.footer}
    />
  )
  return { ...memory, ...view, on }
}

/** Runs `event`, then lets the promises and timers it started settle. */
async function settle(event: () => void): Promise<void> {
  await act(async () => {
    event()
    await new Promise((resolve) => setTimeout(resolve, 5))
  })
}

async function tap(name: string | RegExp): Promise<void> {
  // Found outside `act`, which would hold back the render it waits for, and
  // tapped once it can be: the page's button waits for the kept ones (SBF1).
  const button = await waitFor(() => {
    const found = screen.getByRole("button", { name })
    expect(found).toBeEnabled()
    return found
  })
  await settle(() => fireEvent.click(button))
}

/** Starts a take, waits for the microphone, and stops it. */
async function record(): Promise<void> {
  await tap(W.buttonLabel.ready)
  await tap(W.buttonLabel.recording)
}

/**
 * The home link says which soundbites home holds, recording and record both,
 * and which it answered it has no sound for.
 */
function homeHolds(
  held: (id: string) => boolean,
  lacks: (id: string) => boolean = (): boolean => false
): void {
  soundbitesKeptWhere((id) =>
    lacks(id)
      ? { place: "phone", soundless: true }
      : held(id)
        ? { place: "home", since: null }
        : { place: "phone" }
  )
  soundbitesAtHome(
    () =>
      (id): HomeHolds =>
        held(id) && !lacks(id) ? "held" : "notHeld"
  )
}

/** The home link hasn't read what home holds yet. */
function homeUnread(): void {
  soundbitesKeptWhere(() => ({ place: "unknown" }))
  soundbitesAtHome(() => (): HomeHolds => "unread")
}

/** The kept soundbites' rows. */
const rows = (): Array<HTMLElement> =>
  within(screen.getByRole("region", { name: SB.heading })).queryAllByRole(
    "listitem"
  )

/** Six kept, `b0` the newest and `b5` the oldest. */
const FULL = Array.from({ length: 6 }, (_, i) => bite(`b${i}`, i * 60))

beforeEach(() => homeHolds(() => false))
afterEach(() => {
  vi.useRealTimers()
})

describe("Soundbites", () => {
  it("listens on one tap and keeps what was said on the next", async () => {
    const { kept, on } = setup({
      footer: (taking) => <p>{taking ? "taking" : "settled"}</p>,
    })
    expect(screen.getByText("settled")).toBeInTheDocument()

    await tap(W.buttonLabel.ready)
    expect(on.mic.asked()).toBe(1)
    expect(screen.getByText("taking")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: W.buttonLabel.recording })
    ).toHaveAttribute("aria-pressed", "true")

    await tap(W.buttonLabel.recording)
    expect(await screen.findByText(W.ended.kept)).toBeInTheDocument()
    const [saved] = [...kept.values()]
    expect(saved?.bite).toMatchObject({
      durationMs: 5_000,
      mimeType: "audio/webm;codecs=opus",
      context: CONTEXT,
    })
    expect(await screen.findByText("1 of 6 kept")).toBeVisible()
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toHaveTextContent(`0:05 · ${PLACE_WORDS.phone}`)
    expect(screen.getByText("settled")).toBeInTheDocument()
    expect(on.mic.open()).toBe(0)
  })

  it("starts listening on arrival when asked, once", async () => {
    const onAutoStart = vi.fn()
    const { on } = setup({ autoStart: true, onAutoStart })

    expect(
      await screen.findByRole("button", { name: W.buttonLabel.recording })
    ).toBeInTheDocument()
    expect(on.mic.asked()).toBe(1)
    expect(onAutoStart).toHaveBeenCalledTimes(1)
  })

  it("starts nothing on arrival when it couldn't be kept (SBF1)", async () => {
    homeHolds(() => false)
    const onAutoStart = vi.fn()
    const { on } = setup({ autoStart: true, onAutoStart, kept: FULL })
    expect(await screen.findByText("6 of 6 kept")).toBeInTheDocument()
    await settle(() => undefined)
    expect(on.mic.asked()).toBe(0)
    expect(onAutoStart).toHaveBeenCalledTimes(1)
    // Said where they look, over the screen.
    expect(screen.getByRole("status")).toHaveTextContent(
      SB.fullNoneLeaves.untilHome
    )

    // Room made and used: full again, but nobody asked to be listened to.
    act(() => homeHolds((id) => id === "b5"))
    await record()
    const said = await screen.findByRole("status")
    expect(said).toHaveTextContent(W.ended.kept)
    expect(said).not.toHaveTextContent(SB.fullNoneLeaves.untilHome)
  })

  it("starts nothing by itself over one the person plays meanwhile (SBF1)", async () => {
    homeUnread()
    const { on } = setup({ autoStart: true, kept: FULL })
    const [play] = await screen.findAllByRole("button", {
      name: new RegExp(`^${W.play}`),
    })
    if (play === undefined) throw new Error("a row to play")
    await settle(() => fireEvent.click(play))
    await settle(() => homeHolds(() => true))
    expect(on.mic.asked()).toBe(0)
  })

  it("waits on arrival for what home holds, then starts (SBF1)", async () => {
    homeUnread()
    const onAutoStart = vi.fn()
    const { on } = setup({ autoStart: true, onAutoStart, kept: FULL })
    expect(await screen.findByText("6 of 6 kept")).toBeInTheDocument()
    await settle(() => undefined)
    expect(on.mic.asked()).toBe(0)
    // The request is taken over at once, though it waits.
    expect(onAutoStart).toHaveBeenCalledTimes(1)

    await settle(() => homeHolds(() => true))
    expect(
      await screen.findByRole("button", { name: W.buttonLabel.recording })
    ).toBeInTheDocument()
    expect(on.mic.asked()).toBe(1)
    expect(onAutoStart).toHaveBeenCalledTimes(1)
  })

  it("starts one at once when a kept one's sound has left for home, whatever home says now (SBF1, LG1)", async () => {
    homeUnread()
    const { on } = setup({
      kept: FULL.map((each) =>
        each.id === "b5" ? { ...each, onHome: true as const } : each
      ),
    })
    expect(await screen.findByText("6 of 6 kept")).toBeInTheDocument()
    // It is the one marked, and only what may leave can be picked instead.
    expect(screen.getByText("Replaced by your next one")).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Replace this one next instead" })
    ).toBeNull()
    await tap(W.buttonLabel.ready)
    expect(on.mic.asked()).toBe(1)
  })

  /** A page whose next read of the kept ones waits for `land`. */
  function unread(
    kept: Parameters<typeof memoryStore>[0],
    autoStart: boolean
  ): { on: Phone; land: () => Promise<void>; store: SoundbitesPorts["store"] } {
    const { store } = memoryStore(kept)
    const on = phone()
    let land: () => void = () => undefined
    const { list } = store
    vi.spyOn(store, "list").mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => {
        land = resolve
      })
      return list()
    })
    render(
      <Soundbites
        situation={() => SITUATION}
        source="sessions"
        autoStart={autoStart}
        ports={portsOn(on, store)}
      />
    )
    return { on, land: () => settle(() => land()), store }
  }

  /** The button's tap, held or not. */
  const press = async (): Promise<void> =>
    settle(() =>
      fireEvent.click(screen.getByRole("button", { name: W.buttonLabel.ready }))
    )

  it.each([false, true])(
    "starts no seventh before the kept ones are read (listening by itself: %s) (SBF1)",
    async (autoStart) => {
      const { on, land } = unread(FULL, autoStart)
      await press()
      expect(on.mic.asked()).toBe(0)
      await land()
      expect(await screen.findByText("6 of 6 kept")).toBeInTheDocument()
      await press()
      expect(on.mic.asked()).toBe(0)
    }
  )

  it.each([false, true])(
    "starts one take once the kept ones are read with room, however early the tap (listening by itself: %s) (SBF1)",
    async (autoStart) => {
      const { on, land } = unread([], autoStart)
      await press()
      expect(on.mic.asked()).toBe(0)
      await land()
      if (!autoStart) await press()
      expect(
        await screen.findByRole("button", { name: W.buttonLabel.recording })
      ).toBeInTheDocument()
      expect(on.mic.asked()).toBe(1)
    }
  )

  it("starts no seventh while the kept ones are read again (SBF1)", async () => {
    const { on, land, store } = unread(FULL, false)
    await land()
    vi.spyOn(store, "list").mockRejectedValueOnce(new Error("busy"))
    // A commit elsewhere reads them again, and that read fails.
    await settle(() => void store.setAside("b0", "2026-01-01T00:00:00.000Z"))
    vi.spyOn(store, "list").mockReturnValueOnce(new Promise(() => undefined))
    await tap("Read them again")
    await press()
    expect(on.mic.asked()).toBe(0)
  })

  it("counts down the minute, stops itself at it and keeps it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const on = phone()
    on.mic.script({ ...SPEAKING })
    // SBT1: a whole minute at the page's 100 ms tick is some 620 renders,
    // which ran past vitest's 5 s on a loaded CI runner (#3644). A one-second
    // tick reads the same countdown, stop and keep in 62.
    const { kept } = setup({ on, tickMs: 1_000 })

    await tap(W.buttonLabel.ready)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_100)
    })
    expect(
      screen.getByRole("button", { name: W.buttonLabel.recording })
    ).toHaveTextContent(/0:5\d left/)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })

    expect(on.mic.open()).toBe(0)
    expect(kept.size).toBe(1)
    expect([...kept.values()][0]?.bite.durationMs).toBe(60_000)
  })

  it("counts down at the page's own tick", async () => {
    // SBT1: the minute-long test above ticks once a second; this one runs a
    // short take on the page's default tick (TAKE_TICK_MS), so that path
    // stays exercised.
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const on = phone()
    on.mic.script({ ...SPEAKING })
    setup({ on })

    await tap(W.buttonLabel.ready)
    const recording = (): HTMLElement =>
      screen.getByRole("button", { name: W.buttonLabel.recording })
    expect(recording()).toHaveTextContent(/1:00 left/)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(TAKE_TICK_MS * 21)
    })
    expect(recording()).toHaveTextContent(/0:5\d left/)
  })

  it("keeps nothing from a stray double tap", async () => {
    const on = phone()
    on.mic.script({ ...SPEAKING, durationMs: 300 })
    const { kept } = setup({ on })

    await record()

    expect(await screen.findByText(W.ended.short)).toBeInTheDocument()
    expect(kept.size).toBe(0)
  })

  it("when full and home holds none, keeps every one and starts no other, saying why (HF5, SBF1)", async () => {
    homeHolds(() => false)
    const { kept } = setup({ kept: FULL })

    expect(
      await screen.findByText(SB.fullNoneLeaves.untilHome)
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Replace this one next instead" })
    ).toBeNull()
    expect(
      screen.getByRole("button", { name: W.buttonLabel.ready })
    ).toBeDisabled()
    for (const redo of screen.getAllByRole("button", {
      name: new RegExp(`^${W.redo}`),
    }))
      expect(redo).toBeDisabled()
    expect(screen.getByText(/Settings, Home/)).toBeInTheDocument()
    expect(kept.size).toBe(6)

    // One reaches home: the next may take its place.
    act(() => homeHolds((id) => id === "b5"))
    await record()
    expect(await screen.findByText(W.ended.kept)).toBeInTheDocument()
    expect(kept.has("b5")).toBe(false)
    expect(kept.size).toBe(6)
  })

  it("when full with one home deleted, starts the next in its place (SBF1)", async () => {
    homeHolds(() => false)
    const { kept } = setup({
      kept: FULL.map((one) =>
        one.id === "b2"
          ? { ...one, deletedAt: "2026-01-01T00:00:00.000Z" }
          : one
      ),
    })
    await record()
    expect(await screen.findByText(W.ended.kept)).toBeInTheDocument()
    expect(kept.has("b2")).toBe(false)
    expect(kept.size).toBe(6)
  })

  it("when full and what home holds isn't known yet, says it is checking, and lets none go (PO1, #4198)", async () => {
    homeUnread()
    const { kept } = setup({ kept: FULL })

    expect(
      await screen.findByText(SB.fullNoneLeaves.checking)
    ).toBeInTheDocument()
    expect(rows()[0]).toHaveTextContent(PLACE_WORDS.checking)
    expect(rows()[0]).not.toHaveTextContent(PLACE_WORDS.phone)
    expect(
      screen.getByRole("button", { name: W.buttonLabel.ready })
    ).toBeDisabled()
    expect(kept.size).toBe(6)

    act(() => homeHolds(() => true))
    expect(
      screen.getByRole("button", { name: W.buttonLabel.ready })
    ).toBeEnabled()
    expect(screen.getByText(SB.fullReplaces, { exact: false })).toBeVisible()
  })

  it("when full, replaces the oldest home holds without asking", async () => {
    homeHolds((id) => id !== "b5")
    const { kept } = setup({ kept: FULL })

    expect(
      await screen.findByText(SB.fullReplaces, { exact: false })
    ).toHaveTextContent(SB.whichGoes.home)
    await record()

    expect(await screen.findByText(W.ended.kept)).toBeInTheDocument()
    expect(kept.has("b5")).toBe(true)
    expect(kept.has("b4")).toBe(false)
    expect(kept.size).toBe(6)
  })

  it("replaces the one picked instead, if the person picks", async () => {
    homeHolds(() => true)
    const { kept } = setup({ kept: FULL })

    // Newest first, so the first offer is b0's; b5, the oldest, is the one
    // already marked.
    const [first] = await screen.findAllByRole("button", {
      name: "Replace this one next instead",
    })
    if (first === undefined) throw new Error("nothing offered to replace")
    expect(screen.getByText("Replaced by your next one")).toBeInTheDocument()
    await settle(() => fireEvent.click(first))
    // The pick moves the mark on the rows, never the words above them.
    expect(screen.getAllByText("Replaced by your next one")).toHaveLength(1)
    expect(
      screen.getByText(SB.fullReplaces, { exact: false })
    ).toHaveTextContent(SB.whichGoes.home)

    await record()
    await screen.findByText(W.ended.kept)
    expect(kept.has("b0")).toBe(false)
    expect(kept.has("b5")).toBe(true)
  })

  it("says on each row where it is kept, and what the app noted", async () => {
    homeHolds((id) => id === "a")
    setup({ kept: [bite("a", 5), bite("b", 10)] })
    await screen.findByText("2 of 6 kept")
    const [a, b] = rows()
    expect(a).toHaveTextContent(`0:12 · ${PLACE_WORDS.both}`)
    expect(a).toHaveTextContent("No sessions yet")
    expect(b).toHaveTextContent(`0:12 · ${PLACE_WORDS.phone}`)
  })

  it("keeps what was said when the screen goes away mid-take", async () => {
    const { kept } = setup()
    await tap(W.buttonLabel.ready)

    const visibility = vi
      .spyOn(document, "visibilityState", "get")
      .mockReturnValue("hidden")
    await settle(() => document.dispatchEvent(new Event("visibilitychange")))
    visibility.mockRestore()

    expect(await screen.findByText("1 of 6 kept")).toBeInTheDocument()
    expect(kept.size).toBe(1)
  })

  it("keeps what was said when the page is left mid-take", async () => {
    const { kept, unmount } = setup()
    await tap(W.buttonLabel.ready)

    await settle(unmount)

    // SBK1: a check after leaving mid-take waits on the keep, not a fixed
    // time. The keep lands after the recorder stops, so a fixed wait could
    // check before it.
    await waitFor(() => expect(kept.size).toBe(1))
  })

  it("says how to turn the microphone on when Android says no, and tries again on a tap", async () => {
    const on = phone()
    on.mic.script({
      ...SPEAKING,
      open: { kind: "refuse", reason: "denied", ms: 0 },
    })
    setup({ on })

    await tap(W.buttonLabel.ready)
    expect(
      await screen.findByText(
        /Android Settings → Apps → Some UI → Permissions → Microphone/
      )
    ).toBeInTheDocument()

    await tap(W.buttonLabel.ready)
    expect(
      screen.getByRole("button", { name: W.buttonLabel.recording })
    ).toBeInTheDocument()
  })

  it("keeps the way in until a take is stored, so a retry still has it", async () => {
    const { kept, store } = setup()
    vi.spyOn(store, "save").mockRejectedValueOnce(
      new Error("IndexedDB unavailable")
    )

    await record()
    // The app's own notice says it, and holds it to be tried again (#4224).
    await waitFor(() =>
      expect(heldTakes.getSnapshot().get("soundbites")?.at).toBe("held")
    )
    expect(screen.queryByText(W.ended.failed)).toBeNull()
    expect(kept.size).toBe(0)

    await record()
    await screen.findByText("1 of 6 kept")
    expect([...kept.values()][0]?.bite.context.source).toBe("sessions")

    // Once one is stored, any later take on this visit is the page's own.
    await record()
    await screen.findByText("2 of 6 kept")
    const sources = [...kept.values()].map((k) => k.bite.context.source)
    expect(sources.sort()).toEqual(["direct", "sessions"])
  })

  it("says a take was kept even when the list cannot be re-read after", async () => {
    const { kept, store } = setup()
    await screen.findByText("Nothing kept yet.")
    vi.spyOn(store, "list").mockRejectedValueOnce(new Error("busy"))

    await record()

    expect(await screen.findByText(W.ended.kept)).toBeInTheDocument()
    expect(kept.size).toBe(1)
    // ... and the list it could not re-read goes unknown, not stale: no
    // "Nothing kept yet" and no 0/6 beside a take that was just kept.
    expect(
      screen.getByText(/Couldn't read what's on this phone/)
    ).toBeInTheDocument()
    expect(screen.queryByText("Nothing kept yet.")).toBeNull()
    expect(screen.queryByText(/of 6 kept/)).toBeNull()
  })

  it("plays one recording at a time, however fast the taps", async () => {
    const { on } = setup({ kept: [bite("a", 5), bite("b", 10)] })

    const [first, second] = await screen.findAllByRole("button", {
      name: W.rowLabel(W.play, 12_000),
    })
    if (first === undefined || second === undefined)
      throw new Error("two recordings to play")
    await settle(() => {
      fireEvent.click(first)
      fireEvent.click(second)
    })

    expect(
      await screen.findAllByRole("button", { name: W.rowLabel(W.stop, 12_000) })
    ).toHaveLength(1)
    expect(on.player.playing()).toBe(1)
    await settle(() => on.player.finish())
    expect(
      screen.queryAllByRole("button", { name: W.rowLabel(W.stop, 12_000) })
    ).toHaveLength(0)
  })

  it("says so when a recording's audio cannot be read", async () => {
    const { store } = setup({ kept: [bite("a", 5)] })
    vi.spyOn(store, "audio").mockRejectedValueOnce(new Error("busy"))

    await tap(W.rowLabel(W.play, 12_000))

    expect(await screen.findByText(W.unplayable)).toBeInTheDocument()
  })

  it("never shows an unreadable phone as an empty one", async () => {
    const memory = memoryStore([bite("kept", 5)])
    vi.spyOn(memory.store, "list").mockRejectedValueOnce(new Error("busy"))
    render(
      <Soundbites
        situation={() => SITUATION}
        ports={portsOn(phone(), memory.store)}
      />
    )

    expect(
      await screen.findByText(/Couldn't read what's on this phone/)
    ).toBeInTheDocument()
    expect(screen.queryByText("Nothing kept yet.")).not.toBeInTheDocument()
    // No count either: an unread phone has none, and 0 would say empty.
    expect(screen.queryByText(/of 6 kept/)).toBeNull()

    await tap("Read them again")
    expect(await screen.findByText("1 of 6 kept")).toBeInTheDocument()
    expect(
      screen.queryByText(/Couldn't read what's on this phone/)
    ).not.toBeInTheDocument()
  })

  it("plays nothing while the microphone opens", async () => {
    const on = phone()
    on.mic.script({ ...SPEAKING, open: { kind: "cue" } })
    setup({ kept: [bite("a", 5)], on })

    await tap(W.buttonLabel.ready)
    const play = screen.getByRole("button", {
      name: W.rowLabel(W.play, 12_000),
    })
    expect(play).toBeDisabled()
    await settle(() => fireEvent.click(play))

    await settle(() => on.mic.answer("open"))
    expect(
      screen.getByRole("button", { name: W.buttonLabel.recording })
    ).toBeInTheDocument()
    expect(on.player.playing()).toBe(0)
  })

  it("opens the microphone once under StrictMode's double mount", async () => {
    const memory = memoryStore()
    const on = phone()
    const onAutoStart = vi.fn()
    render(
      <StrictMode>
        <Soundbites
          situation={() => SITUATION}
          source="sessions"
          autoStart
          onAutoStart={onAutoStart}
          ports={portsOn(on, memory.store)}
        />
      </StrictMode>
    )

    expect(
      await screen.findByRole("button", { name: W.buttonLabel.recording })
    ).toBeInTheDocument()
    expect(on.mic.asked()).toBe(1)
    expect(on.mic.discarded()).toBe(0)
    expect(onAutoStart).toHaveBeenCalledTimes(1)
  })

  it("shows a take saved by the page that was left, after coming back", async () => {
    const memory = memoryStore()
    const on = phone()
    const save = memory.store.save
    let commit: () => void = () => undefined
    vi.spyOn(memory.store, "save").mockImplementationOnce(
      (...args) =>
        new Promise((resolve) => {
          commit = (): void => {
            void save(...args).then(resolve)
          }
        })
    )
    const page = (): JSX.Element => (
      <Soundbites
        situation={() => SITUATION}
        ports={portsOn(on, memory.store)}
      />
    )
    const first = render(page())
    await tap(W.buttonLabel.ready)
    // Left mid-take: the take is finishing and its save is still pending.
    // SBK1: wait until the keep has reached the store, not a fixed time.
    await settle(first.unmount)
    await waitFor(() => expect(memory.store.save).toHaveBeenCalledTimes(1))

    render(page())
    expect(await screen.findByText("Nothing kept yet.")).toBeInTheDocument()

    await settle(commit)
    expect(await screen.findByText("1 of 6 kept")).toBeInTheDocument()
  })

  it("does not open the microphone for a page that mounts hidden, until it shows", async () => {
    const visibility = vi
      .spyOn(document, "visibilityState", "get")
      .mockReturnValue("hidden")
    const onAutoStart = vi.fn()
    const { on } = setup({ autoStart: true, onAutoStart })
    await screen.findByText("Nothing kept yet.")
    expect(on.mic.asked()).toBe(0)
    // The request is taken over at once, though it waits.
    expect(onAutoStart).toHaveBeenCalledTimes(1)

    visibility.mockReturnValue("visible")
    await settle(() => document.dispatchEvent(new Event("visibilitychange")))
    expect(
      await screen.findByRole("button", { name: W.buttonLabel.recording })
    ).toBeInTheDocument()
    expect(on.mic.asked()).toBe(1)
    expect(onAutoStart).toHaveBeenCalledTimes(1)
    visibility.mockRestore()
  })

  it("asks for a comment, not a reason, from Talk now", async () => {
    setup({ source: "capture" })
    expect(
      await screen.findByRole("heading", { name: "Talk now" })
    ).toBeInTheDocument()
    expect(screen.queryByText("Too tired")).not.toBeInTheDocument()
  })

  it("keeps asking for a comment once the way in is forgotten", async () => {
    const { rerender } = setup({ source: "capture" })
    await screen.findByRole("heading", { name: "Talk now" })
    // The route clears `?say=` once listening starts, so `source` turns
    // "direct" mid-take.
    rerender(
      <Soundbites situation={() => SITUATION} source="direct" ports={{}} />
    )
    expect(
      screen.getByRole("heading", { name: "Talk now" })
    ).toBeInTheDocument()
    expect(screen.queryByText("Too tired")).not.toBeInTheDocument()
  })

  it("asks like any other visit once the Talk now take is kept", async () => {
    setup({ source: "capture" })
    await record()
    await screen.findByText(W.ended.kept)
    // The runtime records the next take as "direct", so the page asks as it
    // does for one.
    expect(
      screen.getByRole("heading", { name: "Not today?" })
    ).toBeInTheDocument()
  })

  it("asks why, with starters, from a skipped session", async () => {
    setup()
    expect(
      await screen.findByRole("heading", { name: "Not today?" })
    ).toBeInTheDocument()
    expect(screen.getByText("Too tired")).toBeInTheDocument()
  })

  it("lets one go without asking: set aside, still kept on this phone (D3)", async () => {
    const { kept } = setup({ kept: [bite("only", 5), bite("other", 10)] })

    const [newest] = await screen.findAllByRole("button", {
      name: W.rowLabel(W.letGo, 12_000),
    })
    if (newest === undefined) throw new Error("a row to let go")
    await settle(() => fireEvent.click(newest))

    expect(screen.queryByRole("dialog")).toBeNull()
    expect(await screen.findByText(W.setAside.phone)).toBeInTheDocument()
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(kept.get("only")?.bite).toMatchObject({
      standing: "set-aside",
      // When it was let go, for home's mark (MIC2).
      setAsideAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
    })
    expect(kept.size).toBe(2)
    expect(screen.getByText("2 of 6 kept")).toBeVisible()
  })

  it("says so when a let-go one couldn't be set aside", async () => {
    const { store } = setup({ kept: [bite("only", 5)] })
    vi.spyOn(store, "setAside").mockRejectedValueOnce(new Error("busy"))

    await tap(W.rowLabel(W.letGo, 12_000))

    expect(
      await screen.findByText("That one couldn't be set aside. Try again?")
    ).toBeInTheDocument()
    // The pattern takes back its word: no line says it was set aside.
    expect(screen.queryByText(W.setAside.phone)).toBeNull()
    expect(rows()).toHaveLength(1)
  })

  it("sets one aside only once its mark is owed, and takes the mark back when the store won't set it aside (MIC2)", async () => {
    const unowed: Array<string> = []
    let keeps = false
    soundbitesOweMarks({
      owe: () => keeps,
      unowe: (id): void => {
        unowed.push(id)
      },
    })
    try {
      const { kept, store } = setup({ kept: [bite("only", 5)] })
      await tap(W.rowLabel(W.letGo, 12_000))
      expect(
        await screen.findByText("That one couldn't be set aside. Try again?")
      ).toBeInTheDocument()
      expect(kept.get("only")?.bite.standing).toBeUndefined()

      keeps = true
      vi.spyOn(store, "setAside").mockRejectedValueOnce(new Error("busy"))
      await tap(W.rowLabel(W.letGo, 12_000))
      await waitFor(() => expect(unowed).toEqual(["only"]))
      expect(kept.get("only")?.bite.standing).toBeUndefined()
    } finally {
      soundbitesOweMarks({ owe: () => true, unowe: () => undefined })
    }
  })

  const DELETED_AT = "2026-01-01T00:00:00.000Z"
  it.each<{
    says: string
    which: number
    is: Partial<Soundbite>
    held?: (id: string) => boolean
    lacks?: boolean
    because: keyof typeof SB.whichGoes
    /** What the row marked says of where it is kept. */
    row?: string
  }>([
    { says: "kept", which: 5, is: {}, because: "home" },
    {
      says: "set aside",
      which: 0,
      is: { standing: "set-aside" },
      because: "set-aside",
    },
    {
      says: "redone",
      which: 0,
      is: { standing: "earlier" },
      because: "earlier",
    },
    {
      says: "deleted, though the newest",
      which: 0,
      is: { deletedAt: DELETED_AT },
      because: "deleted",
    },
    {
      says: "deleted once set aside",
      which: 0,
      is: { deletedAt: DELETED_AT, standing: "set-aside" },
      because: "deleted",
    },
    {
      says: "lost by home",
      which: 5,
      is: { onHome: true },
      held: (id): boolean => id !== "b5",
      lacks: true,
      because: "lost",
      row: PLACE_WORDS.gone,
    },
    {
      says: "sent to a home before this one",
      which: 5,
      is: { onHome: true },
      held: (): boolean => false,
      because: "away",
      row: PLACE_WORDS.sent,
    },
  ])(
    "SBF1: at the cap, says why the next one replaces the one marked: $says",
    async ({
      which,
      is,
      held = (): boolean => true,
      lacks = false,
      because,
      row,
    }) => {
      homeHolds(held, (id) => lacks && id === "b5")
      const kept = FULL.map((each, i) =>
        i === which ? { ...each, ...is } : each
      )
      const next = kept[which]
      if (next === undefined) throw new Error("six kept")
      setup({ kept })
      expect(
        await screen.findByText(SB.fullReplaces, { exact: false })
      ).toHaveTextContent(
        `${SB.fullReplaces} ${formatWhen(next.recordedAt, new Date())}${SB.whichGoes[because]}.`
      )
      // One set aside or redone is folded away, its mark with it.
      expect(screen.queryAllByText("Replaced by your next one")).toHaveLength(
        is.standing === undefined ? 1 : 0
      )
      if (row !== undefined) expect(rows()[which]).toHaveTextContent(row)
    }
  )

  it("makes room at the cap from one let go before any still listed", async () => {
    homeHolds(() => true)
    const { kept } = setup({ kept: FULL })

    const [newest] = await screen.findAllByRole("button", {
      name: W.rowLabel(W.letGo, 12_000),
    })
    if (newest === undefined) throw new Error("a row to let go")
    await settle(() => fireEvent.click(newest))
    await waitFor(() => expect(rows()).toHaveLength(5))
    // The next one replaces the one set aside, and says so.
    const set = FULL[0]
    if (set === undefined) throw new Error("six kept")
    expect(
      screen.getByText(SB.fullReplaces, { exact: false })
    ).toHaveTextContent(
      `${SB.fullReplaces} ${formatWhen(set.recordedAt, new Date())}, one you set aside.`
    )

    await record()
    await screen.findByText(W.ended.kept)
    expect(kept.has("b0")).toBe(false)
    expect(kept.has("b5")).toBe(true)
    expect(kept.size).toBe(6)
  })

  it("counts set-aside and earlier ones toward the six, and starts no seventh while home holds none (SBF1)", async () => {
    homeHolds(() => false)
    const { kept } = setup({
      kept: FULL.map((each, i) =>
        i === 0
          ? { ...each, standing: "set-aside" as const }
          : i === 1
            ? { ...each, standing: "earlier" as const }
            : each
      ),
    })
    expect(await screen.findByText("6 of 6 kept")).toBeVisible()

    expect(
      screen.getByRole("button", { name: W.buttonLabel.ready })
    ).toBeDisabled()
    expect(kept.get("b0")?.bite.standing).toBe("set-aside")
  })

  it("redoes one at the cap: the oldest home holds makes room, and the redone one is kept as earlier", async () => {
    homeHolds(() => true)
    const { kept } = setup({ kept: FULL })

    const [newest] = await screen.findAllByRole("button", {
      name: W.rowLabel(W.redo, 12_000),
    })
    if (newest === undefined) throw new Error("a row to redo")
    await settle(() => fireEvent.click(newest))
    await tap(W.buttonLabel.recording)

    expect(await screen.findByText(W.earlier(1))).toBeInTheDocument()
    expect(kept.get("b0")?.bite.standing).toBe("earlier")
    expect(kept.has("b5")).toBe(false)
    expect(kept.size).toBe(6)
  })

  it("redoes one: the new one is listed, and the earlier one kept apart (D2)", async () => {
    const { kept } = setup({ kept: [bite("only", 5)] })

    await tap(W.rowLabel(W.redo, 12_000))
    await tap(W.buttonLabel.recording)

    expect(await screen.findByText(W.earlier(1))).toBeInTheDocument()
    expect(kept.get("only")?.bite.standing).toBe("earlier")
    expect(kept.size).toBe(2)
  })

  it("keeps one whose audio left for home listed, and plays it from there, saying so when home gives none (LG1, #4276)", async () => {
    const asked: Array<string> = []
    let heard: Blob | null = null
    soundbiteAudioFrom((id) => {
      asked.push(id)
      return Promise.resolve(heard)
    })
    homeHolds(() => true)
    const { store, on } = setup({ kept: [bite("a", 5)] })
    await settle(() => void store.letGoOnHome(["a"]))
    expect(rows()).toHaveLength(1)
    await tap(W.rowLabel(W.play, 12_000))
    expect(await screen.findByText(W.unplayableAway)).toBeInTheDocument()
    heard = new Blob(["home's"])
    await tap(W.rowLabel(W.play, 12_000))
    await waitFor(() => expect(on.player.playing()).toBe(1))
    expect(asked).toEqual(["a", "a"])
    soundbiteAudioFrom(() => Promise.resolve(null))
  })

  it("OHS1: says the sound is gone of one that left, once home answers it has none, with no Play, and only that one", async () => {
    homeHolds(() => true)
    const { store } = setup({ kept: [bite("a", 5), bite("b", 10)] })
    await settle(() => void store.letGoOnHome(["a", "b"]))
    const play = (row: number): HTMLElement | undefined =>
      rows()[row]?.querySelector("button") ?? undefined
    expect(rows()[0]).not.toHaveTextContent(PLACE_WORDS.gone)
    expect(play(0)).toBeEnabled()
    act(() =>
      homeHolds(
        () => true,
        (id) => id === "a"
      )
    )
    expect(rows()[0]).toHaveTextContent(PLACE_WORDS.gone)
    expect(play(0)).toBeDisabled()
    expect(rows()[1]).not.toHaveTextContent(PLACE_WORDS.gone)
    expect(play(1)).toBeEnabled()
  })
})
