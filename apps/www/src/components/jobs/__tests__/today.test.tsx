/**
 * @vitest-environment jsdom
 *
 * Today says when the picks on show are not today's (by the Pacific day the
 * morning run goes by) and what brings the rest, and keeps the file picker as
 * the way in only when nothing arrives on its own. While an application
 * waits on me, Today opens on it, with the picks one step behind.
 */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { READING, UNPAIRED, type Pairing } from "@/lib/home-link/model"
import type { PickRef } from "@/lib/jobs/model"

/** A runtime of its own for each test: a mock's factory runs once otherwise. */
function mockJobs(): void {
  vi.doMock("@/lib/jobs", async () => {
    const { createJobsRuntime } = await import("@/lib/jobs/runtime")
    const { ports } = await import("@/lib/jobs/__tests__/fixture")
    const runtime = createJobsRuntime(
      ports({ now: () => new Date(), dayOf: () => "2026-10-22" })
    )
    return { phoneJobs: (): typeof runtime => runtime }
  })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.doUnmock("@/lib/build-profile")
  vi.doUnmock("@tanstack/react-router")
  vi.resetModules()
})

const PICKER = "Open picks from Drive"
const PAIRED: Pairing = { kind: "paired", id: "p1" }

/** Today, as the phone shows it at `now`, holding the digest of `day` (or none). */
async function showToday(
  now: string,
  day: string | null,
  pairing: Pairing = UNPAIRED
): Promise<void> {
  vi.setSystemTime(new Date(now))
  mockJobs()
  const { phoneJobs } = await import("@/lib/jobs")
  if (day !== null) {
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    phoneJobs().keeping.fetched([digest(day)])
  }
  const { JobsToday } = await import("@/components/jobs/today")
  const { KeptOnHome } = await import("@/components/jobs/parts")
  render(
    <KeptOnHome value={pairing}>
      <JobsToday />
    </KeptOnHome>
  )
}

/** Today opened again over the same record, as a later visit would. */
async function reopenToday(): Promise<void> {
  cleanup()
  const { JobsToday } = await import("@/components/jobs/today")
  const { KeptOnHome } = await import("@/components/jobs/parts")
  render(
    <KeptOnHome value={UNPAIRED}>
      <JobsToday />
    </KeptOnHome>
  )
}

