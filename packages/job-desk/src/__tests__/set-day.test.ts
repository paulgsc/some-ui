/**
 * JT9 (`src/set-day.ts`, #4718): a done I gave before the day a step is set
 * for reads as scheduled for it until that day has passed. The words below
 * come in every order, against a rule written here apart from the code's.
 */
import type { StepAnswer } from "@job-desk/applications"
import type { JobBrief } from "@job-desk/brief"
import type { MailEvent } from "@job-desk/mail"
import { sampleBrief, sampleRequests } from "@job-desk/sample"
import { answerOn, setDayOf } from "@job-desk/set-day"
import type { When } from "@job-desk/when"
import { describe, expect, it } from "vitest"

const ID = "mail-18f00000000000a1"
const SENT = "2027-01-02T18:00:00Z"
const here = (day: string): When => ({
  day,
  time: "10:00",
  until: null,
  zone: "America/Los_Angeles",
})

const deckOf = (
  kind: "interview" | "assessment" | "reply" | "form",
  on: string,
  when = here(on)
): JobBrief => {
  const base = sampleRequests().find((s) => s.message === "M05")?.brief
  if (base?.schema !== "some-ui.job-brief/4") throw new Error("a /4 sample")
  const [first, ...rest] = base.cards
  return {
    ...base,
    outcomeId: ID,
    cards: [
      { ...first, kind, replyBy: null, happens: { is: "set", at: when } },
      ...rest,
    ],
  }
}

const DAYS = ["2027-01-08", "2027-01-10", "2027-01-20"] as const
/** Each word of the day that may come after the email that asked, by who says it. */
const WORDS = {
  "my mail books it for the 8th": { by: "mail", day: DAYS[0] },
  "my mail moves it to the 20th": { by: "mail", day: DAYS[2] },
  "my mail confirms it with no day": { by: "mail", day: undefined },
  "they call it off": { by: "mail", day: null },
  "I say the 10th": { by: "me", day: DAYS[1] },
  "I say I go, no day": { by: "me", day: undefined },
  "I say it's done": { by: "done", day: undefined },
} as const
type Word = keyof typeof WORDS
const NAMES: ReadonlyArray<Word> = [
  "my mail books it for the 8th",
  "my mail moves it to the 20th",
  "my mail confirms it with no day",
  "they call it off",
  "I say the 10th",
  "I say I go, no day",
  "I say it's done",
]

/** Every ordered choice of up to three different words. */
const orders: ReadonlyArray<ReadonlyArray<Word>> = [
  [],
  ...NAMES.flatMap((a) => [
    [a],
    ...NAMES.filter((b) => b !== a).flatMap((b) => [
      [a, b],
      ...NAMES.filter((c) => c !== a && c !== b).map((c) => [a, b, c]),
    ]),
  ]),
]
/** The words said from the 3rd on, a day apart. */
const at = (i: number): string => `2027-01-0${String(3 + i)}T18:00:00Z`

const said = (
  order: ReadonlyArray<Word>
): { mail: ReadonlyArray<MailEvent>; answers: ReadonlyArray<StepAnswer> } => ({
  mail: order.flatMap((name, i): ReadonlyArray<MailEvent> => {
    const { by, day } = WORDS[name]
    if (by !== "mail") return []
    const base = {
      schema: "some-ui.job-booking/1",
      id: `booking-${ID}-18f0000000000${String(i)}b2`,
      outcomeId: ID,
      sent: at(i),
    } as const
    return [
      day === null
        ? { ...base, says: "cancelled" }
        : {
            ...base,
            says: "booked",
            appointment: {
              at: day === undefined ? null : here(day),
              mode: null,
              join: null,
              place: null,
            },
          },
    ]
  }),
  answers: order.flatMap((name, i): ReadonlyArray<StepAnswer> => {
    const { by, day } = WORDS[name]
    if (by === "mail") return []
    const base = { id: `a${String(i)}`, outcomeId: ID, at: at(i) }
    return [
      by === "done"
        ? { ...base, answer: "done" }
        : { ...base, answer: "scheduled", ...(day ? { on: day } : {}) },
    ]
  }),
})

