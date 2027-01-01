/**
 * @vitest-environment jsdom
 *
 * An ask's four slides on the phone (JOBMAIL-STEP, JC4), one a page, the
 * page the route's: what they ask, the job as I applied, the company, and on
 * the last the way out to their page and what I did, said with one tap, kept as an
 * `answered` event with its day or why, and my words if any.
 */
import type { JobBrief } from "@some-ui/job-desk"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { CompatAsked } from "@/lib/home-link/compat-read"
import type { Answer, JobEvent, Outcome } from "@/lib/jobs/model"
import type { JobsRuntime } from "@/lib/jobs/runtime"

/** The epoch this build's copy of home is at, and what the paired one says of the build. */
const home = vi.hoisted((): { epoch: number; deploy: string | null } => ({
  epoch: 59,
  deploy: null,
}))
vi.mock("@some-ui/server-routes", async (actual) => ({
  ...(await actual<object>()),
  get SERVER_CONTRACT_EPOCH(): number {
    return home.epoch
  },
}))
vi.mock("@/lib/home-link/compat-read", () => ({
  askCompat: (): Promise<CompatAsked> =>
    Promise.resolve({
      kind: "answered",
      answer: {
        status: 200,
        body: JSON.stringify(
          home.deploy === null
            ? { supported: true }
            : { supported: false, deploy: home.deploy }
        ),
      },
    }),
}))
/** Home says it serves this build (null), or is older, and why. */
async function homeSays(deploy: string | null): Promise<void> {
  home.deploy = deploy
  const { servesRun } = await import("@/lib/home-link/serves-now")
  await act(async () => {
    await servesRun().ask("pull")
  })
}

const FP = "acme|data analyst|remote"
/** The last slide, where I say what I did. */
const LAST = 3

function mockJobs(): void {
  // The phone's build, the only one with this screen.
  vi.doMock("@/lib/build-profile", () => ({
    hasAudience: (): boolean => true,
  }))
  vi.doMock("@/lib/jobs", async () => {
    const { createJobsRuntime } = await import("@/lib/jobs/runtime")
    const { ports } = await import("@/lib/jobs/__tests__/fixture")
    const runtime = createJobsRuntime(
      ports({ now: () => new Date(), dayOf: () => "2026-12-09" })
    )
    return { phoneJobs: (): typeof runtime => runtime }
  })
  vi.doMock("@tanstack/react-router", () => ({
    Link: ({ children }: { children: React.ReactNode }): React.JSX.Element => (
      <a href="#x">{children}</a>
    ),
  }))
}

afterEach(() => {
  cleanup()
  home.epoch = 59
  home.deploy = null
  vi.doUnmock("@/lib/build-profile")
  vi.useRealTimers()
  vi.doUnmock("@/lib/jobs")
  vi.doUnmock("@tanstack/react-router")
  vi.resetModules()
})

/**
 * A screen waiting on me, its brief served (the sample, changed by `edit`),
 * and the deck at `card`.
 */
async function showBrief(
  card: number,
  onCard = vi.fn(),
  edit: (brief: JobBrief) => JobBrief = (b) => b
): Promise<string> {
  mockJobs()
  const { phoneJobs } = await import("@/lib/jobs")
  const { sampleBrief } = await import("@some-ui/job-desk/sample")
  phoneJobs().addOutcome(FP, "screen")
  const screenId = phoneJobs().getSnapshot().state.log.at(-1)!.id
  const name = `job-brief-${screenId}.json`
  phoneJobs().keeping.briefsFetched(
    [
      {
        name,
        file: edit({ ...sampleBrief(), outcomeId: screenId, fingerprint: FP }),
      },
    ],
    name,
    []
  )
  const { BriefScreen } = await import("@/components/jobs/brief")
  render(<BriefScreen outcomeId={screenId} card={card} onCard={onCard} />)
  return screenId
}

