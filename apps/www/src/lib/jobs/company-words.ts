/**
 * What a company's page says (JC19, #4720), in the person's terms. It says
 * what waits on me and how each thing ended, never that they are slow or
 * silent, and never what only a turned-down job would explain (C1896).
 */
import { assertNever, formatDay, pacificDay } from "@some-ui/core-utils"
import type { Evidence } from "@some-ui/job-desk"

import { answerSays, askedSays, BRIEF_WORDS } from "./brief-words"
import type { Earlier, Several } from "./companies"
import type { Company, Job } from "./company-graph"
import { CONCERN_WORDS } from "./concern-words"

const WHY: Readonly<Record<Evidence, string>> = {
  meeting: "the same meeting",
  posting: "the same posting",
  thread: "the same email thread",
  link: "the same scheduling link",
  address: "the company’s own address",
  name: "the company’s name",
  role: "the job they name",
  only: "the only job of yours there",
  company: "other emails that go with both",
  record: "your record",
  said: "what you said",
}

/** "a, b and c". */
const listed = (words: ReadonlyArray<string>): string =>
  words.length < 2
    ? words.join("")
    : `${words.slice(0, -1).join(", ")} and ${words.at(-1) ?? ""}`

/** A job by its role, and its place where another there has the same. */
function nameOf(job: Job, { jobs }: Company): string {
  const role = job.role ?? CONCERN_WORDS.noJob
  const isShared = jobs.some((j) => j !== job && j.role === job.role)
  return isShared && job.place !== null ? `${role}, ${job.place}` : role
}

/** Which job an ask there is about. */
function jobOf(company: Company, id: string): string {
  const job = company.asks.get(id) ?? null
  return job === null
    ? "It could be about more than one job there"
    : nameOf(job, company)
}

/** The same, where the company has more than one; null where it goes without saying. */
const whichSaid = (company: Company, id: string): string | null =>
  company.jobs.length < 2 ? null : jobOf(company, id)

/** How an ask ended, and when where I said so. */
function endingSaid(ending: Earlier["ending"]): string {
  switch (ending.how) {
    case "answered": {
      return `${answerSays(ending.answer)} Answered ${formatDay(pacificDay(new Date(ending.answer.at)))}.`
    }
    case "lapsed": {
      return BRIEF_WORDS.said.lapsed
    }
    case "done": {
      return BRIEF_WORDS.said.mailDone
    }
    case "called-off": {
      return BRIEF_WORDS.said.cancelled
    }
    case "replaced": {
      return BRIEF_WORDS.replaced
    }
    default: {
      return assertNever(ending)
    }
  }
}

export const COMPANY_WORDS = {
  /** Over the companies that ask more than one thing, on Today. */
  several: "Several from one company",
  /** Under a company there: the job, then what to do first. */
  card: (
    { company, next }: Pick<Several, "company" | "next">,
    today: string
  ): string =>
    `${jobOf(company, next.id)}. Next: ${CONCERN_WORDS.step[next.step]}. ${CONCERN_WORDS.when(next, today)}.`,
  /** Under its name: each job of mine there, said once. */
  jobs: (company: Company): ReadonlyArray<string> => [
    ...new Set(
      company.jobs.map((job) =>
        job.applied === null
          ? nameOf(job, company)
          : `${nameOf(job, company)} · applied ${formatDay(job.applied)}`
      )
    ),
  ],
  which: whichSaid,
  next: "Do next",
  late: "Late, and still open",
  then: "Then",
  earlier: "Earlier",
  /** One that waits on no one now: what it was, and how it ended. */
  ended: (ask: Earlier, company: Company): string => {
    const which = whichSaid(company, ask.id)
    return [
      ...(which === null ? [] : [`${which}.`]),
      askedSays(ask),
      endingSaid(ask.ending),
    ].join(" ")
  },
  openEarlier: "Open it",
  letGo: "Let this one go",
  /** Nothing waits, and nothing is booked. */
  nothing: "Nothing here waits on you now.",
  /** On an address no company of the record has. */
  none: "This phone has no request from that company.",
  /** Why they are together, and how else it signs. */
  why: ({ by, alsoAs }: Company): string =>
    [
      ...(by.length === 0
        ? []
        : [`These are together by ${listed(by.map((b) => WHY[b]))}.`]),
      ...(alsoAs.length === 0 ? [] : [`It also signs as ${listed(alsoAs)}.`]),
    ].join(" "),
} as const
