/**
 * @vitest-environment jsdom
 *
 * One company's page (JC19): what it asks in the order to take it, a late one
 * let go from its own row, and nothing else moved by it (HS1).
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { withReadableLink } from "@/test-support/router-stubs"
import type { phoneJobs } from "@/lib/jobs"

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

type Jobs = ReturnType<typeof phoneJobs>

/** The page of `askId`'s company, with what `before` did to the record first. */
const open = async (
  askId: string,
  before: (jobs: Jobs) => void = () => undefined
): Promise<void> => {
  const { phoneJobs } = await import("@/lib/jobs")
  const { seedCompany } = await import("@/test-support/jobs-company")
  seedCompany(phoneJobs())
  before(phoneJobs())
  const { CompanyScreen } = await import("@/components/jobs/company")
  render(<CompanyScreen askId={askId} />)
}

/** Each part's heading, with the asks its rows open. */
const parts = (): ReadonlyArray<readonly [string, ReadonlyArray<string>]> =>
  [...document.querySelectorAll("section")].map((part) => [
    part.querySelector("h2, h3")?.textContent ?? "",
    [...part.querySelectorAll("a")].map(
      (a) =>
        /"outcomeId":"([^"]+)"/.exec(a.getAttribute("params") ?? "")?.[1] ?? ""
    ),
  ])

it("lists what it asks in order, what is booked, and how the rest ended", async () => {
  await open("mail-c3")
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
    "Harrowgate"
  )
  expect(parts()).toEqual([
    ["Do next", ["mail-c2"]],
    ["Late, and still open", ["mail-c3", "mail-c4"]],
    ["Then", ["mail-c5", "mail-c6"]],
    ["Coming up", ["mail-c7"]],
    ["Earlier", ["mail-c8", "mail-c1", "mail-c9"]],
  ])
  // Only what is late may be let go here.
  expect(
    screen.getAllByRole("button", { name: "Let this one go" })
  ).toHaveLength(2)
})

it("lets a late one go with why, keeps it, and moves no other row", async () => {
  await open("mail-c3")
  const [letGo] = screen.getAllByRole("button", { name: "Let this one go" })
  fireEvent.click(letGo)
  fireEvent.click(screen.getByRole("button", { name: "The timing" }))
  const { phoneJobs } = await import("@/lib/jobs")
  const { standingAnswers } = await import("@/lib/jobs/course")
  const { state } = phoneJobs().getSnapshot()
  expect(standingAnswers(state.log).get("mail-c3")).toMatchObject({
    answer: "no-go",
    reason: "timing",
  })
  expect(parts().slice(0, 3)).toEqual([
    ["Do next", ["mail-c2"]],
    ["Late, and still open", ["mail-c4"]],
    ["Then", ["mail-c5", "mail-c6"]],
  ])
  expect(document.activeElement?.textContent).toBe("Harrowgate")
  // It is among the earlier ones at once, by the day it came.
  expect(parts().at(-1)).toEqual([
    "Earlier",
    ["mail-c3", "mail-c8", "mail-c1", "mail-c9"],
  ])
})

it("says so when a late one couldn't be let go", async () => {
  await open("mail-c3")
  const { phoneJobs } = await import("@/lib/jobs")
  vi.spyOn(phoneJobs(), "answerOutcome").mockReturnValue(false)
  const [letGo] = screen.getAllByRole("button", { name: "Let this one go" })
  fireEvent.click(letGo)
  fireEvent.click(screen.getByRole("button", { name: "The timing" }))
  const { BRIEF_WORDS } = await import("@/lib/jobs/brief-words")
  expect(screen.getByText(BRIEF_WORDS.notKept)).toBeTruthy()
})

it("lets the first go too when only late ones are left", async () => {
  await open("mail-c3", (jobs) => {
    for (const id of ["mail-c2", "mail-c5", "mail-c6"])
      jobs.answerOutcome(id, { answer: "done" })
  })
  expect(parts().slice(0, 2)).toEqual([
    ["Do next", ["mail-c3"]],
    ["Late, and still open", ["mail-c4"]],
  ])
  expect(
    screen.getAllByRole("button", { name: "Let this one go" })
  ).toHaveLength(2)
})

