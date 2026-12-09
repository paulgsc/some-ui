import { readFileSync } from "node:fs"
import type { Brief } from "@job-desk/brief"
import { parseJobBrief } from "@job-desk/brief"
import { MAX_OWED_PER_RUN, owed as owedAll } from "@job-desk/brief-owed"
import type { Decisions } from "@job-desk/decisions"
import type { MailEvent } from "@job-desk/mail"
import type { NextStepAnswer } from "@job-desk/next-step"
import { describe, expect, it } from "vitest"

const FP = "acme|data analyst|remote"

const SAMPLE: Brief = (() => {
  const parsed = parseJobBrief(
    readFileSync(new URL("../sample.brief.json", import.meta.url), "utf8")
  )
  if (!parsed.ok || parsed.value.kind !== "brief") throw new Error("no sample")
  return parsed.value
})()

const briefFor = (outcomeId: string, fingerprint: string | null): Brief => ({
  ...SAMPLE,
  outcomeId,
  fingerprint,
})

const owed = (
  input: Parameters<typeof owedAll>[0]
): ReturnType<typeof owedAll>["now"] => owedAll(input).now

const outcome = (
  id: string,
  outcome: "reply" | "screen" | "interview" | "rejected",
  on: string,
  fingerprint = FP
): MailEvent => ({
  schema: "some-ui.job-outcome/1",
  id,
  fingerprint,
  outcome,
  on,
  sent: `${on}T18:00:00Z`,
  note: "",
})

const decisions = (
  part: Partial<Pick<Decisions, "outcomes" | "withdrawals" | "nextSteps">>
): Decisions => ({
  schema: "some-ui.job-decisions/1",
  day: "2026-12-09",
  digestDay: "2026-12-09",
  sharedAt: "2026-12-09T20:00:00Z",
  picks: [],
  notes: {},
  disagreements: [],
  outcomes: [],
  withdrawals: [],
  nextSteps: [],
  ...part,
})

const answer = (
  outcomeId: string,
  value:
    | { answer: "done" }
    | { answer: "go"; readiness: "ready" | "unsure" | "not-ready" | null }
    | { answer: "no-go"; reason: "interview" },
  at = "2026-12-09T21:00:00Z"
): NextStepAnswer => ({
  id: `a-${outcomeId}-${at}`,
  outcomeId,
  at,
  note: "",
  ...value,
})

