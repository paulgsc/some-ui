/** JG2 (`companies.ts`): one company's asks together, in order, each with how it ended, and no word of a job turned down. */
import { addDays } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import { ASKS_NOW, seedRequests } from "@/test-support/jobs-asks"
import {
  COMPANY_ASKS as A,
  COMPANY_JOB,
  seedCompany,
} from "@/test-support/jobs-company"
import { BRIEF_WORDS } from "@/lib/jobs/brief-words"
import type { CompanyPage } from "@/lib/jobs/companies"
import { companyPage, frontOf, severalIn } from "@/lib/jobs/companies"
import { companiesOf } from "@/lib/jobs/company-graph"
import { COMPANY_WORDS } from "@/lib/jobs/company-words"
import { asksOf } from "@/lib/jobs/concerns"
import type { JobEvent } from "@/lib/jobs/model"
import { createJobsRuntime } from "@/lib/jobs/runtime"

import { digest, ports } from "./fixture"

const TODAY = "2026-12-29"
type Jobs = ReturnType<typeof createJobsRuntime>

const fresh = (): Jobs =>
  createJobsRuntime(ports({ now: () => new Date(ASKS_NOW) }))
const seeded = (): Jobs => {
  const jobs = fresh()
  seedCompany(jobs)
  return jobs
}
const pageOf = (jobs: Jobs, id: string, today = TODAY): CompanyPage => {
  const { state, drafts } = jobs.getSnapshot()
  const page = companyPage(state, drafts, today, id)
  if (page === null) throw new Error(`no page for ${id}`)
  return page
}
const rejection: JobEvent = {
  id: "mail-c99",
  at: "2026-12-29T01:00:00Z",
  type: "outcome",
  fingerprint: COMPANY_JOB,
  event: "rejected",
  on: "2026-12-28",
  note: "",
  source: "mail",
}

/** That they called it off, yesterday. */
const calledOff: JobEvent & { type: "step-booking" } = {
  id: `booking-${A.office}-f1`,
  at: "2026-12-28T18:00:00Z",
  type: "step-booking",
  outcomeId: A.office,
  says: "cancelled",
  source: "mail",
}

