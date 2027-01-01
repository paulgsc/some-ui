/**
 * One made-up company that asks several things, some late (JC19, #4720), as
 * home hands them over on `ASKS_NOW`'s day: it signs two ways, and half its
 * emails matched no application. For tests, and for the ui-fit page.
 */
import type { Request, When } from "@some-ui/job-desk"
import { JobBriefSchema, requestOf } from "@some-ui/job-desk"
import { sampleRequests } from "@some-ui/job-desk/sample"

import type { phoneJobs } from "@/lib/jobs"
import type { JobEvent } from "@/lib/jobs/model"

export const COMPANY_JOB = "harrowgate|backend engineer|remote"

/** Each ask, by what it is; its id is `mail-c<n>`. */
export const COMPANY_ASKS = {
  first: "mail-c1",
  newTime: "mail-c2",
  test: "mail-c3",
  form: "mail-c4",
  samples: "mail-c5",
  office: "mail-c6",
  call: "mail-c7",
  told: "mail-c8",
  lapsed: "mail-c9",
} as const

type Said = {
  readonly id: string
  /** The fictional request it is made from. */
  readonly like: Request["kind"]
  readonly on: string
  /** The last day to answer, or null. */
  readonly by: string | null
  /** Whether it matched my application, by its usual name. */
  readonly isMatched: boolean
  readonly replaces?: string
}

const A = COMPANY_ASKS
const SAID: ReadonlyArray<Said> = [
  {
    id: A.first,
    like: "interview",
    on: "2026-12-10",
    by: null,
    isMatched: true,
  },
  {
    id: A.newTime,
    like: "interview",
    on: "2026-12-28",
    by: "2026-12-30",
    isMatched: true,
    replaces: A.first,
  },
  {
    id: A.test,
    like: "assessment",
    on: "2026-12-18",
    by: "2026-12-26",
    isMatched: false,
  },
  {
    id: A.form,
    like: "form",
    on: "2026-12-20",
    by: "2026-12-28",
    isMatched: true,
  },
  {
    id: A.samples,
    like: "form",
    on: "2026-12-22",
    by: "2027-01-06",
    isMatched: false,
  },
  { id: A.office, like: "reply", on: "2026-12-27", by: null, isMatched: false },
  {
    id: A.call,
    like: "phone-screen",
    on: "2026-12-21",
    by: null,
    isMatched: true,
  },
  { id: A.told, like: "reply", on: "2026-12-12", by: null, isMatched: true },
  {
    id: A.lapsed,
    like: "form",
    on: "2026-12-08",
    by: "2026-12-15",
    isMatched: true,
  },
]

const EVENT_OF = {
  interview: "interview",
  "phone-screen": "screen",
  assessment: "screen",
  offer: "offer",
  form: "reply",
  reply: "reply",
} as const satisfies Record<Request["kind"], string>

const dayAlone = (day: string): When => ({
  day,
  time: null,
  until: null,
  zone: null,
})

const nameOf = ({ isMatched }: Said): string =>
  isMatched ? "Harrowgate" : "Harrowgate.io"

function eventOf(said: Said): JobEvent {
  const base = {
    id: said.id,
    at: `${said.on}T18:00:00Z`,
    event: EVENT_OF[said.like],
    on: said.on,
    note: "",
    source: "mail",
  } as const
  return said.isMatched
    ? { ...base, type: "outcome", fingerprint: COMPANY_JOB }
    : { ...base, type: "mail-waiting", company: nameOf(said) }
}

/** The events of it: my application, each ask, and what my mail settled. */
const companyEvents = (): ReadonlyArray<JobEvent> => [
  {
    id: "mail-c0",
    at: "2026-12-01T18:00:00Z",
    type: "applied",
    fingerprint: COMPANY_JOB,
    company: "Harrowgate",
    title: "Backend Engineer",
    location: "Remote",
    board: "greenhouse",
    on: "2026-12-01",
    note: "",
    source: "mail",
  },
  ...SAID.map(eventOf),
  {
    id: `step-${A.lapsed}`,
    at: "2026-12-16T18:00:00Z",
    type: "step-settled",
    outcomeId: A.lapsed,
    due: "2026-12-15",
    settled: "lapsed",
    source: "mail",
  },
]

/** Puts it on `jobs`' record, with what I answered: a call I booked with no day, and one I did. */
export function seedCompany(jobs: ReturnType<typeof phoneJobs>): void {
  jobs.keeping.merged(companyEvents(), true, 0)
  const samples = sampleRequests()
  const decks = SAID.map((said) => {
    const sample = samples.find(
      ({ brief }) => requestOf(brief)?.kind === said.like
    )
    if (sample === undefined) throw new Error(`no ${said.like}`)
    const [step, applied, ...rest] = sample.brief.cards
    const file = JobBriefSchema.parse({
      ...sample.brief,
      outcomeId: said.id,
      fingerprint: said.isMatched ? COMPANY_JOB : null,
      outcome: EVENT_OF[said.like],
      written: `${said.on}T19:00:00Z`,
      company: nameOf(said),
      role: said.isMatched ? "Backend Engineer" : null,
      cards: [
        {
          ...step,
          replyBy: said.by === null ? null : dayAlone(said.by),
          happens: null,
          replaces: said.replaces ?? null,
        },
        applied,
        ...rest,
      ],
    })
    return { name: `job-brief-${said.id}.json`, file }
  })
  jobs.keeping.briefsFetched(decks, decks.at(-1)?.name ?? "", [])
  jobs.answerOutcome(A.call, { answer: "scheduled" })
  jobs.answerOutcome(A.told, { answer: "done" })
}
