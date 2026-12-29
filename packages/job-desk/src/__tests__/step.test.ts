import { readFileSync } from "node:fs"
import type { JobBrief } from "@job-desk/brief"
import { briefFileName, parseJobBrief } from "@job-desk/brief"
import type { Decisions } from "@job-desk/decisions"
import type { MailEvent } from "@job-desk/mail"
import { mailFileName, mailFindings, parseMailEvent } from "@job-desk/mail"
import type { NextStepAnswer } from "@job-desk/next-step"
import { rehearsalsOwed } from "@job-desk/rehearsal"
import type { JobStep } from "@job-desk/step"
import {
  dueDay,
  laDay,
  parseJobStep,
  STEP_DUE_DAYS,
  stepFileName,
  stepState,
} from "@job-desk/step"
import { MAX_DUE_PER_RUN, stepWork } from "@job-desk/step-work"
import { describe, expect, it } from "vitest"

const FP = "acme|data analyst|remote"

const parsedBrief = (value: unknown): JobBrief => {
  const result = parseJobBrief(JSON.stringify(value))
  if (!result.ok) throw new Error(result.problem)
  return result.value
}

const SAMPLE: unknown = JSON.parse(
  readFileSync(new URL("../sample.brief.json", import.meta.url), "utf8")
)

/** The sample deck for `outcomeId`, its step due `by` (or none). */
function deck(
  outcomeId: string,
  by: string | null,
  written?: string
): JobBrief {
  const base = parsedBrief(SAMPLE)
  if (base.schema !== "some-ui.job-brief/3") throw new Error("a /3 sample")
  const [step, ...rest] = base.cards
  return parsedBrief({
    ...base,
    outcomeId,
    written: written ?? base.written,
    cards: [{ ...step, by }, ...rest],
  })
}

const outcome = (
  id: string,
  on = "2026-12-01",
  read: "screen" | "rejected" = "screen",
  fingerprint = FP
): MailEvent => ({
  schema: "some-ui.job-outcome/1",
  id,
  fingerprint,
  outcome: read,
  on,
  sent: `${on}T18:00:00Z`,
  note:
    read === "rejected"
      ? "A rejection by email"
      : "A screen or an assessment by email that waits on you",
})

const answer = (
  outcomeId: string,
  value:
    | { answer: "scheduled"; on?: string }
    | { answer: "done" }
    | { answer: "go" }
    | { answer: "no-go"; reason: "company" },
  at = "2026-12-02T21:00:00Z"
): NextStepAnswer => ({ id: `a-${outcomeId}-${at}`, outcomeId, at, ...value })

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

const settled = (
  outcomeId: string,
  value:
    | { settled: "scheduled"; on?: string; evidence: "booking" | "invite" }
    | { settled: "done"; evidence: "completed" }
    | { settled: "lapsed" }
): JobStep => ({
  schema: "some-ui.job-step/1",
  id: `step-${outcomeId}`,
  outcomeId,
  due: "2026-12-05",
  ...value,
})

describe("some-ui.job-step/1", () => {
  it("is a member of the family of mail events, named for its step", () => {
    const step = settled("mail-1", { settled: "lapsed" })
    const raw = JSON.stringify(step)
    expect(parseMailEvent(raw)).toEqual({ ok: true, value: step })
    expect(mailFileName(step)).toBe("step-mail-1.json")
    expect(mailFindings(step, stepFileName("mail-1"))).toEqual([])
    expect(mailFindings(step, "step-mail-2.json")).toEqual([
      "The file must be named step-mail-1.json.",
    ])
    expect(
      mailFindings({ ...step, id: "step-mail-2" }, stepFileName("mail-1"))
    ).toEqual(["The id must be step-mail-1."])
  })

  it.each([
    ["a done with a booking", { settled: "done", evidence: "booking" }],
    ["a scheduled with nothing found", { settled: "scheduled" }],
    ["a lapse with evidence", { settled: "lapsed", evidence: "invite" }],
    [
      "a day on a done",
      { settled: "done", evidence: "completed", on: "2026-12-09" },
    ],
    ["a word of the email", { settled: "lapsed", subject: "Your booking" }],
  ])("refuses %s", (_, value) => {
    const raw = JSON.stringify({
      ...settled("mail-1", { settled: "lapsed" }),
      ...value,
    })
    expect(parseJobStep(raw).ok).toBe(false)
  })
})

