/**
 * @vitest-environment jsdom
 *
 * Jobs › Scout's jobs suggested by email (#4721): a row for each way one can
 * stand, what is in it a tap away, and the form for pasting one's posting
 * filled with what its email named.
 */

import type { ReactNode } from "react"
import type { Digest } from "@some-ui/job-desk"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { JobEvent } from "@/lib/jobs/model"

vi.mock("@/lib/build-profile", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  hasAudience: (audience: string): boolean => audience === "apk",
}))
vi.mock("@/lib/jobs", async () => {
  const { createJobsRuntime } = await import("@/lib/jobs/runtime")
  const { ports } = await import("@/lib/jobs/__tests__/fixture")
  const runtime = createJobsRuntime(ports())
  return { phoneJobs: (): typeof runtime => runtime }
})

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    search,
    params,
  }: {
    children: ReactNode
    to: string
    search?: Record<string, string>
    params?: Record<string, string>
  }): React.JSX.Element => (
    <a href={`${to}?${String(new URLSearchParams(search ?? params))}`}>
      {children}
    </a>
  ),
}))

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.resetModules()
})

const suggestion = (id: string, company: string): JobEvent => ({
  id,
  at: "2026-10-17T15:00:00Z",
  type: "suggested",
  company,
  title: "Backend Engineer",
  location: "Tacoma, WA",
  pay: null,
  board: "indeed",
  on: "2026-10-17",
  source: "mail",
})

/** One unread, one I already had, and one picked. */
async function heard(): Promise<void> {
  vi.useFakeTimers({ now: new Date("2026-10-18T22:00:00Z"), toFake: ["Date"] })
  const { phoneJobs } = await import("@/lib/jobs")
  const { digest } = await import("@/lib/jobs/__tests__/fixture")
  const ends = [
    ["mail-a", "unread", null],
    ["mail-b", "had", null],
    ["mail-c", "picked", "nor-0b77"],
  ] as const
  const answered: Digest = {
    ...digest("2026-10-18"),
    scouts: ends.map(([scoutId, end, pickId]) => ({
      scoutId,
      verdict: pickId === null ? "disagree" : "agree",
      note: `Said ${end}.`,
      pickId,
      rule: null,
      review: null,
      suggested: {
        end,
        read:
          pickId === null
            ? null
            : {
                link: "https://jobs.example.com/1",
                isCopy: false,
                isPlaceUnsure: false,
              },
      },
    })),
  }
  const jobs = phoneJobs()
  jobs.keeping.fetched([answered])
  jobs.keeping.merged(
    [
      suggestion("mail-a", "Alder Freight"),
      suggestion("mail-b", "Birch Ledger"),
      suggestion("mail-c", "Cedar Transit"),
    ],
    false,
    0
  )
}