describe("Today, as the picks arrive", () => {
  it("before the run, says when it runs and offers no file to open", async () => {
    // 07:00 in Los Angeles.
    await showToday("2026-10-22T14:00:00Z", null)
    expect(screen.getByText("Today’s run is at 7:52")).toBeTruthy()
    expect(screen.queryByText(PICKER)).toBeNull()
  })

  it("past the run with Jobs not kept on home, says today's picks are in Drive and offers them", async () => {
    // 10:00 in Los Angeles.
    await showToday("2026-10-22T17:00:00Z", null)
    expect(screen.getByText("Today’s picks are in Drive")).toBeTruthy()
    expect(screen.getByText(PICKER)).toBeTruthy()
  })

  it("past the run on a phone that hasn't heard from home since, says so and offers Drive", async () => {
    await showToday("2026-10-22T17:00:00Z", null, PAIRED)
    expect(screen.getByText("Not checked with home since the run")).toBeTruthy()
    expect(screen.getByText(PICKER)).toBeTruthy()
  })

  it("past the run while the phone still reads its pairing, says so and offers no Drive", async () => {
    await showToday("2026-10-22T17:00:00Z", null, READING)
    expect(
      screen.getByText(
        "This phone is still reading whether it’s paired with home."
      )
    ).toBeTruthy()
    expect(screen.queryByText(PICKER)).toBeNull()
  })

  it("once home answered with nothing for today, says there is no word of the run", async () => {
    await showToday("2026-10-22T17:00:00Z", null, PAIRED)
    const { phoneJobs } = await import("@/lib/jobs")
    act(() => {
      phoneJobs().keeping.fetched([])
    })
    expect(screen.getByText("No word of this morning’s run")).toBeTruthy()
    expect(
      document.querySelector("[data-journey-theme='stopped']")
    ).not.toBeNull()
  })

  // JR1: the hint names the Drive folder once, as the sidecar words it.
  it("names where in Drive the picks wait, once", async () => {
    const { installShareSidecar } = await import("@/lib/share-files")
    const { driveFiling } = await import("@/lib/drive-filing")
    installShareSidecar(driveFiling())
    try {
      await showToday("2026-10-22T17:00:00Z", null)
      expect(
        screen.getByText("In Drive, look in some-ui jobs › Brief")
      ).toBeTruthy()
    } finally {
      installShareSidecar(undefined)
    }
  })

  it("says an earlier day's picks are not today's, with the file picker beside them", async () => {
    await showToday("2026-10-22T14:00:00Z", "2026-10-18")
    expect(screen.getByText("These are Oct 18’s picks.")).toBeTruthy()
    expect(screen.getByText(PICKER)).toBeTruthy()
  })

  it("says the run picked none when today's digest has no picks, and the older file opened over it is older", async () => {
    await showToday("2026-10-22T14:00:00Z", null)
    const { phoneJobs } = await import("@/lib/jobs")
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    // No picks open on it, so the Queue links to nothing (no router here).
    phoneJobs().keeping.fetched([{ ...digest("2026-10-22"), picks: [] }])
    // jsdom's Blob reads no text; a file chosen in the picker does.
    const json = JSON.stringify(digest("2026-10-18"))
    class Chosen extends Blob {
      override text(): Promise<string> {
        return Promise.resolve(json)
      }
    }
    phoneJobs().open(new Chosen([json]))
    expect(
      await screen.findByText(/Newer ones are on this phone too/)
    ).toBeTruthy()
    expect(screen.getByText("This morning’s run picked none")).toBeTruthy()
  })

  it("says this morning's picks are here, with no file to open", async () => {
    await showToday("2026-10-22T17:00:00Z", "2026-10-22")
    expect(screen.getByText("This morning’s run picked 2 for you")).toBeTruthy()
    expect(
      screen.getByText(/^This morning the run read 12 postings/)
    ).toBeTruthy()
    expect(screen.queryByText(/These are/)).toBeNull()
    expect(screen.queryByText(PICKER)).toBeNull()
  })
})

