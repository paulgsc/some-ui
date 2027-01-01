/**
 * @vitest-environment jsdom
 *
 * A Jobs screen left open past midnight (JT10, HS1): nothing moves while it is
 * read, what has passed is off it once I come back, and what I typed stays.
 */
import type { JSX } from "react"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { withReadableLink } from "@/test-support/router-stubs"
import type { phoneJobs } from "@/lib/jobs"
import { CONCERN_WORDS } from "@/lib/jobs/concern-words"

type Jobs = ReturnType<typeof phoneJobs>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date("2026-12-29T17:00:00Z"))
  vi.doMock("@tanstack/react-router", async (importOriginal) =>
    withReadableLink(await importOriginal())
  )
  vi.doMock("@/lib/build-profile", () => ({ hasAudience: (): boolean => true }))
  vi.doMock("@/lib/jobs", async () => {
    const { createJobsRuntime } = await import("@/lib/jobs/runtime")
    const { ports } = await import("@/lib/jobs/__tests__/fixture")
    const runtime = createJobsRuntime(ports({ now: () => new Date() }))
    return { phoneJobs: (): typeof runtime => runtime }
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.doUnmock("@tanstack/react-router")
  vi.doUnmock("@/lib/build-profile")
  vi.doUnmock("@/lib/jobs")
  vi.resetModules()
})

/** The phone's record: one company's asks, `mail-c2` due on the 30th. */
async function seeded(): Promise<Jobs> {
  const { phoneJobs } = await import("@/lib/jobs")
  const { seedCompany } = await import("@/test-support/jobs-company")
  seedCompany(phoneJobs())
  return phoneJobs()
}

/** The asks the links on screen open, in order. */
const opens = (): ReadonlyArray<string> =>
  [...document.querySelectorAll("a")].flatMap(
    (a) =>
      /"outcomeId":"([^"]+)"/.exec(a.getAttribute("params") ?? "")?.[1] ?? []
  )

/** Another day comes while the screen is read, and the record is read again. */
const pastMidnight = (jobs: Jobs, now = "2026-12-31T17:00:00Z"): void => {
  vi.setSystemTime(new Date(now))
  act(() => {
    jobs.keeping.merged([], true, 0)
  })
}
const comeBack = (): void => {
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"))
  })
}

it("an ask's page drops its job's other request once its day has gone", async () => {
  const jobs = await seeded()
  // The day `mail-c4` is due.
  vi.setSystemTime(new Date("2026-12-28T17:00:00Z"))
  const { BriefScreen } = await import("@/components/jobs/brief")
  render(<BriefScreen outcomeId="mail-c2" card={0} onCard={vi.fn()} />)
  expect(opens()).toEqual(["mail-c4"])
  pastMidnight(jobs, "2026-12-29T17:00:00Z")
  expect(opens()).toEqual(["mail-c4"])
  comeBack()
  expect(opens()).toEqual([])
})

it("the page of one that has passed stands alone, as one I answered does (C1896)", async () => {
  await seeded()
  const { BriefScreen } = await import("@/components/jobs/brief")
  // Its job still waits on me for `mail-c2`.
  render(<BriefScreen outcomeId="mail-c4" card={0} onCard={vi.fn()} />)
  expect(opens()).toEqual([])
})

it("Coming up drops a step once its day has gone", async () => {
  const jobs = await seeded()
  jobs.answerOutcome("mail-c6", { answer: "scheduled", on: "2026-12-30" })
  const { ComingUp } = await import("@/components/jobs/brief-links")
  render(<ComingUp />)
  expect(opens()).toEqual(["mail-c6", "mail-c7"])
  pastMidnight(jobs)
  expect(opens()).toEqual(["mail-c6", "mail-c7"])
  comeBack()
  expect(opens()).toEqual(["mail-c7"])
})

