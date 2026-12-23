/**
 * @vitest-environment jsdom
 *
 * #4269: Studio's Feedback page shows every phone's notes, as home gives
 * them, with this phone's that home doesn't list yet; and says there are
 * none only once home was heard.
 */
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import { episodeFeedback, FEEDBACK_WORDS } from "@/lib/episode-feedback"
import { FEEDS } from "@/lib/feeds"
import type { Pairing } from "@/lib/home-link"
import type { Asked } from "@/lib/home-link/while-busy"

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

const { homeNotes, wasHeard } =
  await import("@/lib/episode-feedback/home-notes")
const { FeedbackNotes } = await import("@/components/studio/episode-feedback")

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
    expect(screen.getByText(FEEDBACK_WORDS.home.away)).toBeTruthy()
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
  expect(screen.getByText(FEEDBACK_WORDS.home.away)).toBeTruthy()
  expect(screen.queryByText(NONE)).toBeNull()
  unread.unmount()
  link.ask = answers([])
  render(<FeedbackNotes none={NONE} />)
  expect(await screen.findByText(NONE)).toBeTruthy()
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
  expect(wasHeard({ kind: "away", passed: [] }, "call")).toBe(false)
  expect(wasHeard({ kind: "read", passed }, "call")).toBe(true)
  expect(wasHeard({ kind: "read", passed }, "report")).toBe(false)
  expect(wasHeard({ kind: "read", passed })).toBe(false)
  expect(
    wasHeard({ kind: "read", passed: [{ page: "call", kind: "older" }] })
  ).toBe(true)
  expect(wasHeard({ kind: "unpaired", passed: [] })).toBe(true)
})
