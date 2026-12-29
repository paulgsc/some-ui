/**
 * A next step's deck (JOBMAIL-STEP), as the phone draws it, for
 * `../brief-fit.spec.ts`: its first card and its last, where I answer, in a
 * column at least the body's height, as its route that fills gets
 * (`lib/route-bounds`), on the app's own record over this page's
 * `localStorage`, seeded with the sample brief.
 */
import type { JSX } from "react"
import { sampleBrief } from "@some-ui/job-desk/sample"

import { phoneJobs } from "@/lib/jobs"
import { BriefScreen } from "@/components/jobs/brief"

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

const noop = (): void => undefined

/** The sample's last card, where I answer: past every page there is. */
const LAST = Number.MAX_SAFE_INTEGER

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
  "brief-last": routed(brief(LAST), "/jobs/brief/x"),
}

export type BriefId = keyof typeof BRIEF_FIXTURES