describe("where a step stands", () => {
  it("is owed with neither my answer nor the pass's", () => {
    expect(stepState(null, null)).toEqual({ state: "owed" })
  })

  it("is mine whenever I answered, over anything the pass found", () => {
    const lapsed = settled("mail-1", { settled: "lapsed" })
    expect(stepState(answer("mail-1", { answer: "done" }), lapsed)).toEqual({
      state: "done",
      by: "owner",
    })
    expect(
      stepState(
        answer("mail-1", { answer: "scheduled", on: "2026-12-12" }),
        lapsed
      )
    ).toEqual({ state: "scheduled", on: "2026-12-12", by: "owner" })
    expect(stepState(answer("mail-1", { answer: "go" }), null)).toEqual({
      state: "scheduled",
      on: null,
      by: "owner",
    })
    expect(
      stepState(answer("mail-1", { answer: "no-go", reason: "company" }), null)
    ).toEqual({ state: "declined", reason: "company" })
  })

  it("is the pass's when I left it", () => {
    expect(
      stepState(
        null,
        settled("mail-1", {
          settled: "scheduled",
          on: "2026-12-12",
          evidence: "invite",
        })
      )
    ).toEqual({ state: "scheduled", on: "2026-12-12", by: "signal" })
    expect(
      stepState(
        null,
        settled("mail-1", { settled: "done", evidence: "completed" })
      )
    ).toEqual({ state: "done", by: "signal" })
    expect(stepState(null, settled("mail-1", { settled: "lapsed" }))).toEqual({
      state: "lapsed",
    })
  })
})

describe("when a step falls due", () => {
  it("is their day, else STEP_DUE_DAYS after the deck, in Los Angeles", () => {
    expect(dueDay(deck("mail-1", "2026-12-05"))).toBe("2026-12-05")
    // Written 02:50 UTC on Dec 10 is still Dec 9 in Los Angeles.
    expect(dueDay(deck("mail-1", null, "2026-12-10T02:50:00Z"))).toBe(
      `2026-12-${String(9 + STEP_DUE_DAYS)}`
    )
    expect(laDay(new Date("2026-12-10T02:50:00Z"))).toBe("2026-12-09")
  })
})