describe("a company's page (JG2)", () => {
  it("has all it asks together though it signs two ways, in the order to take it", () => {
    const jobs = seeded()
    const page = pageOf(jobs, A.test)
    expect(page.company).toMatchObject({
      name: "Harrowgate",
      jobs: [
        { role: "Backend Engineer", place: "Remote", applied: "2026-12-01" },
      ],
      alsoAs: ["Harrowgate.io"],
    })
    expect(page.mine.map((a) => a.id)).toEqual([A.newTime, A.samples, A.office])
    expect([...page.ahead]).toEqual([A.call])
    expect(page.earlier.map(({ id, ending }) => [id, ending.how])).toEqual([
      [A.form, "passed"],
      [A.test, "passed"],
      [A.told, "answered"],
      [A.first, "replaced"],
      [A.lapsed, "lapsed"],
    ])
    // The same page, whichever of its asks it is opened by.
    for (const id of Object.values(A))
      expect(pageOf(jobs, id).company).toBe(page.company)
  })

  it("has every ask Today has on one page, in one part, on any day", () => {
    for (const seed of [seedCompany, seedRequests]) {
      const jobs = fresh()
      seed(jobs)
      for (const days of [-20, 0, 1, 9]) {
        const today = addDays(TODAY, days)
        const { state, drafts } = jobs.getSnapshot()
        // Every one it ever had, as on the day the first came.
        for (const ask of asksOf(state, drafts, "2026-12-01")) {
          expect(
            companiesOf(state).filter((c) => c.asks.has(ask.id))
          ).toHaveLength(1)
          const page = pageOf(jobs, ask.id, today)
          const parts = [
            page.mine.some((a) => a.id === ask.id),
            page.ahead.has(ask.id),
            page.earlier.some((e) => e.id === ask.id),
          ]
          expect(parts.filter(Boolean)).toHaveLength(1)
        }
      }
    }
  })

  it("keeps how each ended, and moves the rest on, when I answer one", () => {
    const jobs = seeded()
    jobs.answerOutcome(A.newTime, { answer: "done" })
    jobs.answerOutcome(A.test, { answer: "no-go", reason: "timing" })
    const page = pageOf(jobs, A.form)
    expect(page.earlier.map((e) => e.id)).toEqual(
      expect.arrayContaining([A.newTime, A.test, A.lapsed])
    )
    expect(page.mine[0].id).toBe(A.samples)
  })

  it("shows nothing that only a rejection would explain (C1896)", () => {
    const jobs = seeded()
    // One booked and said to be done before its day, and one called off.
    const { id: _id, says: _says, ...word } = calledOff
    const at = { day: "2027-01-05", time: null, until: null, zone: null }
    jobs.answerOutcome(A.form, { answer: "done" })
    jobs.keeping.merged(
      [
        { ...calledOff, id: `booking-${A.lapsed}-f1`, outcomeId: A.lapsed },
        {
          ...word,
          id: `booking-${A.form}-f2`,
          outcomeId: A.form,
          says: "booked",
          appointment: { at, mode: null, join: null, place: null },
        },
      ],
      true,
      0
    )
    const before = pageOf(jobs, A.test)
    expect([...before.ahead].sort()).toEqual([A.form, A.call, A.lapsed])
    jobs.keeping.merged([rejection], true, 0)
    const after = pageOf(jobs, A.test)
    expect(after.company).toEqual(before.company)
    const { state, drafts } = jobs.getSnapshot()
    const today = new Set(asksOf(state, drafts, TODAY).map((a) => a.id))
    // What Today leaves out is left out, and never given an ending.
    expect(after.mine).toEqual(before.mine.filter((a) => today.has(a.id)))
    expect(after.mine.length).toBeLessThan(before.mine.length)
    expect([...after.ahead]).toEqual([])
    // Nor is what one of those took the place of, which would point at it.
    expect(before.earlier.map((e) => e.id)).toContain(A.first)
    expect(after.earlier).toEqual(
      before.earlier.filter((e) => e.id !== A.first)
    )
  })

  const done: JobEvent = {
    id: `step-${A.test}`,
    at: "2026-12-27T18:00:00Z",
    type: "step-settled",
    outcomeId: A.test,
    due: "2026-12-26",
    settled: "done",
    evidence: "completed",
    source: "mail",
  }
  it("says what my mail showed of one I never answered: done, or called off", () => {
    const jobs = seeded()
    jobs.keeping.merged([done, calledOff], true, 0)
    // Called off is said under what is booked for a week, then is earlier.
    const page = pageOf(jobs, A.form)
    expect(page.ahead).toContain(A.office)
    const ends = (today?: string): ReadonlyArray<unknown> =>
      pageOf(jobs, A.form, today).earlier.map(({ id, ending }) => [
        id,
        ending.how,
      ])
    expect(ends()).toContainEqual([A.test, "done"])
    expect(ends()).not.toContainEqual([A.office, "called-off"])
    expect(ends("2027-01-20")).toContainEqual([A.office, "called-off"])
    for (const how of [BRIEF_WORDS.said.mailDone, BRIEF_WORDS.said.cancelled])
      expect(
        pageOf(jobs, A.form, "2027-01-20")
          .earlier.map((e) => COMPANY_WORDS.ended(e, page.company))
          .join(" ")
      ).toContain(how)
  })

  it("is worked out once a change of the record", () => {
    const jobs = seeded()
    const { state } = jobs.getSnapshot()
    expect(companiesOf(state)).toBe(companiesOf(state))
  })
})

