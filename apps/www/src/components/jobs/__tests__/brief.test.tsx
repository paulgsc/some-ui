/**
 * @vitest-environment jsdom
 *
 * A next step's deck on the phone (JOBMAIL-STEP): its cards one a page, the
 * page the route's, the step from its kind's template with the way out to
 * their page, and on the last card what I did, said with one tap, kept as an
 * `answered` event with its day or why, and my words if any.
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const FP = "acme|data analyst|remote"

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

/** A screen waiting on me, its brief served, and the deck at `card`. */
async function showBrief(card: number, onCard = vi.fn()): Promise<string> {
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
        file: { ...sampleBrief(), outcomeId: screenId, fingerprint: FP },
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
      screen.getByRole("link", { name: "Open their page" }).getAttribute("href")
    ).toBe("https://assess.example/acme/start")
  })

  it("keeps a no-go and why, with my words, in one tap", async () => {
    const id = await showBrief(5)
    expect(screen.getByText("It suggests going through.")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Not this one" }))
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
    const { rerender } = render(at(5))
    fireEvent.click(screen.getByRole("button", { name: "Not this one" }))
    fireEvent.change(screen.getByLabelText("In your own words (optional)"), {
      target: { value: "Too far" },
    })
    rerender(at(4))
    rerender(at(5))
    expect(
      screen.getByLabelText("In your own words (optional)")
    ).toHaveProperty("value", "Too far")
  })

  it("keeps a step scheduled on a day, or with no day", async () => {
    const id = await showBrief(5)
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
    const id = await showBrief(5)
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

  it("says there is no brief when none has come", async () => {
    mockJobs()
    const { BriefScreen } = await import("@/components/jobs/brief")
    render(<BriefScreen outcomeId="mail-x" card={0} onCard={vi.fn()} />)
    expect(screen.getByText("No brief for this one.")).toBeTruthy()
  })
})
