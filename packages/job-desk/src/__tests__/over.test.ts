/**
 * TM3 (`src/over.ts`): when an ask or a booking read from mail waits on me no
 * more, so its email may go. Each table is the whole of one part of the
 * Family, held to a rule written here apart from the code's.
 */
import type { Recorded, TakenPick } from "@job-desk/applications"
import type { JobBrief } from "@job-desk/brief"
import type { MailEvent } from "@job-desk/mail"
import type { NextStepAnswer } from "@job-desk/next-step"
import { OUTCOME_NOTES } from "@job-desk/outcome"
import { sampleBrief, sampleRequests } from "@job-desk/sample"
import { stepWork } from "@job-desk/step-work"
import { describe, expect, it } from "vitest"

const [PAST, TODAY, AHEAD] = ["2027-01-05", "2027-01-06", "2027-01-07"]
const FP = "acme|clerk|remote"
const ASK = "mail-18f00000000000a1"
const CONFIRMS = "18f00000000000b2"
const BOOKING = `booking-${ASK}-${CONFIRMS}`
const ON = "2027-01-02"
const at = (day: string, hour = "18"): string => `${day}T${hour}:00:00Z`

type Read = "reply" | "screen" | "interview" | "offer" | "rejected" | "viewed"
const outcome = (
  id: string,
  read: Read,
  on = ON,
  fingerprint = FP,
  sent = at(on)
): MailEvent => ({
  schema: "some-ui.job-outcome/1",
  id,
  fingerprint,
  outcome: read,
  on,
  sent,
  note: OUTCOME_NOTES[read],
})

type World = {
  readonly mail: ReadonlyArray<MailEvent>
  readonly answers?: ReadonlyArray<NextStepAnswer>
  readonly recorded?: Partial<Recorded>
  readonly decks?: ReadonlyArray<JobBrief>
  readonly picks?: ReadonlyArray<TakenPick>
}
/** The messages `steps` prints for the trash, and `today` as a run has it. */
const trashed = ({
  mail,
  answers,
  recorded,
  decks = [],
  picks = [],
}: World): unknown => {
  const briefs = decks.map((file) => ({
    name: `job-brief-${file.outcomeId}.json`,
    file,
  }))
  return stepWork({
    mail,
    recorded: [
      {
        outcomes: [],
        withdrawals: [],
        nextSteps: answers ?? [],
        ...recorded,
      },
    ],
    since: "2026-01-01",
    held: briefs.map((b) => b.name),
    briefs,
    picks,
    today: TODAY,
  }).trash
}

const MINE: Readonly<
  Record<string, Pick<NextStepAnswer, "answer"> & { on?: string }>
> = {
  "let pass": { answer: "no-go" },
  done: { answer: "done" },
  "going, no day": { answer: "scheduled" },
  "a retired go": { answer: "go" },
  "going, passed": { answer: "scheduled", on: PAST },
  "going, today": { answer: "scheduled", on: TODAY },
  "going, ahead": { answer: "scheduled", on: AHEAD },
}

type Booked = Extract<MailEvent, { says: "booked" }>["appointment"]
const booked = (part: Partial<Booked> = {}): Booked => ({
  at: { day: AHEAD, time: "10:00", until: null, zone: "America/Los_Angeles" },
  mode: "video",
  join: "https://meet.example/1",
  place: null,
  ...part,
})
const day = (on: string): NonNullable<Booked["at"]> => ({
  day: on,
  time: "10:00",
  until: null,
  zone: "America/Los_Angeles",
})
const BOOKED: Readonly<Record<string, Booked>> = {
  "booked, ahead": booked(),
  "booked, today": booked({ at: day(TODAY) }),
  // Three in the morning in Seoul is the day before here.
  "booked, today there": booked({
    at: { day: TODAY, time: "03:00", until: null, zone: "Asia/Seoul" },
  }),
  "booked, passed": booked({ at: day(PAST) }),
  "booked, no day": booked({ at: null, join: null }),
}
/** The day each falls on here. */
const BOOKED_ON: Readonly<Record<string, string | null>> = {
  "booked, ahead": AHEAD,
  "booked, today": TODAY,
  "booked, today there": PAST,
  "booked, passed": PAST,
  "booked, no day": null,
}
const step = {
  schema: "some-ui.job-step/1",
  id: `step-${ASK}`,
  outcomeId: ASK,
  due: PAST,
} as const
const MAILED: Readonly<Record<string, MailEvent | null>> = {
  nothing: null,
  done: { ...step, settled: "done", evidence: "completed" },
  lapsed: { ...step, settled: "lapsed" },
  "set, no day": { ...step, settled: "scheduled", evidence: "booking" },
  "set, passed": {
    ...step,
    settled: "scheduled",
    evidence: "invite",
    on: PAST,
  },
  "set, ahead": {
    ...step,
    settled: "scheduled",
    evidence: "invite",
    on: AHEAD,
  },
  "called off": {
    schema: "some-ui.job-booking/1",
    id: BOOKING,
    outcomeId: ASK,
    sent: at("2027-01-03"),
    says: "cancelled",
  },
  ...Object.fromEntries(
    Object.entries(BOOKED).map(([name, appointment]) => [
      name,
      {
        schema: "some-ui.job-booking/1",
        id: BOOKING,
        outcomeId: ASK,
        sent: at("2027-01-03"),
        says: "booked",
        appointment,
      } satisfies MailEvent,
    ])
  ),
}