describe("the jobs suggested by email", () => {
  it("shows a row for each way they stand, opening its jobs, and names none I had until I open it (C1896)", async () => {
    await heard()
    const { JobsScout } = await import("@/components/jobs/scout")
    render(<JobsScout />)
    expect(
      screen
        .getByRole("link", { name: /Couldn’t be read/ })
        .getAttribute("href")
    ).toBe("/jobs/scout?suggested=unread")
    expect(screen.getByRole("link", { name: /Picked for you/ })).toBeTruthy()
    expect(
      screen
        .getByRole("link", { name: /Already answered/ })
        .getAttribute("href")
    ).toBe("/jobs/scout?suggested=had")
    expect(screen.queryByText(/Birch Ledger|No longer open/)).toBeNull()
  })

  it("gives one that couldn't be read its search and the form, and no verdict", async () => {
    await heard()
    const { SuggestedList } = await import("@/components/jobs/suggested")
    render(<SuggestedList at="unread" />)
    expect(
      screen.getByRole("heading", { name: "Backend Engineer · Alder Freight" })
    ).toBeTruthy()
    expect(
      screen
        .getByRole("link", { name: /Look for it on Indeed/ })
        .getAttribute("href")
    ).toContain("https://www.indeed.com/jobs?q=")
    expect(
      screen
        .getByRole("link", { name: "Paste the posting" })
        .getAttribute("href")
    ).toBe("/jobs/scout?paste=mail-a")
    expect(screen.queryByText(/Cedar Transit|Said/)).toBeNull()
  })

  it("starts the form with what the email named, and files it as pasted", async () => {
    await heard()
    const { fireEvent } = await import("@testing-library/react")
    const { JobsScout } = await import("@/components/jobs/scout")
    render(<JobsScout paste="mail-a" />)
    expect(
      screen.getByDisplayValue("Backend Engineer · Alder Freight")
    ).toBeTruthy()
    expect(screen.getByDisplayValue("Tacoma, WA")).toBeTruthy()
    // Its board's search is a way to look, never the posting's link.
    const link = screen.getByLabelText<HTMLInputElement>("Link")
    expect(link.value).toBe("")
    expect(screen.getByText(/Add the posting’s own link/)).toBeTruthy()
    expect(
      screen.getByRole("link", { name: /Look for it on Indeed/ })
    ).toBeTruthy()
    const url = "https://www.indeed.com/viewjob?jk=1"
    fireEvent.change(link, { target: { value: url } })
    const posting = screen.getByLabelText(/posting text/i)
    fireEvent.change(posting, { target: { value: "Build things in Tacoma." } })
    fireEvent.click(screen.getByRole("button", { name: "Add to my scouts" }))
    expect(screen.getByText("You pasted the posting")).toBeTruthy()
    const { phoneJobs } = await import("@/lib/jobs")
    const added = phoneJobs()
      .getSnapshot()
      .state.log.flatMap((e) => (e.type === "scout" ? [e.scout] : []))
    expect(added).toMatchObject([{ url, suggestionId: "mail-a" }])
    expect(screen.queryByText("Couldn’t be read")).toBeNull()
  })

  it("opens the pick made of one, which says who suggested it", async () => {
    await heard()
    const { SuggestedList } = await import("@/components/jobs/suggested")
    render(<SuggestedList at="picked" />)
    expect(
      screen.getByRole("link", { name: "Open your pick" }).getAttribute("href")
    ).toBe("/jobs/pick/$day/$pickId?day=2026-10-18&pickId=nor-0b77")
    cleanup()
    const { PickFlow } = await import("@/components/jobs/pick")
    render(<PickFlow day="2026-10-18" pickId="nor-0b77" />)
    expect(screen.getByText("Suggested by Indeed.")).toBeTruthy()
  })

  it("can be pasted where its board has no search, its long name cut to what a scout holds", async () => {
    await heard()
    const { phoneJobs } = await import("@/lib/jobs")
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    const long = "Engineer ".repeat(22).trim()
    const jobs = phoneJobs()
    jobs.keeping.fetched([
      {
        ...digest("2026-10-19"),
        scouts: [
          {
            scoutId: "mail-d",
            verdict: "not-found",
            note: "Said unread.",
            pickId: null,
            rule: null,
            review: null,
            suggested: { end: "unread", read: null },
          },
        ],
      },
    ])
    jobs.keeping.merged(
      [
        {
          id: "mail-d",
          at: "2026-10-18T15:00:00Z",
          type: "suggested",
          company: long,
          title: long,
          location: "Not stated",
          pay: null,
          board: "other",
          on: "2026-10-18",
          source: "mail",
        },
      ],
      false,
      0
    )
    const { SuggestedList } = await import("@/components/jobs/suggested")
    render(<SuggestedList at="unread" />)
    expect(
      screen
        .getAllByRole("link", { name: "Paste the posting" })
        .map((link) => link.getAttribute("href"))
    ).toContain("/jobs/scout?paste=mail-d")
    cleanup()
    const { JobsScout } = await import("@/components/jobs/scout")
    render(<JobsScout paste="mail-d" />)
    const filled = screen.getByDisplayValue<HTMLInputElement>(/Engineer/)
    expect(filled.value.length).toBeLessThanOrEqual(filled.maxLength)
  })

  it("names those answered once I open them, says nothing of the answer, and can paste the posting of one that couldn't be read (C1896)", async () => {
    await heard()
    const { phoneJobs } = await import("@/lib/jobs")
    const { SuggestedList } = await import("@/components/jobs/suggested")
    const { JobsScout } = await import("@/components/jobs/scout")
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    const jobs = phoneJobs()
    jobs.keeping.fetched([
      {
        ...digest("2026-10-21"),
        scouts: [
          {
            scoutId: "mail-f",
            verdict: "not-found",
            note: "Said unread.",
            pickId: null,
            rule: null,
            review: null,
            suggested: { end: "unread", read: null },
          },
        ],
      },
    ])
    jobs.keeping.merged(
      [
        suggestion("mail-f", "Fir Harbor"),
        {
          id: "no",
          at: "2026-10-18T16:00:00Z",
          type: "outcome",
          fingerprint: "fir harbor|porter|remote",
          event: "rejected",
          on: "2026-10-18",
          note: "Turned down",
        },
      ],
      false,
      0
    )
    render(<SuggestedList at="had" />)
    expect(screen.getByText(/Birch Ledger/)).toBeTruthy()
    expect(screen.getByText(/Fir Harbor/)).toBeTruthy()
    expect(screen.queryByText(/Said|rejected|turned down/i)).toBeNull()
    const paste = screen.getAllByRole("link", { name: "Paste the posting" })
    expect(paste.map((link) => link.getAttribute("href"))).toEqual([
      "/jobs/scout?paste=mail-f",
    ])
    cleanup()
    render(<JobsScout paste="mail-f" />)
    expect(screen.getByDisplayValue(/Fir Harbor/)).toBeTruthy()
  })

  it("is never named in the form for its posting once it is dealt with (C1896)", async () => {
    await heard()
    const { JobsScout } = await import("@/components/jobs/scout")
    render(<JobsScout paste="mail-b" />)
    expect(screen.queryByDisplayValue(/Birch Ledger/)).toBeNull()
    expect(screen.getByText("Found one yourself?")).toBeTruthy()
  })

  it("takes one that waited too long as a posting to paste, and one that waits says until when", async () => {
    await heard()
    const { phoneJobs } = await import("@/lib/jobs")
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    phoneJobs().keeping.fetched([
      {
        ...digest("2026-10-20"),
        scouts: [
          {
            scoutId: "mail-c",
            verdict: "agree",
            note: "Said waits.",
            pickId: null,
            rule: null,
            review: null,
            suggested: { end: "waits", read: null },
          },
        ],
      },
    ])
    const { SuggestedList } = await import("@/components/jobs/suggested")
    render(<SuggestedList at="waits" />)
    expect(screen.getByText("Waits until Nov 16.")).toBeTruthy()
    expect(screen.queryByText("Paste the posting")).toBeNull()
    cleanup()
    vi.setSystemTime(new Date("2026-11-20T22:00:00Z"))
    render(<SuggestedList at="late" />)
    expect(screen.queryByText(/Waits until/)).toBeNull()
    expect(screen.getByRole("link", { name: "Paste the posting" })).toBeTruthy()
  })

  it("keeps both forms over a restart, and adding one leaves my own", async () => {
    await heard()
    const { phoneJobs } = await import("@/lib/jobs")
    const { createJobsRuntime } = await import("@/lib/jobs/runtime")
    const { ports } = await import("@/lib/jobs/__tests__/fixture")
    const { SCOUT_OWNER, scoutOwner } = await import("@/lib/jobs/voice-forms")
    const { state } = phoneJobs().getSnapshot()
    const p = ports()
    const first = createJobsRuntime(p)
    first.keeping.merged(state.log, false, 0)
    const draft = {
      form: "scout",
      url: "https://jobs.example/1",
      title: "Porter",
      why: "Mine",
      postingText: "",
      location: "",
      posted: "",
      notShown: false,
      track: "software",
      family: "data",
    } as const
    first.draft(SCOUT_OWNER, draft)
    first.draft(scoutOwner("mail-a"), { ...draft, why: "Theirs" })
    const second = createJobsRuntime(p)
    expect(second.getSnapshot().drafts).toMatchObject({
      [SCOUT_OWNER]: { why: "Mine" },
      [scoutOwner("mail-a")]: { why: "Theirs" },
    })
    second.addScout(
      {
        url: draft.url,
        track: "software",
        family: null,
        title: "Porter",
        why: "",
        postingText: null,
        suggestionId: "mail-a",
      },
      []
    )
    const third = createJobsRuntime(p).getSnapshot()
    expect(Object.keys(third.drafts)).toEqual([SCOUT_OWNER])
    expect(third.state.log.at(-1)).toMatchObject({
      type: "scout",
      scout: { suggestionId: "mail-a" },
    })
  })

  it("keeps the row of one I began to paste past its month, its digest let go by newer ones, until I clear it", async () => {
    await heard()
    const { fireEvent } = await import("@testing-library/react")
    const { phoneJobs } = await import("@/lib/jobs")
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    const { JobsScout } = await import("@/components/jobs/scout")
    const { SuggestedList } = await import("@/components/jobs/suggested")
    const jobs = phoneJobs()
    const unread = (scoutId: string): Digest["scouts"][number] => ({
      scoutId,
      verdict: "not-found",
      note: "Said unread.",
      pickId: null,
      rule: null,
      review: null,
      suggested: { end: "unread", read: null },
    })
    jobs.keeping.fetched([
      {
        ...digest("2026-10-22"),
        // None of its picks holds it.
        picks: [],
        scouts: [unread("mail-g"), unread("mail-h")],
      },
    ])
    jobs.keeping.merged(
      [suggestion("mail-g", "Gorse Mill"), suggestion("mail-h", "Hazel Works")],
      false,
      0
    )
    const why = (): HTMLInputElement => screen.getByLabelText("Why this one")
    render(<JobsScout paste="mail-g" />)
    fireEvent.change(why(), { target: { value: "Half a thought" } })
    cleanup()
    vi.setSystemTime(new Date("2026-12-20T22:00:00Z"))
    for (let n = 0; n < 40; n += 1)
      jobs.keeping.fetched([
        digest(new Date(Date.UTC(2026, 10, 5 + n)).toISOString().slice(0, 10)),
      ])
    const ways = (): ReadonlyArray<string | null> => {
      cleanup()
      render(<SuggestedList at="unread" />)
      return screen
        .queryAllByRole("link", { name: "Paste the posting" })
        .map((link) => link.getAttribute("href"))
    }
    expect(ways()).toEqual(["/jobs/scout?paste=mail-g"])
    cleanup()
    render(<JobsScout paste="mail-g" />)
    expect(why().value).toBe("Half a thought")
    fireEvent.change(why(), { target: { value: "" } })
    expect(ways()).toEqual([])
  })

  it("has no place for a voice note in the form for a posting", async () => {
    await heard()
    const { JobsScout } = await import("@/components/jobs/scout")
    const { sayWhyAloud } = await import("@/lib/jobs/words")
    render(<JobsScout paste="mail-c" />)
    expect(screen.queryByText(new RegExp(sayWhyAloud))).toBeNull()
    cleanup()
    render(<JobsScout />)
    expect(screen.getByText(new RegExp(sayWhyAloud))).toBeTruthy()
  })

  it("keeps what I had typed in either form while I look at a row, or paste", async () => {
    await heard()
    const { fireEvent } = await import("@testing-library/react")
    const { JobsScout } = await import("@/components/jobs/scout")
    const why = (): HTMLInputElement => screen.getByLabelText("Why this one")
    render(<JobsScout />)
    fireEvent.change(why(), { target: { value: "Mine" } })
    cleanup()
    render(<JobsScout paste="mail-c" />)
    expect(why().value).toBe("")
    fireEvent.change(why(), { target: { value: "Theirs" } })
    cleanup()
    render(<JobsScout />)
    expect(why().value).toBe("Mine")
    cleanup()
    render(<JobsScout paste="mail-c" />)
    expect(why().value).toBe("Theirs")
  })
})
