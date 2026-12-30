/**
 * @vitest-environment jsdom
 *
 * #4269: Studio's Feedback page shows every phone's notes, as home gives
 * them, with this phone's that home doesn't list yet; and says there are
 * none only once home was heard.
 */
import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import {
  createHeldPlayer,
  episodeFeedback,
  FEEDBACK_WORDS,
} from "@/lib/episode-feedback"
import { FEEDS } from "@/lib/feeds"
import type { Pairing } from "@/lib/home-link"
import type { Asked } from "@/lib/home-link/while-busy"
import { FRESH_MS } from "@/lib/pull-refresh/policy"

const link = vi.hoisted(
  (): {
    now: Pairing
    ask: (feed: string) => Promise<Asked>
    listeners: Set<() => void>
  } => ({
    now: { kind: "paired", id: "p1" },
    ask: (): Promise<Asked> => Promise.resolve({ kind: "unreachable" }),
    listeners: new Set(),
  })
)

vi.mock("@/lib/home-link", async (original) => ({
  ...(await original<object>()),
  pairing: (): Pairing => link.now,
  homeLink: (): object => ({
    subscribe: (listener: () => void): (() => void) => {
      link.listeners.add(listener)
      return () => link.listeners.delete(listener)
    },
  }),
}))
vi.mock("@/lib/home-link/episode-notes-read", () => ({
  askEpisodeNotes: (feed: string): Promise<Asked> => link.ask(feed),
}))

const { homeNotes, notesAnswered, wasHeard } =
  await import("@/lib/episode-feedback/home-notes")
const { EpisodeNote, FeedbackNotes } =
  await import("@/components/studio/episode-feedback")

const NOTE = {
  episode: "2026-12-20",
  atMs: 134_000,
  writtenAt: "2026-12-22T09:00:00.000Z",
}
const NONE = "No feedback yet."

const answers =
  (notes: ReadonlyArray<object>) =>
  (feed: string): Promise<Asked> =>
    Promise.resolve({
      kind: "answered",
      answer: {
        status: 200,
        body: JSON.stringify({ notes: feed === "call" ? notes : [] }),
      },
    })

// Each opens a screen a while after the last, so it reads home.
let now = Date.now()
const later = (): void => {
  now += FRESH_MS
  vi.spyOn(Date, "now").mockReturnValue(now)
}
beforeEach(later)
afterEach(cleanup)

it("says it is looking, then why it can't, and none only once home says so", async () => {
  let answer: (asked: Asked) => void = () => undefined
  link.ask = (): Promise<Asked> =>
    new Promise((resolve) => {
      answer = resolve
    })
  const page = render(<FeedbackNotes none={NONE} />)
  expect(screen.getByText(FEEDBACK_WORDS.reading)).toBeTruthy()
  await vi.waitFor(() => {
    answer({ kind: "unreachable" })
    expect(screen.getByText(FEEDBACK_WORDS.noneHere.away)).toBeTruthy()
  })
  expect(screen.queryByText(NONE)).toBeNull()
  page.unmount()
  // Home answering with nothing this phone can read is no "none" either.
  link.ask = (): Promise<Asked> =>
    Promise.resolve({ kind: "answered", answer: { status: 500, body: "" } })
  const unread = render(<FeedbackNotes none={NONE} />)
  await vi.waitFor(() => {
    expect(homeNotes.ended()?.passed).toHaveLength(FEEDS.length)
  })
  expect(screen.getByText(FEEDBACK_WORDS.noneHere.away)).toBeTruthy()
  expect(screen.queryByText(NONE)).toBeNull()
  unread.unmount()
  link.ask = answers([])
  render(<FeedbackNotes none={NONE} />)
  expect(await screen.findByText(NONE)).toBeTruthy()
})

it("says after an unpair why the other phone's notes are gone, not only that there are none", async () => {
  const was = link.now
  link.now = { kind: "unpaired" }
  render(<FeedbackNotes none={NONE} />)
  expect(screen.getByText(NONE)).toBeTruthy()
  expect(screen.getByText(FEEDBACK_WORDS.noneHere.unpaired)).toBeTruthy()
  // Its read ends as unpaired, before the pairing is back.
  await new Promise((resolve) => setTimeout(resolve, 0))
  link.now = was
})