const older = (
  by: string | null,
  kind: "assessment" | "interview" | "phone-screen" = "assessment"
): JobBrief => {
  const base = sampleBrief()
  if (base.schema !== "some-ui.job-brief/3") throw new Error("a /3 sample")
  const [first, ...rest] = base.cards
  return { ...base, outcomeId: ASK, cards: [{ ...first, by, kind }, ...rest] }
}
type Request = Partial<
  Extract<JobBrief, { schema: "some-ui.job-brief/4" }>["cards"][0]
>
const exact = (part: Request = {}): JobBrief => {
  const base = sampleRequests().find((s) => s.message === "M05")?.brief
  if (base?.schema !== "some-ui.job-brief/4") throw new Error("a /4 sample")
  const [first, ...rest] = base.cards
  const bare = { replyBy: null, happens: null, attachments: [], replaces: null }
  return {
    ...base,
    outcomeId: ASK,
    fingerprint: FP,
    cards: [{ ...first, ...bare, ...part }, ...rest],
  }
}
const by = (on: string): Request => ({ replyBy: day(on) })
const set = (on: string): Request => ({ happens: { is: "set", at: day(on) } })
const offered = (...on: ReadonlyArray<string>): Request => ({
  happens: { is: "offered", times: on.map(day) },
})
/** Each deck, and every day it names, a time set for it first. */
const DECKS: Readonly<
  Record<
    string,
    readonly [JobBrief | null, ReadonlyArray<string>, setFor?: string]
  >
> = {
  none: [null, []],
  "older, no day": [older(null), []],
  "older, passed": [older(PAST), [PAST]],
  "older, ahead": [older(AHEAD), [AHEAD]],
  // The one day it names may be the interview's own.
  "older, an interview ahead": [older(AHEAD, "interview"), [AHEAD], AHEAD],
  "older, an interview passed": [older(PAST, "interview"), [PAST], PAST],
  "exact, no day": [exact(), []],
  "exact, answer by passed": [exact(by(PAST)), [PAST]],
  "exact, answer by today": [exact(by(TODAY)), [TODAY]],
  "exact, answer by ahead": [exact(by(AHEAD)), [AHEAD]],
  "exact, a file, answer by today": [
    exact({ ...by(TODAY), attachments: ["a.pdf"] }),
    [TODAY],
  ],
  "exact, a file, answer by passed": [
    exact({ ...by(PAST), attachments: ["a.pdf"] }),
    [PAST],
  ],
  "exact, a file, no day": [exact({ attachments: ["a.pdf"] }), []],
  "exact, set, passed": [exact(set(PAST)), [PAST], PAST],
  "exact, set, today": [exact(set(TODAY)), [TODAY], TODAY],
  "exact, answer by passed, set ahead": [
    exact({ ...by(PAST), ...set(AHEAD) }),
    [PAST, AHEAD],
    AHEAD,
  ],
  "exact, offered, passed": [exact(offered(PAST)), [PAST]],
  "exact, answer by passed, offered ahead": [
    exact({ ...by(PAST), ...offered(PAST, AHEAD) }),
    [PAST, AHEAD],
  ],
}