it("Record gains it then, and never says the day passed of one set for later meanwhile", async () => {
  const jobs = await seeded()
  const { EarlierAsks } = await import("@/components/jobs/earlier-asks")
  render(<EarlierAsks />)
  const before = opens()
  expect(before).not.toContain("mail-c2")
  act(() => {
    jobs.answerOutcome("mail-c5", { answer: "scheduled", on: "2027-01-08" })
  })
  pastMidnight(jobs)
  expect(opens()).toEqual(before)
  comeBack()
  const { BRIEF_WORDS } = await import("@/lib/jobs/brief-words")
  const row = (id: string): string =>
    [...document.querySelectorAll("li")].find((li) =>
      li.querySelector("a")?.getAttribute("params")?.includes(`"${id}"`)
    )?.textContent ?? ""
  expect(row("mail-c2")).toContain(BRIEF_WORDS.said.passed)
  expect(row("mail-c5")).not.toBe("")
  expect(row("mail-c5")).not.toContain(BRIEF_WORDS.said.passed)
})

it("an application's card in Record holds still till then", async () => {
  const jobs = await seeded()
  const { JobsRecord } = await import("@/components/jobs/record")
  render(<JobsRecord />)
  const before = document.body.textContent
  pastMidnight(jobs)
  expect(document.body.textContent).toBe(before)
  comeBack()
  expect(document.body.textContent).not.toBe(before)
})

it("Today drops it from its count, and keeps what I was typing under it", async () => {
  const jobs = await seeded()
  const { digest } = await import("@/lib/jobs/__tests__/fixture")
  jobs.keeping.fetched([digest("2026-12-29")])
  const { JobsToday } = await import("@/components/jobs/today")
  const Today = (): JSX.Element => (
    <JobsToday level={{ at: "concerns" }} onToday={vi.fn()} />
  )
  render(<Today />)
  const press = (name: RegExp | string): void => {
    fireEvent.click(screen.getByRole("button", { name }))
  }
  press("Go on to new picks")
  press(/^Show the postings left out/)
  press("I’d have picked this")
  const note = (): HTMLTextAreaElement =>
    screen.getByRole<HTMLTextAreaElement>("textbox", {
      name: "Why Software Engineer II",
    })
  fireEvent.change(note(), { target: { value: "Close to home" } })
  const links = (): number => document.querySelectorAll("a").length
  const count = (): string =>
    screen.getByRole("heading", { name: /New requests/ }).parentElement
      ?.textContent ?? ""
  const [shown, had] = [links(), count()]
  pastMidnight(jobs)
  expect([links(), count()]).toEqual([shown, had])
  comeBack()
  expect(count()).not.toBe(had)
  expect(note().value).toBe("Close to home")
})

it("work I planned for a day that has gone waits on Today again, and can be put aside or planned anew", async () => {
  const jobs = await seeded()
  // Asked by no day.
  jobs.answerOutcome("mail-c6", { answer: "scheduled", on: "2026-12-30" })
  const { JobsToday } = await import("@/components/jobs/today")
  const Today = (): JSX.Element => (
    <JobsToday level={{ at: "concerns" }} onToday={vi.fn()} />
  )
  render(<Today />)
  const waits = (): ReadonlyArray<string> => {
    const { state, drafts } = jobs.getSnapshot()
    return asksOf(state, drafts, "2026-12-31").map((a) => `${a.id} ${a.at}`)
  }
  const { asksOf } = await import("@/lib/jobs/concerns")
  expect(opens()).toContain("mail-c6")
  pastMidnight(jobs)
  expect(opens()).toContain("mail-c6")
  comeBack()
  expect(opens()).not.toContain("mail-c6")
  expect(waits()).toContain("mail-c6 new")
  cleanup()
  const { BriefScreen } = await import("@/components/jobs/brief")
  const { BRIEF_WORDS } = await import("@/lib/jobs/brief-words")
  render(<BriefScreen outcomeId="mail-c6" card={3} onCard={vi.fn()} />)
  fireEvent.click(screen.getByRole("button", { name: BRIEF_WORDS.later }))
  expect(waits()).toContain("mail-c6 later")
  act(() => {
    jobs.answerOutcome("mail-c6", { answer: "scheduled", on: "2027-01-04" })
  })
  expect(waits().some((w) => w.startsWith("mail-c6"))).toBe(false)
})

