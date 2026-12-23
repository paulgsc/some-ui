/**
 * Two sends of one week joined (WJ1, #4049): a week's own fields, and which
 * decision stands at a fork two phones decided differently (C2810).
 */
import type { PickMade } from "@rust-rounds/lib/decisions"
import { homeDraft } from "@rust-rounds/lib/week-play/home-draft"
import { joinWeeks, pickedOn } from "@rust-rounds/lib/week-play/join"
import type { WeekSent } from "@rust-rounds/lib/week-play/spec"
import { describe, expect, it } from "vitest"

const WEEK = "2026-w47"
const TICKETS = ["TB-1", "TB-2"]
const REF = `${WEEK}:TB-1:1:verdict`

const t = (clock: string): string => `2026-11-18T${clock}:00.000Z`

type Decided = NonNullable<WeekSent["verdicts"]>[number]["decision"]
const A: Decided = { kind: "option", option: "A" }
const B: Decided = { kind: "option", option: "B" }
const LEFT: Decided = { kind: "recommended-by-default" }

/** A send at `at`, deciding `decision` with its fork's take said at `said`. */
const send = (
  at: string,
  decision: Decided,
  said: string | null = null
): WeekSent => ({
  week: WEEK,
  at: t(at),
  answers:
    said === null
      ? []
      : [{ ticket: "TB-1", point: 1, take: `t-${said}`, recordedAt: t(said) }],
  passed: said === null ? TICKETS : ["TB-2"],
  verdicts: [{ ref: REF, decision }],
})

const picked = (at: string, option: string): PickMade => ({
  ticket: "TB-1",
  fork: 1,
  pick: { kind: "option", option },
  at: t(at),
})

const decided = (
  home: WeekSent,
  mine: WeekSent,
  picks: ReadonlyArray<PickMade> = [],
  sends: ReadonlyArray<WeekSent> = []
): Decided | undefined =>
  joinWeeks(home, mine, TICKETS, pickedOn(WEEK, picks, sends)).verdicts?.[0]
    ?.decision

describe("which decision stands (C2810)", () => {
  it("a pick, over a fork left alone, on either side", () => {
    expect(decided(send("10:00", A), send("10:05", LEFT))).toEqual(A)
    expect(decided(send("10:05", LEFT), send("10:00", A))).toEqual(A)
  })

  it("this phone's, picked after home's draft was sent", () => {
    const mine = send("10:10", B)
    expect(
      decided(send("10:05", A), mine, [picked("10:06", "B")], [mine])
    ).toEqual(B)
  })

  it("home's, when this phone's was picked before it and no take says more", () => {
    const mine = send("10:10", B)
    expect(
      decided(send("10:05", A), mine, [picked("09:00", "B")], [mine])
    ).toEqual(A)
  })

  it("this phone's, picked after the decision another phone only sent on", () => {
    // A was sent here at 10:00; the other phone carried it at 10:07.
    const first = send("10:00", A)
    const mine = send("10:10", B)
    const carried = send("10:07", A)
    const picks = [picked("09:00", "A"), picked("10:06", "B")]
    expect(decided(carried, mine, picks, [first])).toEqual(B)
    // As the next Send makes its record over what this phone kept last.
    expect(decided(carried, mine, picks, [first, carried])).toEqual(B)
  })

  it("home's, once home had this phone's and another replaced it", () => {
    const mine = send("10:10", B)
    const picks = [picked("10:06", "B")]
    expect(
      decided(send("10:20", A), mine, picks, [send("10:00", A), mine])
    ).toEqual(A)
  })

  it("the one whose fork's take is newer, when no time says", () => {
    expect(
      decided(send("10:05", A, "09:00"), send("10:04", B, "09:30"))
    ).toEqual(B)
    expect(
      decided(send("10:04", A, "09:30"), send("10:05", B, "09:00"))
    ).toEqual(A)
  })
})