describe("a next step's deck (JOBMAIL-STEP)", () => {
  it("shows the route's card, and asks for the next by Next", async () => {
    const onCard = vi.fn()
    await showBrief(0, onCard)
    expect(screen.getByText("Data Analyst at Acme")).toBeTruthy()
    expect(
      screen.getByRole("heading", { name: "What they’re asking" })
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Next page of slides" }))
    expect(onCard).toHaveBeenCalledWith(1)
  })

  it("turns on a swipe that starts on the deck's heading, outside the card's text", async () => {
    const onCard = vi.fn()
    await showBrief(1, onCard)
    const heading = screen.getByRole("heading", {
      name: "Data Analyst at Acme",
    })
    fireEvent.touchStart(heading, {
      touches: [{ clientX: 200, clientY: 100, identifier: 0 }],
    })
    fireEvent.touchMove(heading, {
      touches: [{ clientX: 150, clientY: 100, identifier: 0 }],
    })
    fireEvent.touchMove(heading, {
      touches: [{ clientX: 110, clientY: 100, identifier: 0 }],
    })
    fireEvent.touchEnd(heading, { touches: [] })
    expect(onCard).toHaveBeenCalledWith(2)
  })

  it("says the step from its kind's template, with its day, length and their page", async () => {
    await showBrief(0)
    expect(screen.getByText("An assessment")).toBeTruthy()
    expect(
      screen.getByText("They’d like you to take a test or a take-home.")
    ).toBeTruthy()
    expect(screen.getByText(/^Their date: .* · About 60 minutes$/)).toBeTruthy()
    // One recorded by hand has no email to point to.
    expect(
      screen.getByText(
        "You recorded this yourself, so what they wrote isn’t here."
      )
    ).toBeTruthy()
    cleanup()
    await showBrief(LAST)
    expect(
      screen
        .getByRole("link", { name: "Do it on their page" })
        .getAttribute("href")
    ).toBe("https://assess.example/acme/start")
  })

  it("keeps a no-go and why, with my words, in one tap", async () => {
    const id = await showBrief(LAST)
    expect(screen.getByText("It suggests going through.")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Not interested" }))
    expect(
      screen.getByText(/never your words here or why you let one pass/)
    ).toBeTruthy()
    fireEvent.change(screen.getByLabelText("In your own words (optional)"), {
      target: { value: "Timed tests freeze me" },
    })
    act(() => {
      fireEvent.click(
        screen.getByRole("button", {
          name: "I don’t expect to do well in the test",
        })
      )
    })
    const { phoneJobs } = await import("@/lib/jobs")
    expect(phoneJobs().getSnapshot().state.log.at(-1)).toMatchObject({
      type: "answered",
      outcomeId: id,
      answer: "no-go",
      reason: "assessment",
      note: "Timed tests freeze me",
    })
    expect(screen.getByText("Kept. It’s in your record.")).toBeTruthy()
    expect(
      screen.getByText(
        "Closed by you: you don’t expect to do well in the test. This app sent no reply."
      )
    ).toBeTruthy()
  })

  it("keeps what I'm writing while I turn the pages", async () => {
    mockJobs()
    const { phoneJobs } = await import("@/lib/jobs")
    const { sampleBrief } = await import("@some-ui/job-desk/sample")
    phoneJobs().addOutcome(FP, "screen")
    const id = phoneJobs().getSnapshot().state.log.at(-1)!.id
    const name = `job-brief-${id}.json`
    phoneJobs().keeping.briefsFetched(
      [{ name, file: { ...sampleBrief(), outcomeId: id, fingerprint: FP } }],
      name,
      []
    )
    const { BriefScreen } = await import("@/components/jobs/brief")
    const at = (card: number): React.JSX.Element => (
      <BriefScreen outcomeId={id} card={card} onCard={vi.fn()} />
    )
    const { rerender } = render(at(LAST))
    fireEvent.click(screen.getByRole("button", { name: "Not interested" }))
    fireEvent.change(screen.getByLabelText("In your own words (optional)"), {
      target: { value: "Too far" },
    })
    rerender(at(LAST - 1))
    rerender(at(LAST))
    expect(
      screen.getByLabelText("In your own words (optional)")
    ).toHaveProperty("value", "Too far")
  })

  it("keeps a step scheduled on a day, or with no day", async () => {
    const id = await showBrief(LAST)
    fireEvent.click(screen.getByRole("button", { name: "I’ve scheduled it" }))
    fireEvent.change(screen.getByLabelText("Day"), {
      target: { value: "2026-12-12" },
    })
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Keep" }))
    })
    const { phoneJobs } = await import("@/lib/jobs")
    const said = phoneJobs().getSnapshot().state.log.at(-1)
    expect(said).toMatchObject({
      type: "answered",
      outcomeId: id,
      answer: "scheduled",
      on: "2026-12-12",
    })
    expect(said).not.toHaveProperty("note")
    expect(screen.getByText(/^You scheduled it for /)).toBeTruthy()
    fireEvent.click(
      screen.getByRole("button", {
        name: "Change your answer: I’ve scheduled it",
      })
    )
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "No set day" }))
    })
    const again = phoneJobs().getSnapshot().state.log.at(-1)
    expect(again).toMatchObject({ answer: "scheduled" })
    expect(again).not.toHaveProperty("on")
  })

  it("keeps a step done straight away", async () => {
    const id = await showBrief(LAST)
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "I’ve done it" }))
    })
    const { phoneJobs } = await import("@/lib/jobs")
    expect(phoneJobs().getSnapshot().state.log.at(-1)).toMatchObject({
      type: "answered",
      outcomeId: id,
      answer: "done",
    })
    expect(screen.getByText("You said it’s done.")).toBeTruthy()
  })

  it("opens a ready reply in my mail app, addressed and written (JOBMAIL-ACT)", async () => {
    await showBrief(LAST, vi.fn(), (b) => {
      if (b.schema !== "some-ui.job-brief/3") throw new Error("a /3 sample")
      const [step, ...rest] = b.cards
      return {
        ...b,
        cards: [
          {
            ...step,
            act: {
              via: "reply",
              to: "jo+jobs@acme.example",
              subject: "Re: Next steps",
              body: "Hi Jo,\nThursday at 10 works. Thanks!",
            },
          },
          ...rest,
        ],
      }
    })
    expect(
      screen.getByRole("link", { name: "Open your reply" }).getAttribute("href")
    ).toBe(
      "mailto:jo%2Bjobs@acme.example?subject=Re%3A%20Next%20steps&body=Hi%20Jo%2C%0D%0AThursday%20at%2010%20works.%20Thanks!"
    )
  })

  it("shows the company, its highlights and lowlights and how I fit both ways as looked up since, sources one tap down", async () => {
    await showBrief(2)
    for (const name of [
      "The job",
      "The company",
      "Highlights",
      "Lowlights",
      "Why you fit",
      "Why you might not",
    ]) {
      expect(screen.getByRole("heading", { name })).toBeTruthy()
    }
    expect(screen.getByText("Looked up Dec 9.")).toBeTruthy()
    const from = screen.getByText("Where this comes from").closest("details")
    expect(from?.open).toBe(false)
    expect(from?.querySelector("a")?.getAttribute("href")).toBe(
      "https://acme.example/careers/data-analyst"
    )
  })

  it("still shows a /2 deck, its page as Do it", async () => {
    await showBrief(LAST, vi.fn(), (b) => {
      if (b.schema !== "some-ui.job-brief/3") throw new Error("a /3 sample")
      const [step, job, company, , , fitFor, fitAgainst, suggestion] = b.cards
      return {
        ...b,
        schema: "some-ui.job-brief/2",
        cards: [
          {
            card: "step",
            kind: step.kind,
            by: step.by,
            minutes: step.minutes,
            portal: "https://assess.example/old",
          },
          job,
          company,
          fitFor,
          fitAgainst,
          suggestion,
        ],
      }
    })
    expect(
      screen
        .getByRole("link", { name: "Do it on their page" })
        .getAttribute("href")
    ).toBe("https://assess.example/old")
  })

  it("says what my mail showed of a step I left past its day", async () => {
    const id = await showBrief(0)
    const { phoneJobs } = await import("@/lib/jobs")
    act(() => {
      phoneJobs().keeping.merged(
        [
          {
            id: `step-${id}`,
            at: "2026-12-13T10:00:00Z",
            type: "step-settled",
            outcomeId: id,
            due: "2026-12-12",
            settled: "lapsed",
            source: "mail",
          },
        ],
        false,
        0
      )
    })
    expect(
      screen.getByText(
        "Its day passed, and nothing in your mail showed it was done."
      )
    ).toBeTruthy()
  })

  it("badges the step of a board's message notice with the board (C2235)", async () => {
    mockJobs()
    const { phoneJobs } = await import("@/lib/jobs")
    const { sampleBrief } = await import("@some-ui/job-desk/sample")
    const { BOARD_NOTICE_NOTES } = await import("@some-ui/job-desk")
    phoneJobs().keeping.merged(
      [
        {
          id: "mail-n1",
          at: "2026-12-12T18:00:00Z",
          type: "outcome",
          fingerprint: FP,
          event: "reply",
          on: "2026-12-12",
          note: BOARD_NOTICE_NOTES.indeed ?? "",
          source: "mail",
        },
      ],
      false,
      0
    )
    const name = "job-brief-mail-n1.json"
    phoneJobs().keeping.briefsFetched(
      [
        {
          name,
          file: { ...sampleBrief(), outcomeId: "mail-n1", fingerprint: FP },
        },
      ],
      name,
      []
    )
    const { BriefScreen } = await import("@/components/jobs/brief")
    render(<BriefScreen outcomeId="mail-n1" card={0} onCard={vi.fn()} />)
    expect(screen.getByText("Indeed")).toBeTruthy()
    expect(
      screen.getByText(
        "A message on Indeed. Open it there: what it says isn’t known here."
      )
    ).toBeTruthy()
  })

  const BOARDS = [
    ["Indeed", "indeed", "https://messages.indeed.com/"],
    ["LinkedIn", "linkedin", "https://www.linkedin.com/messaging/"],
  ] as const
  it.each(
    BOARDS.flatMap(([board, key, href]) =>
      ([null, "link", "reply"] as const).flatMap((deck) =>
        [true, false].map((hasJob) => [board, key, href, deck, hasJob] as const)
      )
    )
  )(
    "leads to a message on %s (%s) by its name, at %s, whatever its deck (%s) or job (%s) (#3905, C3170)",
    async (board, key, href, deck, hasJob) => {
      vi.setSystemTime(new Date("2026-12-12T20:00:00Z"))
      mockJobs()
      const { phoneJobs } = await import("@/lib/jobs")
      const { sampleBrief } = await import("@some-ui/job-desk/sample")
      const { BOARD_NOTICE_NOTES } = await import("@some-ui/job-desk")
      const told = {
        id: "mail-n1",
        at: "2026-12-12T18:00:00Z",
        event: "reply",
        on: "2026-12-12",
        note: BOARD_NOTICE_NOTES[key] ?? "",
        source: "mail",
      } as const
      phoneJobs().keeping.merged(
        [
          hasJob
            ? { ...told, type: "outcome", fingerprint: FP }
            : { ...told, type: "mail-waiting", company: "Acme" },
        ],
        false,
        0
      )
      const base = sampleBrief()
      if (base.schema !== "some-ui.job-brief/3") throw new Error("a /3 sample")
      const [step, ...rest] = base.cards
      const way =
        deck === "link"
          ? ({ via: "link", url: "https://acme.example/apply" } as const)
          : ({
              via: "reply",
              to: "a@acme.example",
              subject: "Re: Hello",
              body: "Hello",
            } as const)
      const cards: typeof base.cards = [{ ...step, act: way }, ...rest]
      const fingerprint = hasJob ? FP : null
      const file = { ...base, outcomeId: "mail-n1", fingerprint, cards }
      const name = "job-brief-mail-n1.json"
      if (deck !== null)
        phoneJobs().keeping.briefsFetched([{ name, file }], name, [])
      const { BriefScreen } = await import("@/components/jobs/brief")
      render(<BriefScreen outcomeId="mail-n1" card={3} onCard={vi.fn()} />)
      const link = screen.getByRole("link", { name: `Open it on ${board}` })
      expect(link.getAttribute("href")).toBe(href)
      expect(
        screen.getByText(
          `It opens your messages on ${board}. Read theirs, then come back and say here what you did.`
        )
      ).toBeTruthy()
      // No other way to them, and never "their page".
      expect(document.querySelector('a[href^="mailto:"]')).toBeNull()
      expect(document.querySelector('a[href$="acme.example/apply"]')).toBeNull()
      expect(document.body.textContent).not.toMatch(/pens their page/)
      fireEvent.click(link)
      expect(
        screen.getByText("You opened it Dec 12. Say below what you did.")
      ).toBeTruthy()
      const dealt = "I’ve dealt with it there"
      expect(screen.queryByRole("button", { name: "I’ve done it" })).toBeNull()
      fireEvent.click(screen.getByRole("button", { name: dealt }))
      expect(phoneJobs().getSnapshot().state.log.at(-1)).toMatchObject({
        type: "answered",
        outcomeId: "mail-n1",
        answer: "done",
      })
      // Set for a day to come, it is in the diary first (JT9).
      act(() => {
        phoneJobs().keeping.merged(
          [
            {
              id: "booking-mail-n1-18f0000000000099",
              at: "2026-12-13T01:00:00Z",
              type: "step-booking",
              outcomeId: "mail-n1",
              source: "mail",
              says: "booked",
              appointment: {
                at: { day: "2026-12-20", time: null, until: null, zone: null },
                mode: "video",
                join: null,
                place: null,
              },
            },
          ],
          false,
          0
        )
      })
      cleanup()
      render(<BriefScreen outcomeId="mail-n1" card={3} onCard={vi.fn()} />)
      expect(screen.queryByRole("button", { name: dealt })).toBeNull()
      expect(
        screen.getByRole("button", { name: /It’s in my diary/ })
      ).toBeTruthy()
    }
  )

  it("shows no board for a reply by email", async () => {
    await showBrief(0)
    expect(screen.queryByText(/A message on/)).toBeNull()
  })

  it("says nothing waits at an address no ask has", async () => {
    mockJobs()
    const { BriefScreen } = await import("@/components/jobs/brief")
    render(<BriefScreen outcomeId="mail-x" card={0} onCard={vi.fn()} />)
    expect(screen.getByText("Nothing here waits on you.")).toBeTruthy()
    // Nothing in the record to answer.
    expect(screen.queryByRole("button", { name: "I’ve done it" })).toBeNull()
  })

  it.each([
    ["my mail", "mail", true],
    ["the phone", undefined, false],
  ] as const)(
    "lets an ask from %s with no brief pass, and says what becomes of its email",
    async (_, source, goes) => {
      mockJobs()
      const { phoneJobs } = await import("@/lib/jobs")
      const on = "2026-12-08"
      const at = "2026-12-08T18:00:00Z"
      phoneJobs().keeping.merged(
        [
          {
            id: "mail-a0",
            at,
            type: "applied",
            fingerprint: FP,
            company: "Acme",
            title: "Data Analyst",
            location: "Remote",
            board: "indeed",
            on,
            note: "",
            source: "mail",
          },
          {
            id: "r1",
            at,
            type: "outcome",
            fingerprint: FP,
            event: "reply",
            on,
            note: "",
            ...(source === undefined ? {} : { source }),
          },
        ],
        false,
        0
      )
      const { BriefScreen } = await import("@/components/jobs/brief")
      const slide = (card: number): React.JSX.Element => (
        <BriefScreen outcomeId="r1" card={card} onCard={vi.fn()} />
      )
      const { rerender } = render(slide(0))
      expect(screen.getByText("Data Analyst at Acme")).toBeTruthy()
      expect(
        screen.getByText("Dec 8: They wrote back, and the next step is yours.")
      ).toBeTruthy()
      if (source === "mail") {
        expect(
          screen.getByText(
            "Their exact words aren’t kept here. They came in the email of Dec 8."
          )
        ).toBeTruthy()
      }
      // With no deck, what the record itself holds of the application.
      rerender(slide(1))
      expect(screen.getByText("Indeed")).toBeTruthy()
      expect(screen.getByText("Not kept then: the pay.")).toBeTruthy()
      rerender(slide(LAST))
      fireEvent.click(screen.getByRole("button", { name: "Not interested" }))
      act(() => {
        fireEvent.click(screen.getByRole("button", { name: "The role" }))
      })
      expect(
        screen.getByText("Closed by you: the role. This app sent no reply.")
      ).toBeTruthy()
      expect(screen.queryByText(/leaves your inbox/) !== null).toBe(goes)
      expect(screen.queryByText(/the next step is yours/)).toBeNull()
      expect(phoneJobs().getSnapshot().state.log.at(-1)).toMatchObject({
        type: "answered",
        outcomeId: "r1",
        answer: "no-go",
      })
    }
  )
})