describe("JT9: a done before its day waits for the day", () => {
  it("over every order of up to three words, the deck, the kind of step and today", () => {
    const decks = [
      ["none", undefined, null],
      ["interview", deckOf("interview", DAYS[1]), DAYS[1]],
      ["assessment", deckOf("assessment", DAYS[1]), DAYS[1]],
    ] as const
    const wrong: Array<unknown> = []
    let cases = 0
    for (const [kind, deck, named] of decks)
      for (const order of orders) {
        // The newest word that names a day, or takes it away.
        let day: string | null = named
        for (const name of order) {
          const word = WORDS[name]
          if (word.day === undefined) continue
          // A day of mine for a test is a plan, unless it is theirs.
          const isPlan =
            word.by === "me" && kind === "assessment" && word.day !== day
          day = isPlan ? null : word.day
        }
        const { mail, answers } = said(order)
        const got = setDayOf({
          outcomeId: ID,
          outcome: "interview",
          sent: SENT,
          deck,
          // Whatever order they are kept in.
          mail: [...mail].reverse(),
          answers: [...answers].reverse(),
        })
        if (got !== day) wrong.push({ kind, order, day, got })
        const done = answers.find((a) => a.answer === "done")
        for (const today of ["2027-01-07", ...DAYS, "2027-01-21"]) {
          cases += 1
          if (done === undefined) continue
          const read = answerOn(done, got, today)
          const isAhead = day !== null && today <= day
          if (
            read.answer !== (isAhead ? "scheduled" : "done") ||
            (isAhead && (!("on" in read) || read.on !== day))
          )
            wrong.push({ kind, order, today, read })
        }
      }
    expect(cases).toBe(3 * 5 * (1 + 7 + 42 + 210))
    expect(wrong).toEqual([])
  })

  it("takes a done on the day itself, or after, as done, by the day in Los Angeles", () => {
    const done = (when: string): StepAnswer => ({
      id: "a1",
      outcomeId: ID,
      at: when,
      answer: "done",
    })
    const read = (when: string): string =>
      answerOn(done(when), "2027-01-10", "2027-01-10").answer
    // Still the 9th in Los Angeles, then the 10th.
    expect(read("2027-01-10T07:59:00Z")).toBe("scheduled")
    expect(read("2027-01-10T08:00:00Z")).toBe("done")
    expect(answerOn(done(at(0)), null, "2027-01-04").answer).toBe("done")
  })

  it("moves no other answer", () => {
    for (const answer of ["scheduled", "go", "no-go"] as const) {
      const given = { id: "a1", outcomeId: ID, at: at(0), answer }
      expect(answerOn(given, "2027-01-20", "2027-01-04")).toBe(given)
    }
  })

  it("takes no day from another step, nor from a deck that names only a day to answer by", () => {
    const { mail, answers } = said([
      "my mail moves it to the 20th",
      "I say the 10th",
    ])
    const other = { outcomeId: "mail-other", outcome: "interview", sent: SENT }
    expect(setDayOf({ ...other, deck: undefined, mail, answers })).toBeNull()
    expect(
      setDayOf({
        ...other,
        deck: { ...sampleBrief(), outcomeId: "mail-other" },
        mail: [],
        answers: [],
      })
    ).toBeNull()
  })

  const input = {
    outcomeId: ID,
    outcome: "interview",
    sent: SENT,
    deck: undefined,
    mail: [],
    answers: [],
  }
  const book = (
    id: string,
    sent: string,
    on: When | null,
    part: { mode?: "video"; join?: string } = {}
  ): MailEvent => ({
    schema: "some-ui.job-booking/1",
    id: `booking-${ID}-${id}`,
    outcomeId: ID,
    sent,
    ...(on === null
      ? { says: "cancelled" }
      : {
          says: "booked",
          appointment: {
            at: on,
            mode: null,
            join: null,
            place: null,
            ...part,
          },
        }),
  })

  it("reads the one day an older deck names as a call's own, and never a test's", () => {
    const older = (
      kind: "interview" | "phone-screen" | "assessment"
    ): string | null => {
      const base = sampleBrief()
      if (base.schema !== "some-ui.job-brief/3") throw new Error("a /3 sample")
      const [first, ...rest] = base.cards
      const cards: typeof base.cards = [
        { ...first, kind, by: DAYS[2] },
        ...rest,
      ]
      return setDayOf({ ...input, deck: { ...base, outcomeId: ID, cards } })
    }
    expect(older("interview")).toBe(DAYS[2])
    expect(older("phone-screen")).toBe(DAYS[2])
    expect(older("assessment")).toBeNull()
  })

  it("takes a booking with a way to meet for a call, so a day of mine is its own", () => {
    const answers: ReadonlyArray<StepAnswer> = [
      {
        id: "a1",
        outcomeId: ID,
        at: at(2),
        answer: "scheduled",
        on: DAYS[1],
      },
    ]
    const read = (part: Parameters<typeof book>[3]): string | null =>
      setDayOf({
        ...input,
        outcome: "screen",
        mail: [book("18f0000000000b1", at(0), here(DAYS[2]), part)],
        answers,
      })
    expect(read({ mode: "video" })).toBe(DAYS[1])
    expect(read({ join: "https://meet.example/1" })).toBe(DAYS[1])
    expect(read({})).toBeNull()
    // A reply's or a form's deck doesn't say how we meet: the booking does.
    for (const kind of ["reply", "form"] as const)
      expect(
        setDayOf({
          ...input,
          deck: deckOf(kind, DAYS[2]),
          mail: [
            book("18f0000000000b1", at(0), here(DAYS[2]), { mode: "video" }),
          ],
          answers,
        })
      ).toBe(DAYS[1])
    // Where a deck says what it is, that tells, whatever way to meet it has.
    expect(
      setDayOf({
        ...input,
        deck: deckOf("assessment", DAYS[2]),
        mail: [
          book("18f0000000000b1", at(0), here(DAYS[2]), { mode: "video" }),
        ],
        answers,
      })
    ).toBeNull()
  })

  it("keeps their day for a test once I come back to it, and reads a deck's in Los Angeles", () => {
    const plan = (i: number, on: string): StepAnswer => ({
      id: `a${String(i)}`,
      outcomeId: ID,
      at: at(i),
      answer: "scheduled",
      on,
    })
    const deck = deckOf("assessment", DAYS[2])
    const read = (...answers: ReadonlyArray<StepAnswer>): string | null =>
      setDayOf({ ...input, deck, answers })
    expect(read(plan(0, DAYS[1]))).toBeNull()
    expect(read(plan(0, DAYS[1]), plan(1, DAYS[2]))).toBe(DAYS[2])
    const seoul = { ...here(DAYS[1]), time: "03:00", zone: "Asia/Seoul" }
    expect(
      setDayOf({ ...input, deck: deckOf("interview", DAYS[1], seoul) })
    ).toBe("2027-01-09")
  })

  it("sets none once my mail showed it done", () => {
    const done: MailEvent = {
      schema: "some-ui.job-step/1",
      id: `step-${ID}`,
      outcomeId: ID,
      due: "2027-01-05",
      settled: "done",
      evidence: "completed",
    }
    const deck = deckOf("assessment", DAYS[2])
    expect(setDayOf({ ...input, deck, mail: [done] })).toBeNull()
    const other = { ...done, id: "step-mail-other", outcomeId: "mail-other" }
    expect(setDayOf({ ...input, deck, mail: [other] })).toBe(DAYS[2])
  })

  it("orders two emails of one second by their ids, and days by Los Angeles", () => {
    const [off, on] = [
      book("18f0000000000b1", at(0), null),
      book("18f0000000000b2", at(0), here(DAYS[2])),
    ]
    for (const mail of [
      [off, on],
      [on, off],
    ])
      expect(setDayOf({ ...input, mail })).toBe(DAYS[2])
    // Three in the morning in Seoul is the day before here.
    const seoul = {
      day: DAYS[1],
      time: "03:00",
      until: null,
      zone: "Asia/Seoul",
    }
    expect(
      setDayOf({ ...input, mail: [book("18f0000000000b1", at(0), seoul)] })
    ).toBe("2027-01-09")
  })

  it("takes the day a settlement of my mail says, till a dated word comes", () => {
    const settled: MailEvent = {
      schema: "some-ui.job-step/1",
      id: `step-${ID}`,
      outcomeId: ID,
      due: "2027-01-05",
      settled: "scheduled",
      on: DAYS[2],
      evidence: "invite",
    }
    expect(setDayOf({ ...input, mail: [settled], answers: [] })).toBe(DAYS[2])
    const { mail } = said(["my mail books it for the 8th"])
    expect(setDayOf({ ...input, mail: [...mail, settled], answers: [] })).toBe(
      DAYS[0]
    )
  })
})
