/**
 * @vitest-environment jsdom
 *
 * The wiring: the orchestrator as the playback port, and which surface's
 * leaving is forwarded. What each event means is `lib/session-stop`'s.
 */

import { StrictMode } from "react"
import { seedStop, stopRecord } from "@/test-support/session-stop"
import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type * as Orchestrator from "@/lib/orchestrator"
import { latestStop, PICK_UP_MS } from "@/lib/session-stop"
import { useSessionStop } from "@/components/player/use-session-stop"

const commands = {
  start: vi.fn(),
  stop: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  extend: vi.fn(),
  seek: vi.fn(),
}
let mode = { is_running: true, is_paused: false }

vi.mock("@/lib/orchestrator", async () => {
  const actual =
    await vi.importActual<typeof Orchestrator>("@/lib/orchestrator")
  const reading = { started_at: 0, kind: { Scene: { scene_name: "reading" } } }
  return {
    ...actual,
    useOrchestratorStore: {
      getState: (): unknown => ({
        ...commands,
        mode,
        clock: { current_time: 738_000, total_duration: 1_200_000 },
        lifetimes: { scene_lifetimes: [reading] },
      }),
    },
  }
})
let phone = true
vi.mock("@/lib/build-profile", () => ({ hasAudience: (): boolean => phone }))

let visibility: DocumentVisibilityState = "visible"
function setVisibility(next: DocumentVisibilityState): void {
  visibility = next
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"))
  })
}

beforeEach(() => {
  mode = { is_running: true, is_paused: false }
  phone = true
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => visibility,
  })
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  visibility = "visible"
})

const MADE = "2026-12-20T09:00:00.000Z"

describe("useSessionStop", () => {
  it("stops the orchestrator where it is, on a tap", () => {
    const { result } = renderHook(() => useSessionStop("s", MADE))
    act(() => result.current.stops.begin())

    act(() => result.current.stops.tap())

    expect(commands.pause).toHaveBeenCalledTimes(1)
    expect(latestStop("s")).toMatchObject({
      via: "tap",
      elapsedMs: 738_000,
      scene: "reading",
      // Named by its start too, though the session is deleted after.
      sessionCreatedAt: MADE,
    })
    expect(result.current.state.kind).toBe("open")
  })

  it("keeps a stop on leaving the app, and drops it after a glance", () => {
    const { result } = renderHook(() => useSessionStop("s", MADE))
    act(() => result.current.stops.begin())

    setVisibility("hidden")
    expect(latestStop("s")?.via).toBe("left")
    setVisibility("visible")

    expect(latestStop("s")).toBeNull()
    expect(result.current.state.kind).toBe("none")
    expect(commands.resume).toHaveBeenCalledTimes(1)
  })

  it("keeps a stop when the player closes mid-session, by Back or a link", () => {
    const { result, unmount } = renderHook(() => useSessionStop("s", MADE))
    act(() => result.current.stops.begin())

    unmount()

    expect(commands.pause).toHaveBeenCalledTimes(1)
    expect(latestStop("s")).toMatchObject({ via: "left", outcome: "open" })
  })

  it("keeps nothing when the player closes with nothing playing", () => {
    mode = { is_running: false, is_paused: false }
    const { result, unmount } = renderHook(() => useSessionStop("s", MADE))
    act(() => result.current.stops.begin())

    unmount()

    expect(latestStop("s")).toBeNull()
  })

  it("pauses, but keeps nothing, for a session it never took over", () => {
    // StrictMode's first cleanup too: `begin` waits for `configure`.
    const { unmount } = renderHook(() => useSessionStop("s", MADE), {
      wrapper: StrictMode,
    })

    unmount()

    expect(latestStop("s")).toBeNull()
    // A finished session played again would otherwise play on unseen.
    expect(commands.pause).toHaveBeenCalled()
  })

  it("restarts where it stopped, its +5 min restored, after reopening", () => {
    seedStop(stopRecord(5 * 60_000, { sessionId: "s", plannedMs: 1_500_000 }))
    mode = { is_running: false, is_paused: false }
    const { result } = renderHook(() => useSessionStop("s", MADE))

    act(() => result.current.stops.begin())
    act(() => result.current.stops.pickUp())

    expect(commands.start).toHaveBeenCalledTimes(1)
    expect(commands.extend).toHaveBeenCalledWith(300_000)
    expect(commands.seek).toHaveBeenCalledWith(738_000)
    // A seek before the "+5 min" would be clamped to the old plan.
    expect(commands.extend.mock.invocationCallOrder[0]).toBeLessThan(
      commands.seek.mock.invocationCallOrder[0] ?? 0
    )
  })

  it("ends the session when reopened past the window", () => {
    seedStop(stopRecord(PICK_UP_MS + 60_000, { sessionId: "s" }))
    const { result } = renderHook(() => useSessionStop("s", MADE))

    act(() => result.current.stops.begin())

    expect(commands.stop).toHaveBeenCalledTimes(1)
    expect(latestStop("s")?.outcome).toBe("lapsed")
  })

  it("on the desktop, keeps no stop and plays on when the tab hides", () => {
    phone = false
    const { result } = renderHook(() => useSessionStop("s", MADE))
    act(() => result.current.stops.begin())

    setVisibility("hidden")
    expect(latestStop("s")).toBeNull()
    expect(commands.pause).not.toHaveBeenCalled()
  })
})
