import { MAX_OWED_PER_RUN, owed as owedAll } from "@job-desk/brief-owed"
import type { Decisions } from "@job-desk/decisions"
import { parseMailEvent, type MailEvent } from "@job-desk/mail"
import type { NextStepAnswer } from "@job-desk/next-step"
import { describe, expect, it } from "vitest"

const FP = "acme|data analyst|remote"

const owed = (
  input: Omit<Parameters<typeof owedAll>[0], "since">
): ReturnType<typeof owedAll>["now"] =>
  owedAll({ ...input, since: "2026-07-14" }).now

const outcome = (
  id: string,
  outcome: "reply" | "screen" | "interview" | "offer" | "viewed" | "rejected",
  on: string,
  fingerprint = FP,
  time = "18:00:00"
): MailEvent => ({
  schema: "some-ui.job-outcome/1",
  id,
  fingerprint,
  outcome,
  on,
  sent: `${on}T${time}Z`,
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
    | { answer: "scheduled"; on?: string }
    | { answer: "done" }
    | { answer: "go" }
    | { answer: "no-go"; reason: "interview" }
): NextStepAnswer => ({
  id: `a-${outcomeId}`,
  outcomeId,
  at: "2026-12-09T21:00:00Z",
  ...value,
})

describe("which replies the mail pass owes a deck", () => {
  it("owes none for an old request put after what ended it, nor for the settlement alone (C3220)", () => {
    const ask = outcome("mail-old", "interview", "2026-12-12")
    const ended: MailEvent = {
      schema: "some-ui.job-step/1",
      id: "step-mail-old",
      outcomeId: "mail-old",
      due: "2026-12-15",
      settled: "lapsed",
    }
    const of = (...mail: ReadonlyArray<MailEvent>): number =>
      owed({ mail, recorded: [], held: [] }).length
    expect([of(ended), of(ended, ask), of(ask)]).toEqual([0, 0, 1])
  })

  it("gives a booked step's deck first, whatever its age, then new mail's before any older (C3220)", () => {
    const START = "2026-12-20"
    const old = Array.from({ length: MAX_OWED_PER_RUN }, (_, i) =>
      outcome(`mail-old${String(i)}`, "interview", "2026-12-19")
    )
    const mail: ReadonlyArray<MailEvent> = [
      ...old,
      {
        schema: "some-ui.job-step/1",
        id: "step-mail-old4",
        outcomeId: "mail-old4",
        due: "2027-01-20",
        settled: "scheduled",
        on: "2027-01-20",
        evidence: "booking",
      },
      {
        schema: "some-ui.job-step/1",
        id: "step-mail-new5",
        outcomeId: "mail-new5",
        due: "2027-01-22",
        settled: "scheduled",
        on: "2027-01-22",
        evidence: "booking",
      },
      // More new ones than one run writes.
      ...Array.from({ length: MAX_OWED_PER_RUN + 1 }, (_, i) =>
        outcome(`mail-new${String(i)}`, "screen", START)
      ),
    ]
    const given = (start?: string): ReadonlyArray<string> =>
      owedAll({
        mail,
        recorded: [],
        held: [],
        since: "2026-07-14",
        ...(start === undefined ? {} : { start }),
      }).now.map((o) => o.outcomeId)
    expect(given(START)).toEqual([
      "mail-old4",
      "mail-new5",
      "mail-new0",
      "mail-new1",
      "mail-new2",
    ])
    expect(given()).not.toContain("mail-new0")
  })

  it("owes a booked one first, soonest first, and none for a step my mail showed over", () => {
    const parsed = (value: Record<string, unknown>): MailEvent => {
      const event = parseMailEvent(JSON.stringify(value))
      if (!event.ok) throw new Error(event.problem)
      return event.value
    }
    const booking = (outcomeId: string, day: string | null): MailEvent =>
      parsed({
        schema: "some-ui.job-booking/1",
        id: `booking-${outcomeId}-18f0000000000099`,
        outcomeId,
        sent: "2026-12-09T18:00:00Z",
        ...(day === null
          ? { says: "cancelled" }
          : {
              says: "booked",
              appointment: {
                at: { day, time: null, until: null, zone: null },
                mode: null,
                join: null,
                place: null,
              },
            }),
      })
    const step = (outcomeId: string, value: object): MailEvent =>
      parsed({
        schema: "some-ui.job-step/1",
        id: `step-${outcomeId}`,
        outcomeId,
        due: "2026-12-09",
        ...value,
      })
    const ids = ["1", "2", "3", "4", "5", "6", "7"].map((n) => `mail-${n}`)
    const asked = ids.map((id) => outcome(id, "interview", "2026-12-08"))
    expect(
      owed({
        mail: [
          ...asked,
          booking("mail-7", "2026-12-20"),
          booking("mail-6", "2026-12-12"),
          booking("mail-2", null),
          step("mail-3", { settled: "done", evidence: "completed" }),
          step("mail-4", { settled: "lapsed" }),
        ],
        recorded: [],
        held: [],
      }).map((o) => o.outcomeId)
    ).toEqual(["mail-6", "mail-7", "mail-1", "mail-5"])
  })

  it("owes one per reply that asks a next step, oldest first", () => {
    expect(
      owed({
        mail: [
          outcome("mail-2", "interview", "2026-12-08"),
          outcome("mail-1", "screen", "2026-12-07"),
          outcome("mail-0", "viewed", "2026-12-06"),
        ],
        recorded: [],
        held: [],
      })
    ).toEqual([
      {
        outcomeId: "mail-1",
        fingerprint: FP,
        company: null,
        outcome: "screen",
        on: "2026-12-07",
        sent: "2026-12-07T18:00:00Z",
      },
      expect.objectContaining({ outcomeId: "mail-2", outcome: "interview" }),
    ])
  })

  it("owes none for a reply whose deck is held, a correction or archived alike", () => {
    expect(
      owed({
        mail: [
          outcome("mail-1", "screen", "2026-12-07"),
          outcome("mail-2", "offer", "2026-12-08"),
        ],
        recorded: [],
        held: ["job-brief-mail-1-r2.json", "job-brief-mail-2.json"],
      })
    ).toEqual([])
  })

  it("owes a deck for a reply no application was matched to, by its company", () => {
    expect(
      owed({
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
        recorded: [],
        held: [],
      })
    ).toEqual([
      expect.objectContaining({
        outcomeId: "mail-9",
        company: "Globex",
        fingerprint: null,
      }),
    ])
  })

  it("owes none for an outcome recorded on the phone: there is no message to read", () => {
    expect(
      owed({
        mail: [],
        recorded: [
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
      })
    ).toEqual([])
  })

  it.each([
    [
      "taken back",
      decisions({ withdrawals: [{ id: "w", outcome: "mail-1" }] }),
      [],
    ],
    [
      "rejected after, by mail",
      decisions({}),
      [outcome("mail-3", "rejected", "2026-12-08")],
    ],
    [
      "rejected after, on the phone",
      decisions({
        outcomes: [
          {
            id: "p-2",
            fingerprint: FP,
            event: "rejected",
            on: "2026-12-08",
            note: "",
          },
        ],
      }),
      [],
    ],
    [
      "scheduled",
      decisions({
        nextSteps: [
          answer("mail-1", { answer: "scheduled", on: "2026-12-12" }),
        ],
      }),
      [],
    ],
    [
      "done",
      decisions({ nextSteps: [answer("mail-1", { answer: "done" })] }),
      [],
    ],
    [
      "declined",
      decisions({
        nextSteps: [answer("mail-1", { answer: "no-go", reason: "interview" })],
      }),
      [],
    ],
    [
      "answered with a retired go",
      decisions({ nextSteps: [answer("mail-1", { answer: "go" })] }),
      [],
    ],
  ])("owes nothing for a reply %s", (_, file, mail) => {
    expect(
      owed({
        mail: [outcome("mail-1", "screen", "2026-12-07"), ...mail],
        recorded: [file],
        held: [],
      })
    ).toEqual([])
  })

  it("still owes for a reply that came after a rejection, or whose rejection was taken back", () => {
    expect(
      owed({
        mail: [
          outcome("mail-0", "rejected", "2026-12-01"),
          outcome("mail-1", "screen", "2026-12-07"),
        ],
        recorded: [],
        held: [],
      })
    ).toHaveLength(1)
    expect(
      owed({
        mail: [
          outcome("mail-1", "screen", "2026-12-07"),
          outcome("mail-3", "rejected", "2026-12-08"),
        ],
        recorded: [
          decisions({ withdrawals: [{ id: "w", outcome: "mail-3" }] }),
        ],
        held: [],
      })
    ).toHaveLength(1)
  })

  it("tells a rejection from a reply the same day by when each was sent", () => {
    const reply = outcome("mail-1", "screen", "2026-12-07", FP, "10:00:00")
    const at = (time: string): ReturnType<typeof owed> =>
      owed({
        mail: [reply, outcome("mail-3", "rejected", "2026-12-07", FP, time)],
        recorded: [],
        held: [],
      })
    expect(at("12:00:00")).toEqual([])
    expect(at("09:00:00")).toHaveLength(1)
    // One recorded on the phone has no time: the reply stays owed.
    expect(
      owed({
        mail: [reply],
        recorded: [
          decisions({
            outcomes: [
              {
                id: "p-3",
                fingerprint: FP,
                event: "rejected",
                on: "2026-12-07",
                note: "",
              },
            ],
          }),
        ],
        held: [],
      })
    ).toHaveLength(1)
  })

  it("owes a later step of the same application its own deck", () => {
    expect(
      owed({
        mail: [
          outcome("m1", "screen", "2026-11-01"),
          outcome("m3", "interview", "2026-11-10"),
        ],
        recorded: [
          decisions({ nextSteps: [answer("m1", { answer: "done" })] }),
        ],
        held: [],
      })
    ).toEqual([expect.objectContaining({ outcomeId: "m3" })])
  })

  it("owes none for a reply from before what I said is still listed", () => {
    // What I answered it with has left home's index, so it can't be asked.
    const mail = [
      outcome("mail-1", "screen", "2026-07-13"),
      outcome("mail-2", "screen", "2026-07-14", "globex|t|p"),
    ]
    expect(owed({ mail, recorded: [], held: [] })).toEqual([
      expect.objectContaining({ outcomeId: "mail-2" }),
    ])
  })

  it("writes at most a run's share, the rest left for later runs", () => {
    const mail = Array.from({ length: MAX_OWED_PER_RUN + 2 }, (_, n) =>
      outcome(`mail-${String(n)}`, "screen", "2026-12-07", `c${String(n)}|t|p`)
    )
    const result = owedAll({
      mail,
      recorded: [],
      held: [],
      since: "2026-07-14",
    })
    expect(result.now).toHaveLength(MAX_OWED_PER_RUN)
    expect(result.later).toBe(2)
  })
})
