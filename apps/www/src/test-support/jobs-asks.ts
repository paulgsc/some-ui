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
    case "some-ui.job-booking/1":
    case "some-ui.job-going-on/1":
    case "some-ui.job-ties/1":
    case "some-ui.job-suggestion/1": {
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

/** The interview the inbox's "choose a new time" takes the place of (M09), as its email first asked it. */
export const REPLACED: JobEvent = {
  id: "mail-18f0000000000001",
  at: "2026-12-20T18:00:00Z",
  type: "outcome",
  fingerprint: "pine network|infrastructure engineer|not stated",
  event: "interview",
  on: "2026-12-20",
  note: "",
  source: "mail",
}

/** That first time, as my mail had booked it. */
export const REPLACED_BOOKING: JobEvent = {
  id: `booking-${REPLACED.id}-18f0000000000098`,
  at: "2026-12-21T18:00:00Z",
  type: "step-booking",
  outcomeId: REPLACED.id,
  source: "mail",
  says: "booked",
  appointment: {
    at: {
      day: "2026-12-30",
      time: "11:00",
      until: null,
      zone: "America/Los_Angeles",
    },
    mode: "video",
    join: null,
    place: null,
  },
}

/**
 * The same inbox with its calls and interviews booked every way (#4555,
 * gates 7 and 8), as on 2026-12-30: one mail booked, one I set and they
 * moved, one they called off, and one whose day went by.
 */
export function seedAppointments(jobs: ReturnType<typeof phoneJobs>): void {
  seedRequests(jobs)
  const mail = (n: string): string => `mail-18f00000000000${n}`
  const said = (
    outcomeId: string,
    appointment: { day: string; time: string; join: string | null } | null
  ): JobEvent => {
    const base = {
      id: `booking-${outcomeId}-18f0000000000099`,
      at: "2026-12-30T01:00:00Z",
      type: "step-booking",
      outcomeId,
      source: "mail",
    } as const
    if (appointment === null) return { ...base, says: "cancelled" }
    const { day, time, join } = appointment
    return {
      ...base,
      says: "booked",
      appointment: {
        at: { day, time, until: null, zone: "America/Los_Angeles" },
        mode: "video",
        join,
        place: null,
      },
    }
  }
  jobs.answerOutcome(mail("05"), { answer: "scheduled", on: "2026-12-29" })
  jobs.answerOutcome(mail("10"), { answer: "scheduled", on: "2027-01-04" })
  jobs.keeping.merged(
    [
      said(mail("09"), {
        day: "2026-12-31",
        time: "10:00",
        join: "https://meet.pine-network.example/room",
      }),
      said(mail("10"), { day: "2027-01-05", time: "13:00", join: null }),
      said(mail("15-a2"), null),
    ],
    false,
    0
  )
}
