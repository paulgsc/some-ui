/**
 * @vitest-environment jsdom
 *
 * Clock's Facts (#3708, CLK5), through its sheets onto the phone's records:
 * a day's shift given and a day marked off (CLK12), and an appointment added
 * with what it does said first, then removed (C1757); and how far off the
 * guesses ran, with a move Clock proposes accepted or declined (CLK11).
 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { SEED_TREE } from "@/lib/clock/modes"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { TuneProposal } from "@/lib/clock/propose"
import type { ClockRecord } from "@/lib/clock/record"
import type * as Records from "@/lib/clock/records"
import { timeOf, minuteOf } from "@/lib/clock/time"
import { DAY, dayOf } from "@/lib/clock/types"
import { weekStart } from "@/lib/clock/week"
import { CLOCK_WORDS } from "@/lib/clock/words"
import type * as FactsScreen from "@/components/clock/facts"

const W = CLOCK_WORDS

/** Fresh each test: the records module keeps its snapshot of storage between reads. */
let M: {
  readonly ClockFacts: typeof FactsScreen.ClockFacts
  readonly clockRecords: typeof Records.clockRecords
  readonly keepClockRecord: typeof Records.keepClockRecord
}

beforeEach(async () => {
  localStorage.clear()
  vi.resetModules()
  M = {
    ClockFacts: (await import("@/components/clock/facts")).ClockFacts,
    clockRecords: (await import("@/lib/clock/records")).clockRecords,
    keepClockRecord: (await import("@/lib/clock/records")).keepClockRecord,
  }
})
afterEach(cleanup)

const mount = async (): Promise<void> => {
  render(<M.ClockFacts />)
  await act(() => Promise.resolve())
}

const button = (name: string | RegExp): HTMLElement =>
  screen.getByRole("button", { name })

const shifts = (): HTMLElement =>
  screen.getByRole("region", { name: W.facts.shifts })

describe("CLF5: Facts gives a day's shift or marks it off", () => {
  it("gives today's shift as offered, then marks it off", async () => {
    await mount()
    const today = within(shifts()).getByRole("button", {
      name: new RegExp(`^${W.day.today}`),
    })
    expect(today.textContent).toContain(W.facts.off)
    fireEvent.click(today)
    fireEvent.click(button(W.shiftSheet.save))
    expect(screen.getByText(W.shiftSheet.saved(W.day.today))).toBeTruthy()
    expect(M.clockRecords().map((r) => [r.kind, r.body])).toEqual([
      ["shift", expect.objectContaining({ source: "corrected" })],
    ])
    expect(today.textContent).toContain("9:00 AM–5:00 PM")
    fireEvent.click(today)
    fireEvent.click(button(W.shiftSheet.off))
    expect(M.clockRecords().at(-1)?.body).toEqual({ off: true })
    expect(today.textContent).toContain(W.facts.off)
  })

  it("an overnight shift from the afternoon before says so on its row (CLK13)", async () => {
    await mount()
    const today = within(shifts()).getByRole("button", {
      name: new RegExp(`^${W.day.today}`),
    })
    fireEvent.click(today)
    const midnight = dayOf(minuteOf(new Date())) * DAY
    fireEvent.change(screen.getByLabelText(W.shiftSheet.start), {
      target: { value: String(midnight - 8 * 60) },
    })
    fireEvent.change(screen.getByLabelText(W.shiftSheet.end), {
      target: { value: String(midnight + 4 * 60) },
    })
    fireEvent.click(button(W.shiftSheet.save))
    expect(today.textContent).toContain(W.time("4:00 PM", true))
    expect(today.textContent).toContain("4:00 AM")
  })

  it("a shift ending at midnight says it ends the next day", async () => {
    await mount()
    const today = within(shifts()).getByRole("button", {
      name: new RegExp(`^${W.day.today}`),
    })
    fireEvent.click(today)
    const midnight = dayOf(minuteOf(new Date())) * DAY
    fireEvent.change(screen.getByLabelText(W.shiftSheet.start), {
      target: { value: String(midnight + 16 * 60) },
    })
    fireEvent.change(screen.getByLabelText(W.shiftSheet.end), {
      target: { value: String(midnight + DAY) },
    })
    fireEvent.click(button(W.shiftSheet.save))
    expect(today.textContent).toContain(W.time("12:00 AM", false, true))
  })

  it("an end before the start can't be saved, and says why", async () => {
    await mount()
    fireEvent.click(
      within(shifts()).getByRole("button", {
        name: new RegExp(`^${W.day.today}`),
      })
    )
    const end = screen.getByLabelText<HTMLSelectElement>(W.shiftSheet.end)
    const start = screen.getByLabelText<HTMLSelectElement>(W.shiftSheet.start)
    fireEvent.change(end, { target: { value: start.value } })
    expect(button(W.shiftSheet.save).hasAttribute("disabled")).toBe(true)
    expect(
      screen.getByText(W.eventSheet.effect({ k: "empty" }, () => ""))
    ).toBeTruthy()
  })
})

