import {
  dayAhead,
  mailtoAddress,
  mailtoOf,
  signalMay,
  taskDueDay,
  taskState,
} from "@core-utils/lib/owed-task"
import { describe, expect, it } from "vitest"

describe("an owed task (#3826)", () => {
  it("is owed with neither my answer nor the signal's", () => {
    expect(taskState(null, null)).toEqual({ state: "owed" })
  })

  it("stands where I put it, over anything the signal showed", () => {
    const lapsed = { settled: "lapsed" } as const
    expect(taskState({ answer: "done" }, lapsed)).toEqual({
      state: "done",
      by: "owner",
    })
    expect(
      taskState({ answer: "scheduled", on: "2026-12-12" }, { settled: "done" })
    ).toEqual({ state: "scheduled", on: "2026-12-12", by: "owner" })
    expect(taskState({ answer: "declined", reason: "pay" }, lapsed)).toEqual({
      state: "declined",
      reason: "pay",
    })
  })

  it("stands where the signal put it when I said nothing", () => {
    expect(taskState(null, { settled: "scheduled" })).toEqual({
      state: "scheduled",
      on: null,
      by: "signal",
    })
    expect(taskState(null, { settled: "done" })).toEqual({
      state: "done",
      by: "signal",
    })
    expect(taskState(null, { settled: "lapsed" })).toEqual({ state: "lapsed" })
    expect(taskState(null, { settled: "cancelled" })).toEqual({
      state: "cancelled",
    })
  })

  it("takes a verdict from the signal only past its day, and a booking any day (#3843)", () => {
    const owed = taskState(null, null)
    expect(signalMay(owed, false, true)).toEqual([
      "scheduled",
      "done",
      "lapsed",
    ])
    expect(signalMay(owed, false, false)).toEqual(["scheduled"])
    const mine = taskState({ answer: "scheduled", on: "2026-12-17" }, null)
    expect(signalMay(mine, false, false)).toEqual(["scheduled"])
    expect(signalMay(mine, false, true)).toEqual(["scheduled", "done"])
    // The signal settles a task once.
    expect(signalMay(mine, true, true)).toEqual([])
    for (const answer of [
      { answer: "done" },
      { answer: "declined", reason: "pay" },
    ] as const) {
      expect(signalMay(taskState(answer, null), false, true)).toEqual([])
    }
  })

  it("is ahead on the day it is scheduled for, else its due day, and behind me once settled (#3844)", () => {
    const due = "2026-12-20"
    expect(dayAhead({ state: "owed" }, due)).toBe(due)
    expect(
      dayAhead({ state: "scheduled", on: "2026-12-15", by: "owner" }, due)
    ).toBe("2026-12-15")
    expect(dayAhead({ state: "scheduled", on: null, by: "signal" }, due)).toBe(
      due
    )
    expect(dayAhead({ state: "owed" }, null)).toBeNull()
    expect(dayAhead({ state: "done", by: "owner" }, due)).toBeNull()
    expect(dayAhead({ state: "declined", reason: "pay" }, due)).toBeNull()
    expect(dayAhead({ state: "lapsed" }, due)).toBeNull()
    expect(dayAhead({ state: "cancelled" }, due)).toBeNull()
  })

  it("falls due on its own day, else the policy's days after it arrived", () => {
    expect(taskDueDay("2026-12-05", "2026-12-01", 14)).toBe("2026-12-05")
    expect(taskDueDay(null, "2026-12-25", 14)).toBe("2027-01-08")
  })

  it("opens a reply addressed and written, line breaks as CRLF", () => {
    expect(
      mailtoOf({
        via: "reply",
        to: "jo+jobs@acme.example",
        subject: "Re: Hi & welcome",
        body: "Yes.\nThanks",
      })
    ).toBe(
      "mailto:jo%2Bjobs@acme.example?subject=Re%3A%20Hi%20%26%20welcome&body=Yes.%0D%0AThanks"
    )
  })

  it("opens a reply cut in the middle of an emoji, in any part of it (ML1)", () => {
    const cut = "🙂".slice(0, 1)
    // And a new message to an address alone.
    expect(mailtoAddress(`jo${cut}@acme.example`)).toBe(
      "mailto:jo%EF%BF%BD@acme.example"
    )
    expect(
      mailtoOf({
        via: "reply",
        to: `jo${cut}@acme.example`,
        subject: `Hi ${cut}`,
        body: `${cut}Thanks 🙂`,
      })
    ).toBe(
      "mailto:jo%EF%BF%BD@acme.example?subject=Hi%20%EF%BF%BD&body=%EF%BF%BDThanks%20%F0%9F%99%82"
    )
  })
})
