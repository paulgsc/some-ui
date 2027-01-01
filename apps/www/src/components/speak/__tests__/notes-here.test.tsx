/**
 * @vitest-environment jsdom
 *
 * The notes said on a page, as one line at its end (#4724): on a desk of the
 * app's own and a home that answers as it does to Takes. Nothing shows where
 * nothing was said; closed it is one line; opened it says what home heard;
 * let go, a note leaves the page and stays kept; and home, out of reach,
 * takes nothing away.
 */
import type { JSX } from "react"
import { MemoryRouted } from "@/test-support/memory-routed"
import { NoticeLayer } from "@some-ui/shared"
import type { LibraryRead, LibraryTake, TakesHome } from "@some-ui/soundbites"
import { microphoneOwner } from "@some-ui/voice-capture"
import { simulatedMicrophone, SPEAKING } from "@some-ui/voice-capture/testing"
import {
  createRootRoute,
  createRoute,
  Link,
  Outlet,
} from "@tanstack/react-router"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { screenRefreshers } from "@/lib/pull-refresh/refreshers"
import { saidAbout } from "@/lib/speak/said-about"
import type { TestDesk } from "@/lib/takes-desk/__tests__/desk"

import { NotesHere } from "@/components/speak/notes-here"

const fake = vi.hoisted(
  (): { phone: unknown; notes: unknown; passes: Set<() => void> } => ({
    passes: new Set(),
    phone: null,
    notes: null,
  })
)

vi.mock("@/lib/home-link/voice-copy", () => ({
  copyPasses: {
    subscribe: (told: () => void): (() => void) => {
      fake.passes.add(told)
      return () => void fake.passes.delete(told)
    },
  },
}))
vi.mock("@/lib/build-profile", async (actual) => ({
  ...(await actual<object>()),
  hasAudience: (): boolean => true,
}))
vi.mock("@/lib/speak", async (actual) => ({
  ...(await actual<object>()),
  phoneSpeak: (): unknown => fake.phone,
}))
vi.mock("@/lib/speak/here", async (actual) => ({
  ...(await actual<object>()),
  phoneNotesHere: (): unknown => fake.notes,
}))

const { SPEAK_SHAPE, SPOKEN_MAX, speakPort } = await import("@/lib/speak")
const { notesHere } = await import("@/lib/speak/here")
const { testDesk } = await import("@/lib/takes-desk/__tests__/desk")

const NOW = new Date(2027, 0, 1, 10, 30)

const atHome = (
  id: string,
  ref: string,
  text: string | null,
  rest: Partial<LibraryTake> = {}
): LibraryTake => ({
  id,
  of: "soundbite",
  ref,
  recordedAt: new Date(2026, 11, 31, 9, 5).toISOString(),
  storedAt: new Date(2026, 11, 31, 9, 6).toISOString(),
  size: 1,
  setAsideAt: null,
  heard:
    text === null
      ? null
      : { text, language: "en", model: "m", heardAt: "2026-12-31T17:07:00Z" },
  ...rest,
})

let desk: TestDesk
let answer: LibraryRead
let asked: Array<unknown>

const listing = (
  takes: ReadonlyArray<LibraryTake>,
  next: string | null = null
): LibraryRead => ({
  kind: "read",
  page: { takes, total: takes.length, matched: null, by: "newest", next },
})

const home: Pick<TakesHome, "takes"> = {
  takes: (_q, _wanted, _after, query) => {
    asked.push(query)
    return Promise.resolve(answer)
  },
}

const Shell = (): JSX.Element => (
  <NoticeLayer>
    <Outlet />
    <Link to="/jobs">Today</Link>
    <NotesHere />
  </NoticeLayer>
)

const pass = (ms: number): Promise<unknown> =>
  act(() => vi.advanceTimersByTimeAsync(ms))

async function open(path: string): Promise<void> {
  const root = createRootRoute({ component: Shell })
  const under = { getParentRoute: (): typeof root => root }
  render(
    <MemoryRouted
      initialTree={() =>
        root.addChildren([
          createRoute({ ...under, path: "/jobs" }),
          createRoute({ ...under, path: "/jobs/brief/$outcomeId" }),
        ])
      }
      initialPath={path}
    />
  )
  await pass(50)
}

/** Says a note about `subject` on the phone; its id. */
async function say(subject: string): Promise<string> {
  desk.phone.pattern.tap(subject)
  await pass(3_000)
  desk.phone.pattern.tap(subject)
  await pass(50)
  return desk.listed()[0]?.id ?? ""
}

const line = (): HTMLElement | null =>
  screen.queryByRole("button", { name: /note/, expanded: false })