describe("what the mail pass does about my steps", () => {
  const input = (
    part: Partial<Parameters<typeof stepWork>[0]>
  ): Parameters<typeof stepWork>[0] => ({
    mail: [],
    recorded: [],
    held: [],
    briefs: [],
    since: "2026-07-14",
    today: "2026-12-10",
    ...part,
  })
  const held = (brief: JobBrief): { name: string; file: JobBrief } => ({
    name: briefFileName(brief.outcomeId),
    file: brief,
  })

  it("trashes each reply I let pass, and only those", () => {
    const work = stepWork(
      input({
        mail: [outcome("mail-1"), outcome("mail-2"), outcome("mail-3")],
        recorded: [
          decisions({
            nextSteps: [
              answer("mail-1", { answer: "no-go", reason: "company" }),
              answer("mail-2", { answer: "done" }),
              // A no-go I later changed stands no more.
              answer("mail-3", { answer: "no-go", reason: "company" }),
              answer("mail-3", { answer: "scheduled" }, "2026-12-03T21:00:00Z"),
              // A no-go on a step recorded on the phone has no message.
              answer("phone-1", { answer: "no-go", reason: "company" }),
            ],
          }),
        ],
      })
    )
    expect(work.trash).toEqual(["mail-1"])
  })

  it("leaves a reply I took back, whatever I answered", () => {
    const work = stepWork(
      input({
        mail: [outcome("mail-1")],
        recorded: [
          decisions({
            nextSteps: [
              answer("mail-1", { answer: "no-go", reason: "company" }),
            ],
            withdrawals: [{ id: "w-1", outcome: "mail-1" }],
          }),
        ],
      })
    )
    expect(work.trash).toEqual([])
  })

  it("looks in mail for a step left owed past its day, and nothing else", () => {
    const work = stepWork(
      input({
        mail: [
          outcome("mail-1"),
          outcome("mail-2"),
          outcome("mail-3"),
          outcome("mail-4"),
          outcome("mail-5"),
          settled("mail-4", { settled: "lapsed" }),
        ],
        recorded: [
          decisions({ nextSteps: [answer("mail-3", { answer: "scheduled" })] }),
        ],
        briefs: [
          held(deck("mail-1", "2026-12-09")),
          // Due today is not yet past.
          held(deck("mail-2", "2026-12-10")),
          // Answered.
          held(deck("mail-3", "2026-12-01")),
          // Settled already.
          held(deck("mail-4", "2026-12-01")),
          // mail-5 has no deck: there is no step to settle.
        ],
      })
    )
    expect(work.due).toEqual([
      {
        outcomeId: "mail-1",
        fingerprint: FP,
        company: null,
        kind: "assessment",
        due: "2026-12-09",
        sent: "2026-12-01T18:00:00Z",
      },
    ])
    expect(work.later).toBe(0)
  })

  it("looks for every step of an application, whatever it asked since (C3078)", () => {
    const asked = {
      mail: [
        outcome("mail-1"),
        outcome("mail-2", "2026-12-03"),
        outcome("mail-3", "2026-12-04"),
      ],
      briefs: [
        held(deck("mail-1", "2026-12-05")),
        held(deck("mail-2", "2026-12-08")),
        held(deck("mail-3", "2026-12-20")),
      ],
    }
    const work = stepWork(input(asked))
    expect(work.due.map((d) => d.outcomeId)).toEqual(["mail-1", "mail-2"])
    expect(work.booked.map((b) => [b.outcomeId, b.settle])).toEqual([
      ["mail-1", true],
      ["mail-2", true],
      ["mail-3", true],
    ])
    // Answering one, or taking one back, leaves the others.
    const after = stepWork(
      input({
        ...asked,
        recorded: [
          decisions({
            nextSteps: [answer("mail-1", { answer: "scheduled" })],
            withdrawals: [{ id: "w-1", outcome: "mail-2" }],
          }),
        ],
      })
    )
    expect(after.due).toEqual([])
    expect(after.booked.map((b) => b.outcomeId)).toEqual(["mail-1", "mail-3"])
  })

  it("ends no step by another application's rejection, nor by one before it", () => {
    const other = {
      id: "p-1",
      fingerprint: "globex|analyst|remote",
      event: "rejected" as const,
      on: "2026-12-04",
      note: "",
    }
    const work = stepWork(
      input({
        mail: [outcome("mail-1")],
        recorded: [
          decisions({
            outcomes: [
              other,
              { ...other, id: "p-2", fingerprint: FP, on: "2026-11-30" },
            ],
          }),
        ],
        briefs: [held(deck("mail-1", "2026-12-05"))],
      })
    )
    expect(work.due.map((d) => d.outcomeId)).toEqual(["mail-1"])
  })

  it("reads an ask recorded on the phone as a later one, and never two unmatched replies as one application's", () => {
    const booked = (
      mail: ReadonlyArray<MailEvent>,
      outcomes: Decisions["outcomes"] = [],
      withdrawals: Decisions["withdrawals"] = []
    ): ReadonlyArray<string> =>
      stepWork(
        input({
          mail,
          recorded: [
            decisions({
              outcomes,
              withdrawals,
              nextSteps: [answer("mail-1", { answer: "done" })],
            }),
          ],
          briefs: [held(deck("mail-1", "2026-12-20"))],
        })
      ).booked.map((b) => b.outcomeId)
    const since = {
      id: "p-1",
      fingerprint: FP,
      event: "interview" as const,
      on: "2026-12-04",
      note: "",
    }
    expect(booked([outcome("mail-1")], [since])).toEqual([])
    expect(
      booked([outcome("mail-1")], [since], [{ id: "w-1", outcome: "p-1" }])
    ).toEqual(["mail-1"])
    expect(
      booked([outcome("mail-1")], [{ ...since, event: "viewed" }])
    ).toEqual(["mail-1"])
    // Nor one of its own day, which may be the same message, or another job's.
    for (const other of [
      { ...since, on: "2026-12-01" },
      { ...since, fingerprint: "globex|analyst|remote" },
    ]) {
      expect(booked([outcome("mail-1")], [other])).toEqual(["mail-1"])
    }
    const waits = (id: string, company: string, on: string): MailEvent => ({
      schema: "some-ui.job-waiting/1",
      id,
      company,
      outcome: "screen",
      on,
      sent: `${on}T18:00:00Z`,
      note: "A screen or an assessment by email that waits on you",
    })
    expect(
      booked([
        waits("mail-1", "Acme", "2026-12-01"),
        waits("mail-2", "Globex", "2026-12-03"),
      ])
    ).toEqual(["mail-1"])
  })

  it("leaves a done step out of what a confirmation could be for once its application asked again", () => {
    const work = stepWork(
      input({
        mail: [
          outcome("mail-1"),
          outcome("mail-2", "2026-12-03"),
          outcome("mail-3", "2026-12-04", "screen", "globex|analyst|remote"),
        ],
        recorded: [
          decisions({
            nextSteps: [
              answer("mail-1", { answer: "done" }),
              answer("mail-2", { answer: "done" }),
            ],
          }),
        ],
        briefs: ["mail-1", "mail-2", "mail-3"].map((id) =>
          held(deck(id, "2026-12-20"))
        ),
      })
    )
    expect(work.booked.map((b) => b.outcomeId)).toEqual(["mail-2", "mail-3"])
  })

  it("counts an end on the phone on the reply's own day as later, and never a withdrawn one", () => {
    const at = (
      outcomes: Decisions["outcomes"],
      withdrawals: Decisions["withdrawals"] = []
    ): ReadonlyArray<string> =>
      stepWork(
        input({
          mail: [outcome("mail-1")],
          recorded: [decisions({ outcomes, withdrawals })],
          briefs: [held(deck("mail-1", "2026-12-05"))],
        })
      ).due.map((d) => d.outcomeId)
    const sameDay = {
      id: "p-3",
      fingerprint: FP,
      event: "rejected" as const,
      on: "2026-12-01",
      note: "",
    }
    expect(at([sameDay])).toEqual([])
    expect(at([sameDay], [{ id: "w-3", outcome: "p-3" }])).toEqual(["mail-1"])
  })

  it.each([
    ["viewed", ["mail-1"]],
    ["interview", ["mail-1"]],
    ["offer", ["mail-1"]],
    ["no-reply-30d", ["mail-1"]],
    ["rejected", []],
  ] as const)(
    "reads a %s recorded on the phone since as ending the step or not",
    (event, due) => {
      const work = stepWork(
        input({
          mail: [outcome("mail-1")],
          recorded: [
            decisions({
              outcomes: [
                {
                  id: "p-1",
                  fingerprint: FP,
                  event,
                  on: "2026-12-04",
                  note: "",
                },
              ],
            }),
          ],
          briefs: [held(deck("mail-1", "2026-12-05"))],
        })
      )
      expect(work.due.map((d) => d.outcomeId)).toEqual(due)
    }
  )

  it("leaves every step its application's rejection ended", () => {
    const work = stepWork(
      input({
        mail: [
          outcome("mail-1"),
          outcome("mail-2", "2026-12-03"),
          outcome("mail-9", "2026-12-04", "rejected"),
        ],
        briefs: ["mail-1", "mail-2"].map((id) => held(deck(id, "2026-12-05"))),
      })
    )
    expect(work.due).toEqual([])
    expect(work.booked).toEqual([])
  })

  it("takes at most MAX_DUE_PER_RUN a run, oldest due first", () => {
    const ids = Array.from(
      { length: MAX_DUE_PER_RUN + 2 },
      (_, i) => `mail-${String(i + 10)}`
    )
    const work = stepWork(
      input({
        mail: ids.map((id) => outcome(id)),
        briefs: ids.map((id, i) =>
          held(deck(id, `2026-11-${String(28 - i).padStart(2, "0")}`))
        ),
      })
    )
    expect(work.due.map((d) => d.due)).toEqual(
      [...work.due.map((d) => d.due)].sort()
    )
    expect(work.due).toHaveLength(MAX_DUE_PER_RUN)
    expect(work.later).toBe(2)
  })

  it("names each step a confirmation could be for, whatever its day (#3843)", () => {
    const work = stepWork(
      input({
        mail: [
          outcome("mail-1"),
          outcome("mail-2"),
          outcome("mail-3"),
          outcome("mail-4"),
          outcome("mail-5"),
          outcome("mail-6"),
          settled("mail-4", { settled: "scheduled", evidence: "booking" }),
        ],
        recorded: [
          decisions({
            nextSteps: [
              answer("mail-1", { answer: "scheduled", on: "2026-12-17" }),
              answer("mail-2", { answer: "done" }),
              answer("mail-3", { answer: "no-go", reason: "company" }),
            ],
          }),
        ],
        briefs: [
          // Scheduled by me, its day ahead: its confirmation is settled.
          held(deck("mail-1", null, "2026-12-09T18:00:00Z")),
          held(deck("mail-2", "2026-12-20")),
          held(deck("mail-3", "2026-12-20")),
          // Booked by my mail already: a confirmation read again is left.
          held(deck("mail-4", "2026-12-20")),
          // Owed, its day ahead: a booking settles it, nothing else yet.
          held(deck("mail-5", "2026-12-20")),
          // Owed past its day: due, and a booking settles it too.
          held(deck("mail-6", "2026-12-09")),
        ],
      })
    )
    expect(work.booked.map((b) => [b.outcomeId, b.settle])).toEqual([
      ["mail-1", true],
      // Done: a reminder of it is left.
      ["mail-2", false],
      ["mail-4", false],
      ["mail-5", true],
      ["mail-6", true],
    ])
    expect(work.booked[0]).toMatchObject({
      due: "2026-12-23",
      kind: "assessment",
    })
    expect(work.due.map((d) => d.outcomeId)).toEqual(["mail-6"])
  })

  it("keeps a step I took booked, only to leave its confirmations, until BOOKED_DAYS past its day", () => {
    const work = stepWork(
      input({
        mail: [
          outcome("mail-1"),
          outcome("mail-2"),
          outcome("mail-3"),
          outcome("mail-4"),
          outcome("mail-5"),
          outcome("mail-6"),
          settled("mail-1", { settled: "lapsed" }),
        ],
        recorded: [
          decisions({
            nextSteps: [
              answer("mail-2", { answer: "done" }),
              answer("mail-3", { answer: "scheduled", on: "2026-12-20" }),
              answer("mail-4", { answer: "no-go", reason: "company" }),
              answer("mail-5", { answer: "done" }),
              answer("mail-6", { answer: "done" }),
            ],
          }),
        ],
        briefs: [
          // Lapsed by mail: a booking since is news, so it is not here.
          held(deck("mail-1", "2026-12-05")),
          held(deck("mail-2", "2026-12-05")),
          // Its day is long past, but the day I set it for is not.
          held(deck("mail-3", "2026-11-01")),
          held(deck("mail-4", "2026-12-20")),
          // BOOKED_DAYS before today is kept, a day more is not.
          held(deck("mail-5", "2026-11-26")),
          held(deck("mail-6", "2026-11-25")),
        ],
      })
    )
    expect(work.booked.map((b) => [b.outcomeId, b.settle])).toEqual([
      ["mail-2", false],
      ["mail-3", true],
      ["mail-5", false],
    ])
  })
})

