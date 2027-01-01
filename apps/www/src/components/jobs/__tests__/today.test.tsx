/**
 * @vitest-environment jsdom
 *
 * Today says when the picks on show are not today's (by the Pacific day the
 * morning run goes by) and what brings the rest, and keeps the file picker as
 * the way in only when nothing arrives on its own. While an application
 * waits on me, Today opens on it, with the picks one step behind.
 */

import { useState } from "react"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { withReadableLink } from "@/test-support/router-stubs"
import { READING, UNPAIRED, type Pairing } from "@/lib/home-link/model"
import type { Level } from "@/lib/jobs/concerns"
import type { JobEvent, PickRef } from "@/lib/jobs/model"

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

/** Takes the Today on screen to a level, as a tap on its link does. */
let goTo: (level: Level) => void

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.doMock("@tanstack/react-router", async (importOriginal) =>
    withReadableLink(await importOriginal())
  )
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
  await renderToday(pairing)
}

/** Today under the route's hand: its level kept beside it, as the address does. */
async function renderToday(pairing: Pairing): Promise<void> {
  const { JobsToday } = await import("@/components/jobs/today")
  const { KeptOnHome } = await import("@/components/jobs/parts")
  const AtLevel = (): React.JSX.Element => {
    const [level, setLevel] = useState<Level>({ at: "concerns" })
    goTo = setLevel
    return (
      <JobsToday level={level} onToday={() => setLevel({ at: "concerns" })} />
    )
  }
  render(
    <KeptOnHome value={pairing}>
      <AtLevel />
    </KeptOnHome>
  )
}

/** Today opened again over the same record, as a later visit would. */
async function reopenToday(): Promise<void> {
  cleanup()
  await renderToday(UNPAIRED)
}

/** Every link on screen: its name, and the ask or level it opens. */
const links = (): ReadonlyArray<readonly [string, unknown]> =>
  [...document.querySelectorAll("a")].map((a) => {
    const at = a.getAttribute("params") ?? a.getAttribute("search")
    return [
      a.getAttribute("aria-label") ?? a.textContent,
      at === null ? null : JSON.parse(at),
    ]
  })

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