it("moves no row at midnight (HS1)", async () => {
  await open("mail-c3")
  const lates = (): number =>
    screen.getAllByRole("button", { name: "Let this one go" }).length
  const before = parts()
  expect(lates()).toBe(2)
  vi.setSystemTime(new Date("2026-12-31T17:00:00Z"))
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"))
  })
  const { phoneJobs } = await import("@/lib/jobs")
  act(() => {
    phoneJobs().keeping.merged([], true, 1)
  })
  expect(parts()).toEqual(before)
  expect(lates()).toBe(2)
  // And it says it may lack one, as Today does.
  const { CONCERN_WORDS } = await import("@/lib/jobs/concern-words")
  expect(screen.getByText(CONCERN_WORDS.notAll)).toBeTruthy()
})

it("says which job each is about once I have two there", async () => {
  await open("mail-c3", (jobs) => {
    jobs.keeping.merged(
      [
        {
          id: "mail-c30",
          at: "2026-12-02T18:00:00Z",
          type: "applied",
          fingerprint: "harrowgate|data engineer|remote",
          company: "Harrowgate",
          title: "Data Engineer",
          location: "Remote",
          board: "greenhouse",
          on: "2026-12-02",
          note: "",
          source: "mail",
        },
      ],
      true,
      0
    )
  })
  const textOf = (id: string): string =>
    [...document.querySelectorAll("li")].find((li) =>
      li.querySelector(`a[params*="${id}"]`)
    )?.textContent ?? ""
  expect(textOf("mail-c2")).toContain("Backend Engineer")
  expect(textOf("mail-c5")).toContain(
    "It could be about more than one job there"
  )
  expect(screen.getByText("Data Engineer · applied Dec 2")).toBeTruthy()
})

it("says nothing waits once the last of it is done", async () => {
  const nothing = "Nothing here waits on you now."
  await open("mail-c7", (jobs) => {
    for (const n of [2, 3, 4, 5, 6])
      jobs.answerOutcome(`mail-c${String(n)}`, { answer: "done" })
  })
  expect(parts().map(([heading]) => heading)).toEqual(["Coming up", "Earlier"])
  expect(screen.queryByText(nothing)).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "It’s done" }))
  expect(screen.getByText(nothing)).toBeTruthy()
  expect(parts()).toHaveLength(1)
  expect(parts()[0][1]).toContain("mail-c7")
})

it("has what is booked here alone, not at another company", async () => {
  const { seedAppointments } = await import("@/test-support/jobs-asks")
  await open("mail-c3", seedAppointments)
  expect(parts().find(([heading]) => heading === "Coming up")?.[1]).toEqual([
    "mail-c7",
  ])
})

it("takes no row off while I read, for what only my mail says", async () => {
  await open("mail-c3")
  const before = parts()
  const { phoneJobs } = await import("@/lib/jobs")
  const { COMPANY_JOB } = await import("@/test-support/jobs-company")
  act(() => {
    phoneJobs().keeping.merged(
      [
        {
          id: "mail-c99",
          at: "2026-12-29T01:00:00Z",
          type: "outcome",
          fingerprint: COMPANY_JOB,
          event: "rejected",
          on: "2026-12-28",
          note: "",
          source: "mail",
        },
      ],
      true,
      0
    )
  })
  expect(parts()).toEqual(before)
})

it("says so when this phone has nothing from it, and shows it once it has", async () => {
  const none = "This phone has no request from that company."
  const { CONCERN_WORDS } = await import("@/lib/jobs/concern-words")
  const { phoneJobs } = await import("@/lib/jobs")
  const { CompanyScreen } = await import("@/components/jobs/company")
  render(<CompanyScreen askId="mail-c3" />)
  expect(screen.getByText(none)).toBeTruthy()
  // It may only not have been read yet.
  expect(screen.getByText(CONCERN_WORDS.notAll)).toBeTruthy()
  const { seedCompany } = await import("@/test-support/jobs-company")
  act(() => seedCompany(phoneJobs()))
  expect(screen.queryByText(none)).toBeNull()
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
    "Harrowgate"
  )
})
