/**
 * @vitest-environment jsdom
 *
 * A job's brief on the phone (JOBMAIL-BRIEF): its cards one a page, the
 * page the route's, and on the last card a go or no-go said with one tap,
 * kept as an `answered` event with why or how ready, and my words if any.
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
  render(
    <BriefScreen
      outcomeId={screenId}
      plan={false}
      card={card}
      onCard={onCard}
    />
  )
  return screenId
}

describe("a job's brief (JOBMAIL-BRIEF)", () => {
  it("shows the route's card, and asks for the next by Next", async () => {
    const onCard = vi.fn()
    await showBrief(0, onCard)
    expect(screen.getByText("Data Analyst at Acme")).toBeTruthy()
    expect(screen.getByRole("heading", { name: "What they are" })).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Next page of cards" }))
    expect(onCard).toHaveBeenCalledWith(1)
  })

  it("keeps a no-go and why, with my words, in one tap", async () => {
    const id = await showBrief(5)
    expect(screen.getByText("It says go on.")).toBeTruthy()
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
      <BriefScreen outcomeId={id} plan={false} card={card} onCard={vi.fn()} />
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

  it("keeps a go with how ready I feel, or without saying", async () => {
    const id = await showBrief(5)
    fireEvent.click(screen.getByRole("button", { name: "I’ll go on" }))
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Unsure" }))
    })
    const { phoneJobs } = await import("@/lib/jobs")
    const said = phoneJobs().getSnapshot().state.log.at(-1)
    expect(said).toMatchObject({
      type: "answered",
      outcomeId: id,
      answer: "go",
      readiness: "unsure",
    })
    expect(said).not.toHaveProperty("note")
    expect(
      screen.getByText("You said you’ll go on, feeling unsure.")
    ).toBeTruthy()
  })

  it("says the plan is on its way when it hasn't come, never the brief in its place", async () => {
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
    render(<BriefScreen outcomeId={id} plan card={0} onCard={vi.fn()} />)
    expect(
      screen.getByText(
        "Your plan is on its way. It comes here by tomorrow morning."
      )
    ).toBeTruthy()
    expect(screen.queryByRole("heading", { name: "What they are" })).toBeNull()
  })

  it("says the brief is still to come when none has", async () => {
    mockJobs()
    const { BriefScreen } = await import("@/components/jobs/brief")
    render(
      <BriefScreen outcomeId="mail-x" plan={false} card={0} onCard={vi.fn()} />
    )
    expect(
      screen.getByText(
        "No brief for this one yet. It comes here by tomorrow morning."
      )
    ).toBeTruthy()
  })
})