describe("what else a week carries", () => {
  it("keeps a hand-off's return whichever side heard it, the later of two", () => {
    const handedOff = (back?: string): WeekSent => ({
      ...send("10:00", LEFT),
      handOffs: [
        {
          ticket: "TB-1",
          purpose: "partner",
          at: t("08:00"),
          ...(back === undefined
            ? {}
            : { cameBack: { with: "claude" as const, at: t(back) } }),
        },
      ],
    })
    const back = (home: WeekSent, mine: WeekSent): string | undefined => {
      const { handOffs } = joinWeeks(
        home,
        mine,
        TICKETS,
        pickedOn(WEEK, [], [])
      )
      expect(handOffs).toHaveLength(1)
      return handOffs?.[0]?.cameBack?.at
    }
    expect(back(handedOff("08:30"), handedOff())).toBe(t("08:30"))
    expect(back(handedOff(), handedOff("08:30"))).toBe(t("08:30"))
    expect(back(handedOff("08:40"), handedOff("08:30"))).toBe(t("08:40"))
    expect(back(handedOff("08:30"), handedOff("08:40"))).toBe(t("08:40"))
  })

  it("puts hand-offs by ticket, then as handed off, as home's record has them", () => {
    const handOff = (
      ticket: string,
      at: string
    ): NonNullable<WeekSent["handOffs"]>[number] => ({
      ticket,
      purpose: "partner",
      at: t(at),
    })
    const made: WeekSent = {
      ...send("10:00", LEFT),
      handOffs: [
        handOff("TB-2", "08:00"),
        handOff("TB-1", "08:20"),
        handOff("TB-1", "08:10"),
      ],
    }
    expect(
      joinWeeks(made, made, TICKETS, pickedOn(WEEK, [], [])).handOffs
    ).toEqual([
      handOff("TB-1", "08:10"),
      handOff("TB-1", "08:20"),
      handOff("TB-2", "08:00"),
    ])
  })

  it("passes a ticket over only when neither side answers it", () => {
    const mine: WeekSent = {
      ...send("10:05", LEFT),
      answers: [{ ticket: "TB-2", take: "w", recordedAt: t("09:00") }],
      passed: ["TB-1"],
    }
    const none = pickedOn(WEEK, [], [])
    expect(
      joinWeeks(send("10:00", LEFT, "09:00"), mine, TICKETS, none).passed
    ).toEqual([])
    expect(joinWeeks(mine, mine, TICKETS, none).passed).toEqual(["TB-1"])
  })
})

describe("home's draft, read back from its record", () => {
  const record = (over: object = {}): string =>
    JSON.stringify({
      week: WEEK,
      closed: false,
      sent: { at: t("10:00"), receivedAt: t("10:01"), draft: true },
      tickets: [
        {
          ticket: "TB-1",
          answered: true,
          take: null,
          recordedAt: null,
          points: [{ point: 1, take: "p", recordedAt: t("09:00") }],
          decisions: [{ fork: 1, decision: A }],
          opens: 2,
        },
        {
          ticket: "TB-2",
          answered: false,
          take: null,
          recordedAt: null,
          points: [],
          decisions: [],
          opens: 0,
        },
      ],
      opening: [
        { n: 1, take: "o1", recordedAt: t("08:00"), week: WEEK, version: 2 },
        {
          n: 2,
          take: "old",
          recordedAt: "2026-11-11T08:00:00.000Z",
          week: "2026-w46",
          version: 2,
        },
      ],
      ...over,
    })

  it("names each answer, decision and take of this week's opening, never an earlier week's", () => {
    expect(homeDraft(WEEK, record())).toEqual({
      tickets: TICKETS,
      closed: false,
      sent: {
        week: WEEK,
        at: t("10:00"),
        answers: [
          { ticket: "TB-1", point: 1, take: "p", recordedAt: t("09:00") },
        ],
        passed: ["TB-2"],
        verdicts: [{ ref: REF, decision: A }],
        handOffs: [],
        opening: [{ n: 1, take: "o1", recordedAt: t("08:00"), version: 2 }],
      },
    })
  })

  it("is none where home holds none, and unread where it doesn't read", () => {
    expect(homeDraft(WEEK, record({ sent: null }))?.sent).toBeNull()
    expect(homeDraft(WEEK, record({ tickets: 3 }))).toBeNull()
    expect(homeDraft(WEEK, "<html>")).toBeNull()
  })
})