describe("TM3: an ask's email goes once it waits on me no more", () => {
  it("over every answer, word of my mail and deck, whichever came first", () => {
    const wrong: Array<unknown> = []
    const mines = [
      { mine: null, isLater: false },
      ...Object.keys(MINE).flatMap((mine) => [
        { mine, isLater: false },
        { mine, isLater: true },
      ]),
    ]
    let cases = 0
    for (const read of ["interview", "offer"] as const)
      for (const { mine, isLater } of mines)
        for (const [word, file] of Object.entries(MAILED))
          for (const [deck, [brief, named, setFor]] of Object.entries(DECKS)) {
            cases += 1
            const said = mine === null ? null : (MINE[mine] ?? null)
            const is = said?.answer
            const hasBooking = word.startsWith("booked")
            const isSet = hasBooking || word.startsWith("set")
            const mailDay = hasBooking
              ? (BOOKED_ON[word] ?? null)
              : file !== null && "on" in file
                ? (file.on ?? null)
                : null
            const isAhead =
              (setFor !== undefined &&
                setFor >= TODAY &&
                word !== "called off") ||
              ((said?.on ?? "") >= TODAY &&
                (word !== "called off" || isLater)) ||
              (isSet &&
                (mailDay === null
                  ? !(is === "done" && (isLater || !hasBooking))
                  : mailDay >= TODAY))
            const isAllPast = (days: ReadonlyArray<string | null>): boolean => {
              const known = days.filter((d) => d !== null)
              return known.length > 0 && known.every((d) => d < TODAY)
            }
            const isPlanned = is === "scheduled" || is === "go"
            const isAskOver =
              is === "no-go" ||
              (said === null &&
                word === "lapsed" &&
                isAllPast(brief === null ? [step.due] : named)) ||
              (read !== "offer" &&
                !isAhead &&
                // With no deck, a day may have been named that nothing kept.
                ((is === "done" &&
                  (brief !== null ||
                    !["nothing", "set, no day", "booked, no day"].includes(
                      word
                    )) &&
                  // Files are kept nowhere else, till each day has passed.
                  !(deck.includes("a file") && named.includes(TODAY))) ||
                  (said === null &&
                    word === "done" &&
                    !(deck.includes("a file") && named.includes(TODAY))) ||
                  (word === "called off" && !isLater) ||
                  ((isPlanned || (said === null && isSet)) &&
                    (mailDay !== null || brief !== null) &&
                    isAllPast([said?.on ?? null, mailDay, ...named]))))
            const isWordOver =
              word === "called off" ||
              (hasBooking && (!isAhead || is === "no-go"))
            const expected = [
              ...(isAskOver ? [ASK] : []),
              ...(isWordOver ? [`mail-${CONFIRMS}`] : []),
            ]
            const got = trashed({
              mail: [outcome(ASK, read), ...(file === null ? [] : [file])],
              answers:
                said === null
                  ? []
                  : [
                      {
                        id: "a1",
                        outcomeId: ASK,
                        at: at("2027-01-03", isLater ? "19" : "17"),
                        ...said,
                      },
                    ],
              decks: brief === null ? [] : [brief],
            })
            if (JSON.stringify(got) !== JSON.stringify(expected))
              wrong.push({ read, mine, isLater, word, deck, expected, got })
          }
    expect(cases).toBe(2 * 15 * 12 * 18)
    expect(wrong.slice(0, 5)).toEqual([])
  })

  it("holds an ask, its booking and its call-off, once I took it back", () => {
    for (const file of Object.values(MAILED))
      expect(
        trashed({
          mail: [outcome(ASK, "interview"), ...(file === null ? [] : [file])],
          decks: [exact()],
          recorded: { withdrawals: [{ outcome: ASK }] },
        })
      ).toEqual([])
  })

  const bookedAs = (
    n: number,
    appointment: Booked | null,
    outcomeId = ASK,
    sent = at("2027-01-03", String(10 + n))
  ): MailEvent => ({
    schema: "some-ui.job-booking/1",
    id: `booking-${outcomeId}-18f00000000000c${String(n)}`,
    outcomeId,
    sent,
    ...(appointment === null
      ? { says: "cancelled" }
      : { says: "booked", appointment }),
  })
  const mailOf = (n: number): string => `mail-18f00000000000c${String(n)}`

  it("holds every email of a step booked ahead, a reminder that says less among them", () => {
    const ask = outcome(ASK, "interview")
    const [whole, reminder, moved] = [
      bookedAs(0, booked()),
      bookedAs(1, booked({ join: null, mode: null })),
      bookedAs(2, booked({ at: null, join: null })),
    ]
    expect(trashed({ mail: [ask, reminder, whole] })).toEqual([])
    expect(trashed({ mail: [ask, moved, reminder, whole] })).toEqual([])
    // Nor once my mail showed the step done: that was for what came before.
    const isDone = { ...step, settled: "done", evidence: "completed" } as const
    expect(trashed({ mail: [ask, isDone, whole] })).toEqual([])
    // Nor once I said done, though the newest names no day.
    expect(
      trashed({
        mail: [ask, whole, moved],
        decks: [exact()],
        answers: [
          { id: "a1", outcomeId: ASK, at: at("2027-01-05"), answer: "done" },
        ],
      })
    ).toEqual([])
    // Today counts, under a newer one gone by.
    expect(
      trashed({
        mail: [
          ask,
          bookedAs(0, booked({ at: day(TODAY) })),
          bookedAs(1, booked({ at: day(PAST) })),
        ],
      })
    ).toEqual([])
    // Two may both stand: a nearer one told later doesn't take the first away.
    expect(
      trashed({ mail: [ask, whole, bookedAs(3, booked({ at: day(PAST) }))] })
    ).toEqual([])
    // One since a call-off is all there is.
    expect(
      trashed({
        mail: [
          ask,
          whole,
          bookedAs(3, null),
          bookedAs(4, booked({ at: day(PAST) })),
        ],
      })
    ).toEqual([ASK, mailOf(0), mailOf(3), mailOf(4)])
    // Called off, all go.
    expect(trashed({ mail: [ask, whole, bookedAs(3, null)] })).toEqual([
      ASK,
      mailOf(0),
      mailOf(3),
    ])
  })

  it("reads each day in Los Angeles, the deck's too", () => {
    // Three in the morning in Seoul today is yesterday here.
    const seoul = { day: TODAY, time: "03:00", until: null, zone: "Asia/Seoul" }
    const went: ReadonlyArray<Request> = [
      { happens: { is: "set", at: seoul } },
      { happens: { is: "offered", times: [seoul] } },
    ]
    for (const part of went)
      expect(
        trashed({
          mail: [outcome(ASK, "interview")],
          decks: [exact(part)],
          answers: [
            {
              id: "a1",
              outcomeId: ASK,
              at: at("2027-01-03"),
              answer: "scheduled",
            },
          ],
        })
      ).toEqual([ASK])
  })

  it("keeps an offer of no known job till I let it pass", () => {
    const offer: MailEvent = {
      schema: "some-ui.job-waiting/1",
      id: ASK,
      company: "Acme",
      outcome: "offer",
      on: ON,
      sent: at(ON),
      note: OUTCOME_NOTES.offer,
    }
    for (const answer of ["done", "no-go"] as const)
      expect(
        trashed({
          mail: [offer],
          decks: [exact()],
          answers: [{ id: "a1", outcomeId: ASK, at: at("2027-01-03"), answer }],
        })
      ).toEqual(answer === "done" ? [] : [ASK])
  })

  it("isn't held by what is booked of another step", () => {
    const other = "mail-18f00000000000d5"
    expect(
      trashed({
        mail: [
          outcome(ASK, "interview"),
          outcome(other, "interview", ON, "acme|cook|remote"),
          bookedAs(0, booked(), other),
        ],
        answers: [{ id: "a1", outcomeId: ASK, at: at(TODAY), answer: "done" }],
        decks: [exact()],
      })
    ).toEqual([ASK])
  })

  const LATER = "mail-18f00000000000d4"
  const twoAsks = (
    was: JobBrief | null,
    now: Request,
    world: Partial<World> = {},
    later = outcome(LATER, "interview", "2027-01-04")
  ): unknown =>
    trashed({
      ...world,
      mail: [outcome(ASK, "interview"), later, ...(world.mail ?? [])],
      decks: [
        ...(was === null ? [] : [was]),
        { ...exact({ replaces: ASK, ...now }), outcomeId: LATER },
      ],
    })
  const answered = (
    answer: NextStepAnswer["answer"],
    outcomeId: string,
    on = "2027-01-05"
  ): NextStepAnswer => ({ id: `a-${outcomeId}`, outcomeId, at: at(on), answer })

  it("lets go an ask a later one took the place of, with nothing left behind", () => {
    const none = { page: null, reply: null }
    expect(twoAsks(exact(), {})).toEqual([ASK])
    // The earlier's page is nowhere on the later's own screen.
    expect(twoAsks(exact(), { page: null })).toEqual([])
    expect(twoAsks(exact({ page: null }), { page: null })).toEqual([ASK])
    expect(twoAsks(exact(), { reply: null })).toEqual([ASK])
    // The later doesn't say how to answer; the earlier's file is only there.
    expect(twoAsks(exact(), none)).toEqual([])
    expect(twoAsks(exact({ attachments: ["a.pdf"] }), {})).toEqual([])
    // What the earlier held isn't known.
    expect(twoAsks(null, {})).toEqual([])
    expect(twoAsks(older(null), {})).toEqual([])
    // Once the later is over, so is what it took the place of.
    for (const was of [null, exact({ attachments: ["a.pdf"] })])
      expect(
        twoAsks(was, none, { answers: [answered("done", LATER)] })
      ).toEqual([ASK, LATER])
    // Done, but the later asks it again with none of it said there.
    expect(
      twoAsks(exact({ attachments: ["a.pdf"] }), none, {
        answers: [answered("done", ASK, "2027-01-03")],
      })
    ).toEqual([])
    // Nothing needs either once the application ended after both.
    expect(
      twoAsks(exact(), none, {
        mail: [outcome("mail-18f00000000000e6", "rejected", "2027-01-05")],
      })
    ).toEqual([ASK, LATER, "mail-18f00000000000e6"].slice(0, 2))
    // Neither has a page, and the later no address: nothing says how.
    expect(twoAsks(exact({ page: null }), none)).toEqual([])
    // I said I go to the earlier after the later came, or it was booked.
    expect(
      twoAsks(exact(), {}, { answers: [answered("scheduled", ASK)] })
    ).toEqual([])
    expect(
      twoAsks(
        exact(),
        {},
        { mail: [bookedAs(0, booked(), ASK, at("2027-01-05"))] }
      )
    ).toEqual([])
    // Another job's, or one of no known job, may not be the same ask.
    expect(
      twoAsks(
        exact(),
        {},
        {},
        {
          schema: "some-ui.job-waiting/1",
          id: LATER,
          company: "Globex",
          outcome: "interview",
          on: "2027-01-04",
          sent: at("2027-01-04"),
          note: OUTCOME_NOTES.interview,
        }
      )
    ).toEqual([])
    const waiting = (id: string, on: string): MailEvent => ({
      schema: "some-ui.job-waiting/1",
      id,
      company: "Acme",
      outcome: "interview",
      on,
      sent: at(on),
      note: OUTCOME_NOTES.interview,
    })
    expect(
      trashed({
        mail: [waiting(ASK, ON), waiting(LATER, "2027-01-04")],
        decks: [exact(), { ...exact({ replaces: ASK }), outcomeId: LATER }],
      })
    ).toEqual([])
    // The day first set for it hasn't come.
    expect(twoAsks(exact(set(AHEAD)), {})).toEqual([])
    // An offer's terms are nowhere else.
    expect(
      trashed({
        mail: [outcome(ASK, "offer"), outcome(LATER, "offer", "2027-01-04")],
        decks: [exact(), { ...exact({ replaces: ASK }), outcomeId: LATER }],
      })
    ).toEqual([])
  })

  it("holds an ask while any that took its place needs what it holds", () => {
    const LAST = "mail-18f00000000000d6"
    const run = (
      last: string,
      answers: ReadonlyArray<NextStepAnswer> = []
    ): unknown =>
      trashed({
        mail: [
          outcome(ASK, "interview"),
          outcome(LATER, "interview", "2027-01-03"),
          outcome(LAST, "interview", "2027-01-04"),
        ],
        // The first has a page, the second an address alone, the last a page.
        decks: [
          exact(),
          { ...exact({ replaces: ASK, page: null }), outcomeId: LATER },
          { ...exact({ replaces: last }), outcomeId: LAST },
        ],
        answers,
      })
    // Each took the place of the one before: the last is all there is now.
    expect(run(LATER)).toEqual([ASK, LATER])
    // I said I go to the second after the last came, so it stands.
    expect(run(LATER, [answered("scheduled", LATER)])).toEqual([])
    // Both took the place of the first, and the second is open.
    expect(run(ASK)).toEqual([])
    expect(run(ASK, [answered("done", LAST)])).toEqual([LAST])
    expect(run(ASK, [answered("done", LATER)])).toEqual([ASK, LATER])
  })

  it("asks what took the place of an ask through another, and of nothing else", () => {
    const LAST = "mail-18f00000000000d6"
    const noPage = { page: null }
    // The last has an address alone, as the second had: the first's page is lost.
    expect(
      trashed({
        mail: [
          outcome(ASK, "interview"),
          outcome(LATER, "interview", "2027-01-03"),
          outcome(LAST, "interview", "2027-01-04"),
        ],
        decks: [
          exact(),
          { ...exact({ replaces: ASK, ...noPage }), outcomeId: LATER },
          { ...exact({ replaces: LATER, ...noPage }), outcomeId: LAST },
        ],
      })
    ).toEqual([LATER])
    // Nor when I took the second back: the last still took the first's place.
    expect(
      trashed({
        mail: [
          outcome(ASK, "interview"),
          outcome(LATER, "interview", "2027-01-03"),
          outcome(LAST, "interview", "2027-01-04"),
        ],
        decks: [
          exact(),
          { ...exact({ replaces: ASK, ...noPage }), outcomeId: LATER },
          { ...exact({ replaces: LATER, ...noPage }), outcomeId: LAST },
        ],
        recorded: { withdrawals: [{ outcome: LATER }] },
      })
    ).toEqual([])
    // One that names itself took no place.
    expect(
      trashed({
        mail: [outcome(ASK, "interview")],
        decks: [exact({ replaces: ASK })],
      })
    ).toEqual([])
    const answers = [answered("done", ASK, "2027-01-03")]
    // One I took back, or another job's, took no place.
    expect(
      twoAsks(exact(), noPage, {
        answers,
        recorded: { withdrawals: [{ outcome: LATER }] },
      })
    ).toEqual([ASK])
    expect(
      twoAsks(
        exact(),
        noPage,
        { answers },
        outcome(LATER, "interview", "2027-01-04", "acme|cook|remote")
      )
    ).toEqual([ASK])
    // Two that name each other: only the one sent after took a place.
    expect(twoAsks(exact({ replaces: LATER }), {})).toEqual([ASK])
  })

  it("holds a call said done whose day nothing tells, whatever kind of file asked", () => {
    const answers = [answered("done", ASK)]
    const waiting = (read: "screen" | "reply"): MailEvent => ({
      schema: "some-ui.job-waiting/1",
      id: ASK,
      company: "Acme",
      outcome: read,
      on: ON,
      sent: at(ON),
      note: OUTCOME_NOTES[read],
    })
    expect(trashed({ mail: [outcome(ASK, "screen")], answers })).toEqual([])
    expect(trashed({ mail: [waiting("screen")], answers })).toEqual([])
    expect(trashed({ mail: [waiting("reply")], answers })).toEqual([ASK])
    // An older deck of a call names one day, which may be the call's own.
    expect(
      trashed({
        mail: [outcome(ASK, "screen")],
        decks: [older(AHEAD, "phone-screen")],
        answers,
      })
    ).toEqual([])
  })

  it("reads the deck that stands: a later day in a newer one holds it", () => {
    const [first, second] = [exact(by(PAST)), exact(by(AHEAD))]
    const names = ["", "-r2"].map((r) => `job-brief-${ASK}${r}.json`)
    const lapsed = { ...step, settled: "lapsed" } as const
    const run = (
      briefs: ReadonlyArray<JobBrief>,
      order: ReadonlyArray<number> = [0, 1]
    ): unknown =>
      stepWork({
        mail: [outcome(ASK, "screen"), lapsed],
        recorded: [],
        since: "2026-01-01",
        held: names,
        briefs: order.flatMap((i) => {
          const file = briefs[i]
          return file === undefined ? [] : [{ name: names[i] ?? "", file }]
        }),
        picks: [],
        today: TODAY,
      }).trash
    expect(run([first, second])).toEqual([])
    expect(run([second, first])).toEqual([ASK])
    // By its version, whatever order they were fetched in.
    expect(run([first, second], [1, 0])).toEqual([])
  })

  it("lets one that lapsed with no deck go once the day it lapsed by has passed (C3220)", () => {
    const of = (due: string): unknown =>
      trashed({
        mail: [outcome(ASK, "screen"), { ...step, due, settled: "lapsed" }],
      })
    expect([of(PAST), of(TODAY), of(AHEAD)]).toEqual([[ASK], [], []])
    // One whose deck was written and isn't here may name a later day.
    const given = (held: ReadonlyArray<string>): unknown =>
      stepWork({
        mail: [
          outcome(ASK, "screen"),
          { ...step, due: PAST, settled: "lapsed" },
        ],
        recorded: [],
        since: "2026-01-01",
        held,
        briefs: [],
        picks: [],
        today: TODAY,
      }).trash
    expect(given([`job-brief-${ASK}-r2.json`])).toEqual([])
    expect(given(["job-brief-mail-other.json"])).toEqual([ASK])
  })
})

