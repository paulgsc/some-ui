/**
 * The fictional inbox's asks (`sampleRequests`, #4550) on a phone's Jobs
 * record, as home hands them over: each application, then what its employer
 * asked, with its deck. For tests, and for the ui-fit page.
 */
import { assertNever } from "@some-ui/core-utils"
import type { MailEvent } from "@some-ui/job-desk"
import { sampleRequests } from "@some-ui/job-desk/sample"

import type { phoneJobs } from "@/lib/jobs"
import type { JobEvent } from "@/lib/jobs/model"

/** The day of the fictional inbox: every ask came by it. */
export const ASKS_NOW = "2026-12-29T17:00:00Z"

function eventOf(event: MailEvent): ReadonlyArray<JobEvent> {
  switch (event.schema) {
    case "some-ui.job-outcome/1": {
      const { id, fingerprint, outcome, on, sent: at, note } = event
      return [
        {
          id,
          at,
          type: "outcome",
          fingerprint,
          event: outcome,
          on,
          note,
          source: "mail",
        },
      ]
    }
    case "some-ui.job-waiting/1": {
      const { id, company, outcome, on, sent: at, note } = event
      return [
        {
          id,
          at,
          type: "mail-waiting",
          company,
          event: outcome,
          on,
          note,
          source: "mail",
        },
      ]
    }
    case "some-ui.job-application/1":
    case "some-ui.job-step/1":
    case "some-ui.job-booking/1": {
      throw new Error(`no ask: ${event.id}`)
    }
    default: {
      return assertNever(event)
    }
  }
}

/** Puts every ask of the fictional inbox on `jobs`' record. */
export function seedRequests({ keeping }: ReturnType<typeof phoneJobs>): void {
  const samples = sampleRequests()
  const applied = new Map<string, JobEvent>()
  for (const { brief } of samples) {
    if (brief.fingerprint === null || applied.has(brief.fingerprint)) continue
    applied.set(brief.fingerprint, {
      id: `mail-applied-${String(applied.size)}`,
      at: "2026-12-01T18:00:00Z",
      type: "applied",
      fingerprint: brief.fingerprint,
      company: brief.company,
      title: brief.role ?? "A role",
      location: "Remote",
      board: "indeed",
      on: "2026-12-01",
      note: "",
      source: "mail",
    })
  }
  keeping.merged(
    [...applied.values(), ...samples.flatMap(({ event }) => eventOf(event))],
    false,
    0
  )
  const decks = samples.map(({ brief }) => ({
    name: `job-brief-${brief.outcomeId}.json`,
    file: brief,
  }))
  keeping.briefsFetched(decks, decks.at(-1)?.name ?? "", [])
}