it("Today keeps what I was typing among the picks when a request comes back over them", async () => {
  const jobs = await seeded()
  // Nothing new waits but work I planned, so the picks are up by themselves.
  const { asksOf } = await import("@/lib/jobs/concerns")
  const { state, drafts } = jobs.getSnapshot()
  for (const { id } of asksOf(state, drafts, "2026-12-29"))
    jobs.answerOutcome(
      id,
      id === "mail-c6"
        ? { answer: "scheduled", on: "2026-12-30" }
        : { answer: "done" }
    )
  const { digest } = await import("@/lib/jobs/__tests__/fixture")
  jobs.keeping.fetched([digest("2026-12-29")])
  const { JobsToday } = await import("@/components/jobs/today")
  const Today = (): JSX.Element => (
    <JobsToday level={{ at: "concerns" }} onToday={vi.fn()} />
  )
  render(<Today />)
  expect(
    screen.queryByRole("button", { name: "Go on to new picks" })
  ).toBeNull()
  for (const name of [
    /^Show the postings left out/,
    "I’d have picked this",
  ] as const)
    fireEvent.click(screen.getByRole("button", { name }))
  const note = (): HTMLTextAreaElement =>
    screen.getByRole<HTMLTextAreaElement>("textbox", {
      name: "Why Software Engineer II",
    })
  fireEvent.change(note(), { target: { value: "Close to home" } })
  pastMidnight(jobs)
  comeBack()
  expect(screen.getByRole("heading", { name: /New requests/ })).toBeTruthy()
  expect(note().value).toBe("Close to home")
})

/** Today over what waits, home having said at `ASKS_NOW` whether an ask is left in my inbox. */
async function todayWith(jobs: Jobs): Promise<void> {
  const { JobsToday } = await import("@/components/jobs/today")
  const { KeptOnHome } = await import("@/components/jobs/parts")
  render(
    <KeptOnHome value={{ kind: "paired", id: "p1" }}>
      <JobsToday level={{ at: "concerns" }} onToday={vi.fn()} />
    </KeptOnHome>
  )
  expect(jobs.getSnapshot().state.log.length).toBeGreaterThan(0)
}
const LEFT = "An email to read yourself"
const heard = (jobs: Jobs, asksLeft: boolean): void => {
  act(() => {
    jobs.keeping.fetched([], [], asksLeft)
  })
}

it("Today says an email is left in my inbox as it opens, and holds still for what home says since (C3221, HS1)", async () => {
  const jobs = await seeded()
  heard(jobs, false)
  await todayWith(jobs)
  expect(screen.queryByText(LEFT)).toBeNull()
  heard(jobs, true)
  expect(screen.queryByText(LEFT)).toBeNull()
  // Said over the screen, so one that always comes as I look is never missed.
  const since = "An email asks something of you."
  expect(screen.getByText(since)).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "Show it" }))
  expect(screen.getByText(LEFT)).toBeTruthy()
  expect(screen.queryByText(since)).toBeNull()
  cleanup()
  await todayWith(jobs)
  expect(screen.getByText(LEFT)).toBeTruthy()
  heard(jobs, false)
  expect(screen.getByText(LEFT)).toBeTruthy()
  // Come back to another day, it is as home last said.
  vi.setSystemTime(new Date("2026-12-30T17:00:00Z"))
  comeBack()
  expect(screen.queryByText(LEFT)).toBeNull()
})

