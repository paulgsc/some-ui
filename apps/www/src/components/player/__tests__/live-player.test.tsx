/**
 * @vitest-environment jsdom
 *
 * The activity outlives a change of layout: `isMobile` can flip mid-lesson,
 * and two separate returns would remount `SessionViewport` (a Topik lesson
 * went back to its material list). The stub counts its mounts and keeps
 * state; `useIsMobile` is the real one, reading the test viewport.
 */

import type { JSX, ReactNode } from "react"
import { useEffect, useState } from "react"
import {
  resetViewport,
  setViewport,
  turnViewport,
} from "@/test-support/viewport"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { seedStop, stopRecord } from "@/test-support/session-stop"
import type * as Orchestrator from "@/lib/orchestrator"
import { allStops } from "@/lib/session-stop"
import type { SessionRecord } from "@/lib/tenant"
import { LivePlayer } from "@/components/player/live-player"

const lifecycle = { mounts: 0, unmounts: 0 }
const played = vi.hoisted(
  (): { starts: number; ends: number; opening: Array<unknown> } => ({
    starts: 0,
    ends: 0,
    opening: [],
  })
)
const transport = vi.hoisted(() => ({
  pauses: 0,
  resumes: 0,
  mode: { is_running: false, is_paused: false },
}))

vi.mock("@/lib/orchestrator", async () => {
  const actual =
    await vi.importActual<typeof Orchestrator>("@/lib/orchestrator")
  const store = {
    configure: (): Promise<void> => Promise.resolve(),
    start: (): void => {
      played.starts += 1
    },
    stop: (): void => {
      played.ends += 1
    },
    // Read as the player closes, which leaves the session on both surfaces,
    // and as the reflection drawer opens and closes.
    pause: (): void => {
      transport.pauses += 1
      transport.mode = { is_running: false, is_paused: true }
    },
    resume: (): void => {
      transport.resumes += 1
      transport.mode = { is_running: true, is_paused: false }
    },
    get mode(): { is_running: boolean; is_paused: boolean } {
      return transport.mode
    },
    clock: { current_time: 0, total_duration: 60_000 },
    lifetimes: { scene_lifetimes: [] },
  }
  return {
    ...actual,
    useIsTerminal: (): boolean => false,
    useOrchestratorClock: (): { current_time: number } => ({
      current_time: 0,
    }),
    // `getState` too: the stop hook reads the store as a session starts and
    // as the player closes.
    useOrchestratorStore: Object.assign(
      <T,>(select: (s: typeof store) => T): T => select(store),
      { getState: (): typeof store => store }
    ),
  }
})

vi.mock("@/components/player/session-viewport", () => ({
  SessionViewport: ({ opening }: { opening?: string }): JSX.Element => {
    played.opening.push(opening)
    const [step, setStep] = useState(1)
    useEffect(() => {
      lifecycle.mounts += 1
      return (): void => {
        lifecycle.unmounts += 1
      }
    }, [])
    return (
      <button type="button" onClick={() => setStep((s) => s + 1)}>
        {`activity step ${String(step)}`}
      </button>
    )
  },
}))

vi.mock("@/components/player/session-chrome", () => ({
  SessionChrome: ({
    onPlay,
    onGotToGo,
  }: {
    onPlay: () => void
    onGotToGo: (() => void) | null
  }): JSX.Element => (
    <div data-testid="session-chrome">
      <button onClick={onPlay}>Play</button>
      {onGotToGo && <button onClick={onGotToGo}>Got to go</button>}
    </div>
  ),
}))
vi.mock("@/components/player/now-next-strip", () => ({
  NowNextStrip: (): JSX.Element => <div data-testid="now-next" />,
}))
vi.mock("@/components/player/transport-controls", () => ({
  TransportControls: (): JSX.Element => <div data-testid="transport" />,
}))
vi.mock("@/components/audio/session-audio-notice", () => ({
  SessionAudioNotice: (): null => null,
}))
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }): ReactNode => children,
}))
vi.mock("@/lib/tenant", () => ({ useUpdateSession: (): object => ({}) }))
vi.mock("@/lib/intent", () => ({
  useIntent: (): object => ({ state: { status: "idle" }, start: vi.fn() }),
}))
vi.mock("@/lib/intent/render", () => ({
  AmbientIntentStatus: (): null => null,
}))
vi.mock("@/components/reflection/reflect-panel", () => ({
  ReflectPanel: (): null => null,
}))