describe("what the brief routine owes", () => {
  it("owes one brief per application, for its earliest outcome that waits", () => {
    const result = owed({
      mail: [
        outcome("mail-2", "interview", "2026-12-08"),
        outcome("mail-1", "screen", "2026-12-07"),
      ],
      decisions: [],
      held: [],
      briefs: [],
    })
    expect(result).toEqual([
      {
        kind: "brief",
        outcomeId: "mail-1",
        fingerprint: FP,
        company: null,
        step: "screen",
        on: "2026-12-07",
      },
    ])
  })

  it("owes none once a brief for any outcome of the application is held", () => {
    expect(
      owed({
        mail: [
          outcome("mail-1", "screen", "2026-12-07"),
          outcome("mail-2", "interview", "2026-12-08"),
        ],
        decisions: [],
        held: ["job-brief-mail-1-r2.json"],
        briefs: [briefFor("mail-1", FP)],
      })
    ).toEqual([])
  })

  it("owes a brief for a reply no application was matched to, by its company", () => {
    const result = owed({
      mail: [
        {
          schema: "some-ui.job-waiting/1",
          id: "mail-9",
          company: "Globex",
          outcome: "reply",
          on: "2026-12-08",
          sent: "2026-12-08T18:00:00Z",
          note: "",
        },
      ],
      decisions: [],
      held: [],
      briefs: [],
    })
    expect(result).toEqual([
      expect.objectContaining({
        kind: "brief",
        outcomeId: "mail-9",
        company: "Globex",
        fingerprint: null,
      }),
    ])
  })

  it("reads outcomes recorded on the phone too", () => {
    const result = owed({
      mail: [],
      decisions: [
        decisions({
          outcomes: [
            {
              id: "p-1",
              fingerprint: FP,
              event: "offer",
              on: "2026-12-08",
              note: "",
            },
          ],
        }),
      ],
      held: [],
      briefs: [],
    })
    expect(result).toEqual([
      expect.objectContaining({
        kind: "brief",
        outcomeId: "p-1",
        step: "offer",
      }),
    ])
  })

  it.each([
    [
      "taken back",
      decisions({ withdrawals: [{ id: "w", outcome: "mail-1" }] }),
      [],
    ],
    [
      "rejected after",
      decisions({}),
      [outcome("mail-3", "rejected", "2026-12-08")],
    ],
    [
      "answered done",
      decisions({ nextSteps: [answer("mail-1", { answer: "done" })] }),
      [],
    ],
    [
      "answered no-go",
      decisions({
        nextSteps: [answer("mail-1", { answer: "no-go", reason: "interview" })],
      }),
      [],
    ],
  ])("owes nothing for an outcome %s", (_, file, mail) => {
    expect(
      owed({
        mail: [outcome("mail-1", "screen", "2026-12-07"), ...mail],
        decisions: [file],
        held: [],
        briefs: [],
      })
    ).toEqual([])
  })

  it("still owes for a wait that came after a rejection", () => {
    expect(
      owed({
        mail: [
          outcome("mail-0", "rejected", "2026-12-01"),
          outcome("mail-1", "screen", "2026-12-07"),
        ],
        decisions: [],
        held: [],
        briefs: [],
      })
    ).toHaveLength(1)
  })

  it("owes a prep for a standing go, with how ready I said I feel", () => {
    const go = decisions({
      nextSteps: [
        answer(
          "mail-1",
          { answer: "no-go", reason: "interview" },
          "2026-12-09T08:00:00Z"
        ),
        answer("mail-1", { answer: "go", readiness: "not-ready" }),
      ],
    })
    const input = {
      mail: [outcome("mail-1", "screen", "2026-12-07")],
      decisions: [go],
      held: ["job-brief-mail-1.json"],
      briefs: [],
    }
    expect(owed(input)).toEqual([
      expect.objectContaining({
        kind: "prep",
        outcomeId: "mail-1",
        readiness: "not-ready",
      }),
    ])
    expect(
      owed({
        ...input,
        held: [...input.held, "job-prep-mail-1.json"],
        briefs: [],
      })
    ).toEqual([])
  })

  it("owes no prep once I change my mind to no-go", () => {
    const changed = decisions({
      nextSteps: [
        answer(
          "mail-1",
          { answer: "go", readiness: null },
          "2026-12-09T08:00:00Z"
        ),
        answer("mail-1", { answer: "no-go", reason: "interview" }),
      ],
    })
    expect(
      owed({
        mail: [outcome("mail-1", "screen", "2026-12-07")],
        decisions: [changed],
        held: [],
        briefs: [],
      })
    ).toEqual([])
  })

  it("writes at most a run's share, the rest left for later runs (C1971)", () => {
    const mail = Array.from({ length: MAX_OWED_PER_RUN + 2 }, (_, n) =>
      outcome(`mail-${String(n)}`, "screen", "2026-12-07", `c${String(n)}|t|p`)
    )
    const result = owedAll({ mail, decisions: [], held: [], briefs: [] })
    expect(result.now).toHaveLength(MAX_OWED_PER_RUN)
    expect(result.later).toBe(2)
  })

  it("owes no second brief once one is held for the application, its outcome gone", () => {
    expect(
      owed({
        mail: [
          outcome("m1", "screen", "2026-11-01"),
          outcome("m2", "rejected", "2026-11-05"),
          outcome("m3", "interview", "2026-11-10"),
        ],
        decisions: [],
        held: ["job-brief-m1.json"],
        briefs: [briefFor("m1", FP)],
      })
    ).toEqual([])
  })

  it("owes a brief for a later outcome when I answered an earlier one before any brief", () => {
    expect(
      owed({
        mail: [
          outcome("m1", "reply", "2026-11-01"),
          outcome("m3", "interview", "2026-11-10"),
        ],
        decisions: [
          decisions({ nextSteps: [answer("m1", { answer: "done" })] }),
        ],
        held: [],
        briefs: [],
      })
    ).toEqual([expect.objectContaining({ kind: "brief", outcomeId: "m3" })])
  })
})
