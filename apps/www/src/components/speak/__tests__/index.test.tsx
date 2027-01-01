/**
 * @vitest-environment jsdom
 *
 * Speak, the phone menu's tab (#4724), on a desk of the app's own and the
 * simulated microphone: a tap records about the page it is tapped on, a
 * second keeps it, and a page changed meanwhile changes neither. One nothing
 * was heard in says so at once, and is said again by one tap.
 */
import type { JSX } from "react"
import { useState } from "react"
import { MemoryRouted } from "@/test-support/memory-routed"
import { NoticeLayer, useSpeakAbout } from "@some-ui/shared"
import { microphoneOwner } from "@some-ui/voice-capture"
import type { MicScript } from "@some-ui/voice-capture/testing"
import { simulatedMicrophone, SPEAKING } from "@some-ui/voice-capture/testing"
import {
  createRootRoute,
  createRoute,
  Link,
  Outlet,
  useLocation,
} from "@tanstack/react-router"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { TestDesk } from "@/lib/takes-desk/__tests__/desk"

import { SpeakNotices, SpeakTab, useSpeaking } from "@/components/speak"

const fake = vi.hoisted((): { phone: unknown } => ({ phone: null }))

vi.mock("@/lib/speak", async (actual) => ({
  ...(await actual<object>()),
  phoneSpeak: (): unknown => fake.phone,
}))

const { SPEAK_SHAPE, SPOKEN_MAX, speakPort } = await import("@/lib/speak")
const { testDesk } = await import("@/lib/takes-desk/__tests__/desk")

let desk: TestDesk
let speak: ReturnType<typeof speakPort> | null = null

function start(script: MicScript = SPEAKING, max = SPOKEN_MAX): void {
  const mic = simulatedMicrophone({ now: Date.now, fallback: script })
  desk = testDesk(
    mic,
    microphoneOwner(),
    { max, maxMs: 180_000 },
    undefined,
    SPEAK_SHAPE
  )
  speak = speakPort({ phone: () => desk.phone })
  fake.phone = speak
}

/** The phone's own, as the page asks it. */
const speakNow = (): ReturnType<typeof speakPort> => {
  if (speak === null) throw new Error("no phone yet")
  return speak
}

const Sheet = (): JSX.Element => {
  const [isOpen, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(!isOpen)}>
        The sheet
      </button>
      {isOpen && <SpeakNotices />}
    </>
  )
}

const Shell = (): JSX.Element => (
  <NoticeLayer>
    <SpeakNotices
      away={useLocation({ select: ({ pathname }) => pathname === "/lesson" })}
    />
    <Sheet />
    <Link to="/lesson">A lesson</Link>
    <Outlet />
    <Link to="/jobs">Today</Link>
    <Link to="/aph">Self</Link>
    <p data-testid="menu">{useSpeaking() ? "stays" : "as it was"}</p>
    <SpeakTab className={(isOn) => (isOn ? "on" : "off")} />
  </NoticeLayer>
)

const Card = (): JSX.Element => {
  useSpeakAbout("card:2027-w02-react:q1")
  return <p>A card</p>
}

async function open(path: string): Promise<void> {
  const root = createRootRoute({ component: Shell })
  const under = { getParentRoute: (): typeof root => root }
  render(
    <MemoryRouted
      initialTree={() =>
        root.addChildren([
          createRoute({ ...under, path: "/jobs" }),
          createRoute({ ...under, path: "/aph" }),
          createRoute({ ...under, path: "/jobs/brief/$outcomeId" }),
          createRoute({ ...under, path: "/lesson" }),
          createRoute({ ...under, path: "/quickfire", component: Card }),
        ])
      }
      initialPath={path}
    />
  )
  await act(() => vi.advanceTimersByTimeAsync(50))
}

const pass = (ms: number): Promise<unknown> =>
  act(() => vi.advanceTimersByTimeAsync(ms))