function fixtureSession(): SessionRecord {
  return {
    id: "session-turn-1",
    name: "Turned over mid-lesson",
    status: "active",
    activities: [],
    scenes: [],
    layoutMode: "basic",
    totalDurationMs: 60_000,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  }
}

beforeEach(() => {
  lifecycle.mounts = 0
  lifecycle.unmounts = 0
  played.starts = 0
  played.ends = 0
  played.opening = []
  transport.pauses = 0
  transport.resumes = 0
  transport.mode = { is_running: false, is_paused: false }
})

afterEach(() => {
  cleanup()
  resetViewport()
  // A playing session left as the player closes keeps a stop.
  localStorage.clear()
})

describe("LivePlayer across the breakpoint", () => {
  it.each([
    ["a handheld window widened", true],
    ["a wide window narrowed", false],
  ])("keeps the activity mounted when %s", (_name, startsHandheld) => {
    setViewport(startsHandheld)
    render(<LivePlayer session={fixtureSession()} />)

    // Some progress the activity holds itself, as a lesson does.
    fireEvent.click(screen.getByRole("button", { name: "activity step 1" }))

    turnViewport(!startsHandheld)
    // The layout really did change, or this proves nothing.
    expect(screen.queryByTestId("session-chrome") === null).toBe(startsHandheld)

    turnViewport(startsHandheld)

    expect(lifecycle).toEqual({ mounts: 1, unmounts: 0 })
    expect(
      screen.getByRole("button", { name: "activity step 2" })
    ).toBeDefined()
  })

  it("paints each layout's own chrome around it", () => {
    setViewport(true)
    render(<LivePlayer session={fixtureSession()} />)
    expect(screen.queryByTestId("session-chrome")).not.toBeNull()
    expect(screen.queryByTestId("transport")).toBeNull()

    turnViewport(false)
    expect(screen.queryByTestId("session-chrome")).toBeNull()
    expect(screen.queryByTestId("now-next")).not.toBeNull()
    expect(screen.queryByTestId("transport")).not.toBeNull()
  })
})

describe("LivePlayer asked for the next lesson", () => {
  it("plays an active session on arrival, and opens the activity on the lesson", async () => {
    setViewport(true)
    render(<LivePlayer session={fixtureSession()} initialOpening="next" />)
    await vi.waitFor(() => expect(played.starts).toBe(1))
    expect(played.opening.at(-1)).toBe("next")
  })
})