const press = async (name: string | RegExp): Promise<void> => {
  fireEvent.click(screen.getByRole("button", { name }))
  await pass(50)
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  localStorage.clear()
  asked = []
  answer = listing([])
  desk = testDesk(
    simulatedMicrophone({ now: Date.now, fallback: SPEAKING }),
    microphoneOwner(),
    { max: SPOKEN_MAX, maxMs: 180_000 },
    undefined,
    SPEAK_SHAPE
  )
  const phone = speakPort({ phone: () => desk.phone })
  fake.phone = phone
  fake.notes = notesHere(phone, home)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("the notes said on a page", () => {
  it("are nothing where none was said, and one closed line as one is", async () => {
    answer = listing([atHome("other", "jobs", "Another page's.")])
    await open("/jobs/brief/mail-1")
    expect(screen.queryByRole("button")).toBeNull()

    await say("jobs:brief:mail-1")
    expect(line()?.textContent).toMatch(/^1 note, today 10:30/)
    expect(screen.queryByText("Play")).toBeNull()
  })

  it("say what home heard, newest first, and open closed on another page", async () => {
    answer = listing([
      atHome("h1", "jobs:brief:mail-1", "Ask for a later day."),
      atHome("h2", "jobs", "Show fewer of these."),
      atHome("h3", "direct", "An old one."),
    ])
    await open("/jobs/brief/mail-1")
    await say("jobs:brief:mail-1")
    await press(/2 notes, last today/)
    expect(
      screen.getAllByRole("listitem").map((each) => each.textContent)
    ).toEqual([
      expect.stringContaining("Only on this phone"),
      expect.stringContaining("“Ask for a later day.”"),
    ])

    fireEvent.click(screen.getByText("Today"))
    await pass(50)
    expect(line()?.textContent).toMatch(/^1 note, yesterday 9:05/)
  })

  it("read home once for every page, and again as one reaches home", async () => {
    await open("/jobs/brief/mail-1")
    expect(asked).toEqual([
      { kinds: ["soundbite"], about: null, sort: "newest" },
    ])
    fireEvent.click(screen.getByText("Today"))
    await pass(50)
    expect(asked).toHaveLength(1)

    const id = await say("jobs")
    answer = listing([atHome(id, "jobs", "Show fewer.")])
    desk.home.held(id)
    desk.phone.recount()
    await pass(50)
    expect(asked).toHaveLength(2)
    await press(/1 note/)
    expect(screen.getByText("“Show fewer.”")).toBeTruthy()
  })

  it("never say home hasn't heard one its answer didn't list", async () => {
    answer = { kind: "away" }
    await open("/jobs")
    const id = await say("jobs")
    desk.home.held(id)
    desk.phone.recount()
    await pass(50)
    await press(/1 note/)
    expect(screen.getByText(/^Home has this one/)).toBeTruthy()
    expect(screen.queryByText(/hasn't heard/)).toBeNull()
  })

  it("read again once this phone is in touch with home, after a read that failed", async () => {
    answer = { kind: "away" }
    await open("/jobs")
    answer = listing([atHome("h1", "jobs", "From the other phone.")])
    act(() => {
      for (const told of fake.passes) told()
    })
    await pass(50)
    expect(line()).toBeTruthy()
    act(() => {
      for (const told of fake.passes) told()
    })
    expect(asked).toHaveLength(2)
  })

  it("stop playing as their page goes, and take neither button while one is said", async () => {
    await open("/jobs")
    await say("jobs")
    await press(/1 note/)
    await press(/^Play/)
    expect(desk.phone.pattern.getSnapshot().playback.kind).toBe("playing")
    cleanup()
    expect(desk.phone.pattern.getSnapshot().playback.kind).toBe("quiet")

    await open("/jobs")
    await press(/1 note/)
    act(() => desk.phone.pattern.tap("jobs"))
    await pass(1_000)
    expect(screen.getByText("Let it go").closest("div")?.className).toContain(
      "invisible"
    )
  })

  it("offer no Play of one whose sound home let go", async () => {
    answer = listing([
      atHome("h1", "jobs", "Show fewer.", { status: "recording-let-go" }),
    ])
    await open("/jobs")
    await press(/1 note/)
    expect(screen.getByText("“Show fewer.”")).toBeTruthy()
    expect(screen.queryByText("Play")).toBeNull()
  })

  it("ask again for words still missing as the line is opened", async () => {
    answer = listing([atHome("h1", "jobs", null)])
    await open("/jobs")
    answer = listing([atHome("h1", "jobs", "Now heard.")])
    await press(/1 note/)
    expect(screen.getByText("“Now heard.”")).toBeTruthy()
    expect(asked).toHaveLength(2)
  })

  it("keep what the last read brought when home is out of reach", async () => {
    answer = listing([atHome("h1", "jobs", null)])
    await open("/jobs")
    answer = { kind: "away" }
    await press(/1 note/)
    expect(screen.getByText("Home hasn't heard this one yet.")).toBeTruthy()
  })

  it("leave the page let go, still kept, and not back from home's list", async () => {
    await open("/jobs")
    const id = await say("jobs")
    answer = listing([atHome(id, "jobs", "Show fewer.")])
    desk.home.held(id)
    desk.phone.recount()
    await pass(50)
    await press(/1 note/)
    await press(/^Let it go/)
    expect(line()).toBeNull()
    expect(screen.queryByText("“Show fewer.”")).toBeNull()
    expect(desk.listed().map((take) => [take.id, take.standing])).toEqual([
      [id, "set-aside"],
    ])
    // Its row makes room one day, and home's answer is as old as before.
    act(() => void desk.phone.letGo([id]))
    await pass(50)
    expect(line()).toBeNull()
  })

  it("say so where home heard no words, wherever the note is", async () => {
    await open("/jobs")
    const id = await say("jobs")
    answer = listing([atHome(id, "jobs", " ")])
    desk.home.held(id)
    desk.phone.recount()
    await pass(50)
    await press(/1 note/)
    expect(screen.getByText("Home heard no words in this one.")).toBeTruthy()
  })

  it("play, and stop", async () => {
    await open("/jobs")
    await say("jobs")
    await press(/1 note/)
    await press(/^Play/)
    await press(/^Stop the note/)
    expect(screen.getByRole("button", { name: /^Play/ })).toBeTruthy()
  })

  it("offer no Let it go on another phone's, and say when it can't play", async () => {
    answer = listing([atHome("h1", "jobs", "From the other phone.")], "more")
    await open("/jobs")
    await press(/1 note/)
    expect(screen.queryByText("Let it go")).toBeNull()
    expect(screen.getByText("Older ones may be in Takes")).toBeTruthy()
    // The desk asks home for one it lacks (`audioFrom`); this home has none.
    await press(/^Play/)
    expect(screen.getByRole("status").textContent).toMatch(/didn't play/)
    await press("Dismiss")
    fireEvent.click(screen.getByText("Today"))
    await pass(50)
    expect(screen.queryByRole("status")).toBeNull()
  })

  it("leave a note under way alone as the page with the line goes", async () => {
    await open("/jobs")
    desk.phone.pattern.tap("jobs")
    await pass(1_000)
    cleanup()
    await pass(1_000)
    expect(desk.phone.pattern.getSnapshot().take.kind).toBe("recording")
  })

  it("takes what it is about by one tap, says who reads it, and keeps the last word", async () => {
    answer = listing([
      atHome("a", "jobs", "a made up thought"),
      atHome("b", "self:over:jobs", "another one"),
      atHome("c", "jobs", "a wish", { fields: { saidAbout: "app" } }),
    ])
    await open("/jobs")
    await press(/note/)
    const choices = (): ReadonlyArray<string> =>
      screen
        .getAllByRole("radio")
        .map(
          (each) =>
            `${each.textContent}${each.getAttribute("aria-checked") === "true" ? "*" : ""}`
        )
    const reads = (text: RegExp): number => screen.queryAllByText(text).length
    expect(choices().filter((each) => each.endsWith("*"))).toEqual([
      "About the app*",
    ])
    expect(reads(/^Its words may go to your routines/)).toBe(1)
    expect(reads(/stay at home, unless it's about the app/)).toBe(1)
    expect(reads(/A clear wish may become a public issue/)).toBe(1)

    const tap = (note: number, name: string): void => {
      const group = screen.getAllByRole("radiogroup").at(note)
      if (group === undefined) throw new Error("no such note")
      fireEvent.click(within(group).getByRole("radio", { name }))
    }
    const at = screen
      .getAllByRole("listitem")
      .findIndex((each) => each.textContent.includes("another one"))
    tap(at, "About the app")
    expect(reads(/A clear wish may become a public issue/)).toBe(2)
    tap(at, "About this")
    expect(reads(/^From now on, its words stay at home/)).toBe(1)
    expect(saidAbout.owed().map(({ id, is }) => [id, is])).toEqual([
      ["b", "this"],
    ])

    // The same again is no news to home.
    const before = saidAbout.revision()
    tap(at, "About this")
    expect(saidAbout.revision()).toBe(before)

    // Home takes it, and says another phone's later word once asked again.
    const [word] = saidAbout.owed()
    act(() => saidAbout.took(word))
    expect(reads(/^From now on, its words stay at home/)).toBe(1)
    answer = listing([
      atHome("b", "self:over:jobs", "another one", {
        fields: { saidAbout: "app" },
      }),
    ])
    await act(() => screenRefreshers.checkAll())
    expect(choices()).toEqual(["About this", "About the app*"])
  })

  it("says so when the phone can't keep what a note is about", async () => {
    answer = listing([atHome("a", "jobs", "a made up thought")])
    await open("/jobs")
    await press(/note/)
    const full = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError")
      })
    fireEvent.click(screen.getByRole("radio", { name: "About the app" }))
    full.mockRestore()
    expect(screen.getByText(/couldn't keep what you said/)).toBeTruthy()
  })

  it("asks nothing of a note with no words, and doesn't guess at one home didn't list", async () => {
    answer = listing([atHome("a", "jobs", "")])
    await open("/jobs")
    await press(/note/)
    expect(screen.queryAllByRole("radio")).toEqual([])
    cleanup()

    answer = listing([])
    const id = await say("self:over:jobs")
    await open("/jobs")
    await press(/note/)
    const reads = (text: RegExp): number => screen.queryAllByText(text).length
    expect(reads(/stay at home, unless/), "not home yet").toBe(1)
    desk.home.held(id)
    act(() => desk.phone.recount())
    expect(reads(/If you said what it's about, home has that/)).toBe(1)
  })
})