it("one tap puts that aside, and it is back after three days if home still says so (C3227)", async () => {
  const jobs = await seeded()
  heard(jobs, true)
  await todayWith(jobs)
  fireEvent.click(screen.getByRole("button", { name: "Put aside" }))
  expect(screen.queryByText(LEFT)).toBeNull()
  expect(
    screen.getByText(
      "Put aside. It’s back within 3 days if the email is still there."
    )
  ).toBeTruthy()
  for (const [day, isBack] of [
    ["2026-12-31", false],
    ["2027-01-01", true],
  ] as const) {
    cleanup()
    vi.setSystemTime(new Date(`${day}T17:00:00Z`))
    heard(jobs, true)
    await todayWith(jobs)
    expect(screen.queryByText(LEFT) !== null, day).toBe(isBack)
  }
})

it("says it too once I ask for what came since, and stays when it couldn't be put aside (C3221)", async () => {
  const jobs = await seeded()
  heard(jobs, false)
  await todayWith(jobs)
  heard(jobs, true)
  act(() => {
    jobs.keeping.merged(
      [
        {
          id: "mail-new",
          at: "2026-12-29T17:00:00Z",
          type: "mail-waiting",
          event: "reply",
          on: "2026-12-29",
          note: "A question for you",
          company: "Acme",
          source: "mail",
        },
      ],
      false,
      0
    )
  })
  expect(screen.queryByText(LEFT)).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: CONCERN_WORDS.show(1) }))
  expect(screen.getByText(LEFT)).toBeTruthy()
  vi.spyOn(jobs, "putAskLeftAside").mockReturnValue(false)
  fireEvent.click(screen.getByRole("button", { name: "Put aside" }))
  expect(screen.getByText(LEFT)).toBeTruthy()
  expect(screen.queryByText(/It’s back/)).toBeNull()
})

it("the card goes by its tap though home stopped saying it while I looked", async () => {
  const jobs = await seeded()
  heard(jobs, true)
  await todayWith(jobs)
  heard(jobs, false)
  fireEvent.click(screen.getByRole("button", { name: "Put aside" }))
  expect(screen.queryByText(LEFT)).toBeNull()
  expect(screen.queryByText(/It’s back/)).toBeNull()
  // The next one is told of at once, and let go of for this visit.
  heard(jobs, true)
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }))
  expect(screen.queryByText("An email asks something of you.")).toBeNull()
})

it("is on Today with no request waiting", async () => {
  const { phoneJobs } = await import("@/lib/jobs")
  const jobs = phoneJobs()
  heard(jobs, true)
  const { JobsToday } = await import("@/components/jobs/today")
  const { KeptOnHome } = await import("@/components/jobs/parts")
  render(
    <KeptOnHome value={{ kind: "paired", id: "p1" }}>
      <JobsToday level={{ at: "concerns" }} onToday={vi.fn()} />
    </KeptOnHome>
  )
  expect(screen.getByText(LEFT)).toBeTruthy()
})

it("shows the card over the picks I'm in, which stay as they are, and is kept aside though its yes is a day old", async () => {
  const jobs = await seeded()
  heard(jobs, false)
  await todayWith(jobs)
  const picks = (): HTMLElement =>
    screen.getByRole("button", { name: /new picks/i, expanded: true })
  fireEvent.click(screen.getByRole("button", { name: /new picks/i }))
  expect(picks()).toBeTruthy()
  heard(jobs, true)
  fireEvent.click(screen.getByRole("button", { name: "Show it" }))
  expect(screen.getByText(LEFT)).toBeTruthy()
  expect(picks()).toBeTruthy()
  // Away from home since.
  vi.setSystemTime(new Date("2026-12-30T17:01:00Z"))
  act(() => {
    jobs.addOutcome("acme|data analyst|remote", "viewed")
  })
  fireEvent.click(screen.getByRole("button", { name: "Put aside" }))
  heard(jobs, true)
  expect(screen.queryByText("An email asks something of you.")).toBeNull()
})
