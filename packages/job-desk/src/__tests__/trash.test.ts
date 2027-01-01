import type { Recorded } from "@job-desk/applications"
import { finishWork } from "@job-desk/finish"
import { mailFileName, mailFindings, type MailEvent } from "@job-desk/mail"
import { BOARD_NOTICE_NOTES, OUTCOME_NOTES } from "@job-desk/outcome"
import { stepWork } from "@job-desk/step-work"
import { describe, expect, it } from "vitest"

const MESSAGE = "18f0000000000021"
const [ON, SENT] = ["2026-12-29", "2026-12-29T18:00:00Z"]
const mailed = { on: ON, sent: SENT } as const

/** One file of the message as its `nth`, and what I recorded of it. */
type Kept = { readonly file: MailEvent; readonly said?: Partial<Recorded> }
type Make = (id: string, nth: number) => Kept

const outcome =
  (
    read: keyof typeof OUTCOME_NOTES,
    said: (id: string) => Partial<Recorded> = () => ({}),
    note: string = OUTCOME_NOTES[read]
  ): Make =>
  (id, nth): Kept => ({
    file: {
      schema: "some-ui.job-outcome/1",
      id,
      fingerprint: `job ${String(nth)}|role|remote`,
      outcome: read,
      note,
      ...mailed,
    },
    said: said(id),
  })
const answered =
  (answer: "no-go" | "done" | "scheduled" | "go", at = SENT) =>
  (id: string): Partial<Recorded> => ({
    nextSteps: [
      { id: `a-${id}-${answer}`, outcomeId: id, at, answer, on: null },
    ],
  })
const takenBack = (id: string): Partial<Recorded> => ({
  withdrawals: [{ outcome: id }],
})

const waiting =
  (
    read: "reply" | "interview",
    said: (id: string) => Partial<Recorded> = () => ({})
  ): Make =>
  (id): Kept => ({
    file: {
      schema: "some-ui.job-waiting/1",
      id,
      company: "Acme",
      outcome: read,
      note: OUTCOME_NOTES[read],
      ...mailed,
    },
    said: said(id),
  })
const confirmation =
  (said: (id: string) => Partial<Recorded> = () => ({})): Make =>
  (id, nth): Kept => ({
    file: {
      schema: "some-ui.job-application/1",
      id,
      fingerprint: `job ${String(nth)}|role|remote`,
      company: "Acme",
      title: "Role",
      location: "Remote",
      board: "greenhouse",
      note: "Applied, by email",
      ...mailed,
    },
    said: said(id),
  })
/** One the daily run is done with when it came on `DONE`. */
const DONE = "2026-12-27"
const suggestion =
  (on: string): Make =>
  (id): Kept => ({
    file: {
      schema: "some-ui.job-suggestion/1",
      id,
      company: "Acme",
      title: "Role",
      location: "Remote",
      pay: null,
      board: "indeed",
      on,
      sent: SENT,
    },
    said: answered("no-go")(id),
  })
const passedThenTakenBack = (id: string): Partial<Recorded> => ({
  ...answered("no-go")(id),
  ...takenBack(id),
})

/**
 * Every kind of file, by whether it lets its message go, holds it, is an ask
 * or a booking that is over (`./over.test.ts` has when), or says nothing of it.
 */
const FILES: Readonly<
  Record<string, readonly ["go" | "hold" | "over" | "none", Make]>
> = {
  rejected: ["go", outcome("rejected")],
  viewed: ["go", outcome("viewed")],
  notice: ["go", outcome("reply", undefined, BOARD_NOTICE_NOTES.indeed)],
  "notice, let pass": [
    "over",
    outcome("reply", answered("no-go"), BOARD_NOTICE_NOTES.indeed),
  ],
  "an interview noted as a board's": [
    "hold",
    outcome("interview", undefined, BOARD_NOTICE_NOTES.indeed),
  ],
  confirmation: ["go", confirmation()],
  "confirmation, answered": ["go", confirmation(answered("no-go"))],
  "rejected, taken back": ["hold", outcome("rejected", takenBack)],
  "an open ask": ["hold", outcome("interview")],
  "an ask I did": ["over", outcome("reply", answered("done"))],
  "an ask I scheduled": ["hold", outcome("screen", answered("scheduled"))],
  "an offer I answered": ["hold", outcome("offer", answered("done"))],
  "an ask I let pass": ["over", outcome("screen", answered("no-go"))],
  "an ask I let pass, then took back": [
    "hold",
    outcome("reply", passedThenTakenBack),
  ],
  "a reply that waits": ["hold", waiting("reply")],
  "a reply that waits, done": ["over", waiting("reply", answered("done"))],
  "a reply that waits, let pass": [
    "over",
    waiting("interview", answered("no-go")),
  ],
  "a reply that waits, let pass, then taken back": [
    "hold",
    waiting("interview", passedThenTakenBack),
  ],
  "a step settled": [
    "none",
    (id): Kept => ({
      file: {
        schema: "some-ui.job-step/1",
        id: `step-${id}`,
        outcomeId: id,
        due: ON,
        settled: "lapsed",
      },
    }),
  ],
  "what ties it to others": [
    "none",
    (): Kept => ({
      file: {
        schema: "some-ui.job-ties/1",
        id: `ties-${MESSAGE}`,
        role: "Role",
        cleaned: 1,
        sender: null,
        ties: [],
        ...mailed,
      },
    }),
  ],
  "a booking called off": [
    "over",
    (): Kept => ({
      file: {
        schema: "some-ui.job-booking/1",
        id: `booking-mail-18f0000000000001-${MESSAGE}`,
        outcomeId: "mail-18f0000000000001",
        sent: SENT,
        says: "cancelled",
      },
    }),
  ],
  "a booking with no time": [
    "hold",
    (): Kept => ({
      file: {
        schema: "some-ui.job-booking/1",
        id: `booking-mail-18f0000000000002-${MESSAGE}`,
        outcomeId: "mail-18f0000000000002",
        sent: SENT,
        says: "booked",
        appointment: { at: null, mode: null, join: null, place: null },
      },
    }),
  ],
  "news that it goes on": [
    "go",
    (id): Kept => ({
      file: {
        schema: "some-ui.job-going-on/1",
        id,
        fingerprint: "acme|role|remote",
        ...mailed,
      },
      said: answered("no-go")(id),
    }),
  ],
  "a job a board suggested": ["hold", suggestion("2026-12-28")],
  "one the daily run is done with": ["go", suggestion(DONE)],
}