describe("CLF6: an appointment is added with what it does said first, removed, and can be put back", () => {
  it("adds tomorrow's dentist, says it takes the day, removes it, then puts it back", async () => {
    await mount()
    fireEvent.click(button(W.facts.add))
    fireEvent.change(screen.getByLabelText(W.eventSheet.what), {
      target: { value: "Dentist" },
    })
    expect(screen.getByText(/rest of that day/)).toBeTruthy()
    fireEvent.click(button(W.eventSheet.add))
    expect(screen.getByText(W.eventSheet.added(W.day.tomorrow))).toBeTruthy()
    const events = screen.getByRole("region", { name: W.facts.events })
    expect(within(events).getByText("Dentist")).toBeTruthy()
    fireEvent.click(
      within(events).getByRole("button", {
        name: W.facts.removeOne("Dentist"),
      })
    )
    expect(within(events).queryByText("Dentist")).toBeNull()
    expect(screen.getByText(W.facts.removed("Dentist"))).toBeTruthy()
    fireEvent.click(button(W.facts.undo))
    expect(within(events).getByText("Dentist")).toBeTruthy()
    expect(screen.getByText(W.facts.restored("Dentist"))).toBeTruthy()
    expect(M.clockRecords().map((r) => r.kind)).toEqual([
      "event",
      "event",
      "event",
    ])
  })
})

describe("CLB2: Facts says how far off a guess ran, and the owner moves it or says not now", () => {
  /**
   * Four whole weeks of nights, each recalled the next morning: asleep from
   * midnight to 09:30. With no shift given every day is off, so Clock guessed
   * 01:00 to 08:00: two and a half hours more, and an hour and a half later up.
   */
  const seed = (): void => {
    const today = dayOf(minuteOf(new Date()))
    for (let day = weekStart(today, -4); day < weekStart(today, 0); day++) {
      const record: ClockRecord = {
        id: `n${String(day)}`,
        kind: "check-in",
        day: day - 1,
        recordedAt: new Date(
          Date.UTC(2026, 0, 1, 0, 0, day % 60)
        ).toISOString(),
        body: {
          from: day * DAY,
          until: day * DAY + 9 * 60 + 30,
          kind: "sleep",
          via: "tap",
          recordedAt: day * DAY + 10 * 60,
          seq: day,
        },
      }
      expect(M.keepClockRecord(record)).toBe("kept")
    }
  }

  /** What a tune record keeps of a proposal: all of it but which member of the family it is. */
  const tuneOf = ({ of: _, ...rest }: TuneProposal): Omit<TuneProposal, "of"> =>
    rest
  const longer: TuneProposal = {
    of: "tune",
    predictor: "sleep",
    param: "sleep.offMinutes",
    from: 420,
    to: 570,
    weeks: 4,
    bias: 150,
  }
  const later: TuneProposal = {
    of: "tune",
    predictor: "sleep",
    param: "sleep.offWake",
    from: 8 * 60,
    to: 9 * 60 + 30,
    weeks: 4,
    bias: 90,
  }

  it("with nothing said, says so and proposes nothing", async () => {
    await mount()
    const guesses = screen.getByRole("region", { name: W.facts.guesses })
    expect(
      within(guesses).getByText(W.facts.lately("sleep.offMinutes", null, 30))
    ).toBeTruthy()
    expect(
      within(guesses).queryByRole("button", { name: W.facts.accept })
    ).toBeNull()
  })

  it("accepting keeps the move, says what changed, and the guess is the new one", async () => {
    seed()
    await mount()
    const guesses = screen.getByRole("region", { name: W.facts.guesses })
    expect(
      within(guesses).getByText(W.facts.lately("sleep.offMinutes", 150, 30))
    ).toBeTruthy()
    expect(
      within(guesses).getByText(W.facts.proposal(longer, timeOf))
    ).toBeTruthy()
    expect(
      within(guesses).getByText(W.facts.proposal(later, timeOf))
    ).toBeTruthy()
    const [accept] = within(guesses).getAllByRole("button", {
      name: W.facts.accept,
    })
    fireEvent.click(accept)
    expect(screen.getByText(W.facts.accepted(longer, timeOf))).toBeTruthy()
    expect(M.clockRecords().at(-1)).toMatchObject({
      kind: "tune",
      body: {
        ...tuneOf(longer),
        decision: "accepted",
        policy: CLOCK_POLICY.version,
      },
    })
    expect(
      within(guesses).queryByText(W.facts.proposal(longer, timeOf))
    ).toBeNull()
    expect(
      within(guesses).getByText(/9 h 30 min before a day off/)
    ).toBeTruthy()
  })

  it("not now keeps the decline, says the guess stays, and asks no more over this run", async () => {
    seed()
    await mount()
    const guesses = screen.getByRole("region", { name: W.facts.guesses })
    const notNow = within(guesses).getAllByRole("button", {
      name: W.facts.notNow,
    })
    const last = notNow.at(-1)
    if (last === undefined) throw new Error("no proposal")
    fireEvent.click(last)
    expect(screen.getByText(W.facts.declined(later, timeOf))).toBeTruthy()
    expect(M.clockRecords().at(-1)).toMatchObject({
      kind: "tune",
      body: { ...tuneOf(later), decision: "declined" },
    })
    expect(
      within(guesses).queryByText(W.facts.proposal(later, timeOf))
    ).toBeNull()
    expect(within(guesses).getByText(/7 h before a day off/)).toBeTruthy()
  })
})

