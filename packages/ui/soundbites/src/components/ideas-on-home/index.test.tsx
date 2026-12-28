import type { BundleTakes } from "@some-ui/voice-capture"
import { ONE_TAKE, TAKE_WORDS } from "@some-ui/voice-capture"
import { simulatedPattern } from "@some-ui/voice-capture/testing"
import { IdeasOnHome } from "@soundbites/components/ideas-on-home"
import { bundleTakesOf } from "@soundbites/fixtures"
import type { HomeIdea, HomeLists } from "@soundbites/lib/idea/on-home"
import type { IdeasHome } from "@soundbites/lib/idea/on-home-runtime"
import { keptIdeaStore } from "@soundbites/lib/idea/store"
import { STUDIO_WORDS } from "@soundbites/lib/studio/words"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

const W = STUDIO_WORDS.onHome
const L = STUDIO_WORDS.lists

const IDEA: HomeIdea = {
  id: "i1",
  createdAt: "2026-11-01T09:00:00.000Z",
  revision: 1,
  sentAt: "2026-11-01T09:10:00.000Z",
  title: "Why the mic clips",
  topic: "Studio",
  format: "short",
  keywords: ["voice"],
  questions: 1,
  answers: [
    {
      question: "what",
      note: "t1",
      typed: null,
      heard: {
        text: "The mic clips when I shout",
        heardAt: "2026-11-01T09:12:00.000Z",
      },
      setAside: false,
    },
    {
      question: "takeaway",
      note: null,
      typed: "Keep the phone a hand away.",
      heard: null,
      setAside: false,
    },
  ],
  furnishing: false,
  setAside: false,
}

const LISTS: HomeLists = { topics: ["Studio"], keywords: ["voice"] }

function home(more: Partial<IdeasHome> = {}): IdeasHome {
  return {
    idea: () => Promise.resolve({ kind: "older" }),
    ideas: () =>
      Promise.resolve({
        kind: "read",
        value: { ideas: [IDEA], more: false },
      }),
    lists: () => Promise.resolve({ kind: "read", value: LISTS }),
    furnish: (_id, furnishing) =>
      Promise.resolve({ kind: "written", value: furnishing }),
    setAside: () => Promise.resolve({ kind: "written", value: null }),
    entry: (list, name, listed) =>
      Promise.resolve({
        kind: "written",
        value: {
          ...LISTS,
          [list]: listed
            ? [...LISTS[list], name]
            : LISTS[list].filter((each) => each !== name),
        },
      }),
    ...more,
  }
}

const settle = (): Promise<void> => act(() => Promise.resolve())

const NO_TAKES: ReturnType<BundleTakes["takes"]["getSnapshot"]> = []

/**
 * Ideas on home with idea i1 kept on this phone as sent, its first answer
 * said again and waiting (#2579). `setsAside`: how the set-aside answers.
 */
async function sayAgainOnScreen(setsAside = true): Promise<{
  simulated: ReturnType<typeof simulatedPattern>
  setAside: ReturnType<typeof vi.fn>
  openInMyData: ReturnType<typeof vi.fn>
  tap: ReturnType<typeof vi.spyOn>
}> {
  localStorage.clear()
  keptIdeaStore().keep(() => [
    {
      id: "i1",
      at: IDEA.createdAt,
      questions: 1,
      answers: [
        {
          question: "what",
          versions: [],
          takes: [{ at: IDEA.createdAt, take: "t1" }],
        },
        {
          question: "takeaway",
          versions: [
            {
              at: IDEA.createdAt,
              how: "typed",
              words: "Keep the phone a hand away.",
            },
          ],
        },
      ],
      passed: [],
      about: {
        title: IDEA.title,
        topic: "Studio",
        keywords: ["voice"],
        format: "short",
      },
      sent: [IDEA.sentAt],
    },
  ])
  const simulated = simulatedPattern({
    options: { ...ONE_TAKE, send: "on-confirm" },
  })
  const tap = vi.spyOn(simulated.pattern, "tap")
  const setAside = vi.fn(() => setsAside)
  const openInMyData = vi.fn()
  render(
    <IdeasOnHome
      home={home()}
      redo={{
        takes: bundleTakesOf(simulated),
        setAside,
        setAsideWaiting: setAside,
      }}
      openInMyData={openInMyData}
      pair={null}
    />
  )
  await settle()
  fireEvent.click(screen.getByRole("button", { name: /Why the mic clips/ }))
  // Only the said answer offers it, and nothing waits to send yet.
  const again = screen.getAllByRole("button", { name: /^Say “/ })
  expect(again).toHaveLength(1)
  expect(screen.queryByRole("button", { name: W.sendAgain })).toBeNull()
  fireEvent.click(again[0]!)
  // A take kept for it waits on the phone, until Send it again.
  act(() => {
    simulated.store.ports.keep(
      { blob: new Blob(["v"]), durationMs: 2_000, mimeType: "audio/webm" },
      "idea:i1:what",
      null,
      () => undefined
    )
  })
  expect(screen.getByText(W.saidAgain)).toBeTruthy()
  return { simulated, setAside, openInMyData, tap }
}