describe("Today, while something waits on me (JOBMAIL-FIRST, JC4)", () => {
  const PICKS = /Today: /
  const EMPTY = /^Nothing here waits on you/
  const NOT_ALL = /hasn’t read all of your Jobs record/
  const NOW_ALL = /has now read all of your Jobs record/
  beforeEach(() => {
    vi.doMock("@/lib/build-profile", () => ({
      hasAudience: (): boolean => true,
    }))
  })
  /** One application sent, of the digest's pick `at`, its employer yet to write. */
  async function sent(at: 0 | 1): Promise<string> {
    const { phoneJobs } = await import("@/lib/jobs")
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    const pick = digest("2026-10-22").picks[at]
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
    })
    return pick.fingerprint
  }
  const heading = (): HTMLElement | null =>
    screen.queryByRole("heading", { name: "New requests" })

  it("keeps the picks on screen when a request is heard while I use them, and says so over them (C1961)", async () => {
    await showToday("2026-10-22T14:00:00Z", "2026-10-22")
    const { phoneJobs } = await import("@/lib/jobs")
    const fingerprint = await sent(1)
    act(() => {
      phoneJobs().addOutcome(fingerprint, "interview")
    })
    expect(screen.getByText(PICKS)).toBeTruthy()
    expect(heading()).toBeNull()
    expect(screen.getByText("1 new request for you.")).toBeTruthy()
    act(() => {
      fireEvent.click(screen.getByText("Show it"))
    })
    expect(heading()).toBeTruthy()
    expect(screen.queryByText("1 new request for you.")).toBeNull()
    expect(screen.queryByText(PICKS)).toBeNull()
  })

  it("opens on what waits, with the picks one quiet step behind and in no count, until I answer (C1960)", async () => {
    await showToday("2026-10-22T14:00:00Z", "2026-10-22")
    const { phoneJobs } = await import("@/lib/jobs")
    const fingerprint = await sent(1)
    act(() => {
      phoneJobs().addOutcome(fingerprint, "offer")
    })
    await reopenToday()
    const id = phoneJobs().getSnapshot().state.log.at(-1)?.id
    if (id === undefined) throw new Error("an offer")
    expect(links()).toEqual([["Offers1", { outcomeId: id }]])
    expect(screen.queryByText(PICKS)).toBeNull()
    act(() => {
      fireEvent.click(screen.getByText("Go on to new picks"))
    })
    expect(screen.getByText(PICKS)).toBeTruthy()
    act(() => {
      fireEvent.click(screen.getByText("Hide new picks"))
    })
    expect(screen.queryByText(PICKS)).toBeNull()
    act(() => {
      phoneJobs().answerOutcome(id, { answer: "done" })
    })
    expect(heading()).toBeNull()
    expect(screen.getByText(PICKS)).toBeTruthy()
    // What is heard after I went on to the picks leaves them where they are.
    act(() => {
      phoneJobs().addOutcome(fingerprint, "interview")
    })
    expect(screen.getByText(PICKS)).toBeTruthy()
    expect(heading()).toBeNull()
    // Nor does letting the notice go bring the requests back over them: they
    // are one tap away at the foot.
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }))
    expect(screen.getByText(PICKS)).toBeTruthy()
    expect(heading()).toBeNull()
    expect(screen.queryByText("1 new request for you.")).toBeNull()
    fireEvent.click(screen.getByText("1 request waits on you"))
    expect(heading()).toBeTruthy()
    expect(screen.queryByText(PICKS)).toBeNull()
  })

  it("never puts a request that came since into a count or a level I'm on (HS1)", async () => {
    await showToday("2026-10-22T14:00:00Z", "2026-10-22")
    const { phoneJobs } = await import("@/lib/jobs")
    const [first, second] = [await sent(0), await sent(1)]
    act(() => {
      phoneJobs().addOutcome(second, "interview")
    })
    await reopenToday()
    const before = links()
    act(() => {
      phoneJobs().addOutcome(first, "interview")
    })
    expect(links()).toEqual(before)
    act(() => goTo({ at: "steps", concern: "interview" }))
    expect(screen.getByText("1 request open")).toBeTruthy()
    expect(screen.getByText("1 new request for you.")).toBeTruthy()
    // Shown from a level under Today, it is Today that opens.
    act(() => {
      fireEvent.click(screen.getByText("Show it"))
    })
    expect(heading()).toBeTruthy()
    expect(links().map(([name]) => name)).toEqual(["Interviews2"])
  })

  it("on the phone, says on a booked step that its job wrote since, and leads to it (C3078)", async () => {
    vi.setSystemTime(new Date("2026-10-22T14:00:00Z"))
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
    expect(links()).toContainEqual([
      "Change your answer",
      { outcomeId: "mail-a1" },
    ])
    const NEWER = /^A newer message came after you booked this\./
    expect(screen.queryByText(NEWER)).toBeNull()
    // One that comes while the list is open never moves it.
    act(() => {
      asked("mail-a2", "2026-10-21T18:00:00Z")
    })
    expect(screen.queryByText(NEWER)).toBeNull()
    await reopenToday()
    expect(screen.getByText(NEWER)).toBeTruthy()
    expect(links()).toContainEqual(["See it", { outcomeId: "mail-a2" }])
  })

  it("keeps each request where it stood while I look, though its brief comes, and lets go of a notice I dismiss (HS1)", async () => {
    await showToday("2026-10-22T14:00:00Z", "2026-10-22")
    const { phoneJobs } = await import("@/lib/jobs")
    const fingerprint = await sent(1)
    act(() => {
      phoneJobs().addOutcome(fingerprint, "screen")
    })
    await reopenToday()
    const id = phoneJobs().getSnapshot().state.log.at(-1)?.id ?? ""
    act(() => goTo({ at: "asks", step: "what-asked" }))
    const before = links()
    expect(before).toHaveLength(3)
    const { sampleBrief } = await import("@some-ui/job-desk/sample")
    const name = `job-brief-${id}.json`
    act(() => {
      phoneJobs().keeping.briefsFetched(
        [{ name, file: { ...sampleBrief(), outcomeId: id } }],
        name,
        []
      )
    })
    expect(links()).toEqual(before)
    // Nor does letting go of a notice of another move it.
    act(() => {
      phoneJobs().addOutcome(fingerprint, "offer")
    })
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }))
    expect(links()).toEqual(before)
    // The step its brief moved it to isn't said to be empty meanwhile.
    act(() => {
      phoneJobs().keeping.merged([], true, 0)
    })
    act(() => goTo({ at: "steps", concern: "assessment" }))
    expect(screen.getByText("Nothing new is left here.")).toBeTruthy()
    await reopenToday()
    expect(links().map(([row]) => row)[1]).toMatch(/^Assessments/)
    // Picks open, one more comes: told of it, they stay; shown it, they close.
    fireEvent.click(screen.getByText("Go on to new picks"))
    act(() => {
      phoneJobs().addOutcome(fingerprint, "interview")
    })
    fireEvent.click(screen.getByText("Show it"))
    expect(screen.queryByText(PICKS)).toBeNull()
    act(() => {
      phoneJobs().addOutcome(fingerprint, "offer")
    })
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }))
    expect(screen.queryByText("1 new request for you.")).toBeNull()
  })

  it("keeps each company's card where it stood for news, and counts what came once I ask for it (JC19, HS1)", async () => {
    vi.setSystemTime(new Date("2026-12-29T17:00:00Z"))
    mockJobs()
    const { phoneJobs } = await import("@/lib/jobs")
    const { COMPANY_ASKS, COMPANY_JOB, seedCompany } =
      await import("@/test-support/jobs-company")
    seedCompany(phoneJobs())
    const quillon = (n: number): JobEvent => ({
      id: `mail-q${String(n)}`,
      at: "2026-12-29T16:00:00Z",
      type: "mail-waiting",
      company: "Quillon",
      event: "screen",
      on: "2026-12-29",
      note: "",
      source: "mail",
    })
    phoneJobs().keeping.merged([quillon(1)], true, 0)
    // The soonest is put aside: it still leads, as on the company's page.
    phoneJobs().answerOutcome(COMPANY_ASKS.newTime, { answer: "later" })
    await reopenToday()
    const card = (): unknown =>
      links().filter(([name]) => name.includes("Harrowgate"))[0]
    const counted = (n: number): unknown =>
      expect.arrayContaining([
        expect.stringMatching(new RegExp(`^HHarrowgate.*, ${String(n)}$`)),
      ])
    expect(card()).toEqual(counted(3))
    expect(card()).toEqual(
      expect.arrayContaining([{ askId: COMPANY_ASKS.newTime }])
    )
    const job = {
      fingerprint: COMPANY_JOB,
      on: "2026-12-29",
      note: "",
      source: "mail",
      type: "outcome",
      at: "2026-12-29T16:00:00Z",
    } as const
    const was = card()
    act(() => {
      phoneJobs().keeping.merged(
        [{ ...job, id: "mail-c20", event: "offer" }, quillon(2)],
        true,
        0
      )
    })
    expect(card()).toEqual(was)
    expect(screen.queryByText("Quillon")).toBeNull()
    fireEvent.click(screen.getByText("Show them"))
    expect(card()).toEqual(counted(4))
    expect(screen.getByText("Quillon")).toBeTruthy()
    act(() => {
      phoneJobs().keeping.merged(
        [{ ...job, id: "mail-c21", event: "rejected" }],
        true,
        0
      )
    })
    expect(card()).toEqual(counted(4))
  })

  it("has a company's card with nothing new too, over my work (JC19)", async () => {
    vi.setSystemTime(new Date("2026-12-29T17:00:00Z"))
    mockJobs()
    const { phoneJobs } = await import("@/lib/jobs")
    const { seedCompany } = await import("@/test-support/jobs-company")
    seedCompany(phoneJobs())
    for (const n of [2, 3, 4, 5, 6])
      phoneJobs().answerOutcome(`mail-c${String(n)}`, { answer: "later" })
    await reopenToday()
    expect(links()[0]).toEqual([
      expect.stringMatching(/^HHarrowgate.*, 3$/),
      { askId: "mail-c2" },
    ])
  })

  it("lists my own work under its own name, and never says a step is empty over it", async () => {
    vi.setSystemTime(new Date("2026-12-29T17:00:00Z"))
    mockJobs()
    const { phoneJobs } = await import("@/lib/jobs")
    const { seedRequests } = await import("@/test-support/jobs-asks")
    seedRequests(phoneJobs())
    phoneJobs().keeping.merged([], true, 0)
    await reopenToday()
    expect(screen.queryByText("Your work")).toBeNull()
    const [offer, time] = ["mail-18f0000000000008", "mail-18f0000000000005"]
    act(() => {
      phoneJobs().answerOutcome(offer, { answer: "later" })
      phoneJobs().answerOutcome(time, { answer: "scheduled" })
    })
    await reopenToday()
    act(() => goTo({ at: "work", work: "later" }))
    expect(screen.getByText("1 request open")).toBeTruthy()
    // Of every kind here, so each says its own (#4643).
    expect(links()).toEqual([
      ["Today", {}],
      [
        "RRidge ComputingSystems Software EngineerAnswer the offerAnswer by Jan 4, 5:00 PM",
        { outcomeId: offer },
      ],
    ])
    const { askOwner } = await import("@/lib/jobs/voice-forms")
    act(() => {
      phoneJobs().draft(askOwner("mail-18f0000000000009"), {
        form: "ask",
        open: null,
        day: "",
        note: "Thursday",
        wholeJob: false,
        openedOn: null,
        asks: null,
      })
    })
    act(() => goTo({ at: "work", work: "started" }))
    expect(links().at(-1)?.[0]).toContain("Choose a new time")
    // One I booked was answered: it owes no day.
    act(() => goTo({ at: "work", work: "awaiting" }))
    expect(screen.getByText("1 request you answered")).toBeTruthy()
    expect(links()).toEqual([
      ["Today", {}],
      ["NNorthline SystemsBackend EngineerAsked Dec 29", { outcomeId: time }],
    ])
    act(() => goTo({ at: "asks", step: "decide" }))
    expect(screen.getByText("Nothing new is left here.")).toBeTruthy()
    expect(screen.queryByText(EMPTY)).toBeNull()
  })

  it("moves one that awaited a day to Coming up once it has one, and lists none that ended", async () => {
    vi.setSystemTime(new Date("2026-12-29T17:00:00Z"))
    mockJobs()
    const { phoneJobs } = await import("@/lib/jobs")
    const { seedRequests } = await import("@/test-support/jobs-asks")
    seedRequests(phoneJobs())
    const [time, other] = ["mail-18f0000000000005", "mail-18f0000000000010"]
    phoneJobs().answerOutcome(time, { answer: "scheduled" })
    await reopenToday()
    expect(screen.queryByText("Coming up")).toBeNull()
    act(() => {
      phoneJobs().answerOutcome(other, { answer: "scheduled" })
    })
    act(() => {
      phoneJobs().answerOutcome(other, {
        answer: "scheduled",
        on: "2026-12-31",
      })
    })
    expect(screen.getByText("Coming up")).toBeTruthy()
    expect(screen.getByText(/Tallgrass Freight/)).toBeTruthy()
    act(() => {
      const event = phoneJobs()
        .getSnapshot()
        .state.log.find((e) => e.id === time)
      if (event?.type !== "outcome") throw new Error("an ask")
      phoneJobs().keeping.merged(
        [
          {
            ...event,
            id: "r1",
            at: "2026-12-30T18:00:00Z",
            event: "rejected",
            on: "2026-12-30",
          },
        ],
        false,
        0
      )
    })
    expect(screen.queryByText("Awaiting confirmation")).toBeNull()
    expect(screen.queryByText(/Northline/)).toBeNull()
  })

  it("opens on the picks when all I have is my own work, in one place each and never news", async () => {
    vi.doMock("@/lib/build-profile", () => ({
      hasAudience: (): boolean => true,
    }))
    await showToday("2026-10-22T14:00:00Z", "2026-10-22")
    const { phoneJobs } = await import("@/lib/jobs")
    const fingerprint = await sent(1)
    act(() => {
      phoneJobs().addOutcome(fingerprint, "interview")
    })
    const id = phoneJobs().getSnapshot().state.log.at(-1)?.id ?? ""
    act(() => {
      phoneJobs().answerOutcome(id, { answer: "later" })
    })
    // Put aside before I was shown it: no news.
    expect(screen.queryByText(/new request/)).toBeNull()
    await reopenToday()
    expect(heading()).toBeNull()
    expect(screen.getByText(PICKS)).toBeTruthy()
    expect(links()).toContainEqual(["Saved for later1", { outcomeId: id }])
    act(() => {
      phoneJobs().answerOutcome(id, { answer: "scheduled" })
    })
    await reopenToday()
    expect(links()).toContainEqual([
      "Awaiting confirmation1",
      { outcomeId: id },
    ])
    expect(screen.queryByText("Coming up")).toBeNull()
  })

  it("lists what is booked, moved or called off, each said as it is, and none gone by (#4555, gates 7 and 8; #4769)", async () => {
    vi.doMock("@/lib/build-profile", () => ({
      hasAudience: (): boolean => true,
    }))
    vi.setSystemTime(new Date("2026-12-30T17:00:00Z"))
    mockJobs()
    const { phoneJobs } = await import("@/lib/jobs")
    const { seedAppointments } = await import("@/test-support/jobs-asks")
    seedAppointments(phoneJobs())
    const { ComingUp } = await import("@/components/jobs/brief-links")
    const { container } = render(<ComingUp only="appointments" />)
    const rows = [...container.querySelectorAll("section")].map((s) => [
      s.querySelector("h2")?.textContent,
      ...[...s.querySelectorAll("li")].map((li) => li.textContent),
    ])
    expect(rows).toEqual([
      [
        "Your appointments",
        "Infrastructure Engineer at Pine NetworkAn interview on Dec 31Thu, Dec 31, 10:00 AM PacificVideo callJoin the callRead the brief",
        "Software Engineer, Dispatch Tools at Tallgrass FreightA phone screen on Jan 4Your mail had it for Tue, Jan 5, 1:00 PM Pacific.Video callRead the brief",
        "Platform Engineer at Juniper ServicesThey called it off.Read the brief",
      ],
    ])
    // The rows hold still while I look, whatever my mail says next; my own
    // answer takes one off.
    const texts = (): ReadonlyArray<string | null> =>
      [...container.querySelectorAll("li")].map((li) => li.textContent)
    const before = texts()
    act(() => {
      phoneJobs().keeping.merged(
        [
          {
            id: "booking-mail-18f0000000000009-18f0000000000100",
            at: "2026-12-30T16:00:00Z",
            type: "step-booking",
            outcomeId: "mail-18f0000000000009",
            source: "mail",
            says: "cancelled",
          },
        ],
        false,
        0
      )
    })
    expect(texts()).toEqual(before)
    expect(screen.queryByRole("button", { name: "It’s done" })).toBeNull()
    // Opened on the day of one, it alone can be done (JT9).
    cleanup()
    vi.setSystemTime(new Date("2027-01-05T17:00:00Z"))
    const later = render(<ComingUp only="appointments" />).container
    expect(later.querySelectorAll("li")).toHaveLength(2)
    fireEvent.click(screen.getByRole("button", { name: "It’s done" }))
    expect(
      [...later.querySelectorAll("li")].map((li) => li.textContent)
    ).toEqual(before.slice(-1))
  })

  it("keeps in Coming up a call I said is done before its day, with no way to say so again (JT9)", async () => {
    vi.doMock("@/lib/build-profile", () => ({
      hasAudience: (): boolean => true,
    }))
    vi.setSystemTime(new Date("2026-12-30T17:00:00Z"))
    mockJobs()
    const { phoneJobs } = await import("@/lib/jobs")
    const { seedAppointments } = await import("@/test-support/jobs-asks")
    seedAppointments(phoneJobs())
    phoneJobs().answerOutcome("mail-18f0000000000009", { answer: "done" })
    const { ComingUp } = await import("@/components/jobs/brief-links")
    render(<ComingUp only="appointments" />)
    const row = screen.getByText(/Pine Network/).closest("li")
    expect(row?.textContent).toContain("An interview on Dec 31")
    expect(row?.textContent).not.toContain("It’s done")
  })

  it("keeps on Today, not over Interview's practice, work I set a day for that is no meeting", async () => {
    vi.doMock("@/lib/build-profile", () => ({
      hasAudience: (): boolean => true,
    }))
    vi.setSystemTime(new Date("2026-12-29T17:00:00Z"))
    mockJobs()
    const { phoneJobs } = await import("@/lib/jobs")
    const { seedRequests } = await import("@/test-support/jobs-asks")
    seedRequests(phoneJobs())
    // An assessment, done by a day of mine.
    phoneJobs().answerOutcome("mail-18f0000000000004", {
      answer: "scheduled",
      on: "2026-12-30",
    })
    const { ComingUp } = await import("@/components/jobs/brief-links")
    render(<ComingUp only="appointments" />)
    expect(screen.queryByRole("listitem")).toBeNull()
    cleanup()
    render(<ComingUp />)
    expect(screen.getAllByRole("listitem")).toHaveLength(1)
  })

  it("leads from the concerns to a step to a job, each level naming those above it", async () => {
    vi.setSystemTime(new Date("2026-12-29T17:00:00Z"))
    mockJobs()
    const { phoneJobs } = await import("@/lib/jobs")
    const { seedRequests } = await import("@/test-support/jobs-asks")
    seedRequests(phoneJobs())
    await reopenToday()
    expect(links()).toEqual([
      // Over them, each company that asks more than one thing (JC19).
      [
        "TTallgrass FreightSoftware Engineer, Dispatch Tools. Next: Choose a time. Answer by Dec 31, 5:00 PM., with a date, 2",
        { askId: "mail-18f0000000000010" },
      ],
      [
        "JJuniper ServicesPlatform Engineer. Next: Take it on their page. Answer by Jan 6., with a date, 2",
        { askId: "mail-18f0000000000015" },
      ],
      ["Interviews2, 2 by tomorrow, 4", { concern: "interview" }],
      ["Assessments, with a date, 3", { concern: "assessment" }],
      ["Recruiter requests, with a date, 3", { concern: "question" }],
      ["Offers, with a date, 1", { outcomeId: "mail-18f0000000000008" }],
    ])
    // Every request of the five, over them.
    expect(screen.getByText("11")).toBeTruthy()
    act(() => goTo({ at: "steps", concern: "interview" }))
    expect(screen.getByText("4 requests open")).toBeTruthy()
    // Nothing of Today's own is under a level.
    expect(screen.queryByText("Go on to new picks")).toBeNull()
    expect(links()).toEqual([
      ["Today", {}],
      ["Choose a time1, 1 by tomorrow, 2", { step: "choose-time" }],
      [
        "Choose a new time1, 1 by tomorrow, 1",
        { outcomeId: "mail-18f0000000000009" },
      ],
      ["Agree on a time1", { outcomeId: "mail-18f0000000000015-a2" }],
    ])
    act(() => goTo({ at: "asks", step: "choose-time" }))
    expect(links()).toEqual([
      ["Today", {}],
      ["Interviews", { concern: "interview" }],
      [
        "NNorthline SystemsBackend EngineerAnswer by tomorrow, 5:00 PM",
        { outcomeId: "mail-18f0000000000005" },
      ],
      [
        "TTallgrass FreightSoftware Engineer, Dispatch ToolsAnswer by Dec 31, 5:00 PM",
        { outcomeId: "mail-18f0000000000010" },
      ],
    ])
    // One said by the day it is, not the day it came.
    vi.setSystemTime(new Date("2026-12-31T17:00:00Z"))
    act(() => goTo({ at: "steps", concern: "interview" }))
    act(() => goTo({ at: "asks", step: "choose-time" }))
    // One answered while its level is up leaves it; the last leaves it empty.
    act(() => {
      for (const id of ["mail-18f0000000000005", "mail-18f0000000000010"])
        phoneJobs().answerOutcome(id, { answer: "scheduled" })
    })
    expect(screen.queryByText("Choose a job")).toBeNull()
    // Never said to be empty until the record has been read whole.
    expect(screen.queryByText(EMPTY)).toBeNull()
    expect(screen.getByText(NOT_ALL)).toBeTruthy()
    act(() => {
      phoneJobs().keeping.merged([], true, 0)
    })
    expect(screen.getByText(EMPTY)).toBeTruthy()
    expect(screen.queryByText(NOT_ALL)).toBeNull()
    expect(screen.getByText(NOW_ALL)).toBeTruthy()
    // Nor once it lacks some again.
    act(() => {
      phoneJobs().keeping.merged([], false, 2)
    })
    expect(screen.queryByText(EMPTY)).toBeNull()
    expect(screen.getByText(NOT_ALL)).toBeTruthy()
    // Its line stays, saying it has been read since.
    act(() => {
      phoneJobs().keeping.merged([], false, 0)
    })
    expect(screen.getByText(NOW_ALL)).toBeTruthy()
  })

  it("says it may lack requests until it has read the record, with some waiting or none", async () => {
    await showToday("2026-10-22T14:00:00Z", "2026-10-22")
    const { phoneJobs } = await import("@/lib/jobs")
    // None waits as far as it knows: it says so there too.
    expect(heading()).toBeNull()
    expect(screen.getByText(NOT_ALL)).toBeTruthy()
    const fingerprint = await sent(1)
    act(() => {
      phoneJobs().addOutcome(fingerprint, "offer")
    })
    await reopenToday()
    expect(heading()).toBeTruthy()
    expect(screen.getByText(NOT_ALL)).toBeTruthy()
    // Opened once all was read, it says nothing of it.
    act(() => {
      phoneJobs().keeping.merged([], true, 0)
    })
    await reopenToday()
    expect(screen.queryByText(NOT_ALL)).toBeNull()
    expect(screen.queryByText(NOW_ALL)).toBeNull()
    act(() => {
      phoneJobs().keeping.merged([], false, 1)
    })
    expect(screen.getByText(NOT_ALL)).toBeTruthy()
  })

  it("shows what is new on a level left with nothing, and never calls Today empty over it", async () => {
    await showToday("2026-10-22T14:00:00Z", "2026-10-22")
    const { phoneJobs } = await import("@/lib/jobs")
    const [first, second] = [await sent(0), await sent(1)]
    const asked = (to: string, event: "offer" | "interview"): string => {
      act(() => {
        phoneJobs().addOutcome(to, event)
      })
      const id = phoneJobs().getSnapshot().state.log.at(-1)?.id
      if (id === undefined) throw new Error(event)
      return id
    }
    const answer = (id: string): void =>
      act(() => {
        phoneJobs().answerOutcome(id, { answer: "done" })
      })
    const offer = asked(first, "offer")
    act(() => {
      phoneJobs().keeping.merged([], true, 0)
    })
    await reopenToday()
    act(() => goTo({ at: "asks", step: "decide" }))
    // Another offer comes, then the first is answered: the new one shows here.
    // One of another concern is still said over it, not lost.
    const next = asked(second, "offer")
    asked(first, "interview")
    expect(screen.getByText("2 new requests for you.")).toBeTruthy()
    answer(offer)
    expect(links().at(-1)?.[1]).toEqual({ outcomeId: next })
    expect(screen.getByText("1 new request for you.")).toBeTruthy()
    // Today lists it too, once I go back there.
    act(() => goTo({ at: "concerns" }))
    expect(heading()).toBeTruthy()
    expect(links().map(([name]) => name)).toEqual(["Offers1"])
    act(() => goTo({ at: "asks", step: "decide" }))
    // With none left here, it says only that.
    answer(next)
    expect(screen.getByText("1 new request for you.")).toBeTruthy()
    expect(screen.getByText("Nothing new is left here.")).toBeTruthy()
    expect(screen.queryByText(EMPTY)).toBeNull()
    // Nor does it say more once I let that go.
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }))
    expect(screen.getByText("Nothing new is left here.")).toBeTruthy()
    act(() => goTo({ at: "concerns" }))
    expect(screen.getByText("1 request waits on you")).toBeTruthy()
  })

  it("keeps one my mail settled where it stood until I come back, not one I answered", async () => {
    vi.setSystemTime(new Date("2026-12-29T17:00:00Z"))
    mockJobs()
    const { phoneJobs } = await import("@/lib/jobs")
    const { seedRequests } = await import("@/test-support/jobs-asks")
    seedRequests(phoneJobs())
    await reopenToday()
    act(() => goTo({ at: "asks", step: "choose-time" }))
    const before = links()
    act(() => {
      phoneJobs().keeping.merged(
        [
          {
            id: "booking-mail-18f0000000000005-18f0000000000100",
            at: "2026-12-29T16:30:00Z",
            type: "step-booking",
            outcomeId: "mail-18f0000000000005",
            source: "mail",
            says: "cancelled",
          },
        ],
        false,
        0
      )
    })
    expect(links()).toEqual(before)
    await reopenToday()
    act(() => goTo({ at: "asks", step: "choose-time" }))
    expect(links()).not.toEqual(before)
  })
})