describe("the companies that ask several things", () => {
  /** While everything it asks can still be met. */
  const DAY = "2026-12-22"
  const cardsOf = (
    jobs: Jobs,
    front = frontOf(
      jobs.getSnapshot().state,
      asksOf(jobs.getSnapshot().state, jobs.getSnapshot().drafts, DAY)
    )
  ): ReturnType<typeof severalIn> => {
    const { state, drafts } = jobs.getSnapshot()
    const asks = asksOf(state, drafts, DAY)
    return severalIn(
      state,
      front,
      asks.filter((a) => a.at === "new"),
      asks.filter((a) => a.at !== "new")
    )
  }

  it("are those alone, the soonest first, and say what comes first", () => {
    const jobs = seeded()
    seedRequests(jobs)
    const several = cardsOf(jobs)
    expect(several.map((s) => [s.company.name, s.asks.length])).toEqual([
      ["Harrowgate", 5],
      ["Tallgrass Freight", 2],
      ["Juniper Services", 2],
    ])
    expect(COMPANY_WORDS.card(several[0], TODAY)).toBe(
      "Backend Engineer. Next: Take it on their page. Answer was due Dec 26."
    )
  })

  it("count and lead with what their page does, whatever I put aside or booked", () => {
    const jobs = seeded()
    jobs.answerOutcome(A.test, { answer: "later" })
    // Booked with no day: it waits on no one, so it is in neither count.
    jobs.answerOutcome(A.office, { answer: "scheduled" })
    const [card] = cardsOf(jobs)
    const { mine } = pageOf(jobs, A.test, DAY)
    expect(card.asks.map((a) => a.id)).toEqual(mine.map((a) => a.id))
    expect(mine).toHaveLength(4)
    expect(card.next.id).toBe(A.test)
  })

  it("holds still for news while I look, put aside or not, and lets go of what I answer (HS1)", () => {
    const jobs = seeded()
    for (const id of [A.newTime, A.test, A.form, A.samples])
      jobs.answerOutcome(id, { answer: "later" })
    const { state, drafts } = jobs.getSnapshot()
    const front = frontOf(state, asksOf(state, drafts, DAY))
    jobs.keeping.merged([rejection], true, 0)
    const idsOf = (): ReadonlyArray<ReadonlyArray<string>> =>
      cardsOf(jobs, front).map((c) => c.asks.map((a) => a.id))
    expect(idsOf()).toEqual([[A.test, A.form, A.newTime, A.samples, A.office]])
    jobs.answerOutcome(A.form, { answer: "done" })
    expect(idsOf()).toEqual([[A.test, A.newTime, A.samples, A.office]])
  })

  it("is told apart as it was when the list opened, whatever comes since (HS1)", () => {
    const jobs = seeded()
    const { state, drafts } = jobs.getSnapshot()
    const front = frontOf(state, asksOf(state, drafts, DAY))
    const [was] = cardsOf(jobs, front)
    jobs.keeping.merged(
      [
        {
          id: "mail-c40",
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
    const [is] = cardsOf(jobs, front)
    expect([is.company, is.asks.length]).toEqual([was.company, 5])
  })

  it("counts none whose day has gone by, and goes once one is left (#4769)", () => {
    const jobs = seeded()
    const { state, drafts } = jobs.getSnapshot()
    const shown = (day: string): ReadonlyArray<number> => {
      const asks = asksOf(state, drafts, day)
      const listed = asks.filter((a) => a.at === "new")
      return severalIn(state, frontOf(state, asks), listed, []).map(
        (c) => c.asks.length
      )
    }
    // Due Dec 26, 28 and 30 and Jan 6, and one with no day.
    expect(
      ["2026-12-26", "2026-12-27", "2026-12-29", "2027-01-06"].map(shown)
    ).toEqual([[5], [4], [3], [2]])
    expect(shown("2027-01-07")).toEqual([])
  })

  it("keeps in its count one I put aside while I look", () => {
    const jobs = seeded()
    const { state, drafts } = jobs.getSnapshot()
    const front = frontOf(state, asksOf(state, drafts, DAY))
    jobs.answerOutcome(A.test, { answer: "later" })
    expect(cardsOf(jobs, front)[0].asks).toHaveLength(5)
  })
})

describe("a company with two jobs of mine", () => {
  const applied = (
    n: number,
    title: string,
    company = "Quillon"
  ): JobEvent => ({
    id: `mail-q${String(n)}`,
    at: "2026-12-01T18:00:00Z",
    type: "applied",
    fingerprint: `${company}|${title}|remote`.toLowerCase(),
    company,
    title,
    location: "Remote",
    board: "indeed",
    on: "2026-12-01",
    note: "",
    source: "mail",
  })
  const asked = (n: number, company: string, job?: string): JobEvent => {
    const base = {
      id: `mail-q${String(n)}`,
      at: "2026-12-20T18:00:00Z",
      event: "screen",
      on: "2026-12-20",
      note: "",
      source: "mail",
    } as const
    return job === undefined
      ? { ...base, type: "mail-waiting", company }
      : { ...base, type: "outcome", fingerprint: job }
  }
  const stepsOf = (jobs: Jobs): ReadonlyMap<string, string> => {
    const { state, drafts } = jobs.getSnapshot()
    return new Map(asksOf(state, drafts, TODAY).map((a) => [a.id, a.step]))
  }

  it("is one page with all it asks, each with its job, or saying it could be about either", () => {
    const jobs = fresh()
    jobs.keeping.merged(
      [
        applied(1, "Backend Engineer"),
        applied(2, "Data Engineer"),
        asked(3, "Quillon"),
        asked(4, "", "quillon|backend engineer|remote"),
        asked(5, "", "quillon|data engineer|remote"),
      ],
      true,
      0
    )
    const { company, mine } = pageOf(jobs, "mail-q3")
    expect(mine).toHaveLength(3)
    expect(COMPANY_WORDS.jobs(company)).toEqual([
      "Backend Engineer · applied Dec 1",
      "Data Engineer · applied Dec 1",
    ])
    expect(
      ["mail-q3", "mail-q4", "mail-q5"].map((id) =>
        COMPANY_WORDS.which(company, id)
      )
    ).toEqual([
      "It could be about more than one job there",
      "Backend Engineer",
      "Data Engineer",
    ])
    // Only the one that could be about either asks me which.
    expect([...stepsOf(jobs)].filter(([, s]) => s === "which-job")).toEqual([
      ["mail-q3", "which-job"],
    ])
  })

  it("says a job was sent only once I said so", () => {
    const jobs = fresh()
    const [pick] = digest("2026-12-20").picks
    jobs.keeping.fetched([digest("2026-12-20")])
    jobs.record({
      type: "taken",
      day: "2026-12-20",
      pickId: pick.id,
      fingerprint: pick.fingerprint,
    })
    jobs.keeping.merged([asked(1, "", pick.fingerprint)], true, 0)
    const { title } = pick.posting
    const said = (): ReadonlyArray<string> =>
      COMPANY_WORDS.jobs(pageOf(jobs, "mail-q1").company)
    expect(said()).toEqual([title])
    const debrief = (result: "submitted" | "closed"): void =>
      void jobs.record({
        type: "debrief",
        day: "2026-12-20",
        pickId: pick.id,
        fingerprint: pick.fingerprint,
        minutes: null,
        friction: null,
        chips: [],
        what: "",
        voice: [],
        result,
      })
    debrief("closed")
    expect(said()).toEqual([title])
    // By the day I said so, not the day it was picked.
    debrief("submitted")
    expect(said()).toEqual([`${title} · applied Dec 29`])
  })

  it("tells two of one role by their place", () => {
    const jobs = fresh()
    const role = "Backend Engineer"
    const boston = {
      ...applied(2, role),
      fingerprint: "quillon|backend engineer|boston",
      location: "Boston",
    }
    jobs.keeping.merged(
      [
        applied(1, role),
        boston,
        asked(3, "", "quillon|backend engineer|boston"),
      ],
      true,
      0
    )
    const { company } = pageOf(jobs, "mail-q3")
    expect([...COMPANY_WORDS.jobs(company)].sort()).toEqual([
      "Backend Engineer, Boston · applied Dec 1",
      "Backend Engineer, Remote · applied Dec 1",
    ])
    expect(COMPANY_WORDS.which(company, "mail-q3")).toBe(
      "Backend Engineer, Boston"
    )
  })

  it("is never made of two companies with no name", () => {
    const jobs = fresh()
    jobs.keeping.merged(
      [
        asked(1, "", "-|-|remote"),
        asked(2, "", "-|-|boston"),
        asked(3, "Not stated"),
        asked(4, "Not stated"),
      ],
      true,
      0
    )
    const { state } = jobs.getSnapshot()
    expect(companiesOf(state).map((c) => [c.name, c.asks.size])).toEqual(
      Array.from({ length: 4 }, () => ["A company not named", 1])
    )
  })
})

describe("what ties emails to each other (#4720)", () => {
  const job = (n: number, company: string, title: string): JobEvent => ({
    id: `mail-b${String(n)}`,
    at: "2026-12-01T18:00:00Z",
    type: "applied",
    fingerprint: `${company}|${title}|remote`.toLowerCase(),
    company,
    title,
    location: "Remote",
    board: "indeed",
    on: "2026-12-01",
    note: "",
    source: "mail",
  })
  const ask = (n: number, company: string): JobEvent => ({
    id: `mail-a${String(n)}`,
    at: "2026-12-20T18:00:00Z",
    type: "mail-waiting",
    company,
    event: "screen",
    on: "2026-12-20",
    note: "",
    source: "mail",
  })
  const ties = (
    message: string,
    over: Partial<Extract<JobEvent, { type: "mail-ties" }>>
  ): JobEvent => ({
    id: `ties-${message}`,
    at: "2026-12-20T18:00:00Z",
    type: "mail-ties",
    on: "2026-12-20",
    role: null,
    cleaned: 1,
    sender: null,
    ties: [],
    source: "mail",
    ...over,
  })
  const meeting = { is: "meeting", code: "0b7d52e19ac4f863" }
  const together = (log: ReadonlyArray<JobEvent>): number => {
    const jobs = fresh()
    jobs.keeping.merged(log, true, 0)
    return pageOf(jobs, "mail-a1").company.asks.size
  }
  const two = [ask(1, "Quillon"), ask(2, "Marrow Lane")]

  it("joins two emails about one meeting though they sign unlike names, and says so", () => {
    expect(together(two)).toBe(1)
    const jobs = fresh()
    jobs.keeping.merged(
      [
        ...two,
        ties("a1", { ties: [meeting] }),
        ties("a2", { ties: [meeting] }),
      ],
      true,
      0
    )
    const { company } = pageOf(jobs, "mail-a1")
    expect([...company.asks.keys()]).toEqual(["mail-a1", "mail-a2"])
    expect(COMPANY_WORDS.why(company)).toContain("the same meeting")
  })

  it("compares no codes made two ways, and passes over a kind it doesn't know", () => {
    for (const other of [
      { cleaned: 2, ties: [meeting] },
      { ties: [{ ...meeting, is: "later" }] },
    ])
      expect(
        together([...two, ties("a1", other), ties("a2", { ties: [meeting] })])
      ).toBe(1)
    expect(
      together([
        ...two,
        ties("a1", { ties: [{ ...meeting, is: "later" }] }),
        ties("a2", { ties: [{ ...meeting, is: "later" }] }),
      ])
    ).toBe(1)
  })

  const mine = [
    job(1, "Quillon", "Backend Engineer"),
    job(2, "Quillon", "Data Engineer"),
  ]
  const roleOf = (
    log: ReadonlyArray<JobEvent>,
    id = "mail-a1"
  ): string | null => {
    const jobs = fresh()
    jobs.keeping.merged(log, true, 0)
    return pageOf(jobs, id).company.asks.get(id)?.role ?? null
  }

  it("tells which of two jobs an email is about, by anything it shares or the job it names", () => {
    const log = [...mine, ask(1, "Quillon")]
    expect(roleOf(log)).toBeNull()
    expect(roleOf([...log, ties("a1", { role: "Data Engineer" })])).toBe(
      "Data Engineer"
    )
    for (const is of ["meeting", "thread", "link", "posting"]) {
      const shared = { ties: [{ ...meeting, is }] }
      expect(roleOf([...log, ties("b2", shared), ties("a1", shared)])).toBe(
        "Data Engineer"
      )
    }
  })

  it("makes no second job of one worded another way, or not named", () => {
    const [backend] = mine
    for (const role of ["Backend Engineer II", "-", "Not stated"]) {
      const jobs = fresh()
      jobs.keeping.merged(
        [backend, ask(1, "Quillon"), ask(2, "Quillon"), ties("a1", { role })],
        true,
        0
      )
      const { company } = pageOf(jobs, "mail-a2")
      expect(company.jobs).toHaveLength(1)
      expect(company.asks.size).toBe(2)
    }
  })

  it("guesses for neither of two asks of one email", () => {
    const second = { ...ask(1, "Quillon"), id: "mail-a1-a2" }
    const first: JobEvent = {
      id: "mail-a1",
      at: "2026-12-20T18:00:00Z",
      type: "outcome",
      fingerprint: "quillon|backend engineer|remote",
      event: "screen",
      on: "2026-12-20",
      note: "",
      source: "mail",
    }
    const log = [...mine, first, second]
    for (const over of [{ role: "Backend Engineer" }, { ties: [meeting] }])
      expect(roleOf([...log, ties("a1", over)], "mail-a1-a2")).toBeNull()
  })

  it("keeps the job its deck or my application names over the one in its codes", () => {
    const named: JobEvent = {
      id: "mail-a1",
      at: "2026-12-20T18:00:00Z",
      type: "outcome",
      fingerprint: "quillon|backend engineer|remote",
      event: "screen",
      on: "2026-12-20",
      note: "",
      source: "mail",
    }
    expect(
      roleOf([...mine, named, ties("a1", { role: "Data Engineer" })])
    ).toBe("Backend Engineer")
  })

  it("joins two that sign unlike names from one company's own site, when its codes are made one way", () => {
    const own = { site: "4f2a9c01d7be3386", isLikeName: true }
    const from = (cleaned: number): number =>
      together([
        ask(1, "Quillon"),
        ask(2, "Marrow Lane"),
        ties("a1", { sender: own }),
        ties("a2", { sender: { ...own, isLikeName: false }, cleaned }),
      ])
    expect(from(1)).toBe(2)
    expect(from(2)).toBe(1)
  })
})