// SS1: which session the player takes over, whose stops it then keeps.
describe("LivePlayer and the stops it keeps", () => {
  it("a finished session played again: no Got to go, and leaving keeps nothing", async () => {
    setViewport(true)
    const { unmount } = render(
      <LivePlayer session={{ ...fixtureSession(), status: "completed" }} />
    )
    expect(screen.queryByRole("button", { name: "Got to go" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Play" }))
    await vi.waitFor(() => expect(played.starts).toBe(1))
    transport.mode = { is_running: true, is_paused: false }
    unmount()
    expect(transport.pauses).toBeGreaterThan(0)
    expect(allStops()).toEqual([])
  })

  it("a scheduled session: waits for Play, and from then keeps its stops", async () => {
    setViewport(true)
    render(
      <LivePlayer session={{ ...fixtureSession(), status: "scheduled" }} />
    )
    await Promise.resolve()
    expect(played.starts).toBe(0)
    fireEvent.click(screen.getByRole("button", { name: "Play" }))
    expect(played.starts).toBe(1)
    transport.mode = { is_running: true, is_paused: false }
    fireEvent.click(screen.getByRole("button", { name: "Got to go" }))
    expect(allStops()).toHaveLength(1)
    cleanup()

    // Reopened, it offers the pick-up rather than waiting for Play.
    render(
      <LivePlayer session={{ ...fixtureSession(), status: "scheduled" }} />
    )
    expect(await screen.findByText(/Pick up where you left off/)).toBeDefined()
  })

  it("a session set back while its player was open: its next Play keeps its stops", async () => {
    setViewport(true)
    const session = fixtureSession()
    const { rerender } = render(
      <LivePlayer session={{ ...session, status: "completed" }} />
    )
    // Read again, it is unfinished: Got to go shows, so it has to work.
    await act(async () => {
      await Promise.resolve()
      rerender(<LivePlayer session={{ ...session, status: "paused" }} />)
    })
    fireEvent.click(screen.getByRole("button", { name: "Play" }))
    expect(played.starts).toBe(1)
    transport.mode = { is_running: true, is_paused: false }
    fireEvent.click(screen.getByRole("button", { name: "Got to go" }))
    expect(allStops()).toHaveLength(1)
  })

  it.each(["done", "lapsed", "resumed"] as const)(
    "a finished session scheduled again, its old stop %s: waits for Play, then plays",
    async (outcome) => {
      seedStop(stopRecord(0, { sessionId: "session-turn-1", outcome }))
      setViewport(true)
      render(
        <LivePlayer
          session={{
            ...fixtureSession(),
            status: "scheduled",
            completedAt: new Date().toISOString(),
          }}
        />
      )
      await act(() => Promise.resolve())
      expect(played).toMatchObject({ starts: 0, ends: 0 })
      fireEvent.click(screen.getByRole("button", { name: "Play" }))
      expect(played).toMatchObject({ starts: 1, ends: 0 })
    }
  )

  it.each(["done", "lapsed"] as const)(
    "a finished session set back to paused, its old stop %s: plays, and doesn't end at once",
    async (outcome) => {
      seedStop(stopRecord(0, { sessionId: "session-turn-1", outcome }))
      setViewport(true)
      render(
        <LivePlayer
          session={{
            ...fixtureSession(),
            status: "paused",
            completedAt: new Date().toISOString(),
          }}
        />
      )
      await vi.waitFor(() => expect(played.starts).toBe(1))
      expect(played.ends).toBe(0)
    }
  )

  it.each([
    ["scheduled", undefined],
    ["scheduled", "2026-01-02T00:00:00.000Z"],
    ["paused", undefined],
    ["paused", "2026-01-02T00:00:00.000Z"],
  ] as const)(
    "a %s session called done, its close never written (last finished: %s): closes when reopened",
    async (status, completedAt) => {
      seedStop(stopRecord(0, { sessionId: "session-turn-1", outcome: "done" }))
      setViewport(true)
      render(
        <LivePlayer
          session={{
            ...fixtureSession(),
            status,
            ...(completedAt === undefined ? {} : { completedAt }),
          }}
        />
      )
      await vi.waitFor(() => expect(played.ends).toBe(1))
      expect(played.starts).toBe(0)
    }
  )
})

// #1870: on a wide window the drawer is the player's own, beside the
// transport; on a phone it is `SessionChrome`'s (its own test).
describe("LivePlayer with the reflection drawer", () => {
  it("on a wide window, holds a playing session while the sheet is open and plays on as it closes", () => {
    setViewport(false)
    transport.mode = { is_running: true, is_paused: false }
    render(<LivePlayer session={fixtureSession()} />)

    fireEvent.click(screen.getByRole("button", { name: /^reflect$/i }))
    expect(transport).toMatchObject({ pauses: 1, resumes: 0 })

    fireEvent.click(screen.getByRole("button", { name: /^close$/i }))
    expect(transport).toMatchObject({ pauses: 1, resumes: 1 })
  })

  it("on a wide window, leaves a session the person paused paused", () => {
    setViewport(false)
    transport.mode = { is_running: false, is_paused: true }
    render(<LivePlayer session={fixtureSession()} />)

    fireEvent.click(screen.getByRole("button", { name: /^reflect$/i }))
    fireEvent.click(screen.getByRole("button", { name: /^close$/i }))

    expect(transport).toMatchObject({ pauses: 0, resumes: 0 })
  })
})