it("lists the other phone's note beside this phone's, each saying where it is", async () => {
  episodeFeedback.keep({
    ...NOTE,
    id: "mine",
    feed: "call",
    categories: ["pacing"],
  })
  link.ask = answers([
    {
      ...NOTE,
      id: "theirs",
      categories: ["tooLong"],
      take: null,
      writtenAt: "2026-12-22T10:00:00.000Z",
      storedAt: "2026-12-22T10:01:00.000Z",
    },
  ])
  render(<FeedbackNotes none={NONE} />)
  await screen.findByText(/Too long/)
  const rows = screen.getAllByRole("listitem").map((row) => row.textContent)
  expect(rows).toHaveLength(2)
  expect(rows[0]).toMatch(/Too long.*Only on home · Since /)
  expect(rows[1]).toMatch(/Pacing/)
  expect(rows[1]).toContain("Only on this phone · It goes home on its own.")
})

it("counts an episode's notes as all there are only once home was heard on its feed", () => {
  const passed = [{ page: "report", kind: "unreadable" }] as const
  expect(wasHeard(null, "call")).toBe(false)
  expect(wasHeard({ kind: "away", passed: [], lacks: [] }, "call")).toBe(false)
  expect(wasHeard({ kind: "read", passed, lacks: [] }, "call")).toBe(true)
  expect(wasHeard({ kind: "read", passed, lacks: [] }, "report")).toBe(false)
  expect(wasHeard({ kind: "read", passed, lacks: [] })).toBe(false)
  expect(
    wasHeard({
      kind: "read",
      passed: [{ page: "call", kind: "older" }],
      lacks: [],
    })
  ).toBe(true)
  expect(wasHeard({ kind: "unpaired", passed: [], lacks: [] })).toBe(true)
})

it("says home keeps more than this phone can show, never none", async () => {
  link.now = { kind: "paired", id: "p2" }
  link.ask = answers([
    { ...NOTE, id: "later", categories: ["a word a later build has"] },
  ])
  render(<FeedbackNotes none={NONE} />)
  expect(await screen.findByText(FEEDBACK_WORDS.more(1))).toBeTruthy()
  expect(screen.queryByText(NONE)).toBeNull()
  cleanup()
  // Away from home next: why, and still what it can't show.
  later()
  link.ask = (): Promise<Asked> => Promise.resolve({ kind: "unreachable" })
  render(<FeedbackNotes none={NONE} />)
  expect(await screen.findByText(FEEDBACK_WORDS.home.away)).toBeTruthy()
  expect(screen.getByText(FEEDBACK_WORDS.more(1))).toBeTruthy()
  expect(screen.queryByText(NONE)).toBeNull()
})

it("counts under a video what this phone can't show, on that episode alone", async () => {
  link.now = { kind: "paired", id: "p3" }
  const given = answers([
    { ...NOTE, id: "read", categories: ["pacing"], storedAt: NOTE.writtenAt },
    { ...NOTE, id: "later", categories: ["a word a later build has"] },
  ])
  link.ask = (feed): Promise<Asked> => given(feed === "report" ? "call" : "")
  const player = createHeldPlayer({ onPause: false, newId: () => "id" })
  const under = (episode: string): ReturnType<typeof render> =>
    render(<EpisodeNote feed="report" episode={episode} player={player} />)
  const page = under(NOTE.episode)
  expect(
    await screen.findByText(FEEDBACK_WORDS.onThis(1, 1, true))
  ).toBeTruthy()
  page.unmount()
  under("2026-12-21")
  expect(
    await screen.findByText(FEEDBACK_WORDS.onThis(0, 0, true))
  ).toBeTruthy()
})

it("doesn't know what home holds of a note until the pairing is read, and says so again then (PO1)", () => {
  link.now = { kind: "reading" }
  expect(notesAnswered()).toBeNull()
  link.now = { kind: "unpaired" }
  expect(notesAnswered()).toEqual({ held: new Set(), refused: new Set() })
  link.now = { kind: "paired", id: "p1" }
  expect(notesAnswered()).not.toBeNull()
  link.now = { kind: "reading" }
  link.ask = (): Promise<Asked> => Promise.resolve({ kind: "unreachable" })
  render(<FeedbackNotes none={NONE} />)
  const row = (): string | undefined =>
    screen
      .getAllByRole("listitem")
      .find((each) => each.textContent.includes("Pacing"))?.textContent
  expect(row()).toContain("Checking")
  act(() => {
    link.now = { kind: "paired", id: "p4" }
    for (const listener of link.listeners) listener()
  })
  expect(row()).toContain("Only on this phone · It goes home on its own.")
})

it("says every note waits on this phone where home keeps none on any feed yet", async () => {
  link.now = { kind: "paired", id: "p5" }
  link.ask = (): Promise<Asked> =>
    Promise.resolve({ kind: "answered", answer: { status: 404, body: "" } })
  render(<FeedbackNotes none={NONE} />)
  expect(await screen.findByText(FEEDBACK_WORDS.home.older)).toBeTruthy()
  expect(screen.getByRole("listitem").textContent).toContain(
    "It goes home once home runs a newer version."
  )
})