describe("an exact request's slides (JC4)", () => {
  // The inbox's own day: a request whose day has gone by is no more on Today.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-12-29T17:00:00Z"))
  })
  async function showAsk(message: string, card: number): Promise<void> {
    mockJobs()
    const { phoneJobs } = await import("@/lib/jobs")
    const { seedRequests } = await import("@/test-support/jobs-asks")
    seedRequests(phoneJobs())
    const { BriefScreen } = await import("@/components/jobs/brief")
    render(
      <BriefScreen
        outcomeId={`mail-18f00000000000${message}`}
        card={card}
        onCard={vi.fn()}
      />
    )
  }
  const link = (name: string): string | null | undefined =>
    screen.queryByRole("link", { name })?.getAttribute("href")

  it("says at its head that a moved interview is moved, and which time is off (JT5, #4640)", async () => {
    await showAsk("09", 0)
    expect(
      screen.getByText("They’ve written again about your interview.")
    ).toBeTruthy()
    expect(
      screen.getByText("This takes the place of what they asked before.")
    ).toBeTruthy()
    const { phoneJobs } = await import("@/lib/jobs")
    const { REPLACED, REPLACED_BOOKING } =
      await import("@/test-support/jobs-asks")
    act(() => {
      phoneJobs().keeping.merged([REPLACED, REPLACED_BOOKING], false, 0)
    })
    // The page keeps what it said when I opened it.
    cleanup()
    await showAsk("09", 0)
    expect(
      screen.getByText("They’ve changed the time of your interview.")
    ).toBeTruthy()
    expect(
      screen.getByText(
        "This takes the place of the one set for Wed, Dec 30, 11:00 AM Pacific. That time is off."
      )
    ).toBeTruthy()
    cleanup()
    // One that takes no one's place reads as it did.
    await showAsk("05", 0)
    expect(screen.queryByText(/^This takes the place/)).toBeNull()
    expect(screen.getByText("They’d like a first call with you.")).toBeTruthy()
  })

  it("says under the way to do it what is left to me there (JT7, #4641)", async () => {
    for (const [message, says] of [
      ["05", /^It opens their page/],
      ["09", /with a reply started .* Fill in each \[bracket\], send it/],
      ["12", /with the reply written .* attach the file, send it/],
    ] as const) {
      await showAsk(message, 3)
      expect(screen.getByText(says)).toBeTruthy()
      cleanup()
    }
  })

  it("says each ask by its own facts, never another's", async () => {
    await showAsk("04", 0)
    expect(screen.getByText("Up to 3")).toBeTruthy()
    expect(screen.getByText("Allowed, if you say you used it")).toBeTruthy()
    expect(screen.getByText("log-reading-worksheet.pdf")).toBeTruthy()
    expect(screen.getByText(/^Please complete the log-reading/)).toBeTruthy()
    expect(screen.getByText("They wrote")).toBeTruthy()
    // No link to the email, nor a word that sends me to it: it has a page.
    expect(document.body.textContent).not.toContain("your job mail goes to")
    // The same job's other ask, named here and a tap away.
    expect(screen.getByText("They also asked")).toBeTruthy()
    expect(screen.getByText("Choose a time")).toBeTruthy()
    cleanup()
    await showAsk("12", 0)
    expect(screen.queryByText("log-reading-worksheet.pdf")).toBeNull()
    expect(screen.queryByText("Up to 3")).toBeNull()
    expect(screen.queryByText("They also asked")).toBeNull()
  })

  it("leads to their page, a ready reply, or the address, whichever they gave", async () => {
    await showAsk("05", 3)
    expect(link("Do it on their page")).toBe(
      "https://northline-systems.example/schedule"
    )
    cleanup()
    await showAsk("09", 3)
    expect(
      screen
        .getByRole("link", { name: "Open your reply" })
        .getAttribute("target")
    ).toBeNull()
    expect(link("Open your reply")).toMatch(
      /^mailto:recruiting@pine-network\.example\?subject=/
    )
    cleanup()
    await showAsk("08", 3)
    expect(link("Write to hiring@ridge-computing.example")).toBe(
      "mailto:hiring@ridge-computing.example"
    )
    // It may also turn me down for another job, so nothing sends me to it (C1896).
    expect(document.body.textContent).not.toContain("your job mail goes to")
    expect(
      screen.getByText("Answer them, then say here what you did.")
    ).toBeTruthy()
  })

  it.each([
    [
      "While it’s in the inbox, searching there for their words finds it. Answer them, then say here what you did.",
      {},
    ],
    [
      "While it’s in the inbox, searching there for Ridge Computing finds it. Answer them, then say here what you did.",
      // One whose words can't be quoted has no facts either.
      { excerpt: null, happens: null, replyBy: null, minutes: null },
    ],
  ])(
    "says which email it is, with no link, when only the email says how to answer: %s (C3114)",
    async (ends, facts) => {
      await showAsk("08", 3)
      const { phoneJobs } = await import("@/lib/jobs")
      const { sampleRequests } = await import("@some-ui/job-desk/sample")
      const id = "mail-18f0000000000008"
      const file = structuredClone(
        sampleRequests().find(({ brief }) => brief.outcomeId === id)?.brief
      )
      if (file?.schema !== "some-ui.job-brief/4") throw new Error("no deck")
      const bare = { reply: null, mode: null, place: null, ai: null }
      Object.assign(file.cards[0], { ...bare, attempts: null, ...facts })
      const name = `job-brief-${id}-r2.json`
      act(() => {
        phoneJobs().keeping.briefsFetched([{ name, file }], name, [])
      })
      cleanup()
      const { BriefScreen } = await import("@/components/jobs/brief")
      const slide = (card: number): string => {
        cleanup()
        render(<BriefScreen outcomeId={id} card={card} onCard={vi.fn()} />)
        return document.body.textContent
      }
      const where = `What they wrote came in ${file.company}’s email of Dec 29, to the Gmail your job mail goes to.`
      const says = `${where} ${ends}`
      expect(slide(3)).toContain(says)
      expect(slide(0)).toContain("They wroteTue, Dec 29")
      for (const a of document.querySelectorAll("a"))
        expect(a.href).not.toContain("mail.google.com")
      // Turned down since, it reads the same (C1896).
      act(() => {
        phoneJobs().addOutcome(file.fingerprint ?? "", "rejected")
      })
      expect(slide(3)).toContain(says)
      // Answered, its email may be gone: it says where it came, no way to it.
      for (const answer of ["done", "scheduled"] as const) {
        act(() => {
          phoneJobs().answerOutcome(id, { answer })
        })
        expect(slide(3)).toContain(where)
        expect(slide(3)).not.toContain(ends)
        expect(slide(3)).toContain("An email leaves your inbox once nothing")
      }
    }
  )

  it.each([
    ["their page", true],
    ["no way at all", false],
  ])(
    "sends me to the email of an older deck only where it gives none: %s (C3114)",
    async (_way, hasPage) => {
      await showAsk("08", 0)
      const { phoneJobs } = await import("@/lib/jobs")
      const { sampleBrief } = await import("@some-ui/job-desk/sample")
      const id = "mail-18f0000000000008"
      const file = { ...sampleBrief(), outcomeId: id }
      if (!hasPage) Object.assign(file.cards[0], { act: null })
      const name = `job-brief-${id}-r2.json`
      act(() => {
        phoneJobs().keeping.briefsFetched([{ name, file }], name, [])
      })
      const { BriefScreen } = await import("@/components/jobs/brief")
      const slide = (card: number): string => {
        cleanup()
        render(<BriefScreen outcomeId={id} card={card} onCard={vi.fn()} />)
        return document.body.textContent
      }
      expect(slide(0)).toContain("Their exact words aren’t kept here.")
      expect(slide(0).includes("They came in the email of Dec 29.")).toBe(
        !hasPage
      )
      expect(slide(3)).not.toContain("your job mail goes to")
      expect(slide(3).includes("Answer them, then say")).toBe(!hasPage)
    }
  )

  it.each([
    [
      "it was done",
      {
        type: "step-settled",
        due: "2026-12-09",
        settled: "done",
        evidence: "completed",
      },
    ],
    [
      "its day passed",
      { type: "step-settled", due: "2026-12-09", settled: "lapsed" },
    ],
    ["they called it off", { type: "step-booking", says: "cancelled" }],
  ] as const)(
    "reads the same, turned down or not, once my mail said %s, with no brief (C1896, C3169)",
    async (_says, word) => {
      mockJobs()
      const { phoneJobs } = await import("@/lib/jobs")
      const at = "2026-12-08T18:00:00Z"
      const keep = (
        events: Parameters<ReturnType<typeof phoneJobs>["keeping"]["merged"]>[0]
      ): void => {
        act(() => {
          phoneJobs().keeping.merged(events, false, 0)
        })
      }
      const reply = {
        type: "outcome",
        fingerprint: FP,
        note: "",
        source: "mail",
      } as const
      keep([{ ...reply, id: "r1", at, event: "interview", on: "2026-12-08" }])
      const { BriefScreen } = await import("@/components/jobs/brief")
      const slide = (card: number): string => {
        cleanup()
        render(<BriefScreen outcomeId="r1" card={card} onCard={vi.fn()} />)
        return document.body.textContent
      }
      // While it waits, nothing speaks of its leaving.
      expect(slide(3)).not.toContain("leaves your inbox")
      keep([
        {
          id: "step-r1",
          at: "2026-12-10T18:00:00Z",
          outcomeId: "r1",
          source: "mail",
          ...word,
        },
      ])
      const before = [slide(0), slide(3)]
      expect(before[1]).toContain("leaves your inbox")
      keep([
        {
          ...reply,
          id: "r2",
          at: "2026-12-11T18:00:00Z",
          event: "rejected",
          on: "2026-12-11",
        },
      ])
      expect([slide(0), slide(3)]).toEqual(before)
    }
  )

  it("says a request with no job here is in the inbox only while it waits (C3169)", async () => {
    const there = (): boolean =>
      document.body.textContent.includes("still in your inbox")
    await showAsk("13", 0)
    expect(there()).toBe(true)
    const { phoneJobs } = await import("@/lib/jobs")
    act(() => {
      phoneJobs().answerOutcome("mail-18f0000000000013", { answer: "done" })
    })
    cleanup()
    const { BriefScreen } = await import("@/components/jobs/brief")
    render(
      <BriefScreen
        outcomeId="mail-18f0000000000013"
        card={0}
        onCard={vi.fn()}
      />
    )
    expect(screen.getByText("It named no job I could match.")).toBeTruthy()
    expect(there()).toBe(false)
  })

  it("answers only the ask on screen, and moves nothing else on it", async () => {
    await showAsk("04", 0)
    const { phoneJobs } = await import("@/lib/jobs")
    act(() => {
      phoneJobs().answerOutcome("mail-18f0000000000010", { answer: "done" })
    })
    expect(screen.getByText("Choose a time")).toBeTruthy()
    expect(screen.queryByText("You said it’s done.")).toBeNull()
    act(() => {
      phoneJobs().answerOutcome("mail-18f0000000000004", { answer: "done" })
    })
    expect(screen.getByText("You said it’s done.")).toBeTruthy()
  })

  it("says nothing of an application for a reply that matched none", async () => {
    await showAsk("13", 1)
    expect(
      screen.getByText("No application of yours is matched to this one.")
    ).toBeTruthy()
    cleanup()
    await showAsk("13", 2)
    expect(screen.getByText("Looked up Dec 29.")).toBeTruthy()
  })

  it("holds still when a brief or a rejection comes while I look, and keeps what I'm writing", async () => {
    mockJobs()
    const { phoneJobs } = await import("@/lib/jobs")
    const { sampleBrief } = await import("@some-ui/job-desk/sample")
    phoneJobs().addOutcome(FP, "interview")
    const id = phoneJobs().getSnapshot().state.log.at(-1)?.id ?? ""
    const { BriefScreen } = await import("@/components/jobs/brief")
    // Past the last slide is the last.
    const { container } = render(
      <BriefScreen outcomeId={id} card={7} onCard={vi.fn()} />
    )
    // Its job isn't in the record's list: named as it is known, and still mine to answer.
    expect(screen.getByText("data analyst at acme")).toBeTruthy()
    fireEvent.change(screen.getByLabelText("In your own words (optional)"), {
      target: { value: "Too far" },
    })
    const before = container.textContent
    const name = `job-brief-${id}.json`
    act(() => {
      phoneJobs().keeping.briefsFetched(
        [{ name, file: { ...sampleBrief(), outcomeId: id } }],
        name,
        []
      )
      phoneJobs().addOutcome(FP, "rejected")
    })
    expect(container.textContent).toBe(before)
    expect(
      screen.getByLabelText("In your own words (optional)")
    ).toHaveProperty("value", "Too far")
    // Opened again, a job that ended has nothing to answer.
    cleanup()
    render(<BriefScreen outcomeId={id} card={0} onCard={vi.fn()} />)
    expect(screen.getByText("An assessment")).toBeTruthy()
  })

  it("reads the same, and lets me answer again, whatever became of a job whose request I answered (JT6, #4642, C1896)", async () => {
    mockJobs()
    const { phoneJobs } = await import("@/lib/jobs")
    const { BriefScreen } = await import("@/components/jobs/brief")
    const jobs = phoneJobs()
    const { sampleBrief } = await import("@some-ui/job-desk/sample")
    const answers: ReadonlyArray<Answer> = [
      { answer: "no-go", reason: "timing" },
      { answer: "done" },
      { answer: "scheduled" },
      // A day ahead: one that has gone by waits on me again (JT10).
      { answer: "scheduled", on: "2027-01-20" },
    ]
    const cases = answers.flatMap((said) =>
      (["interview", "screen", "reply", "offer"] as const).flatMap((event) =>
        [true, false].flatMap((withDeck) =>
          [true, false].map((listed) => ({ said, event, withDeck, listed }))
        )
      )
    )
    const told = cases.flatMap(({ said, event, withDeck, listed }, n) => {
      const fingerprint = `company ${String(n)}|role|remote`
      const mailed = (id: string, day: string, of: Outcome): JobEvent => ({
        id: `mail-${id}${String(n)}`,
        at: `${day}T18:00:00Z`,
        type: "outcome",
        fingerprint,
        event: of,
        on: day,
        note: "",
        source: "mail",
      })
      const [ask, sibling] = [
        mailed("a", "2026-12-07", event),
        mailed("b", "2026-12-08", "interview"),
      ]
      jobs.keeping.merged(
        [
          ...(listed
            ? [
                {
                  id: `mail-applied-${String(n)}`,
                  at: "2026-12-01T18:00:00Z",
                  type: "applied",
                  fingerprint,
                  company: `Company ${String(n)}`,
                  title: "Role",
                  location: "Remote",
                  board: "indeed",
                  on: "2026-12-01",
                  note: "",
                  source: "mail",
                } as const,
              ]
            : []),
          ask,
          sibling,
        ],
        false,
        0
      )
      if (withDeck) {
        const name = `job-brief-${ask.id}.json`
        const file = { ...sampleBrief(), outcomeId: ask.id, fingerprint }
        jobs.keeping.briefsFetched([{ name, file }], name, [])
      }
      jobs.answerOutcome(ask.id, said)
      /** The four slides, "Not interested" opened on the last. */
      const read = (): ReadonlyArray<string> =>
        [0, 1, 2, LAST].map((card) => {
          cleanup()
          render(
            <BriefScreen outcomeId={ask.id} card={card} onCard={vi.fn()} />
          )
          if (card === LAST) {
            const no = screen.getByRole("button", { name: /Not interested$/ })
            if (no.getAttribute("aria-expanded") === "false")
              fireEvent.click(no)
          }
          // Ids differ from one drawing to the next.
          return document.body.innerHTML.replaceAll(/_r_[0-9a-z]+_/g, "id")
        })
      const before = read()
      jobs.keeping.merged([mailed("r", "2026-12-09", "rejected")], false, 0)
      const after = read()
      return before.flatMap((slide, at) =>
        slide === after[at] ? [] : [{ said, event, withDeck, listed, at }]
      )
    })
    expect(cases).toHaveLength(64)
    expect(told).toEqual([])
    // The last one's page, where I can answer it again.
    fireEvent.click(screen.getByRole("button", { name: /I’ve done it$/ }))
    expect(jobs.getSnapshot().state.log.at(-1)).toMatchObject({
      type: "answered",
      outcomeId: "mail-a63",
      answer: "done",
    })
  })

  it("lets go of its word that it was kept after a while, each time anew, and never of one that wasn't (#4645)", async () => {
    vi.useFakeTimers({ now: Date.now() })
    await showAsk("05", 3)
    const kept = (): boolean =>
      screen.queryByText("Kept. It’s in your record.") !== null
    const wait = (ms: number): void =>
      act(() => {
        vi.advanceTimersByTime(ms)
      })
    const done = (): void => {
      fireEvent.click(screen.getByRole("button", { name: /I’ve done it$/ }))
    }
    done()
    wait(4_000)
    done()
    wait(4_000)
    expect(kept()).toBe(true)
    wait(1_000)
    expect(kept()).toBe(false)
    const { phoneJobs } = await import("@/lib/jobs")
    vi.spyOn(phoneJobs(), "answerOutcome").mockReturnValue(false)
    done()
    wait(60_000)
    expect(
      screen.getByText("That wasn’t kept on this phone. Try again.")
    ).toBeTruthy()
  })

  it("says once where a request went when I open their page, and not of one in my work already (#4643)", async () => {
    vi.useFakeTimers({ now: Date.now() })
    await showAsk("05", 3)
    const says = "It’s under In progress on Today now, till you answer it."
    const open = (): void => {
      const way = screen.getByRole("link", { name: "Do it on their page" })
      way.addEventListener("click", (e) => e.preventDefault(), { once: true })
      fireEvent.click(way)
    }
    open()
    expect(screen.getByText(says)).toBeTruthy()
    act(() => {
      vi.advanceTimersByTime(5_000)
    })
    expect(screen.queryByText(says)).toBeNull()
    open()
    expect(screen.queryByText(says)).toBeNull()
    // It is where it said.
    const { phoneJobs } = await import("@/lib/jobs")
    const { asksOf } = await import("@/lib/jobs/concerns")
    const { state, drafts } = phoneJobs().getSnapshot()
    const at = asksOf(state, drafts, "2026-12-29").find((a) =>
      a.id.endsWith("05")
    )?.at
    expect(at).toBe("started")
  })

  it.each<[string, "before" | "after"]>([
    ["put aside", "before"],
    ["begun by a word of mine", "before"],
    ["answered", "before"],
    ["turned down with its job", "before"],
    ["taken back", "before"],
    ["answered on another phone", "after"],
  ])(
    "says nothing of In progress for a request %s, %s I open its page (#4643)",
    async (how, when) => {
      await showAsk("05", 3)
      const id = "mail-18f0000000000005"
      const { phoneJobs } = await import("@/lib/jobs")
      const at = "2026-12-29T23:30:00Z"
      const ask = phoneJobs()
        .getSnapshot()
        .state.log.find((e) => e.id === id)
      if (ask?.type !== "outcome") throw new Error("05")
      const hear = (event: JobEvent): void => {
        phoneJobs().keeping.merged([event], false, 0)
      }
      const happens: Readonly<Record<string, () => void>> = {
        "put aside": () => {
          fireEvent.click(screen.getByRole("button", { name: "Later" }))
        },
        "begun by a word of mine": () => {
          fireEvent.change(
            screen.getByLabelText("In your own words (optional)"),
            { target: { value: "Thursday" } }
          )
        },
        answered: () => {
          phoneJobs().answerOutcome(id, { answer: "done" })
        },
        "turned down with its job": () => {
          hear({ ...ask, id: "mail-r", at, event: "rejected" })
        },
        "taken back": () => {
          hear({ id: "w1", at, type: "outcome-withdrawn", outcomeId: id })
        },
        "answered on another phone": () => {
          hear({
            id: "a1",
            at,
            type: "answered",
            outcomeId: id,
            answer: "done",
          })
        },
      }
      const open = (): void => {
        const way = screen.getByRole("link", { name: "Do it on their page" })
        way.addEventListener("click", (e) => e.preventDefault())
        fireEvent.click(way)
      }
      const begun = (): boolean =>
        screen.queryByText(/^It’s under In progress/) !== null
      if (when === "after") {
        open()
        expect(begun()).toBe(true)
      }
      act(() => happens[how]())
      if (when === "before") open()
      expect(begun()).toBe(false)
      // One answered is begun no more.
      const draft = phoneJobs().getSnapshot().drafts
      if (how === "answered")
        expect(JSON.stringify(draft)).not.toContain('openedOn":"')
    }
  )

  it("lets go of its word that one is put aside too", async () => {
    vi.useFakeTimers({ now: Date.now() })
    await showAsk("09", 3)
    const says = "Saved for later. It’s on Today, under your work."
    fireEvent.click(screen.getByRole("button", { name: "Later" }))
    expect(screen.getByText(says)).toBeTruthy()
    act(() => {
      vi.advanceTimersByTime(5_000)
    })
    expect(screen.queryByText(says)).toBeNull()
  })

  it("keeps saying that it closed only some of a job's requests", async () => {
    vi.useFakeTimers({ now: Date.now() })
    await showAsk("04", 3)
    const { phoneJobs } = await import("@/lib/jobs")
    const { answerOutcome } = phoneJobs()
    vi.spyOn(phoneJobs(), "answerOutcome").mockImplementation(
      (id, said) => id === "mail-18f0000000000004" && answerOutcome(id, said)
    )
    fireEvent.click(screen.getByRole("button", { name: "Not interested" }))
    fireEvent.click(screen.getByRole("button", { name: /^The whole job/ }))
    fireEvent.click(screen.getByRole("button", { name: "The pay" }))
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(screen.getByText(/^This request is closed\. Not every/)).toBeTruthy()
  })

  it("keeps what I began while I'm away, and says what I opened, never that I did it", async () => {
    await showAsk("05", 3)
    const way = screen.getByRole("link", { name: "Do it on their page" })
    way.addEventListener("click", (e) => e.preventDefault())
    fireEvent.click(way)
    expect(screen.getByText(/^You opened it .* Say below/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText("In your own words (optional)"), {
      target: { value: "Asked for Thursday" },
    })
    const { phoneJobs } = await import("@/lib/jobs")
    expect(
      phoneJobs()
        .getSnapshot()
        .state.log.some((e) => e.type === "answered")
    ).toBe(false)
    cleanup()
    const { BriefScreen } = await import("@/components/jobs/brief")
    render(
      <BriefScreen
        outcomeId="mail-18f0000000000005"
        card={3}
        onCard={vi.fn()}
      />
    )
    expect(
      screen.getByLabelText("In your own words (optional)")
    ).toHaveProperty("value", "Asked for Thursday")
    expect(screen.getByText(/^You opened it/)).toBeTruthy()
  })

  it("takes why I say no aloud, before I pick a reason, and keeps it for me alone (C3095)", async () => {
    // Before the microphone takes its clock, which the wait below moves on.
    vi.setSystemTime(new Date("2026-12-29T17:00:00Z"))
    await showAsk("04", 3)
    const { takeButton } = await import("@some-ui/voice-capture/testing")
    expect(screen.queryByText(/^Or say why/)).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "I’ve scheduled it" }))
    expect(screen.queryByText(/^Or say why/)).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Not interested" }))
    expect(
      screen.getByText(
        "Or say why, up to a minute, then pick a reason. What you say goes home once you answer, and stays there. No run reads it, and nothing sends it on."
      )
    ).toBeTruthy()
    const pay = (): HTMLElement =>
      screen.getByRole("button", { name: "The pay" })
    fireEvent.click(takeButton())
    const { phoneJobs } = await import("@/lib/jobs")
    const jobs = phoneJobs()
    await waitFor(() =>
      expect(jobs.voice.getSnapshot().take.kind).toBe("recording")
    )
    expect(pay()).toHaveProperty("disabled", true)
    // Long enough to be a take.
    vi.setSystemTime(Date.now() + 3_000)
    fireEvent.click(takeButton())
    await waitFor(() => expect(jobs.getSnapshot().state.voice).toHaveLength(1))
    expect(pay()).toHaveProperty("disabled", false)
    const [note] = jobs.getSnapshot().state.voice
    fireEvent.click(pay())
    expect(jobs.getSnapshot().state.log.at(-1)).toMatchObject({
      type: "answered",
      answer: "no-go",
      reason: "pay",
      voice: [note.id],
    })
    expect(screen.queryByText(/^Or say why/)).toBeNull()
  })

  it("offers no recorder in a build whose copy of home is older, and a reason still answers (C3095)", async () => {
    home.epoch = 58
    await showAsk("04", 3)
    fireEvent.click(screen.getByRole("button", { name: "Not interested" }))
    expect(screen.queryByText(/^Or say why/)).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "The pay" }))
    const { phoneJobs } = await import("@/lib/jobs")
    const said = phoneJobs().getSnapshot().state.log.at(-1)
    expect(said).toMatchObject({ answer: "no-go", reason: "pay" })
    expect(said).not.toHaveProperty("voice")
  })

  it("follows home's word while the form is open, but never takes away what is being said, or was", async () => {
    vi.setSystemTime(new Date("2026-12-29T17:00:00Z"))
    await showAsk("04", 3)
    const { takeButton } = await import("@some-ui/voice-capture/testing")
    const { phoneJobs } = await import("@/lib/jobs")
    const jobs = phoneJobs()
    const offered = (): boolean => screen.queryByText(/^Or say why/) !== null
    fireEvent.click(screen.getByRole("button", { name: "Not interested" }))
    // Nothing said yet: offered, and the note would wait here.
    expect(offered()).toBe(true)
    await homeSays("wanted")
    expect(offered()).toBe(false)
    await homeSays(null)
    expect(offered()).toBe(true)
    fireEvent.click(takeButton())
    await waitFor(() =>
      expect(jobs.voice.getSnapshot().take.kind).toBe("recording")
    )
    await homeSays("wanted")
    expect(jobs.voice.getSnapshot().take.kind).toBe("recording")
    vi.setSystemTime(Date.now() + 3_000)
    fireEvent.click(takeButton())
    await waitFor(() => expect(jobs.getSnapshot().state.voice).toHaveLength(1))
    expect(offered()).toBe(true)
    // Another request's form isn't offered one for it.
    cleanup()
    const { BriefScreen } = await import("@/components/jobs/brief")
    render(
      <BriefScreen
        outcomeId="mail-18f0000000000010"
        card={3}
        onCard={vi.fn()}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: "Not interested" }))
    expect(offered()).toBe(false)
  })

  it("closes this request alone unless I say the whole job, and then only what I saw open", async () => {
    const answers = async (): Promise<ReadonlyArray<unknown>> => {
      const { phoneJobs } = await import("@/lib/jobs")
      return phoneJobs()
        .getSnapshot()
        .state.log.flatMap((e) =>
          e.type === "answered" ? [[e.outcomeId, e.answer, e.note]] : []
        )
    }
    const pass = (): void => {
      fireEvent.click(screen.getByRole("button", { name: "The pay" }))
    }
    const [A, B] = ["mail-18f0000000000004", "mail-18f0000000000010"]
    await showAsk("04", 3)
    fireEvent.click(screen.getByRole("button", { name: "Not interested" }))
    pass()
    expect(await answers()).toEqual([[A, "no-go", undefined]])
    expect(
      screen.getByText(
        "An email leaves your inbox once nothing in it is needed. Nothing you say here brings it back."
      )
    ).toBeTruthy()

    cleanup()
    vi.resetModules()
    await showAsk("04", 3)
    const { phoneJobs } = await import("@/lib/jobs")
    act(() => {
      phoneJobs().addOutcome(
        "tallgrass freight|software engineer dispatch tools|not stated",
        "offer"
      )
    })
    fireEvent.change(screen.getByLabelText("In your own words (optional)"), {
      target: { value: "Too far" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Not interested" }))
    fireEvent.click(
      screen.getByRole("button", { name: "The whole job, 2 open requests" })
    )
    pass()
    expect(await answers()).toEqual([
      [A, "no-go", "Too far"],
      [B, "no-go", undefined],
    ])
  })

  it("closes with the job only what still waits, each with what I wrote on it", async () => {
    const [A, B] = ["mail-18f0000000000004", "mail-18f0000000000010"]
    const answersOf = async (id: string): Promise<ReadonlyArray<unknown>> => {
      const { phoneJobs } = await import("@/lib/jobs")
      return phoneJobs()
        .getSnapshot()
        .state.log.flatMap((e) =>
          e.type === "answered" && e.outcomeId === id
            ? [[e.answer, e.note]]
            : []
        )
    }
    const click = (name: string): void => {
      fireEvent.click(screen.getByRole("button", { name }))
    }
    const WHOLE = "The whole job, 2 open requests"
    await showAsk("04", 3)
    const { phoneJobs } = await import("@/lib/jobs")
    const { askOwner } = await import("@/lib/jobs/voice-forms")
    act(() => {
      phoneJobs().draft(askOwner(B), {
        form: "ask",
        open: null,
        day: "",
        note: "Bad hours",
        wholeJob: false,
        openedOn: null,
        asks: null,
      })
    })
    click("Not interested")
    click(WHOLE)
    click("The pay")
    expect(await answersOf(B)).toEqual([["no-go", "Bad hours"]])

    // Said done, only this one is, whatever I had picked.
    cleanup()
    vi.resetModules()
    await showAsk("04", 3)
    click("Not interested")
    click(WHOLE)
    click("I’ve done it")
    expect(await answersOf(A)).toEqual([["done", undefined]])
    expect(await answersOf(B)).toEqual([])

    // The other answered while I look: it keeps its answer.
    cleanup()
    vi.resetModules()
    await showAsk("04", 3)
    click("Not interested")
    click(WHOLE)
    const { phoneJobs: jobs } = await import("@/lib/jobs")
    act(() => {
      jobs().answerOutcome(B, { answer: "done" })
    })
    // The choice stays put, and counts only what waits.
    expect(screen.queryByRole("button", { name: WHOLE })).toBeNull()
    expect(screen.getByRole("button", { name: "The whole job" })).toBeTruthy()
    click("The pay")
    expect(await answersOf(B)).toEqual([["done", undefined]])
    expect(screen.getByText("Kept. It’s in your record.")).toBeTruthy()
  })

  it("counts only what is open once I answered this one, and leaves out what ended or I booked", async () => {
    const [A, B] = ["mail-18f0000000000004", "mail-18f0000000000010"]
    const click = (name: RegExp): void => {
      fireEvent.click(screen.getByRole("button", { name }))
    }
    await showAsk("04", 3)
    const { phoneJobs } = await import("@/lib/jobs")
    click(/^I’ve done it$/)
    click(/Not interested$/)
    expect(screen.getByRole("button", { name: "The whole job" })).toBeTruthy()
    // The other ended while I look: closing the whole job answers it nothing.
    click(/^The whole job/)
    act(() => {
      phoneJobs().keeping.merged(
        [
          {
            id: "w1",
            at: "2026-12-29T19:00:00Z",
            type: "outcome-withdrawn",
            outcomeId: B,
          },
        ],
        false,
        0
      )
    })
    click(/^The pay$/)
    const answered = phoneJobs()
      .getSnapshot()
      .state.log.flatMap((e) => (e.type === "answered" ? [e.outcomeId] : []))
    expect(answered).toEqual([A, A])
    expect(screen.getByText("Kept. It’s in your record.")).toBeTruthy()

    // One I said I booked is asked no more.
    cleanup()
    vi.resetModules()
    mockJobs()
    const { phoneJobs: jobs } = await import("@/lib/jobs")
    const { seedRequests } = await import("@/test-support/jobs-asks")
    seedRequests(jobs())
    jobs().answerOutcome(B, { answer: "scheduled" })
    const { BriefScreen } = await import("@/components/jobs/brief")
    render(<BriefScreen outcomeId={A} card={0} onCard={vi.fn()} />)
    expect(screen.queryByText("Choose a time")).toBeNull()
  })

  it("says one ended while I look waits no more, instead of a failure to keep it", async () => {
    await showAsk("04", 3)
    const { phoneJobs } = await import("@/lib/jobs")
    act(() => {
      phoneJobs().keeping.merged(
        [
          {
            id: "r1",
            at: "2026-12-30T18:00:00Z",
            type: "outcome",
            fingerprint:
              "tallgrass freight|software engineer dispatch tools|not stated",
            event: "rejected",
            on: "2026-12-30",
            note: "",
            source: "mail",
          },
        ],
        false,
        0
      )
    })
    fireEvent.click(screen.getByRole("button", { name: "Later" }))
    expect(screen.getByText("This one no longer waits on you.")).toBeTruthy()
    // Opened again, it is offered no more.
    cleanup()
    const { BriefScreen } = await import("@/components/jobs/brief")
    render(
      <BriefScreen
        outcomeId="mail-18f0000000000004"
        card={3}
        onCard={vi.fn()}
      />
    )
    expect(screen.queryByRole("button", { name: "Later" })).toBeNull()
  })

  it("keeps no draft of a tap taken back, and says no email leaves of one I recorded", async () => {
    await showBrief(LAST)
    const { phoneJobs } = await import("@/lib/jobs")
    const no = (): HTMLElement =>
      screen.getByRole("button", { name: "Not interested" })
    fireEvent.click(no())
    expect(Object.keys(phoneJobs().getSnapshot().drafts)).toHaveLength(1)
    fireEvent.click(no())
    expect(phoneJobs().getSnapshot().drafts).toEqual({})
    fireEvent.click(no())
    fireEvent.click(screen.getByRole("button", { name: "The pay" }))
    expect(screen.queryByText(/leaves your inbox/)).toBeNull()
  })

  it("offers the diary, not done, while its day is to come, and reads a done kept from before so too (JT9, #4718)", async () => {
    const id = "mail-18f0000000000005"
    await showAsk("05", 3)
    const { phoneJobs } = await import("@/lib/jobs")
    // A time to choose has no day yet: done is one tap.
    expect(screen.getByRole("button", { name: "I’ve done it" })).toBeTruthy()
    act(() => {
      phoneJobs().keeping.merged(
        [
          {
            id: `booking-${id}-18f0000000000099`,
            at: "2026-12-29T01:00:00Z",
            type: "step-booking",
            outcomeId: id,
            source: "mail",
            says: "booked",
            appointment: {
              at: {
                day: "2027-01-20",
                time: "10:00",
                until: null,
                zone: "America/Los_Angeles",
              },
              mode: "video",
              join: null,
              place: null,
            },
          },
        ],
        false,
        0
      )
    })
    expect(screen.queryByRole("button", { name: /I’ve done it/ })).toBeNull()
    expect(screen.queryByText("I’ve done it")).toBeNull()
    // An older version of the app could still say done.
    act(() => {
      phoneJobs().answerOutcome(id, { answer: "done" })
    })
    expect(
      screen.getByText("You said it’s done. It’s set for Jan 20.")
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: /It’s in my diary/ }))
    expect(phoneJobs().getSnapshot().state.log.at(-1)).toMatchObject({
      type: "answered",
      outcomeId: id,
      answer: "scheduled",
      on: "2027-01-20",
    })
    expect(screen.getByText("You scheduled it for Jan 20.")).toBeTruthy()
  })

  it("says beside my own answer that they called it off, on its first and last slides", async () => {
    const id = "mail-18f0000000000005"
    for (const card of [0, 3]) {
      vi.resetModules()
      await showAsk("05", card)
      const { phoneJobs } = await import("@/lib/jobs")
      act(() => {
        phoneJobs().answerOutcome(id, { answer: "scheduled", on: "2026-12-30" })
        phoneJobs().keeping.merged(
          [
            {
              id: `booking-${id}-18f0000000000099`,
              at: "2026-12-30T01:00:00Z",
              type: "step-booking",
              outcomeId: id,
              source: "mail",
              says: "cancelled",
            },
          ],
          false,
          0
        )
      })
      expect(screen.getByText("You scheduled it for Dec 30.")).toBeTruthy()
      expect(
        screen.getByText("Your mail said they called it off.")
      ).toBeTruthy()
      cleanup()
    }
  })

  it("picks a slide by its name", async () => {
    const onCard = vi.fn()
    await showBrief(0, onCard)
    expect(
      screen
        .getByRole("button", { name: "Their ask" })
        .getAttribute("aria-current")
    ).toBe("step")
    fireEvent.click(screen.getByRole("button", { name: "Your answer" }))
    expect(onCard).toHaveBeenCalledWith(3)
  })
})

