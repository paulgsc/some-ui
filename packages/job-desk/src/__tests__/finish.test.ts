import type { Decisions } from "@job-desk/decisions"
import { finishWork, missingFolderProblem } from "@job-desk/finish"
import type { MailEvent } from "@job-desk/mail"
import { BOARD_NOTICE_NOTES, OUTCOME_NOTES } from "@job-desk/outcome"
import { describe, expect, it } from "vitest"

const FP = "acme|data analyst|remote"
const ON = "2026-12-11"
const SENT = "2026-12-11T18:00:00Z"

const outcome = (
  id: string,
  read: keyof typeof OUTCOME_NOTES,
  note: string = OUTCOME_NOTES[read]
): MailEvent => ({
  schema: "some-ui.job-outcome/1",
  id,
  fingerprint: FP,
  outcome: read,
  on: ON,
  sent: SENT,
  note,
})

const withdrawn = (...ids: ReadonlyArray<string>): Decisions => ({
  schema: "some-ui.job-decisions/1",
  day: ON,
  digestDay: ON,
  sharedAt: SENT,
  picks: [],
  notes: {},
  disagreements: [],
  outcomes: [],
  withdrawals: ids.map((outcome) => ({ id: `w-${outcome}`, outcome })),
  nextSteps: [],
})

// MAIL.md step 7, JM1, C2231, C2435.
describe("finishWork", () => {
  it("finishes rejections, viewed replies, listed boards' notices and confirmations", () => {
    const mail: ReadonlyArray<MailEvent> = [
      outcome("mail-r", "rejected"),
      outcome("mail-v", "viewed"),
      ...Object.values(BOARD_NOTICE_NOTES).map((note, i) =>
        outcome(`mail-n${i}`, "reply", note)
      ),
      {
        schema: "some-ui.job-application/1",
        id: "mail-a",
        fingerprint: FP,
        company: "Acme",
        title: "Data Analyst",
        location: "Remote",
        board: "greenhouse",
        on: ON,
        sent: SENT,
        note: "Applied, by email",
      },
    ]
    expect(finishWork({ mail, decisions: [] })).toEqual(
      [...mail.map((e) => e.id)].sort()
    )
  })

  it("leaves every other reply, what waits, settlements and what I took back", () => {
    const mail: ReadonlyArray<MailEvent> = [
      outcome("mail-reply", "reply"),
      outcome("mail-screen", "screen"),
      outcome("mail-interview", "interview"),
      outcome("mail-offer", "offer"),
      outcome("mail-30d", "no-reply-30d"),
      outcome("mail-r", "rejected"),
      outcome("mail-v", "viewed"),
      outcome("mail-n", "reply", BOARD_NOTICE_NOTES.indeed ?? ""),
      {
        schema: "some-ui.job-waiting/1",
        id: "mail-w",
        company: "Acme",
        outcome: "reply",
        on: ON,
        sent: SENT,
        note: BOARD_NOTICE_NOTES.indeed ?? "",
      },
      {
        schema: "some-ui.job-step/1",
        id: "step-mail-reply",
        outcomeId: "mail-reply",
        due: ON,
        settled: "lapsed",
      },
    ]
    expect(
      finishWork({ mail, decisions: [withdrawn("mail-r", "mail-v", "mail-n")] })
    ).toEqual([])
  })

  it("finishes a confirmation even when a withdrawal names it: an application can't be taken back", () => {
    const applied: MailEvent = {
      schema: "some-ui.job-application/1",
      id: "mail-a",
      fingerprint: FP,
      company: "Acme",
      title: "Data Analyst",
      location: "Remote",
      board: "greenhouse",
      on: ON,
      sent: SENT,
      note: "Applied, by email",
    }
    expect(
      finishWork({ mail: [applied], decisions: [withdrawn("mail-a")] })
    ).toEqual(["mail-a"])
  })
})

// JM1: an empty decisions/ in place of step 2's files drops my withdrawals.
describe("missingFolderProblem", () => {
  it("says to copy the folder's files before making it empty", () => {
    expect(missingFolderProblem("/run/finish/decisions")).toBe(
      "/run/finish/decisions is missing: copy into it the files step 2 fetched for it (MAIL.md step 7), and create it empty only when step 2 fetched none"
    )
  })
})
