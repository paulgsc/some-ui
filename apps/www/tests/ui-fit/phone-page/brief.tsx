/**
 * A next step's deck (JOBMAIL-STEP), as the phone draws it, for
 * `../brief-fit.spec.ts`: its first card and its last, where I answer, in a
 * column at least the body's height, as its route that fills gets
 * (`lib/route-bounds`), on the app's own record over this page's
 * `localStorage`, seeded with the sample brief. Beside it, Today while one
 * job asks for three things: two that wait and one I scheduled (C3078).
 */
import type { JSX } from "react"
import { sampleBrief } from "@some-ui/job-desk/sample"

import { UNPAIRED } from "@/lib/home-link/model"
import { phoneJobs } from "@/lib/jobs"
import { BriefScreen } from "@/components/jobs/brief"
import { KeptOnHome } from "@/components/jobs/parts"
import { JobsToday } from "@/components/jobs/today"

import { routed } from "./my-data"

const FP = "acme|data analyst|remote"

/** The screen reply the sample brief is for, seeded once per page. */
let seeded: string | null = null

function seed(): string {
  if (seeded !== null) return seeded
  const jobs = phoneJobs()
  jobs.addOutcome(FP, "screen")
  const id = jobs.getSnapshot().state.log.at(-1)?.id
  if (id === undefined) throw new Error("no reply kept")
  const name = `job-brief-${id}.json`
  jobs.keeping.briefsFetched(
    [{ name, file: { ...sampleBrief(), outcomeId: id, fingerprint: FP } }],
    name,
    []
  )
  seeded = id
  return id
}

/** One application read from mail, and three asks of it, seeded once per page. */
let asked = false

function seedAsks(): void {
  if (asked) return
  asked = true
  const jobs = phoneJobs()
  const mail = { source: "mail", note: "", fingerprint: FP } as const
  jobs.keeping.merged(
    [
      {
        ...mail,
        id: "mail-a0",
        at: "2026-12-01T18:00:00Z",
        type: "applied",
        company: "Acme",
        title: "Data Analyst",
        location: "Remote",
        board: "indeed",
        on: "2026-12-01",
      },
      ...(["screen", "interview", "interview"] as const).map(
        (event, i) =>
          ({
            ...mail,
            id: `mail-a${String(i + 1)}`,
            at: `2026-12-0${String(i + 7)}T18:00:00Z`,
            type: "outcome",
            event,
            on: `2026-12-0${String(i + 7)}`,
          }) as const
      ),
    ],
    false
  )
  const decks = ["mail-a1", "mail-a3"].map((id) => ({
    name: `job-brief-${id}.json`,
    file: { ...sampleBrief(), outcomeId: id, fingerprint: FP },
  }))
  jobs.keeping.briefsFetched(decks, "job-brief-mail-a3.json", [])
  jobs.answerOutcome("mail-a3", { answer: "scheduled", on: "2026-12-18" })
}

const Asks = (): JSX.Element => {
  seedAsks()
  return (
    <KeptOnHome value={UNPAIRED}>
      <JobsToday />
    </KeptOnHome>
  )
}

const noop = (): void => undefined

/** The deck at `card`, in a column at least the body's height, as a route that fills gets. */
const brief = (card: number): (() => JSX.Element) => {
  const Brief = (): JSX.Element => (
    <div
      style={{ display: "flex", flexDirection: "column", minHeight: "100%" }}
    >
      <BriefScreen outcomeId={seed()} card={card} onCard={noop} />
    </div>
  )
  return Brief
}

export const BRIEF_FIXTURES = {
  "brief-first": routed(brief(0), "/jobs/brief/x"),
  "brief-last": routed(brief(5), "/jobs/brief/x"),
  "jobs-asks": routed(Asks, "/jobs"),
}

export type BriefId = keyof typeof BRIEF_FIXTURES