const RECORDED: Recorded = { outcomes: [], withdrawals: [], nextSteps: [] }

const work = (
  kept: ReadonlyArray<Kept>
): { trash: ReadonlyArray<string>; finish: ReadonlyArray<string> } => {
  const mail = kept.map((k) => k.file)
  const recorded = kept.map((k) => ({ ...RECORDED, ...k.said }))
  const settled = new Set(
    mail.flatMap((e) =>
      e.schema === "some-ui.job-suggestion/1" && e.on === DONE ? [e.id] : []
    )
  )
  return {
    trash: stepWork({
      mail,
      recorded,
      since: "2026-01-01",
      held: [],
      briefs: [],
      picks: [],
      settled,
      today: ON,
    }).trash,
    finish: finishWork({ mail, recorded, settled }),
  }
}

describe("what a message is trashed for (TM1; #4555, gate 1)", () => {
  it("goes only when every file of it lets it go, over every mix of up to three", () => {
    const names = Object.keys(FILES)
    const mixes = names.flatMap((a) => [
      [a],
      ...names.flatMap((b) => [[a, b], ...names.map((c) => [a, b, c])]),
    ])
    const ids = [`mail-${MESSAGE}`, `mail-${MESSAGE}-a2`, `mail-${MESSAGE}-a3`]
    const wrong = mixes.flatMap((mix) => {
      const roles = mix.map((name) => FILES[name]?.[0])
      const kept = mix.flatMap((name, i) => {
        const made = FILES[name]?.[1](ids[i] ?? "", i)
        return made === undefined ? [] : [made]
      })
      const goes =
        !roles.includes("hold") && roles.some((role) => role !== "none")
      const isOver = goes && roles.includes("over")
      const expected = {
        trash: isOver ? [ids[0]] : [],
        finish: goes && !isOver ? [ids[0]] : [],
      }
      const got = work(kept)
      return JSON.stringify(got) === JSON.stringify(expected)
        ? []
        : [{ mix, expected, got }]
    })
    expect(mixes).toHaveLength(25 + 25 ** 2 + 25 ** 3)
    expect(wrong).toEqual([])
  })

  it("goes by the answer that stands, and each message on its own", () => {
    const other = "18f0000000000022"
    const one = (
      id: string,
      ...said: ReadonlyArray<Partial<Recorded>>
    ): Kept => ({
      ...outcome("screen")(id, 0),
      said: {
        nextSteps: said.flatMap((s) => s.nextSteps ?? []),
      },
    })
    const [early, late] = ["2026-12-29T19:00:00Z", "2026-12-29T20:00:00Z"]
    const first = `mail-${MESSAGE}`
    const second = `mail-${other}`
    expect(
      work([
        one(
          first,
          answered("no-go", early)(first),
          answered("scheduled", late)(first)
        ),
        one(
          second,
          answered("done", early)(second),
          answered("no-go", late)(second)
        ),
      ]).trash
    ).toEqual([second])
  })

  it("is held by a file whose id names it in no form an ask has, which check refuses", () => {
    for (const end of ["-a1", "-a10", "-A2", "-2"]) {
      for (const form of [MESSAGE, MESSAGE.toUpperCase()]) {
        const odd = outcome("interview")(`mail-${form}${end}`, 1)
        const gone = outcome("rejected")(`mail-${MESSAGE}`, 0)
        expect(work([gone, odd])).toEqual({ trash: [], finish: [] })
        expect(work([odd, gone])).toEqual({ trash: [], finish: [] })
        // Nor is it ever given alone, as a rejection: it is no Gmail id.
        expect(
          work([outcome("rejected")(`mail-${form}${end}`, 0)]).finish
        ).toEqual([])
        expect(mailFindings(odd.file, mailFileName(odd.file))).toHaveLength(1)
      }
    }
    const held = (id: string, outcomeId: string): unknown =>
      work([
        outcome("rejected")(`mail-${MESSAGE}`, 0),
        {
          file: {
            schema: "some-ui.job-booking/1",
            id,
            outcomeId,
            sent: SENT,
            says: "cancelled",
          },
        },
      ]).finish
    const ask = "mail-18f0000000000001"
    expect(held(`booking-${ask}-${MESSAGE}`, `${ask}-a2`)).toEqual([])
    expect(held(`booking-${ask}-${MESSAGE}-a2`, ask)).toEqual([])
    expect(held(`booking-${ask}-a2-${MESSAGE}`, `${ask}-a2`)).toEqual([])
  })
})
