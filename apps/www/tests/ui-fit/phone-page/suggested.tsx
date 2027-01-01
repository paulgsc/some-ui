/**
 * Jobs › Scout while boards suggest jobs by email (#4721), for
 * `../suggested-fit.spec.ts`: the page with a row for each way they stand,
 * and the longest of those opened, on the app's own record over this page's
 * `localStorage`. Every one is made up.
 */
import type { JSX } from "react"
import { pacificDay } from "@some-ui/job-desk"

import { phoneJobs } from "@/lib/jobs"
import { digest } from "@/lib/jobs/__tests__/fixture"
import type { ListedAt, SuggestedAt } from "@/lib/jobs/suggested"
import { JobsScout } from "@/components/jobs/scout"
import { SuggestedList } from "@/components/jobs/suggested"

import { routed } from "./my-data"

const ENDS = [
  "picked",
  "waits",
  "unread",
  "unread",
  "poor",
  "closed",
  "had",
] as const satisfies ReadonlyArray<SuggestedAt>

/** One for each of `ENDS` and one not looked at yet, seeded once per page. */
let seeded = false

function seed(): void {
  if (seeded) return
  seeded = true
  const jobs = phoneJobs()
  const day = pacificDay(new Date())
  jobs.keeping.fetched([
    {
      ...digest(day),
      scouts: ENDS.map((end, i) => ({
        scoutId: `mail-${String(i)}`,
        verdict: end === "picked" ? "agree" : "disagree",
        note: "Read whole: a good fit on paper, and the three days a week in the office are what cost it its place today.",
        pickId: end === "picked" ? "nor-0b77" : null,
        rule: null,
        review: null,
        suggested: {
          end,
          read:
            end === "unread" || end === "had"
              ? null
              : {
                  link: "https://jobs.example.com/1",
                  isCopy: true,
                  isPlaceUnsure: false,
                },
        },
      })),
    },
  ])
  jobs.keeping.merged(
    [...ENDS, "new"].map((_, i) => ({
      id: `mail-${String(i)}`,
      at: `${day}T15:0${String(i)}:00Z`,
      type: "suggested",
      company: "Alder & Birch Intermodal Freight Cooperative",
      title: "Senior Backend Engineer, Warehouse Telemetry and Reporting",
      location: "San Francisco Bay Area, CA",
      pay: "$120,000 - $150,000 a year",
      board: "indeed",
      on: day,
      source: "mail",
    })),
    false,
    0
  )
}

const Rows = (): JSX.Element => {
  seed()
  return <JobsScout />
}

const list = (at: ListedAt): (() => JSX.Element) => {
  const List = (): JSX.Element => {
    seed()
    return <SuggestedList at={at} />
  }
  return List
}

const Paste = (): JSX.Element => {
  seed()
  return <JobsScout paste="mail-2" />
}

export const SUGGESTED_FIXTURES = {
  "suggested-paste": routed(Paste, "/jobs/scout"),
  "suggested-rows": routed(Rows, "/jobs/scout"),
  "suggested-unread": routed(list("unread"), "/jobs/scout"),
  "suggested-waits": routed(list("waits"), "/jobs/scout"),
}

export type SuggestedId = keyof typeof SUGGESTED_FIXTURES