describe("CLX4: Facts asks whether a kind of day is its own case, the owner naming the number (C2203)", () => {
  /**
   * Three weeks of mornings: on every third, asleep only from 00:30 (a late
   * night), two hours awake in bed; on the rest, twenty-five minutes.
   */
  const seed = (): void => {
    const today = dayOf(minuteOf(new Date()))
    for (let i = 21; i >= 1; i--) {
      const day = today - i
      const late = i % 3 === 0
      const sleep: ClockRecord = {
        id: `s${String(day)}`,
        kind: "check-in",
        day,
        recordedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
        body: {
          from: late ? day * DAY + 30 : day * DAY - 60,
          until: day * DAY + 7 * 60,
          kind: "sleep",
          via: "tap",
          recordedAt: day * DAY + 7 * 60,
          seq: 2 * i,
        },
      }
      const inBed: ClockRecord = {
        id: `b${String(day)}`,
        kind: "mode",
        day,
        recordedAt: new Date(Date.UTC(2026, 0, 1, 0, 1, i)).toISOString(),
        body: {
          path: "home/wake/in-bed",
          from: day * DAY + 7 * 60,
          until: day * DAY + 7 * 60 + (late ? 120 : 25),
          via: "dial",
          recordedAt: day * DAY + 10 * 60,
          seq: 2 * i + 1,
        },
      }
      expect(M.keepClockRecord(sleep)).toBe("kept")
      expect(M.keepClockRecord(inBed)).toBe("kept")
    }
  }

  const cases = (): HTMLElement =>
    screen.getByRole("region", { name: W.facts.cases })

  it("with nothing to tell, says no kind of day runs differently", async () => {
    await mount()
    expect(within(cases()).getByText(W.facts.noCases)).toBeTruthy()
  })

  it("asks with the usual prefilled; the owner moves it, and accepting makes the case", async () => {
    seed()
    await mount()
    const asked = within(cases()).getByText(/Make that its own case/)
    expect(asked.textContent).toContain(W.length(120))
    fireEvent.click(within(cases()).getByRole("button", { name: W.facts.more }))
    expect(asked.textContent).toContain(W.length(125))
    fireEvent.click(
      within(cases()).getByRole("button", { name: W.facts.makeCase })
    )
    expect(M.clockRecords().at(-1)).toMatchObject({
      kind: "answer",
      body: {
        of: "split",
        path: "home/wake/in-bed",
        context: "late-night",
        as: "target",
        minutes: 125,
        usual: 120,
        otherwise: 25,
        decision: "accepted",
      },
    })
    expect(
      within(cases()).getByText(
        W.facts.case(
          {
            task: "home/wake/in-bed",
            context: "late-night",
            as: "target",
            minutes: 125,
          },
          SEED_TREE
        )
      )
    ).toBeTruthy()
    expect(within(cases()).queryByText(/Make that its own case/)).toBeNull()
  })

  it("not now keeps the decline and asks no more", async () => {
    seed()
    await mount()
    fireEvent.click(
      within(cases()).getByRole("button", { name: W.facts.notNow })
    )
    expect(M.clockRecords().at(-1)).toMatchObject({
      kind: "answer",
      body: { of: "split", decision: "declined", minutes: 120 },
    })
    expect(within(cases()).queryByText(/Make that its own case/)).toBeNull()
  })
})

