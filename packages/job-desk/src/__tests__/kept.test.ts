/**
 * KL1 (`src/kept.ts`, C3219): which email kept under the hidden label is old
 * enough for the trash, each part of the Family about its own limit.
 */
import type { Recorded, StepAnswer } from "@job-desk/applications"
import type { JobBrief } from "@job-desk/brief"
import type { Kept } from "@job-desk/kept"
import { flushWork, isFlushOn, parseKept } from "@job-desk/kept"
import type { MailEvent } from "@job-desk/mail"
import { OUTCOME_NOTES } from "@job-desk/outcome"
import { sampleBrief, sampleRequests } from "@job-desk/sample"
import { addDays } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

const TODAY = "2027-09-01"
/** The last day sent that is old enough, and the last day a step may be from. */
const [OLD, QUIET] = [addDays(TODAY, -180), addDays(TODAY, -31)]
const ID = "18f00000000000a1"
const ASK = `mail-${ID}`
const at = (day: string): string => `${day}T20:00:00Z`

type Message = Kept["messages"][number]
const message = (part: Partial<Message> = {}): Message => ({
  id: ID,
  day: OLD,
  kept: true,
  inbox: false,
  starred: false,
  ...part,
})
const ask = (
  outcome: "interview" | "rejected" = "interview",
  id = ASK,
  on = OLD,
  fingerprint = "acme|clerk|remote"
): MailEvent => ({
  schema: "some-ui.job-outcome/1",
  id,
  fingerprint,
  outcome,
  on,
  sent: at(on),
  note: OUTCOME_NOTES[outcome],
})
const answer = (
  answer: StepAnswer["answer"],
  day: string,
  on?: string
): StepAnswer => ({
  id: `a-${day}`,
  outcomeId: ASK,
  at: at(day),
  answer,
  ...(on === undefined ? {} : { on }),
})
const deck = (by: string): JobBrief => {
  const base = sampleBrief()
  if (base.schema !== "some-ui.job-brief/3") throw new Error("a /3 sample")
  const [first, ...rest] = base.cards
  return { ...base, outcomeId: ASK, cards: [{ ...first, by }, ...rest] }
}
const booking = (
  message: string,
  sent: string,
  day: string | null
): MailEvent => ({
  schema: "some-ui.job-booking/1",
  id: `booking-${ASK}-${message}`,
  outcomeId: ASK,
  sent: at(sent),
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

type World = {
  messages?: ReadonlyArray<Message>
  mail?: ReadonlyArray<MailEvent>
  answers?: ReadonlyArray<StepAnswer>
  decks?: ReadonlyArray<JobBrief>
  withdrawals?: ReadonlyArray<{ outcome: string }>
  outcomes?: Recorded["outcomes"]
}
const run = ({
  messages = [message()],
  mail = [],
  answers = [],
  decks = [],
  withdrawals = [],
  outcomes = [],
}: World): ReturnType<typeof flushWork> => {
  const briefs = decks.map((file) => ({
    name: `job-brief-${file.outcomeId}.json`,
    file,
  }))
  return flushWork(
    { messages: [...messages] },
    {
      mail,
      recorded: [{ outcomes, withdrawals, nextSteps: answers }],
      briefs,
      today: TODAY,
    }
  )
}
const goes = (world: World): boolean => run(world).flush.includes(ASK)

describe("KL1: what leaves the kept label for the trash", () => {
  it("goes 180 days after it was sent, under the label and nowhere else", () => {
    expect(goes({})).toBe(true)
    expect(goes({ messages: [message({ day: addDays(OLD, 1) })] })).toBe(false)
    expect(goes({ messages: [message({ kept: false })] })).toBe(false)
    expect(goes({ messages: [message({ inbox: true })] })).toBe(false)
    expect(goes({ messages: [message({ starred: true })] })).toBe(false)
  })

  it("doesn't ask again whether it was over, since most of what said so is gone by then", () => {
    expect(goes({ mail: [ask()] })).toBe(true)
    expect(goes({ mail: [ask("rejected")] })).toBe(true)
  })

  it("holds one I took back, by any request of it", () => {
    const mail = [ask(), ask("interview", `${ASK}-a2`)]
    for (const outcome of [ASK, `${ASK}-a2`])
      expect(goes({ mail, withdrawals: [{ outcome }] })).toBe(false)
    expect(goes({ mail, withdrawals: [{ outcome: "mail-other" }] })).toBe(true)
  })

  it("keeps one known only by what ties it to others, and changes nothing by them beside its own file", () => {
    const ties = (on: string, id = ID): MailEvent => ({
      schema: "some-ui.job-ties/1",
      id: `ties-${id}`,
      on,
      sent: at(on),
      role: "Clerk",
      cleaned: 1,
      sender: null,
      ties: [],
    })
    expect(goes({ mail: [ties(OLD)] })).toBe(false)
    // Another email's ties say nothing of this one.
    expect(goes({ mail: [ties(TODAY, "18f00000000000b2")] })).toBe(true)
    const waiting: MailEvent = {
      schema: "some-ui.job-waiting/1",
      id: ASK,
      company: "Acme",
      outcome: "interview",
      on: OLD,
      sent: at(OLD),
      note: OUTCOME_NOTES.interview,
    }
    // Not the verdict, nor by its own day, in either order.
    for (const own of [
      ask(),
      ask("rejected"),
      ask("interview", ASK, TODAY),
      waiting,
      booking(ID, OLD, QUIET),
      booking(ID, OLD, addDays(TODAY, 1)),
    ])
      for (const on of [OLD, TODAY]) {
        const without = goes({ mail: [own] })
        expect(goes({ mail: [own, ties(on)] })).toBe(without)
        expect(goes({ mail: [ties(on), own] })).toBe(without)
      }
  })

  it("lets one go that only suggested jobs, which add no job and no day to any other (#4721)", () => {
    const job = (id: string, on = OLD): MailEvent => ({
      schema: "some-ui.job-suggestion/1",
      id,
      company: "Acme",
      title: "Clerk",
      location: "Remote",
      pay: null,
      board: "indeed",
      on,
      sent: at(on),
    })
    const ties: MailEvent = {
      schema: "some-ui.job-ties/1",
      id: `ties-${ID}`,
      on: OLD,
      sent: at(OLD),
      role: "Clerk",
      cleaned: 1,
      sender: null,
      ties: [],
    }
    expect(goes({ mail: [job(ASK), job(`${ASK}-a2`)] })).toBe(true)
    // What the email says is known, so its ties don't hold it.
    for (const mail of [
      [job(ASK), ties],
      [ties, job(ASK)],
    ])
      expect(goes({ mail })).toBe(true)
    // A new one, of the same job by another email, is no day of this one.
    expect(
      goes({ mail: [job(ASK), job("mail-18f00000000000b2", TODAY)] })
    ).toBe(true)
    for (const own of [ask(), ask("interview", ASK, TODAY)])
      expect(goes({ mail: [own, job(`${ASK}-a2`, TODAY)] })).toBe(
        goes({ mail: [own] })
      )
  })

  it("counts the days of each request of one email", () => {
    const second: StepAnswer = {
      ...answer("scheduled", OLD, addDays(TODAY, 1)),
      outcomeId: `${ASK}-a2`,
    }
    expect(goes({ mail: [ask()], answers: [second] })).toBe(false)
  })

  it("waits till 30 days after the last day known of its step", () => {
    const late = addDays(QUIET, 1)
    for (const [day, is] of [
      [QUIET, true],
      [late, false],
    ] as const) {
      const over = [answer("no-go", OLD)]
      expect([
        day,
        goes({ mail: [ask()], answers: [answer("no-go", day)] }),
      ]).toEqual([day, is])
      expect([
        day,
        goes({ mail: [ask()], answers: over, decks: [deck(day)] }),
      ]).toEqual([day, is])
      expect([
        day,
        goes({
          mail: [ask()],
          answers: [
            answer("scheduled", OLD, day),
            answer("no-go", addDays(OLD, 1)),
          ],
        }),
      ]).toEqual([day, is])
      // When it was sent, and the day it is for, each alone.
      for (const book of [
        booking("18f00000000000b2", day, null),
        booking("18f00000000000b2", OLD, day),
      ])
        expect([day, goes({ mail: [ask(), book], answers: over })]).toEqual([
          day,
          is,
        ])
      const settled: MailEvent = {
        schema: "some-ui.job-step/1",
        id: `step-${ASK}`,
        outcomeId: ASK,
        due: OLD,
        settled: "scheduled",
        on: day,
        evidence: "invite",
      }
      expect([day, goes({ mail: [ask(), settled], answers: over })]).toEqual([
        day,
        is,
      ])
      const lapsed: MailEvent = {
        schema: "some-ui.job-step/1",
        id: `step-${ASK}`,
        outcomeId: ASK,
        due: day,
        settled: "lapsed",
      }
      expect([day, goes({ mail: [ask(), lapsed], answers: over })]).toEqual([
        day,
        is,
      ])
    }
  })

  it("keeps a booking's own email as long as the step it books", () => {
    const own = "18f00000000000b2"
    const read = (day: string): ReadonlyArray<string> =>
      run({
        messages: [message({ id: own })],
        mail: [ask(), booking(own, OLD, OLD)],
        answers: [answer("no-go", day)],
      }).flush
    expect(read(QUIET)).toEqual([`mail-${own}`])
    expect(read(addDays(QUIET, 1))).toEqual([])
  })

  it("waits as long after anything else known of its application, in whatever email", () => {
    const late = addDays(QUIET, 1)
    const other = "mail-18f00000000000c3"
    const told = (day: string): ReadonlyArray<World> => {
      const going: MailEvent = {
        schema: "some-ui.job-going-on/1",
        id: other,
        fingerprint: "acme|clerk|remote",
        on: day,
        sent: at(day),
      }
      return [
        // How it ended, by mail and as I recorded it.
        { mail: [ask(), ask("rejected", other, day)] },
        {
          mail: [ask()],
          outcomes: [
            {
              id: "phone-1",
              fingerprint: "acme|clerk|remote",
              event: "rejected",
              on: day,
            },
          ],
        },
        { mail: [ask(), going] },
        { mail: [ask(), ask("interview", other, day)] },
      ]
    }
    for (const [i, world] of told(late).entries())
      expect([i, goes(world)]).toEqual([i, false])
    for (const [i, world] of told(QUIET).entries())
      expect([i, goes(world)]).toEqual([i, true])
    expect(goes({ mail: [ask(), ask("rejected", other, late, "b|c|d")] })).toBe(
      true
    )
  })

  it("waits on an answer to, and a booking of, another email of its application, and on each job of one email", () => {
    const other = "mail-18f00000000000c3"
    const late = addDays(TODAY, -5)
    const mail = [ask(), ask("interview", other)]
    expect(
      goes({ mail, answers: [{ ...answer("done", late), outcomeId: other }] })
    ).toBe(false)
    const book = booking("18f00000000000b2", late, null)
    if (book.schema !== "some-ui.job-booking/1") throw new Error("a booking")
    expect(goes({ mail: [...mail, { ...book, outcomeId: other }] })).toBe(false)
    // One email rejects one job and asks of another: each is waited on.
    for (const fingerprints of [
      ["a|b|c", "acme|clerk|remote"],
      ["acme|clerk|remote", "a|b|c"],
    ])
      expect(
        goes({
          mail: [
            ask("rejected", ASK, OLD, fingerprints[0]),
            ask("rejected", `${ASK}-a2`, OLD, fingerprints[1]),
            ask("rejected", other, late, "a|b|c"),
          ],
        })
      ).toBe(false)
  })

  it("waits for what took its place, where a deck says so, of no known job too", () => {
    const later = "mail-18f00000000000c3"
    const waiting = (id: string, day: string): MailEvent => ({
      schema: "some-ui.job-waiting/1",
      id,
      company: "Acme",
      outcome: "interview",
      on: day,
      sent: at(day),
      note: OUTCOME_NOTES.interview,
    })
    const base = sampleRequests().find((r) => r.message === "M09")?.brief
    if (base?.schema !== "some-ui.job-brief/4") throw new Error("a /4 sample")
    const [first, ...rest] = base.cards
    const exact = (replaces: string | null): JobBrief => ({
      ...base,
      outcomeId: later,
      fingerprint: null,
      cards: [{ ...first, replaces, happens: null, replyBy: null }, ...rest],
    })
    expect(goes({ mail: [waiting(ASK, OLD)] })).toBe(true)
    expect(
      goes({ mail: [waiting(ASK, OLD)], withdrawals: [{ outcome: ASK }] })
    ).toBe(false)
    const mail = [waiting(ASK, OLD), waiting(later, addDays(TODAY, -5))]
    expect(goes({ mail, decks: [exact(ASK)] })).toBe(false)
    expect(goes({ mail, decks: [exact(null)] })).toBe(true)
    // Its old booking waits too, and so does the first of a chain.
    const own = "18f00000000000b2"
    expect(
      run({
        messages: [message({ id: own })],
        mail: [...mail, booking(own, OLD, OLD)],
        decks: [exact(ASK)],
      }).flush
    ).toEqual([])
    const last = "mail-18f00000000000c4"
    const chain = [
      waiting(ASK, OLD),
      waiting(later, OLD),
      waiting(last, addDays(TODAY, -5)),
    ]
    const second = { ...exact(later), outcomeId: last }
    for (const decks of [
      [exact(ASK), second],
      [second, exact(ASK)],
    ])
      expect(goes({ mail: chain, decks })).toBe(false)
  })

  it("holds a step set for a day nobody gave, and its booking, till I say", () => {
    const own = "18f00000000000b2"
    const undated: MailEvent = {
      schema: "some-ui.job-booking/1",
      id: `booking-${ASK}-${own}`,
      outcomeId: ASK,
      sent: at(addDays(TODAY, -60)),
      says: "booked",
      appointment: { at: null, mode: null, join: null, place: null },
    }
    const both = [message(), message({ id: own })]
    const read = (...answers: ReadonlyArray<StepAnswer>): unknown =>
      run({ messages: both, mail: [ask(), undated], answers }).flush
    expect(read()).toEqual([])
    expect(read(answer("done", addDays(TODAY, -90)))).toEqual([])
    expect(read(answer("done", addDays(TODAY, -50)))).toEqual([
      ASK,
      `mail-${own}`,
    ])
    expect(read(answer("no-go", addDays(TODAY, -50)))).toHaveLength(2)
    // I said I go again after they called it off.
    const off = booking(own, addDays(TODAY, -60), null)
    const again = answer("scheduled", addDays(TODAY, -50))
    expect(goes({ mail: [ask(), off], answers: [again] })).toBe(false)
    expect(goes({ mail: [ask(), off] })).toBe(true)
    const before = answer("scheduled", addDays(TODAY, -90))
    expect(goes({ mail: [ask(), off], answers: [before] })).toBe(true)
    // Another step's own booking says nothing of this one.
    const other: MailEvent = {
      ...undated,
      id: `booking-mail-18f00000000000c9-${own}`,
      outcomeId: "mail-18f00000000000c9",
    }
    expect(goes({ mail: [ask(), other] })).toBe(true)
    for (const is of ["scheduled", "go"] as const)
      expect(
        goes({ mail: [ask()], answers: [answer(is, addDays(TODAY, -60))] })
      ).toBe(false)
    expect(
      goes({
        mail: [ask()],
        answers: [answer("scheduled", addDays(TODAY, -60), QUIET)],
      })
    ).toBe(true)
  })

  it("holds the booking of a request I took back", () => {
    const own = "18f00000000000b2"
    expect(
      run({
        messages: [message({ id: own })],
        mail: [ask(), booking(own, OLD, OLD)],
        withdrawals: [{ outcome: ASK }],
      }).flush
    ).toEqual([])
  })

  it("reads each day in Los Angeles", () => {
    // Early in the morning of the next day in UTC.
    const night = `${addDays(QUIET, 1)}T03:00:00Z`
    expect(
      goes({
        mail: [ask()],
        answers: [{ ...answer("no-go", OLD), at: night }],
      })
    ).toBe(true)
    const cancelled = booking("18f00000000000b2", OLD, null)
    if (cancelled.schema !== "some-ui.job-booking/1") throw new Error("one")
    expect(goes({ mail: [ask(), { ...cancelled, sent: night }] })).toBe(true)
    const seoul = booking("18f00000000000b2", OLD, OLD)
    if (!("says" in seoul) || seoul.says !== "booked") throw new Error("one")
    const when = {
      day: addDays(QUIET, 1),
      time: "03:00",
      until: null,
      zone: "Asia/Seoul",
    }
    expect(
      goes({
        mail: [
          ask(),
          { ...seoul, appointment: { ...seoul.appointment, at: when } },
        ],
      })
    ).toBe(true)
  })

  it("is switched by its exact line", () => {
    expect(isFlushOn("a\n**Empty the kept label: on.**\nb")).toBe(true)
    for (const line of [
      "**Empty the kept label: off.**",
      "reads exactly `**Empty the kept label: on.**`, nothing",
      "**Empty the kept label: On.**",
      "",
    ])
      expect(isFlushOn(line)).toBe(false)
  })

  it("takes the oldest first, and no more than one check's share", () => {
    const messages = Array.from({ length: 52 }, (_, i) =>
      message({
        id: `18f0000000000${(0x100 + i).toString(16)}`,
        day: addDays(OLD, -i),
      })
    )
    const { flush, later } = run({ messages })
    expect(flush).toHaveLength(50)
    expect(later).toBe(2)
    expect(flush[0]).toBe(`mail-${messages.at(-1)?.id ?? ""}`)
    // The two newest wait.
    expect(flush).not.toContain(`mail-${messages[0]?.id ?? ""}`)
    expect(flush).not.toContain(`mail-${messages[1]?.id ?? ""}`)
    // A thread's message listed twice counts once.
    expect(run({ messages: [message(), message()] }).flush).toEqual([ASK])
    // And goes only when each of the two lets it.
    for (const messages of [
      [message(), message({ inbox: true })],
      [message({ starred: true }), message()],
    ])
      expect(run({ messages }).flush).toEqual([])
  })

  it("reads the listing it is given, and no other", () => {
    expect(parseKept(JSON.stringify({ messages: [message()] })).ok).toBe(true)
    expect(parseKept(JSON.stringify({ messages: [{ id: ID }] })).ok).toBe(false)
  })
})