const tap = async (name: string): Promise<void> => {
  fireEvent.click(screen.getByRole("button", { name }))
  await pass(50)
}
const lines = (): ReadonlyArray<string> => desk.listed().map(({ line }) => line)

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("Speak, in the menu", () => {
  it("records about the page, and only its own tab changes", async () => {
    start()
    await open("/jobs/brief/mail-1")
    const tab = screen.getByRole("button", { name: "Speak a note" })
    expect(tab.textContent).toBe("Speak")
    expect(screen.getByTestId("menu").textContent).toBe("as it was")

    await tap("Speak a note")
    await pass(12_000)
    const stop = screen.getByRole("button", { name: "Stop, and keep the note" })
    expect(stop.textContent).toBe("0:12")
    expect(stop.className).toContain("on")
    expect(screen.getByTestId("menu").textContent).toBe("stays")

    await tap("Stop, and keep the note")
    expect(lines()).toEqual(["jobs:brief:mail-1"])
    expect(screen.getByRole("status").textContent).toBe(
      "Kept, at the end of its page."
    )
    expect(screen.getByTestId("menu").textContent).toBe("as it was")
  })

  it("stays about what it was begun on when the page changes", async () => {
    start()
    await open("/jobs/brief/mail-1")
    await tap("Speak a note")
    await pass(2_000)
    fireEvent.click(screen.getByText("Today"))
    await pass(2_000)
    await tap("Stop, and keep the note")
    await pass(700)
    expect(lines()).toEqual(["jobs:brief:mail-1"])

    await tap("Speak a note")
    await pass(2_000)
    await tap("Stop, and keep the note")
    expect(lines()).toEqual(["jobs", "jobs:brief:mail-1"])
  })

  it("is about what is open on the page, where the page says", async () => {
    start()
    await open("/quickfire")
    await tap("Speak a note")
    await pass(2_000)
    await tap("Stop, and keep the note")
    expect(lines()).toEqual(["practice:quickfire:card:2027-w02-react:q1"])
  })

  it("says at once that it heard nothing, and one tap says it again", async () => {
    start({ ...SPEAKING, level: 0 })
    await open("/jobs/brief/mail-1")
    await tap("Speak a note")
    await pass(3_000)
    await tap("Stop, and keep the note")
    expect(screen.getByRole("status").textContent).toContain(
      "I didn't hear anything. It's kept all the same."
    )
    await tap("Say it again")
    await pass(3_000)
    await tap("Stop, and keep the note")
    // Both are kept, the first no longer in the list's view, and the second
    // about what the first was.
    expect(desk.listed().map(({ line, standing }) => [line, standing])).toEqual(
      [
        ["jobs:brief:mail-1", undefined],
        ["jobs:brief:mail-1", "earlier"],
      ]
    )
  })

  it("goes by Self's or Clock's rule once talked on over one of them, and is still about what it was begun on (C3205)", async () => {
    start()
    await open("/jobs")
    await tap("Speak a note")
    await pass(1_000)
    fireEvent.click(screen.getByRole("link", { name: "Self" }))
    await pass(2_000)
    fireEvent.click(screen.getByRole("link", { name: "Today" }))
    await pass(2_000)
    await tap("Stop, and keep the note")
    await pass(700)
    await tap("Speak a note")
    await pass(2_000)
    await tap("Stop, and keep the note")
    // The next one, said on Jobs alone, is Jobs'.
    expect(lines()).toEqual(["jobs", "self:over:jobs"])
  })

  it("counts down the last of its three minutes, keeps it, and a stop a moment late starts nothing", async () => {
    start()
    await open("/jobs")
    await tap("Speak a note")
    await pass(164_000)
    expect(screen.getByRole("button", { name: /^Stop/ }).textContent).toBe(
      "2:44"
    )
    await pass(6_000)
    expect(screen.getByRole("button", { name: /^Stop/ }).textContent).toBe(
      "10s left"
    )
    await pass(10_000)
    expect(screen.getByRole("status").textContent).toContain(
      "That's three minutes, the longest a note can be. Kept"
    )
    await tap("Speak a note")
    expect(screen.queryByRole("button", { name: /^Stop/ })).toBeNull()
    expect(lines()).toEqual(["jobs"])
    await pass(2_000)
    await tap("Speak a note")
    await pass(2_000)
    await tap("Stop, and keep the note")
    expect(lines()).toEqual(["jobs", "jobs"])
    expect(screen.getByRole("status").textContent).not.toContain("three")
  })

  it("takes a second tap on Stop as the first one's, and a later one as a new note", async () => {
    start()
    await open("/jobs")
    await tap("Speak a note")
    await pass(2_000)
    await tap("Stop, and keep the note")
    await pass(200)
    await tap("Speak a note")
    expect(screen.queryByRole("button", { name: /^Stop/ })).toBeNull()
    await pass(600)
    await tap("Speak a note")
    expect(screen.getByRole("button", { name: /^Stop/ })).toBeTruthy()
    expect(lines()).toEqual(["jobs"])
  })

  it("still says a silent note was, after a late stop, and says it again at once", async () => {
    start({ ...SPEAKING, level: 0 })
    await open("/jobs")
    await tap("Speak a note")
    await pass(180_500)
    await tap("Speak a note")
    expect(screen.getByRole("status").textContent).toContain(
      "I didn't hear anything."
    )
    await tap("Say it again")
    await pass(2_000)
    await tap("Stop, and keep the note")
    expect(lines()).toHaveLength(2)
  })

  it("says nothing of its time where it ended just before, and takes the next tap", async () => {
    start()
    await open("/jobs")
    await tap("Speak a note")
    await pass(179_100)
    act(() => desk.phone.pattern.leave())
    await pass(50)
    expect(screen.getByRole("status").textContent).not.toContain("three")
    await tap("Speak a note")
    expect(screen.getByRole("button", { name: /^Stop/ })).toBeTruthy()
  })

  it("says why where there is no room, and records nothing", async () => {
    start(SPEAKING, 1)
    await open("/jobs")
    await tap("Speak a note")
    await pass(2_000)
    await tap("Stop, and keep the note")
    await pass(700)
    expect(screen.queryByText(/no room for another/)).toBeNull()

    await tap("Speak a note")
    expect(screen.getByText(/no room for another/)).toBeTruthy()
    expect(screen.queryByText("0:00")).toBeNull()
    expect(lines()).toHaveLength(1)
  })

  it("ends, kept and said so, where there is no menu to stop it", async () => {
    start()
    await open("/jobs")
    await tap("Speak a note")
    await pass(2_000)
    fireEvent.click(screen.getByText("A lesson"))
    await pass(50)
    expect(desk.phone.pattern.getSnapshot().take.kind).toBe("idle")
    expect(lines()).toEqual(["jobs"])
    expect(screen.getByRole("status").textContent).toBe(
      "Kept, at the end of its page."
    )
  })

  it("starts one asked for outside the app where the page has the menu, and none over a lesson", async () => {
    start()
    await open("/lesson")
    act(() => speakNow().begin("practice:not-today"))
    await pass(1_000)
    expect(desk.phone.pattern.getSnapshot().take.kind).toBe("idle")
    fireEvent.click(screen.getByText("Today"))
    await pass(50)
    act(() => speakNow().begin("practice:not-today"))
    await pass(1_000)
    expect(desk.phone.pattern.getSnapshot().take.kind).toBe("recording")
  })

  it("ends, and is kept, as the shell itself goes; not as an open sheet does", async () => {
    start()
    await open("/jobs")
    await tap("The sheet")
    await tap("Speak a note")
    await pass(2_000)
    await tap("The sheet")
    expect(desk.phone.pattern.getSnapshot().take.kind).toBe("recording")
    cleanup()
    await pass(50)
    expect(lines()).toEqual(["jobs"])
  })

  it("steps aside at the next tap where it heard nothing, the note kept", async () => {
    start({ ...SPEAKING, level: 0 })
    await open("/jobs")
    await tap("Speak a note")
    await pass(3_000)
    await tap("Stop, and keep the note")
    expect(screen.getByRole("status")).toBeTruthy()
    await tap("The sheet")
    expect(screen.queryByRole("status")).toBeNull()
    expect(lines()).toEqual(["jobs"])
  })

  it("says it once, over what is in front, and not again once closed", async () => {
    start()
    await open("/jobs")
    await tap("The sheet")
    await tap("Speak a note")
    await pass(3_000)
    await tap("Stop, and keep the note")
    expect(screen.getAllByRole("status")).toHaveLength(1)
    await tap("The sheet")
    expect(screen.getAllByRole("status")).toHaveLength(1)
    await tap("Dismiss")
    await tap("The sheet")
    expect(screen.queryByRole("status")).toBeNull()
    await tap("The sheet")
    expect(screen.queryByRole("status")).toBeNull()
  })

  it("says why it can't be said again with no room to keep it", async () => {
    start({ ...SPEAKING, level: 0 }, 1)
    await open("/jobs")
    await tap("Speak a note")
    await pass(3_000)
    await tap("Stop, and keep the note")
    expect(screen.getByRole("status").textContent).toContain(
      "I didn't hear anything. It's kept all the same."
    )
    await tap("Say it again")
    expect(screen.getByText(/no room for another/)).toBeTruthy()
    expect(desk.phone.pattern.getSnapshot().take.kind).toBe("idle")
    await tap("Dismiss")
    expect(screen.queryByRole("status")).toBeNull()
    expect(lines()).toHaveLength(1)
  })

  it("says what the microphone refused", async () => {
    start({ ...SPEAKING, open: { kind: "refuse", reason: "busy", ms: 0 } })
    await open("/jobs")
    await tap("Speak a note")
    expect(screen.getByRole("status").textContent).toContain(
      "Another app is using the microphone."
    )
    expect(lines()).toEqual([])
  })
})