describe("Today, opened", () => {
  it("opens on one pick with its fit in words, says nothing of what isn't done, and keeps every count behind a tap", async () => {
    await showToday("2026-10-22T14:00:00Z", "2026-10-22")
    expect(screen.queryByText(/^Today:/)).toBeNull()
    expect(screen.getByText("Picked for you · Good fit")).toBeTruthy()
    expect(screen.getByText("covers 6 of 10")).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/0\.\d\d/)
    const counts = screen.getByText(/Still open on this phone/)
    expect(counts.closest("details")?.open).toBe(false)
  })

  it("on the phone, offers an untouched pick to read or send, and a started one to open", async () => {
    vi.doMock("@/lib/build-profile", () => ({
      hasAudience: (): boolean => true,
    }))
    vi.doMock("@tanstack/react-router", () => ({
      Link: ({
        children,
        onClick,
      }: {
        children: React.ReactNode
        onClick?: () => void
      }): React.JSX.Element => (
        <button type="button" onClick={onClick}>
          {children}
        </button>
      ),
    }))
    await showToday("2026-10-22T14:00:00Z", "2026-10-22")
    expect(screen.getByText("Read it")).toBeTruthy()
    const { phoneJobs } = await import("@/lib/jobs")
    act(() => {
      fireEvent.click(screen.getByText("Send it"))
    })
    expect(
      phoneJobs()
        .getSnapshot()
        .state.log.map((e) => e.type)
    ).toEqual(["taken"])
    expect(screen.queryByText("Send it")).toBeNull()
    expect(screen.getByText("Open it")).toBeTruthy()
  })

  it("ticks the résumé as ready only once I have its PDF", async () => {
    await showToday("2026-10-22T14:00:00Z", "2026-10-22")
    const { phoneJobs } = await import("@/lib/jobs")
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    const [first] = digest("2026-10-22").picks
    const ref: PickRef = {
      day: "2026-10-22",
      pickId: first.id,
      fingerprint: first.fingerprint,
    }
    expect(
      screen.getByText("Résumé to build from the pick: backend")
    ).toBeTruthy()
    expect(screen.queryByText("Ready for their form")).toBeNull()
    act(() => {
      phoneJobs().record({ type: "taken", ...ref })
    })
    expect(
      screen.getByText("Résumé to build from the pick: backend")
    ).toBeTruthy()
    expect(screen.queryByText("Ready for their form")).toBeNull()
    act(() => {
      phoneJobs().record({ type: "resume-ready", ...ref })
    })
    expect(screen.getByText("Ready for their form")).toBeTruthy()
    expect(screen.getByText("Résumé PDF in hand: backend")).toBeTruthy()
    expect(screen.queryByText(/Résumé to build/)).toBeNull()
  })

  it("counts what I did today, and closes once no pick is left", async () => {
    await showToday("2026-10-22T14:00:00Z", "2026-10-22")
    const { phoneJobs } = await import("@/lib/jobs")
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    const [first, second] = digest("2026-10-22").picks
    const ref = (pick: typeof first): PickRef => ({
      day: "2026-10-22",
      pickId: pick.id,
      fingerprint: pick.fingerprint,
    })
    const pass = (pick: typeof first): void => {
      phoneJobs().record({
        type: "passed",
        ...ref(pick),
        reasons: [],
        note: "",
        voice: [],
      })
    }
    act(() => {
      phoneJobs().record({ type: "taken", ...ref(second) })
    })
    expect(screen.getByText("Today: one thing done.")).toBeTruthy()
    act(() => {
      pass(first)
      pass(second)
    })
    expect(screen.getByText("Today: 3 things done.")).toBeTruthy()
    expect(screen.getByText("You’ve decided this morning’s picks")).toBeTruthy()
  })
})

describe("Today, once picks lapse (J5)", () => {
  it("says a pick left untouched three days lapsed", async () => {
    await showToday("2026-10-22T14:00:00Z", "2026-10-18")
    fireEvent.click(
      screen.getByRole("button", { name: "See all of these picks" })
    )
    expect(screen.getAllByText("Lapsed")).toHaveLength(2)
  })

  it("says nothing of a recorded lapse for a pick I passed on", async () => {
    await showToday("2026-10-22T14:00:00Z", null)
    const { phoneJobs } = await import("@/lib/jobs")
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    const jobs = phoneJobs()
    const old = digest("2026-10-18")
    const [passed] = old.picks
    act(() => {
      jobs.keeping.fetched([old])
    })
    act(() => {
      jobs.record({
        type: "passed",
        reasons: [],
        note: "",
        voice: [],
        day: old.day,
        pickId: passed.id,
        fingerprint: passed.fingerprint,
      })
    })
    act(() => {
      jobs.keeping.fetched([
        {
          ...digest("2026-10-22"),
          queue: {
            open: [],
            lapsed: [{ day: old.day, pickId: passed.id, track: passed.track }],
          },
        },
      ])
    })
    expect(screen.queryByText(/lapsed, untouched/)).toBeNull()
    expect(screen.queryByText(/lapsed before the morning’s picking/)).toBeNull()
  })

  it("names what the morning's picking lapsed, apart from what I took before it heard, and keeps a way to a lapsed pick", async () => {
    await showToday("2026-10-22T14:00:00Z", null)
    const { phoneJobs } = await import("@/lib/jobs")
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    const jobs = phoneJobs()
    const old = digest("2026-10-18")
    const [taken, left] = old.picks
    act(() => {
      jobs.keeping.fetched([old])
    })
    act(() => {
      jobs.record({
        type: "taken",
        day: old.day,
        pickId: taken.id,
        fingerprint: taken.fingerprint,
      })
    })
    act(() => {
      jobs.keeping.fetched([
        {
          ...digest("2026-10-22"),
          queue: {
            open: [],
            lapsed: [taken, left].map((p) => ({
              day: old.day,
              pickId: p.id,
              track: p.track,
            })),
          },
        },
      ])
    })
    expect(
      screen.getByText(/1 pick from earlier days lapsed, untouched for 3 days/)
    ).toBeTruthy()
    expect(
      screen.getByText(/1 pick you took lapsed before the morning’s picking/)
    ).toBeTruthy()
    fireEvent.click(
      screen.getByRole("button", { name: "Show the picks that lapsed (1)" })
    )
    expect(
      screen.getByText(new RegExp(`^2026-10-18 · ${left.posting.title}`))
    ).toBeTruthy()
  })
})