describe("CLR8: Facts asks to point out a step often left undone, and keeps the answer (C2205)", () => {
  /** Six nights getting ready for bed: a bath each night, teeth on every other. */
  const seed = (): void => {
    const today = dayOf(minuteOf(new Date()))
    let seq = 0
    for (let i = 6; i >= 1; i--) {
      const day = today - i
      const steps =
        i % 2 === 0
          ? (["home/sleep/prepare/teeth", "home/sleep/prepare/bathe"] as const)
          : (["home/sleep/prepare/bathe"] as const)
      steps.forEach((path, k) => {
        const from = day * DAY + 22 * 60 + 6 * k
        seq++
        const record: ClockRecord = {
          id: `r${String(day)}-${String(k)}`,
          kind: "mode",
          day,
          recordedAt: new Date(Date.UTC(2026, 0, 1, 0, 2, seq)).toISOString(),
          body: {
            path,
            from,
            until: from + 5,
            via: "dial",
            recordedAt: from + 5,
            seq,
          },
        }
        expect(M.keepClockRecord(record)).toBe("kept")
      })
    }
  }

  const reminders = (): HTMLElement =>
    screen.getByRole("region", { name: W.facts.reminders })

  it("with nothing to tell, says no step is often left undone", async () => {
    await mount()
    expect(within(reminders()).getByText(W.facts.noReminders)).toBeTruthy()
  })

  it("asks, and pointing it out keeps the answer and lists the step, until it is stopped", async () => {
    seed()
    await mount()
    const p = {
      of: "remind",
      task: "home/sleep/prepare/teeth",
      missed: 3,
      ofRuns: 6,
    } as const
    // Teeth on half the nights; the clothes and the bed on none, asked too.
    const asked = within(reminders()).getByText(W.facts.remind(p, SEED_TREE))
    const card = asked.parentElement
    if (card === null) throw new Error("the proposal has its card")
    fireEvent.click(
      within(card).getByRole("button", { name: W.facts.pointOut })
    )
    expect(M.clockRecords().at(-1)).toMatchObject({
      kind: "answer",
      body: {
        of: "remind",
        path: "home/sleep/prepare/teeth",
        missed: 3,
        ofRuns: 6,
        decision: "accepted",
      },
    })
    expect(screen.getByText(W.facts.remindAccepted(p, SEED_TREE))).toBeTruthy()
    expect(
      within(reminders()).getByText(W.facts.reminder(p.task, SEED_TREE))
    ).toBeTruthy()
    // And stopped again: the owner's later answer, declined.
    fireEvent.click(
      within(reminders()).getByRole("button", {
        name: W.facts.stopPointing(p.task, SEED_TREE),
      })
    )
    expect(M.clockRecords().at(-1)).toMatchObject({
      kind: "answer",
      body: { of: "remind", path: p.task, decision: "declined" },
    })
    expect(
      screen.getByText(W.facts.remindStopped(p.task, SEED_TREE))
    ).toBeTruthy()
    expect(
      within(reminders()).queryByText(W.facts.reminder(p.task, SEED_TREE))
    ).toBeNull()
  })
})
