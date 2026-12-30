/**
 * @vitest-environment jsdom
 *
 * A next step's deck on the phone (JOBMAIL-STEP): its cards one a page, the
 * page the route's, the step from its kind's template with the way out to
 * their page, and on the last card what I did, said with one tap, kept as an
 * `answered` event with its day or why, and my words if any.
 */
import type { JobBrief } from "@some-ui/job-desk"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const FP = "acme|data analyst|remote"
/** The last card's page: the suggestion, where I say what I did. */
const LAST = 7

function mockJobs(): void {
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
    fireEvent.click(screen.getByRole("button", { name: "Next page of cards" }))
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
    expect(
      screen
        .getByRole("link", { name: "Do it on their page" })
        .getAttribute("href")
    ).toBe("https://assess.example/acme/start")
  })

  it("keeps a no-go and why, with my words, in one tap", async () => {
    const id = await showBrief(LAST)
    expect(screen.getByText("It suggests going through.")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Not this one" }))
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
        "You let this one pass: you don’t expect to do well in the test."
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
    fireEvent.click(screen.getByRole("button", { name: "Not this one" }))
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
    await showBrief(0, vi.fn(), (b) => {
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

  it("shows the company's highlights and lowlights as cards of their own", async () => {
    await showBrief(3)
    expect(screen.getByRole("heading", { name: "Highlights" })).toBeTruthy()
  })

  it("still shows a /2 deck, its page as Do it", async () => {
    await showBrief(0, vi.fn(), (b) => {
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
        "Its day passed, and nothing in your mail shows it was done."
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

  it("shows no board for a reply by email", async () => {
    await showBrief(0)
    expect(screen.queryByText(/A message on/)).toBeNull()
  })

  it("says there is no brief when none has come", async () => {
    mockJobs()
    const { BriefScreen } = await import("@/components/jobs/brief")
    render(<BriefScreen outcomeId="mail-x" card={0} onCard={vi.fn()} />)
    expect(screen.getByText("No brief for this one.")).toBeTruthy()
    // Nothing in the record to answer.
    expect(screen.queryByRole("button", { name: "I’ve done it" })).toBeNull()
  })

  it.each([
    ["my mail", "mail", " Its email goes to the trash on the next mail pass."],
    ["the phone", undefined, ""],
  ] as const)(
    "lets an ask from %s with no brief pass, and says what becomes of its email",
    async (_, source, email) => {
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
      render(<BriefScreen outcomeId="r1" card={0} onCard={vi.fn()} />)
      expect(screen.getByText("Data Analyst at Acme")).toBeTruthy()
      expect(
        screen.getByText("Dec 8: They wrote back, and the next step is yours.")
      ).toBeTruthy()
      fireEvent.click(screen.getByRole("button", { name: "Not this one" }))
      act(() => {
        fireEvent.click(screen.getByRole("button", { name: "The role" }))
      })
      expect(
        screen.getByText(`You let this one pass: the role.${email}`)
      ).toBeTruthy()
      expect(screen.queryByText(/the next step is yours/)).toBeNull()
      expect(phoneJobs().getSnapshot().state.log.at(-1)).toMatchObject({
        type: "answered",
        outcomeId: "r1",
        answer: "no-go",
      })
    }
  )
})