describe("Today, while an application waits on me (JOBMAIL-FIRST)", () => {
  it("keeps the picks on screen when an outcome is heard while I use them", async () => {
    await showToday("2026-10-22T14:00:00Z", "2026-10-22")
    const { phoneJobs } = await import("@/lib/jobs")
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    const [, second] = digest("2026-10-22").picks
    const ref: PickRef = {
      day: "2026-10-22",
      pickId: second.id,
      fingerprint: second.fingerprint,
    }
    act(() => {
      phoneJobs().record({ type: "taken", ...ref })
      phoneJobs().record({
        type: "debrief",
        ...ref,
        minutes: null,
        friction: null,
        chips: [],
        what: "",
        voice: [],
        result: "submitted",
      })
      phoneJobs().addOutcome(second.fingerprint, "interview")
    })
    expect(screen.getByText(/Today: /)).toBeTruthy()
    expect(screen.queryByText("Waits on you")).toBeNull()
    // Said over the screen instead (C1961), with a way to it.
    expect(screen.getByText("1 job now waits on you.")).toBeTruthy()
    act(() => {
      fireEvent.click(screen.getByText("Show it"))
    })
    expect(screen.getByText("Waits on you")).toBeTruthy()
    expect(screen.queryByText("1 job now waits on you.")).toBeNull()
    expect(screen.queryByText(/Today: /)).toBeNull()
  })

  it("opens on what waits on me, keeps the picks one step behind, and lets them through once I did my part", async () => {
    await showToday("2026-10-22T14:00:00Z", "2026-10-22")
    const { phoneJobs } = await import("@/lib/jobs")
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    const [, second] = digest("2026-10-22").picks
    const ref: PickRef = {
      day: "2026-10-22",
      pickId: second.id,
      fingerprint: second.fingerprint,
    }
    act(() => {
      phoneJobs().record({ type: "taken", ...ref })
      phoneJobs().record({
        type: "debrief",
        ...ref,
        minutes: null,
        friction: null,
        chips: [],
        what: "",
        voice: [],
        result: "submitted",
      })
    })
    expect(screen.queryByText("Waits on you")).toBeNull()
    act(() => {
      phoneJobs().addOutcome(second.fingerprint, "screen")
    })
    // Heard while Today was open: said over it, and opened on at my next visit.
    expect(screen.queryByText("Waits on you")).toBeNull()
    expect(screen.getByText("1 job now waits on you.")).toBeTruthy()
    await reopenToday()
    expect(screen.queryByText("1 job now waits on you.")).toBeNull()
    expect(screen.getByText("Waits on you")).toBeTruthy()
    expect(
      screen.getByText("1 job waits on you. Answer it before picking new jobs.")
    ).toBeTruthy()
    // Today's picks sit behind one step, never gone.
    expect(screen.queryByText(/Today: /)).toBeNull()
    act(() => {
      fireEvent.click(screen.getByText("Go on to new picks"))
    })
    expect(screen.getByText(/Today: /)).toBeTruthy()
    act(() => {
      fireEvent.click(screen.getByText("Hide new picks"))
    })
    expect(screen.queryByText(/Today: /)).toBeNull()
    // Saying I did my part asks first, then the list empties and Today opens as before.
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "I’ve done my part" }))
    })
    const confirms = screen.getAllByRole("button", {
      name: "I’ve done my part",
    })
    act(() => {
      fireEvent.click(confirms[confirms.length - 1])
    })
    expect(screen.queryByText("Waits on you")).toBeNull()
    expect(screen.getByText(/Today: /)).toBeTruthy()
    expect(
      phoneJobs()
        .getSnapshot()
        .state.log.map((e) => e.type)
    ).toEqual(["taken", "debrief", "outcome", "answered"])
    // What is heard after I went on to the picks leaves them where they are.
    act(() => {
      phoneJobs().addOutcome(second.fingerprint, "interview")
    })
    expect(screen.getByText(/Today: /)).toBeTruthy()
    expect(screen.queryByText("Waits on you")).toBeNull()
    expect(screen.getByText("1 job now waits on you.")).toBeTruthy()
  })

  it("never puts a job that waits since into the list I opened on: says so over it", async () => {
    await showToday("2026-10-22T14:00:00Z", "2026-10-22")
    const { phoneJobs } = await import("@/lib/jobs")
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    const [first, second] = digest("2026-10-22").picks
    const sent = (pick: typeof first): void => {
      const ref: PickRef = {
        day: "2026-10-22",
        pickId: pick.id,
        fingerprint: pick.fingerprint,
      }
      phoneJobs().record({ type: "taken", ...ref })
      phoneJobs().record({
        type: "debrief",
        ...ref,
        minutes: null,
        friction: null,
        chips: [],
        what: "",
        voice: [],
        result: "submitted",
      })
    }
    act(() => {
      sent(first)
      sent(second)
      phoneJobs().addOutcome(second.fingerprint, "screen")
    })
    await reopenToday()
    act(() => {
      fireEvent.click(screen.getByText("Go on to new picks"))
    })
    expect(
      screen.getByText("1 job waits on you. Answer it before picking new jobs.")
    ).toBeTruthy()
    act(() => {
      phoneJobs().addOutcome(first.fingerprint, "interview")
    })
    // The list and the picks below it hold still; the news is over them.
    expect(
      screen.getByText("1 job waits on you. Answer it before picking new jobs.")
    ).toBeTruthy()
    expect(screen.getByText(/Today: /)).toBeTruthy()
    expect(screen.getByText("1 job now waits on you.")).toBeTruthy()
    act(() => {
      fireEvent.click(screen.getByText("Show it"))
    })
    expect(
      screen.getByText(
        "2 jobs wait on you. Answer them before picking new jobs."
      )
    ).toBeTruthy()
    expect(screen.queryByText("1 job now waits on you.")).toBeNull()
  })

  it("shows an outcome I record on a card here at once, so I never record it twice", async () => {
    await showToday("2026-10-22T14:00:00Z", "2026-10-22")
    const { phoneJobs } = await import("@/lib/jobs")
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    const [pick] = digest("2026-10-22").picks
    const ref: PickRef = {
      day: "2026-10-22",
      pickId: pick.id,
      fingerprint: pick.fingerprint,
    }
    act(() => {
      phoneJobs().record({ type: "taken", ...ref })
      phoneJobs().record({
        type: "debrief",
        ...ref,
        minutes: null,
        friction: null,
        chips: [],
        what: "",
        voice: [],
        result: "submitted",
      })
      phoneJobs().addOutcome(pick.fingerprint, "screen")
    })
    await reopenToday()
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Interview" }))
    })
    expect(screen.getByText("Oct 22: An interview waits on you.")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Interview" })).toBeNull()
    expect(screen.queryByText(/now waits on you/)).toBeNull()
  })

  it("shows every ask of one job, answers one alone, and says a new one over the list (C3078)", async () => {
    await showToday("2026-10-22T14:00:00Z", "2026-10-22")
    const { phoneJobs } = await import("@/lib/jobs")
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    const [pick] = digest("2026-10-22").picks
    const ref: PickRef = {
      day: "2026-10-22",
      pickId: pick.id,
      fingerprint: pick.fingerprint,
    }
    act(() => {
      phoneJobs().record({ type: "taken", ...ref })
      phoneJobs().record({
        type: "debrief",
        ...ref,
        minutes: null,
        friction: null,
        chips: [],
        what: "",
        voice: [],
        result: "submitted",
      })
      phoneJobs().addOutcome(pick.fingerprint, "screen")
      phoneJobs().addOutcome(pick.fingerprint, "interview")
    })
    // Two asks of one job are one job.
    expect(screen.getByText("1 job now waits on you.")).toBeTruthy()
    expect(screen.getByText("Show it")).toBeTruthy()
    await reopenToday()
    const SCREEN = "Oct 22: A next step waits on you."
    const INTERVIEW = "Oct 22: An interview waits on you."
    const OFFER = "Oct 22: An offer waits on your answer."
    expect(screen.getByText(SCREEN)).toBeTruthy()
    expect(screen.getByText(INTERVIEW)).toBeTruthy()
    const card = (): string | null | undefined =>
      screen.getByText(SCREEN).closest("ul")?.parentElement?.textContent
    const before = card()
    // One that comes while the list is open never changes its card.
    act(() => {
      phoneJobs().keeping.merged(
        [
          {
            id: "mail-o1",
            at: "2026-10-22T14:00:01Z",
            type: "outcome",
            fingerprint: pick.fingerprint,
            event: "offer",
            on: "2026-10-22",
            note: "",
            source: "mail",
          },
        ],
        false,
        0
      )
    })
    expect(card()).toBe(before)
    expect(screen.getByText("1 job now waits on you.")).toBeTruthy()
    act(() => {
      fireEvent.click(screen.getByText("Show it"))
    })
    expect(screen.getByText(OFFER)).toBeTruthy()
    // The second ask's own button answers it, and only it.
    act(() => {
      fireEvent.click(
        screen.getAllByRole("button", { name: "I’ve done my part" })[1]
      )
    })
    expect(
      screen.getByText(
        `${INTERVIEW} It leaves Waits on you. It stays in the record.`
      )
    ).toBeTruthy()
    const confirms = screen.getAllByRole("button", {
      name: "I’ve done my part",
    })
    act(() => {
      fireEvent.click(confirms[confirms.length - 1])
    })
    expect(screen.queryByText(INTERVIEW)).toBeNull()
    expect(screen.getByText(SCREEN)).toBeTruthy()
    expect(screen.getByText(OFFER)).toBeTruthy()
  })

  it("on the phone, says on a booked step that its job wrote since, and leads each ask with no brief to its answer (C3078)", async () => {
    vi.setSystemTime(new Date("2026-10-22T14:00:00Z"))
    vi.doMock("@/lib/build-profile", () => ({
      hasAudience: (): boolean => true,
    }))
    vi.doMock("@tanstack/react-router", () => ({
      Link: ({
        children,
        params,
        "aria-describedby": describedBy,
      }: {
        children: React.ReactNode
        params?: { outcomeId?: string }
        "aria-describedby"?: string
      }): React.JSX.Element => (
        <a href={`#${params?.outcomeId ?? ""}`} aria-describedby={describedBy}>
          {children}
        </a>
      ),
    }))
    mockJobs()
    const { phoneJobs } = await import("@/lib/jobs")
    const asked = (id: string, at: string): boolean =>
      phoneJobs().keeping.merged(
        [
          {
            id,
            at,
            type: "outcome",
            fingerprint: "acme|data analyst|remote",
            event: "interview",
            on: at.slice(0, 10),
            note: "",
            source: "mail",
          },
        ],
        false,
        0
      )
    phoneJobs().keeping.merged(
      [
        {
          id: "mail-a0",
          at: "2026-10-19T18:00:00Z",
          type: "applied",
          fingerprint: "acme|data analyst|remote",
          company: "Acme",
          title: "Data Analyst",
          location: "Remote",
          board: "indeed",
          on: "2026-10-19",
          note: "",
          source: "mail",
        },
      ],
      false,
      0
    )
    asked("mail-a1", "2026-10-20T18:00:00Z")
    phoneJobs().answerOutcome("mail-a1", {
      answer: "scheduled",
      on: "2026-10-24",
    })
    await reopenToday()
    // Booked with no brief, its answer can still be changed.
    expect(
      screen
        .getByRole("link", {
          name: "Change your answer",
          description: "Data Analyst at Acme",
        })
        .getAttribute("href")
    ).toBe("#mail-a1")
    const NEWER = /^A newer message came after you booked this\./
    expect(screen.queryByText(NEWER)).toBeNull()
    // One that comes while the list is open never moves it.
    act(() => {
      asked("mail-a2", "2026-10-21T18:00:00Z")
    })
    expect(screen.queryByText(NEWER)).toBeNull()
    await reopenToday()
    expect(screen.getByText(NEWER)).toBeTruthy()
    expect(
      ["See it", "Answer it"].map((name) =>
        screen.getByRole("link", { name }).getAttribute("href")
      )
    ).toEqual(["#mail-a2", "#mail-a2"])
    // Once their briefs come, each is a tap away and says which it is.
    const { sampleBrief } = await import("@some-ui/job-desk/sample")
    act(() => {
      phoneJobs().keeping.briefsFetched(
        ["mail-a1", "mail-a2"].map((outcomeId) => ({
          name: `job-brief-${outcomeId}.json`,
          file: { ...sampleBrief(), outcomeId },
        })),
        "job-brief-mail-a2.json",
        []
      )
    })
    expect(
      screen
        .getByRole("link", {
          name: "An assessment, asked Oct 20: read the brief",
        })
        .getAttribute("href")
    ).toBe("#mail-a1")
    expect(
      screen
        .getAllByRole("link", {
          name: "Read the brief",
        })
        .map((link) => link.getAttribute("href"))
    ).toEqual(["#mail-a2", "#mail-a1"])
    expect(
      screen.getByRole("link", {
        name: "Read the brief",
        description: "Oct 21: An assessment waits on you.",
      })
    ).toBeTruthy()
    expect(
      screen.getByRole("button", {
        name: "I’ve done my part",
        description: "Oct 21: An assessment waits on you.",
      })
    ).toBeTruthy()
  })

  it("badges a reply that waits from a board's message notice with the board (C2235)", async () => {
    vi.setSystemTime(new Date("2026-10-22T14:00:00Z"))
    mockJobs()
    const { phoneJobs } = await import("@/lib/jobs")
    phoneJobs().keeping.merged(
      [
        {
          id: "mail-w2",
          at: "2026-10-20T18:00:00Z",
          type: "mail-waiting",
          company: "Bland",
          event: "reply",
          on: "2026-10-20",
          note: "A message on LinkedIn that waits on you",
          source: "mail",
        },
      ],
      false,
      0
    )
    await reopenToday()
    expect(screen.getByText("LinkedIn")).toBeTruthy()
    expect(
      screen.getByText(
        "A message on LinkedIn. Open it there: what it says isn’t known here."
      )
    ).toBeTruthy()
  })

  it("lists a reply in my inbox that matched no job, until I did my part", async () => {
    vi.setSystemTime(new Date("2026-10-22T14:00:00Z"))
    mockJobs()
    const { phoneJobs } = await import("@/lib/jobs")
    phoneJobs().keeping.merged(
      [
        {
          id: "mail-w1",
          at: "2026-10-20T18:00:00Z",
          type: "mail-waiting",
          company: "Bland",
          event: "interview",
          on: "2026-10-20",
          note: "",
          source: "mail",
        },
      ],
      false,
      0
    )
    await reopenToday()
    expect(screen.getByText("Waits on you")).toBeTruthy()
    expect(screen.getByText(/^Bland asked for an interview/)).toBeTruthy()
    expect(
      screen.getByText(
        "1 reply waits on you. Answer it before picking new jobs."
      )
    ).toBeTruthy()
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "I’ve done my part" }))
    })
    const confirms = screen.getAllByRole("button", {
      name: "I’ve done my part",
    })
    act(() => {
      fireEvent.click(confirms[confirms.length - 1])
    })
    expect(screen.queryByText(/^Bland asked/)).toBeNull()
    expect(phoneJobs().getSnapshot().state.log.at(-1)).toMatchObject({
      type: "answered",
      outcomeId: "mail-w1",
      answer: "done",
    })
  })
})