describe("a request's own screen", () => {
  async function open(outcomeId: string): Promise<void> {
    vi.doMock("@/lib/build-profile", () => ({
      hasAudience: (): boolean => true,
    }))
    vi.setSystemTime(new Date("2026-12-29T17:00:00Z"))
    mockJobs()
    const { phoneJobs } = await import("@/lib/jobs")
    const { seedRequests } = await import("@/test-support/jobs-asks")
    seedRequests(phoneJobs())
    const { BriefScreen } = await import("@/components/jobs/brief")
    render(<BriefScreen outcomeId={outcomeId} card={0} onCard={vi.fn()} />)
  }

  it("names the levels passed by on the way, and keeps them once I answer", async () => {
    await open("mail-18f0000000000008")
    const TRAIL = [
      ["Today", {}],
      ["Offers", { concern: "offer" }],
      ["Answer the offer", { step: "decide" }],
    ]
    expect(links().slice(0, 3)).toEqual(TRAIL)
    const { phoneJobs } = await import("@/lib/jobs")
    act(() => {
      phoneJobs().answerOutcome("mail-18f0000000000008", { answer: "done" })
    })
    expect(links().slice(0, 3)).toEqual(TRAIL)
  })

  it("puts one aside for later, still waiting on me, under my work on Today", async () => {
    const id = "mail-18f0000000000008"
    await open(id)
    fireEvent.click(screen.getByRole("button", { name: "Later" }))
    expect(
      screen.getByText("Saved for later. It’s on Today, under your work.")
    ).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Later" })).toBeNull()
    await reopenToday()
    expect(links().map(([name]) => name)).not.toContain(
      "Offers, with a date, 1"
    )
    expect(links()).toContainEqual([
      "Saved for later, with a date, 1",
      { outcomeId: id },
    ])
    act(() => goTo({ at: "work", work: "later" }))
    expect(
      screen.getByRole("heading", { name: "Saved for later" })
    ).toBeTruthy()
    expect(links()[0]).toEqual(["Today", {}])
  })

  it("of one a later email took the place of, says so and leads there", async () => {
    const id = "mail-18f0000000000001"
    await open(id)
    cleanup()
    const { phoneJobs } = await import("@/lib/jobs")
    const { REPLACED } = await import("@/test-support/jobs-asks")
    phoneJobs().keeping.merged([REPLACED], false, 0)
    const { BriefScreen } = await import("@/components/jobs/brief")
    render(<BriefScreen outcomeId={id} card={0} onCard={vi.fn()} />)
    expect(
      screen.getByText("A later email took the place of this one.")
    ).toBeTruthy()
    expect(links()).toContainEqual([
      "See it",
      { outcomeId: "mail-18f0000000000009" },
    ])
    expect(screen.queryByRole("button", { name: "Later" })).toBeNull()
    // Its email may go too, so the line is on it as on one I answered (C3169).
    expect(screen.queryByText(/leaves your inbox/)).toBeNull()
    cleanup()
    render(<BriefScreen outcomeId={id} card={3} onCard={vi.fn()} />)
    expect(screen.getByText(/leaves your inbox/)).toBeTruthy()
  })

  it("says which job board to read it on, and that it matched no job", async () => {
    await open("mail-18f0000000000013")
    expect(
      screen.getByText(
        "It named no job I could match. The email is still in your inbox."
      )
    ).toBeTruthy()
    expect(
      screen.getByText(
        "A message on Indeed. Open it there: what it says isn’t known here."
      )
    ).toBeTruthy()
  })
})