/** A message on Indeed, whose notice I have and no brief of: its last slide. */
async function showMessage(epoch = 99): Promise<JobsRuntime> {
  home.epoch = epoch
  vi.setSystemTime(new Date("2026-12-12T20:00:00Z"))
  mockJobs()
  const { phoneJobs } = await import("@/lib/jobs")
  const { BOARD_NOTICE_NOTES } = await import("@some-ui/job-desk")
  const jobs = phoneJobs()
  jobs.keeping.merged(
    [
      {
        id: "mail-n1",
        at: "2026-12-12T18:00:00Z",
        type: "mail-waiting",
        event: "reply",
        on: "2026-12-12",
        note: BOARD_NOTICE_NOTES.indeed ?? "",
        company: "Acme",
        source: "mail",
      },
    ],
    true,
    0
  )
  const { BriefScreen } = await import("@/components/jobs/brief")
  render(<BriefScreen outcomeId="mail-n1" card={LAST} onCard={vi.fn()} />)
  return jobs
}

describe("a message on a job board, pasted here (#4715)", () => {
  const ASKS = "When could you start?"
  const field = (): HTMLTextAreaElement =>
    screen.getByLabelText<HTMLTextAreaElement>("What they wrote")
  const button = (name: string): HTMLElement =>
    screen.getByRole("button", { name })
  const type = (value: string): void => {
    fireEvent.change(field(), { target: { value } })
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] })
  })

  it("is offered by no build or home too old to keep it, and by both new enough", async () => {
    await showMessage(66)
    expect(screen.queryByLabelText("What they wrote")).toBeNull()
    cleanup()
    vi.resetModules()
    home.deploy = null
    await showMessage(67)
    expect(field()).toBeTruthy()
    // One home says is older withdraws it while nothing is typed.
    await homeSays("behind")
    expect(screen.queryByLabelText("What they wrote")).toBeNull()
  })

  it("keeps what I typed while home is too old, with nothing to send it by", async () => {
    const jobs = await showMessage()
    type(ASKS)
    await homeSays("behind")
    expect(field().value).toBe(ASKS)
    expect(screen.queryByRole("button", { name: "Draft an answer" })).toBeNull()
    expect(screen.getByText(/Home needs updating/)).toBeTruthy()
    expect(jobs.getSnapshot().state.log).toHaveLength(1)
  })

  it("settles one that asked for nothing, in one tap", async () => {
    const jobs = await showMessage()
    fireEvent.click(button("It asked for nothing"))
    expect(jobs.getSnapshot().state.log.slice(1)).toMatchObject([
      { type: "message-read", asks: null },
      { type: "answered", outcomeId: "mail-n1", answer: "done" },
    ])
  })

  it("goes from the paste to the copied draft, saying where it is on the way", async () => {
    const write = vi.fn(() => Promise.resolve())
    vi.stubGlobal("navigator", { clipboard: { writeText: write } })
    try {
      const jobs = await showMessage()
      expect(
        screen.getByText(
          "It opens your messages on Indeed. Paste what they wrote below, or say what you did."
        )
      ).toBeTruthy()
      fireEvent.click(screen.getByRole("link", { name: "Open it on Indeed" }))
      expect(
        screen.getByText(
          "You opened it Dec 12. Paste what they wrote below, or say what you did."
        )
      ).toBeTruthy()
      type(ASKS)
      expect(
        screen.queryByRole("button", { name: "It asked for nothing" })
      ).toBeNull()
      fireEvent.click(button("Draft an answer"))
      expect(
        screen.getByText(
          "Kept. Your draft comes with the morning run after it reaches home."
        )
      ).toBeTruthy()
      // The field is shut, and it still waits on me to be answered there.
      expect(screen.queryByLabelText("What they wrote")).toBeNull()
      expect(screen.getByText(/It’s still on this phone/)).toBeTruthy()
      expect(screen.getByText(ASKS)).toBeTruthy()
      expect(button("I’ve dealt with it there")).toBeTruthy()
      expect(screen.getByText(/Wait for the draft, or answer/)).toBeTruthy()

      const { isFile } = await import("@/lib/jobs/files")
      act(() => {
        const file = jobs.keeping.outgoing("decisions")
        if (!isFile(file)) throw new Error("no file")
        jobs.keeping.filed("decisions", file)
      })
      expect(screen.getByText("Your draft is on its way")).toBeTruthy()

      const from = jobs
        .getSnapshot()
        .state.log.find((e) => e.type === "message-read")?.id
      const { digest } = await import("@/lib/jobs/__tests__/fixture")
      act(() => {
        jobs.keeping.fetched([
          {
            ...digest("2026-12-13"),
            replies: [
              {
                outcomeId: "mail-n1",
                from: from ?? "",
                draft: "Hi, yes.",
                lacks: ["The day you could start"],
              },
            ],
          },
        ])
      })
      // It waits for the next visit, so no answer moves under my thumb (HS1).
      expect(screen.queryByText("Hi, yes.")).toBeNull()
      expect(button("I’ve dealt with it there")).toBeTruthy()
      cleanup()
      const { BriefScreen } = await import("@/components/jobs/brief")
      render(<BriefScreen outcomeId="mail-n1" card={LAST} onCard={vi.fn()} />)
      const draft = screen.getByText("Hi, yes.")
      expect(screen.getByText("The day you could start")).toBeTruthy()
      // Read and copied before the way to send it.
      expect(
        draft.compareDocumentPosition(
          screen.getByRole("link", { name: "Open it on Indeed" })
        ) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
      fireEvent.click(button("Copy"))
      await waitFor(() =>
        expect(screen.getByText("Your draft is copied.")).toBeTruthy()
      )
      expect(write).toHaveBeenCalledWith("Hi, yes.")
      // Sending it is what I do next: said first, in the filled button.
      expect(screen.getByText(/Paste the draft there and send it/)).toBeTruthy()
      const ends = ["I’ve sent it", "I’ve scheduled it", "Not interested"]
      expect(
        screen
          .getAllByRole("button")
          .map((b) => b.textContent)
          .filter((name) => ends.includes(name) || /dealt with/.test(name))
      ).toEqual(ends)
      // Another one they wrote since starts from an empty field.
      fireEvent.click(button("Paste another message"))
      expect(field().value).toBe("")
      fireEvent.click(button("Never mind"))
      expect(screen.queryByLabelText("What they wrote")).toBeNull()
      fireEvent.click(button("I’ve sent it"))
      expect(jobs.getSnapshot().state.log.at(-1)).toMatchObject({
        type: "answered",
        outcomeId: "mail-n1",
        answer: "done",
      })
      // What I sent stays while I look, with nothing more to paste (HS1).
      expect(screen.getByText("Hi, yes.")).toBeTruthy()
      expect(button("Paste another message").className).toContain("invisible")
      cleanup()
      render(<BriefScreen outcomeId="mail-n1" card={LAST} onCard={vi.fn()} />)
      expect(screen.queryByText("Hi, yes.")).toBeNull()
      expect(screen.queryByText(/Paste the draft there/)).toBeNull()
      expect(screen.queryByText("I’ve sent it")).toBeNull()
      expect(screen.getByText("I’ve dealt with it there")).toBeTruthy()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("says so when no draft came two days on, and puts what I pasted back in the field", async () => {
    const jobs = await showMessage()
    jobs.readMessage("mail-n1", ASKS)
    const { isFile } = await import("@/lib/jobs/files")
    const file = jobs.keeping.outgoing("decisions")
    if (!isFile(file)) throw new Error("no file")
    jobs.keeping.filed("decisions", file)
    // Left open, and come back to on another day: a new visit.
    vi.setSystemTime(new Date("2026-12-14T20:00:00Z"))
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"))
    })
    expect(screen.getByText(/this phone has no draft of it/)).toBeTruthy()
    expect(screen.queryByText(/Wait for the draft/)).toBeNull()
    fireEvent.click(button("Paste it again"))
    expect(field().value).toBe(ASKS)
  })

  it("leaves what I typed on screen when another phone answers it, with no way on", async () => {
    const jobs = await showMessage()
    type(ASKS)
    act(() => {
      jobs.keeping.merged(
        [
          {
            id: "theirs",
            at: "2026-12-12T20:00:00Z",
            type: "answered",
            outcomeId: "mail-n1",
            answer: "done",
          },
        ],
        false,
        0
      )
    })
    expect(field().value).toBe(ASKS)
    expect(button("Draft an answer").parentElement?.className).toContain(
      "invisible"
    )
    expect(field().readOnly).toBe(true)
    expect(screen.queryByText(/Home needs updating/)).toBeNull()
  })

  it.each([
    ["I’ve dealt with it there", ""],
    ["I’ve dealt with it there", ASKS],
    ["It asked for nothing", ""],
  ])(
    "keeps the field's room when I tap %s over %j, till I come back",
    async (tap, typed) => {
      await showMessage()
      if (typed !== "") type(typed)
      const heading = "Did they ask for something?"
      fireEvent.click(button(tap))
      expect(screen.getByText(heading)).toBeTruthy()
      expect(field().value).toBe(typed)
      expect(field().readOnly).toBe(true)
      cleanup()
      const { BriefScreen } = await import("@/components/jobs/brief")
      render(<BriefScreen outcomeId="mail-n1" card={LAST} onCard={vi.fn()} />)
      expect(screen.queryByText(heading)).toBeNull()
    }
  )

  it("keeps the suggestion where it is while I look, and says so when a paste couldn't be kept", async () => {
    const jobs = await showMessage()
    const { sampleBrief } = await import("@some-ui/job-desk/sample")
    const name = "job-brief-mail-n1.json"
    const file = { ...sampleBrief(), outcomeId: "mail-n1", fingerprint: null }
    jobs.keeping.briefsFetched([{ name, file }], name, [])
    cleanup()
    const { BriefScreen } = await import("@/components/jobs/brief")
    const open = (): void => {
      render(<BriefScreen outcomeId="mail-n1" card={LAST} onCard={vi.fn()} />)
    }
    open()
    type(ASKS)
    const read = vi.spyOn(jobs, "readMessage").mockReturnValueOnce(false)
    fireEvent.click(button("Draft an answer"))
    expect(screen.queryByText(/^Kept\. Your draft/)).toBeNull()
    expect(
      screen.getByText("That wasn’t kept on this phone. Try again.")
    ).toBeTruthy()
    expect(field().value).toBe(ASKS)
    read.mockRestore()
    fireEvent.click(button("Draft an answer"))
    expect(screen.getByText("A suggestion")).toBeTruthy()
    cleanup()
    open()
    expect(screen.queryByText("A suggestion")).toBeNull()
  })

  it("lets go of a paste I cleared, as if none was begun", async () => {
    const jobs = await showMessage()
    type(ASKS)
    type("")
    expect(jobs.getSnapshot().drafts).toEqual({})
  })

  it("has no draft to send when the run couldn't write one, and no suggestion to go on beside it", async () => {
    const jobs = await showMessage()
    jobs.readMessage("mail-n1", ASKS)
    const from = jobs.getSnapshot().state.log.at(-1)?.id ?? ""
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    const { sampleBrief } = await import("@some-ui/job-desk/sample")
    act(() => {
      jobs.keeping.fetched([
        {
          ...digest("2026-12-13"),
          replies: [
            { outcomeId: "mail-n1", from, draft: null, lacks: ["Your pay"] },
          ],
        },
      ])
      const name = "job-brief-mail-n1.json"
      const file = {
        ...sampleBrief(),
        outcomeId: "mail-n1",
        fingerprint: null,
      }
      jobs.keeping.briefsFetched([{ name, file }], name, [])
    })
    cleanup()
    const { BriefScreen } = await import("@/components/jobs/brief")
    render(<BriefScreen outcomeId="mail-n1" card={LAST} onCard={vi.fn()} />)
    expect(screen.getByText(/couldn’t draft an answer/)).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Copy" })).toBeNull()
    expect(button("I’ve dealt with it there")).toBeTruthy()
    expect(screen.queryByText(/Paste the draft there/)).toBeNull()
    expect(screen.queryByText("A suggestion")).toBeNull()
  })
})
