import { microphoneOwner, ShelfFullError } from "@some-ui/voice-capture"
/**
 * @vitest-environment jsdom
 *
 * NM1 on the screen: from the pause until the note is kept or put away,
 * nothing here moves the note or the file, whatever the take on it is doing.
 */
import type { SimulatedMicrophone } from "@some-ui/voice-capture/testing"
import { simulatedMicrophone } from "@some-ui/voice-capture/testing"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type * as VideoNotesModule from "@/lib/episode-feedback/video-notes"
import type { VideoNotes, Working } from "@/lib/episode-feedback/video-notes"
import { VIDEO_NOTES_WORDS as WORDS } from "@/lib/episode-feedback/video-notes"
import { createVideoNotes } from "@/lib/episode-feedback/video-notes/runtime"
import { patternPort } from "@/lib/takes-desk"
import type { TestDesk } from "@/lib/takes-desk/__tests__/desk"
import { testDesk } from "@/lib/takes-desk/__tests__/desk"
import { VideoNotesScreen } from "@/components/studio/video-notes"

const fakes = vi.hoisted((): { takes: unknown } => ({ takes: null }))
vi.mock("@/lib/episode-feedback/video-notes", async (actual) => ({
  ...(await actual<typeof VideoNotesModule>()),
  videoNoteTakes: (): unknown => fakes.takes,
}))

const AT = 163

let mic: SimulatedMicrophone
let desk: TestDesk

const pass = async (ms = 0): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

/** The screen on a ten-minute podcast with one note at 5:31. */
function podcast(): { notes: VideoNotes; stored: () => Working } {
  let stored: Working = { kind: "empty" }
  const notes = createVideoNotes({
    store: {
      read: () => stored,
      write: (working) => {
        stored = working
        return true
      },
      keep: (_before, next) => {
        stored = next
        return "kept"
      },
    },
    takes: {
      listed: () => desk.phone.takes.getSnapshot(),
      clips: () => new Map(),
      audio: () => Promise.resolve(null),
      clear: () => undefined,
    },
    report: () => undefined,
    share: () => Promise.resolve({ status: "succeeded", value: "cancelled" }),
    address: { open: () => "blob:podcast", close: () => undefined },
    now: () => new Date("2026-12-23T17:35:28Z"),
  })
  notes.pick(
    Object.assign(new Blob(["a"], { type: "audio/mpeg" }), { name: "talk.mp3" })
  )
  notes.keep({
    kind: "open",
    id: "earlier",
    atMs: 331_000,
    picked: ["voice"],
    refused: null,
  })
  return { notes, stored: () => stored }
}

/** The page's `<audio>`, which jsdom doesn't play: it stands where it is told. */
function podcastElement(): HTMLAudioElement {
  const element = document.querySelector("audio")
  if (element === null) throw new Error("the screen has the podcast")
  Object.defineProperty(element, "duration", { value: 600 })
  element.pause = (): void => {
    element.dispatchEvent(new Event("pause"))
  }
  fireEvent.loadedMetadata(element)
  return element
}

const bar = (): HTMLElement => screen.getByRole("slider")
const stripBar = (): HTMLElement =>
  screen.getByRole("button", { name: WORDS.bar(1, 331_000) })

/** Speaks for three seconds, the screen brushed as it does, and stops. */
async function speak(element: HTMLAudioElement): Promise<void> {
  const { pattern } = desk.phone
  fireEvent.click(screen.getByText(/tap to talk/i))
  await pass(3_000)
  expect(pattern.getSnapshot().take.kind).toBe("recording")
  await brush(element)
  act(() => pattern.tap(pattern.getSnapshot().answers ?? ""))
  await pass()
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  mic = simulatedMicrophone({ now: Date.now })
  desk = testDesk(mic, microphoneOwner(), { max: 60, maxMs: 120_000 })
  fakes.takes = patternPort({ phone: () => desk.phone })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** Every way the screen has of moving the file, and the file moved by itself. */
async function brush(element: HTMLAudioElement): Promise<void> {
  fireEvent.change(bar(), { target: { value: "331000" } })
  fireEvent.click(stripBar())
  fireEvent.contextMenu(screen.getByText("talk.mp3"))
  expect(screen.queryByRole("menu")).toBeNull()
  act(() => {
    element.currentTime = 400
    element.dispatchEvent(new Event("seeked"))
    element.dispatchEvent(new Event("timeupdate"))
  })
  await pass()
  expect(screen.getByText(WORDS.at(AT * 1000))).toBeTruthy()
  expect(screen.getByText(WORDS.held("audio"))).toBeTruthy()
  expect(element.currentTime).toBe(AT)
  expect(bar()).toMatchObject({ value: String(AT * 1000), disabled: true })
}

describe("a note's moment, on a podcast (NM1)", () => {
  const paused = (): { element: HTMLAudioElement; stored: () => Working } => {
    const { notes, stored } = podcast()
    render(<VideoNotesScreen notes={notes} />)
    const element = podcastElement()
    act(() => {
      element.dispatchEvent(new Event("play"))
      element.currentTime = AT
      element.dispatchEvent(new Event("pause"))
    })
    return { element, stored }
  }

  it("holds from the pause until the note is kept, over a take speaking and said", async () => {
    const { element, stored } = paused()
    await brush(element)
    fireEvent.click(screen.getByText("Hard to read"))
    await brush(element)
    await speak(element)
    await brush(element)
    fireEvent.click(screen.getByText(WORDS.keep))
    const working = stored()
    expect(working.kind === "working" ? working.notes : []).toMatchObject([
      { atMs: AT * 1000, take: "n1", tags: ["hardToRead"] },
      { id: "earlier" },
    ])
  })
  it("holds when a full phone refuses the recording, so what is said again is kept there (#4259)", async () => {
    const { element, stored } = paused()
    const { put } = desk.shelf
    desk.shelf.put = (): Promise<never> => Promise.reject(new ShelfFullError())
    await speak(element)
    expect(desk.phone.takes.getSnapshot()).toEqual([])
    await brush(element)
    desk.shelf.put = put
    await speak(element)
    fireEvent.click(screen.getByText(WORDS.keep))
    const working = stored()
    expect(working.kind === "working" && working.notes[0]).toMatchObject({
      atMs: AT * 1000,
      take: "n2",
    })
  })

  it("moves once the note is put away, and takes a new moment only when asked", () => {
    const { element } = paused()
    fireEvent.click(screen.getByText(WORDS.cancel))
    fireEvent.click(stripBar())
    expect(element.currentTime).toBe(331)
    fireEvent.change(bar(), { target: { value: "250000" } })
    expect(element.currentTime).toBe(250)
    expect(screen.queryByText(WORDS.held("audio"))).toBeNull()
    // A brush with the menu open doesn't move what its pause took.
    fireEvent.contextMenu(screen.getByText("talk.mp3"))
    fireEvent.change(bar(), { target: { value: "331000" } })
    expect(element.currentTime).toBe(250)
    fireEvent.click(screen.getByRole("menuitem", { name: WORDS.menu.noteHere }))
    expect(screen.getByText(WORDS.at(250_000))).toBeTruthy()
    expect(bar()).toMatchObject({ disabled: true })
  })
})