describe("Ideas on home (ST26 c)", () => {
  it("lists home's ideas by subject, opens one with home's words, and marks it still furnishing", async () => {
    const furnish = vi.fn(home().furnish)
    render(<IdeasOnHome home={home({ furnish })} pair={null} />)
    await settle()
    expect(screen.getByRole("heading", { name: /Studio/ })).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: /Why the mic clips/ }))
    expect(screen.getByText("The mic clips when I shout")).toBeTruthy()
    expect(screen.getByText("Keep the phone a hand away.")).toBeTruthy()
    // The said answer's take isn't on this phone's desk.
    expect(screen.getByText(W.onlyOnHome)).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: W.furnish }))
    await settle()
    expect(furnish).toHaveBeenCalledWith("i1", true)
    expect(screen.getByRole("button", { name: W.furnishing })).toBeTruthy()
    expect(screen.getByText(W.notice.furnishing)).toBeTruthy()
  })

  it("offers Delete… on a said answer, which opens My data on its recording, and says when one was deleted (#2579)", async () => {
    const openInMyData = vi.fn()
    const deleted: HomeIdea = {
      ...IDEA,
      id: "i2",
      title: "A deleted answer",
      answers: [
        { ...IDEA.answers[0]!, deletedAt: "2026-11-04T10:00:00.000Z" },
        IDEA.answers[1]!,
      ],
    }
    const aside: HomeIdea = {
      ...IDEA,
      id: "i3",
      title: "A set-aside answer",
      answers: [
        { ...IDEA.answers[0]!, note: "t3", heard: null, setAside: true },
      ],
    }
    const ideas: IdeasHome["ideas"] = () =>
      Promise.resolve({
        kind: "read",
        value: { ideas: [IDEA, deleted, aside], more: false },
      })
    render(
      <IdeasOnHome
        home={home({ ideas })}
        openInMyData={openInMyData}
        pair={null}
      />
    )
    await settle()
    fireEvent.click(screen.getByRole("button", { name: /Why the mic clips/ }))
    const remove = screen.getAllByRole("button", {
      name: /^Delete your take for/,
    })
    expect(remove).toHaveLength(1)
    fireEvent.click(remove[0]!)
    expect(openInMyData).toHaveBeenCalledWith("t1")

    fireEvent.click(screen.getByRole("button", { name: W.back }))
    await settle()
    fireEvent.click(screen.getByRole("button", { name: /A deleted answer/ }))
    expect(screen.getByText(/You deleted this take for good on/)).toBeTruthy()
    expect(screen.queryByText("The mic clips when I shout")).toBeNull()
    expect(
      screen.queryByRole("button", { name: /^Delete your take for/ })
    ).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: W.back }))
    await settle()
    fireEvent.click(screen.getByRole("button", { name: /A set-aside answer/ }))
    fireEvent.click(
      screen.getByRole("button", { name: /^Delete your take for/ })
    )
    expect(openInMyData).toHaveBeenLastCalledWith("t3")
  })

  it("stops what it played once the idea is left", async () => {
    const { pattern } = simulatedPattern()
    const stopPlaying = vi.spyOn(pattern, "stopPlaying")
    const takes: BundleTakes = {
      pattern,
      takes: { getSnapshot: () => NO_TAKES, subscribe: () => () => undefined },
      discard: () => true,
      drop: () => undefined,
      release: () => true,
    }
    render(<IdeasOnHome home={home()} takes={takes} pair={null} />)
    await settle()
    fireEvent.click(screen.getByRole("button", { name: /Why the mic clips/ }))
    expect(stopPlaying).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: W.back }))
    expect(stopPlaying).toHaveBeenCalledTimes(1)
  })

  it("says a said answer again on this phone, sends the idea again with it, and shows the new take until home has it (#2579)", async () => {
    const { simulated, setAside, openInMyData, tap } = await sayAgainOnScreen()
    expect(tap).toHaveBeenCalledWith("idea:i1:what", null)
    fireEvent.click(screen.getByRole("button", { name: W.sendAgain }))
    expect(screen.getByText(W.notice.sentAgain)).toBeTruthy()
    expect(setAside).toHaveBeenCalledWith(["t1"], expect.any(String))
    const [redo] = simulated.store.getSnapshot()
    const [kept] = keptIdeaStore().list() ?? []
    expect(kept?.answers[0]?.takes?.map((each) => each.take)).toEqual([
      "t1",
      redo?.id,
    ])
    expect(kept?.sent).toHaveLength(2)
    expect(screen.queryByRole("button", { name: W.sendAgain })).toBeNull()
    // Home's last read still names t1: the answer shows the new take, plays
    // it from the phone's desk, and offers no Delete… (not on home yet).
    expect(screen.getByText(W.answerSentAgain)).toBeTruthy()
    expect(screen.queryByText("The mic clips when I shout")).toBeNull()
    expect(
      screen.queryByRole("button", { name: /^Delete your take for/ })
    ).toBeNull()
    const play = vi.spyOn(simulated.pattern, "play")
    fireEvent.click(screen.getByRole("button", { name: TAKE_WORDS.play }))
    expect(play).toHaveBeenCalledWith(redo?.id)
    expect(openInMyData).not.toHaveBeenCalled()
    localStorage.clear()
  })

  it("says the new take hasn't started home when the send again was cut short (#2804)", async () => {
    const { setAside } = await sayAgainOnScreen(false)
    fireEvent.click(screen.getByRole("button", { name: W.sendAgain }))
    expect(setAside).toHaveBeenCalled()
    expect(screen.getByText(W.notice.sentAgainPartly)).toBeTruthy()
    expect(screen.getByText(W.answerSentAgainWaiting)).toBeTruthy()
    // Kept in the idea, it is no draft: nothing offers to send it again.
    expect(screen.queryByRole("button", { name: W.sendAgain })).toBeNull()
    localStorage.clear()
  })

  it("groups by keyword and sorts by title when asked", async () => {
    render(<IdeasOnHome home={home()} pair={null} />)
    await settle()
    fireEvent.click(screen.getByRole("button", { name: W.groups.keyword }))
    expect(screen.getByRole("heading", { name: /voice/ })).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: W.sorts.title }))
    expect(
      screen
        .getByRole("button", { name: W.sorts.title })
        .getAttribute("aria-pressed")
    ).toBe("true")
  })

  it("says why there is nothing when home can't be reached, and asks again on Try again", async () => {
    const ideas = vi.fn(() => Promise.resolve({ kind: "away" as const }))
    render(<IdeasOnHome home={home({ ideas })} pair={null} />)
    await settle()
    expect(screen.getByText(W.away)).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: W.readAgain }))
    await settle()
    expect(ideas).toHaveBeenCalledTimes(2)
  })

  it("edits the lists: adds an entry home takes, and takes one off", async () => {
    const entry = vi.fn(home().entry)
    render(<IdeasOnHome home={home({ entry })} initialLists pair={null} />)
    await settle()
    fireEvent.change(screen.getByLabelText(L.newKeyword), {
      target: { value: "phone" },
    })
    fireEvent.click(screen.getAllByRole("button", { name: L.add })[1]!)
    await settle()
    expect(entry).toHaveBeenCalledWith("keywords", "phone", true)
    expect(screen.getByText("phone")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: L.remove("Studio") }))
    await settle()
    expect(entry).toHaveBeenCalledWith("topics", "Studio", false)
  })
})