describe("TM3: a request ends with its application (C3092)", () => {
  const REJECTED = "mail-18f00000000000e5"
  const sent = (
    schema: "some-ui.job-application/1" | "some-ui.job-going-on/1",
    on: string,
    fingerprint = FP
  ): MailEvent => {
    const base = { id: "mail-18f00000000000f6", fingerprint, on, sent: at(on) }
    return schema === "some-ui.job-going-on/1"
      ? { schema, ...base }
      : {
          schema,
          ...base,
          company: "Acme",
          title: "Clerk",
          location: "Remote",
          board: "other",
          note: "Applied, by email",
        }
  }
  const OTHER = "mail-18f00000000000a7"
  const TURNED_DOWN = outcome(REJECTED, "rejected", "2027-01-04")
  const said = (
    answer: NextStepAnswer["answer"],
    on: string,
    outcomeId = ASK
  ): ReadonlyArray<NextStepAnswer> => [
    { id: "a1", outcomeId, at: at(on), answer },
  ]
  const booking = (on: string): MailEvent => ({
    schema: "some-ui.job-booking/1",
    id: BOOKING,
    outcomeId: ASK,
    sent: at(on),
    says: "booked",
    appointment: booked(),
  })
  const pick = (on: string, fingerprint = FP): TakenPick => ({
    day: on,
    pickId: `p-${on}`,
    fingerprint,
    decision: "taken",
    result: "submitted",
    posting: null,
  })
  const byHand = (
    event: "rejected" | "interview",
    on: string
  ): Partial<Recorded> => ({
    outcomes: [{ id: "phone-1", fingerprint: FP, event, on }],
  })
  /** What else was kept, and whether the request's email goes. */
  const CASES: ReadonlyArray<
    readonly [string, Omit<World, "mail"> & { more: World["mail"] }, boolean]
  > = [
    ["nothing since", { more: [] }, false],
    [
      "turned down since",
      { more: [outcome(REJECTED, "rejected", "2027-01-04")] },
      true,
    ],
    [
      "turned down later the same day",
      { more: [outcome(REJECTED, "rejected", ON, FP, at(ON, "19"))] },
      true,
    ],
    [
      "turned down in the same second",
      { more: [outcome(REJECTED, "rejected", ON)] },
      false,
    ],
    [
      "turned down before",
      { more: [outcome(REJECTED, "rejected", "2027-01-01")] },
      false,
    ],
    [
      "another application turned down",
      {
        more: [outcome(REJECTED, "rejected", "2027-01-04", "acme|cook|remote")],
      },
      false,
    ],
    [
      "turned down, taken back",
      {
        more: [outcome(REJECTED, "rejected", "2027-01-04")],
        recorded: { withdrawals: [{ outcome: REJECTED }] },
      },
      false,
    ],
    [
      "turned down on the phone, a later day",
      { more: [], recorded: byHand("rejected", "2027-01-03") },
      true,
    ],
    [
      "turned down on the phone, the same day",
      { more: [], recorded: byHand("rejected", ON) },
      false,
    ],
    [
      "asked again after it was turned down",
      {
        more: [
          outcome(REJECTED, "rejected", "2027-01-03"),
          outcome(OTHER, "reply", "2027-01-04"),
        ],
      },
      false,
    ],
    [
      "asked again after, as I recorded it",
      {
        more: [outcome(REJECTED, "rejected", "2027-01-03")],
        recorded: byHand("interview", "2027-01-04"),
      },
      false,
    ],
    [
      "goes on after it was turned down",
      {
        more: [
          outcome(REJECTED, "rejected", "2027-01-03"),
          sent("some-ui.job-going-on/1", "2027-01-04"),
        ],
      },
      false,
    ],
    [
      "went on, then turned down",
      {
        more: [
          sent("some-ui.job-going-on/1", "2027-01-03"),
          outcome(REJECTED, "rejected", "2027-01-04"),
        ],
      },
      true,
    ],
    [
      "applied again before it was turned down",
      {
        more: [
          sent("some-ui.job-application/1", "2027-01-03"),
          outcome(REJECTED, "rejected", "2027-01-04"),
        ],
      },
      false,
    ],
    [
      "applied before the request, then turned down",
      {
        more: [
          sent("some-ui.job-application/1", "2027-01-01"),
          outcome(REJECTED, "rejected", "2027-01-04"),
        ],
      },
      true,
    ],
    [
      "applied twice before the request, then turned down",
      {
        more: [
          sent("some-ui.job-application/1", "2027-01-01"),
          {
            ...sent("some-ui.job-application/1", "2026-12-30"),
            id: "mail-18f00000000000f7",
          },
          TURNED_DOWN,
        ],
      },
      false,
    ],
    [
      "taken on the phone before the request, then turned down",
      { more: [TURNED_DOWN], picks: [pick("2027-01-01")] },
      true,
    ],
    [
      "taken again on the phone after the request, then turned down",
      { more: [TURNED_DOWN], picks: [pick("2027-01-03")] },
      false,
    ],
    [
      "taken on the phone the day of the request, then turned down",
      { more: [TURNED_DOWN], picks: [pick(ON)] },
      false,
    ],
    [
      "taken twice before the request, then turned down",
      {
        more: [TURNED_DOWN],
        picks: [pick("2026-12-30"), pick("2027-01-01")],
      },
      false,
    ],
    [
      "another job taken since, then turned down",
      {
        more: [TURNED_DOWN],
        picks: [pick("2027-01-03", "acme|cook|remote")],
      },
      true,
    ],
    [
      "turned down, then I said I go",
      { more: [TURNED_DOWN], answers: said("scheduled", "2027-01-05") },
      false,
    ],
    [
      "turned down, then a go from before it was retired",
      { more: [TURNED_DOWN], answers: said("go", "2027-01-05") },
      false,
    ],
    [
      "I said I go late in the day, turned down on the phone the next",
      {
        more: [],
        // Still Jan 3 in Los Angeles.
        answers: [
          {
            id: "a1",
            outcomeId: ASK,
            at: at("2027-01-04", "03"),
            answer: "go",
          },
        ],
        recorded: byHand("rejected", "2027-01-04"),
      },
      true,
    ],
    [
      "turned down, and another job goes on, asks and is booked since",
      {
        more: [
          TURNED_DOWN,
          sent("some-ui.job-going-on/1", "2027-01-05", "acme|cook|remote"),
          outcome(OTHER, "interview", "2027-01-05", "acme|cook|remote"),
        ],
        answers: said("scheduled", "2027-01-05", OTHER),
      },
      true,
    ],
    [
      "turned down, then I said it's done, with a day set ahead",
      {
        more: [TURNED_DOWN],
        answers: said("done", "2027-01-05"),
        decks: [exact(set(AHEAD))],
      },
      false,
    ],
    [
      "turned down, and my mail has it set for a day ahead, no word when",
      {
        more: [
          TURNED_DOWN,
          {
            ...step,
            settled: "scheduled",
            evidence: "invite",
            on: AHEAD,
          },
        ],
      },
      false,
    ],
    [
      "another job turned down on the phone",
      {
        more: [],
        recorded: {
          outcomes: [
            {
              id: "phone-1",
              fingerprint: "acme|cook|remote",
              event: "rejected",
              on: "2027-01-03",
            },
          ],
        },
      },
      false,
    ],
    [
      "I said I go, then turned down",
      { more: [TURNED_DOWN], answers: said("scheduled", "2027-01-03") },
      true,
    ],
    [
      "turned down, asked again, and that one done",
      {
        more: [TURNED_DOWN, outcome(OTHER, "reply", "2027-01-05")],
        answers: said("done", "2027-01-05", OTHER),
      },
      true,
    ],
    [
      "turned down on the phone, taken back",
      {
        more: [],
        recorded: {
          ...byHand("rejected", "2027-01-03"),
          withdrawals: [{ outcome: "phone-1" }],
        },
      },
      false,
    ],
  ]

  it.each(CASES)("%s", (_name, { more, ...world }, goes) => {
    const done = world.answers?.flatMap((a) =>
      a.answer === "done" && a.outcomeId === OTHER ? [a.outcomeId] : []
    )
    expect(
      trashed({ ...world, mail: [outcome(ASK, "interview"), ...more] })
    ).toEqual([...(goes ? [ASK] : []), ...(done ?? [])])
    // An offer never goes for it, nor one whose application isn't known.
    expect(
      trashed({ ...world, mail: [outcome(ASK, "offer"), ...more] })
    ).toEqual(done ?? [])
    expect(
      trashed({
        ...world,
        mail: [
          {
            schema: "some-ui.job-waiting/1",
            id: ASK,
            company: "Acme",
            outcome: "interview",
            on: ON,
            sent: at(ON),
            note: OUTCOME_NOTES.interview,
          },
          ...more,
        ],
      })
    ).toEqual(done ?? [])
  })

  it("lets go what was booked before it, and holds what was booked after", () => {
    const run = (on: string): unknown =>
      trashed({
        mail: [outcome(ASK, "interview"), booking(on), TURNED_DOWN],
        decks: [exact(set(AHEAD))],
      })
    expect(run("2027-01-03")).toEqual([ASK, `mail-${CONFIRMS}`])
    expect(run("2027-01-05")).toEqual([])
  })

  it("lets both of two requests go once both came before it", () => {
    expect(
      trashed({
        mail: [
          outcome(ASK, "interview"),
          outcome(OTHER, "reply", "2027-01-03"),
          outcome(REJECTED, "rejected", "2027-01-04"),
        ],
      })
    ).toEqual([ASK, OTHER])
  })
})