describe("which steps are owed a mock session (#3844)", () => {
  const held = (brief: JobBrief): { name: string; file: JobBrief } => ({
    name: briefFileName(brief.outcomeId),
    file: brief,
  })
  /** The sample deck asking a step of `kind`, due `by`. */
  const kindDeck = (
    outcomeId: string,
    by: string | null,
    kind: string
  ): JobBrief => {
    const base = deck(outcomeId, by)
    if (base.schema !== "some-ui.job-brief/3") throw new Error("a /3 sample")
    const [step, ...rest] = base.cards
    return parsedBrief({ ...base, cards: [{ ...step, kind }, ...rest] })
  }
  const owed = (
    part: Partial<Parameters<typeof rehearsalsOwed>[0]>
  ): ReturnType<typeof rehearsalsOwed> =>
    rehearsalsOwed({
      mail: [],
      recorded: [],
      held: [],
      briefs: [],
      since: "2026-07-14",
      today: "2026-12-10",
      rehearsed: new Set(),
      ...part,
    })

  it("rehearses a step said aloud that is still ahead of me, on its day, nearest first", () => {
    const work = owed({
      mail: [
        outcome("mail-1"),
        outcome("mail-2"),
        outcome("mail-3"),
        outcome("mail-4"),
        outcome("mail-5"),
        outcome("mail-6"),
      ],
      recorded: [
        decisions({
          nextSteps: [
            // Scheduled on a day of mine: rehearsed for that day.
            answer("mail-1", { answer: "scheduled", on: "2026-12-12" }),
            // Done: nothing ahead to prepare for.
            answer("mail-3", { answer: "done" }),
          ],
        }),
      ],
      briefs: [
        held(kindDeck("mail-1", "2026-12-20", "phone-screen")),
        // Owed, due the 15th.
        held(kindDeck("mail-2", "2026-12-15", "interview")),
        held(kindDeck("mail-3", "2026-12-15", "interview")),
        // A form is not said aloud.
        held(kindDeck("mail-4", "2026-12-15", "form")),
        // Its day has passed.
        held(kindDeck("mail-5", "2026-12-09", "assessment")),
        // Today still counts.
        held(kindDeck("mail-6", "2026-12-10", "assessment")),
      ],
    })
    expect(work.owed.map((r) => [r.outcomeId, r.kind, r.on])).toEqual([
      ["mail-6", "assessment", "2026-12-10"],
      ["mail-1", "phone-screen", "2026-12-12"],
    ])
    expect(work.later).toBe(1)
  })

  it("writes one session per step, and none for a step declined, lapsed or taken back", () => {
    const work = owed({
      mail: [
        outcome("mail-1"),
        outcome("mail-2"),
        outcome("mail-3"),
        outcome("mail-4"),
        outcome("mail-5"),
        settled("mail-3", { settled: "lapsed" }),
      ],
      recorded: [
        decisions({
          nextSteps: [answer("mail-2", { answer: "no-go", reason: "company" })],
          withdrawals: [{ id: "w-1", outcome: "mail-4" }],
        }),
      ],
      briefs: ["mail-1", "mail-2", "mail-3", "mail-4", "mail-5"].map((id) =>
        held(kindDeck(id, "2026-12-15", "interview"))
      ),
      rehearsed: new Set(["mail-1"]),
    })
    expect(work.owed.map((r) => r.outcomeId)).toEqual(["mail-5"])
  })

  it("writes none for a step with no day of its own until I schedule it (never the policy's guess)", () => {
    const mail = [outcome("mail-1")]
    const briefs = [held(kindDeck("mail-1", null, "phone-screen"))]
    expect(owed({ mail, briefs }).owed).toEqual([])
    const scheduled = owed({
      mail,
      briefs,
      recorded: [
        decisions({
          nextSteps: [
            answer("mail-1", { answer: "scheduled", on: "2026-12-17" }),
          ],
        }),
      ],
    })
    expect(scheduled.owed.map((r) => r.on)).toEqual(["2026-12-17"])
  })

  it("writes one for each step ahead of one application, and none once it ended (C3078)", () => {
    const asked = {
      mail: [outcome("mail-1"), outcome("mail-2", "2026-12-03")],
      briefs: [
        held(kindDeck("mail-1", "2026-12-15", "interview")),
        held(kindDeck("mail-2", "2026-12-16", "interview")),
      ],
    }
    expect(owed(asked).owed.map((r) => r.outcomeId)).toEqual([
      "mail-1",
      "mail-2",
    ])
    const ended = {
      id: "p-1",
      fingerprint: FP,
      event: "rejected" as const,
      // The second ask's own day: the pass can't order them, so it writes none.
      on: "2026-12-03",
      note: "",
    }
    expect(
      owed({ ...asked, recorded: [decisions({ outcomes: [ended] })] }).owed
    ).toEqual([])
  })
})
