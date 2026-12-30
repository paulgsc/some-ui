import type { JobBooking } from "@job-desk/booking"
import { bookingId, parseJobBooking, standingBooking } from "@job-desk/booking"
import {
  mailFileName,
  mailFindings,
  parseMailEvent,
  type MailEvent,
} from "@job-desk/mail"
import type { NextStepAnswer } from "@job-desk/next-step"
import samples from "@job-desk/sample.bookings.json"
import type { JobStep, StepState } from "@job-desk/step"
import { bookingBeside, settledIn, stepState } from "@job-desk/step"
import { describe, expect, it } from "vitest"

import appointments from "./fixtures/appointments.json"
import inbox from "./fixtures/inbox.json"

const read = (value: unknown): JobBooking => {
  const parsed = parseJobBooking(JSON.stringify(value))
  if (!parsed.ok) throw new Error(parsed.problem)
  return parsed.value
}
const BOOKINGS = new Map(samples.map((s) => [s.message, read(s.event)]))
const booking = (message: string): JobBooking => {
  const found = BOOKINGS.get(message)
  if (found === undefined) throw new Error(message)
  return found
}
const CONFIRMED = booking("M05 confirmed")
const MOVED = booking("M05 moved")
const OFF = booking("M10 cancelled")
const ASK = CONFIRMED.outcomeId

const settled = (settled: "done" | "lapsed"): JobStep => ({
  schema: "some-ui.job-step/1",
  id: `step-${ASK}`,
  outcomeId: ASK,
  due: "2026-12-30",
  ...(settled === "done" ? { settled, evidence: "completed" } : { settled }),
})
/** Where the step stands by mail alone. */
const stands = (
  ...mail: ReadonlyArray<MailEvent & { outcomeId: string }>
): StepState => stepState(null, settledIn(mail).get(mail[0]!.outcomeId) ?? null)
const on = (day: string | null): StepState => ({
  state: "scheduled",
  on: day,
  by: "signal",
})

describe("some-ui.job-booking/1, what mail says of an appointment (#4550)", () => {
  it("has a sample for each message, ready to put, one file each", () => {
    const text: Readonly<Record<string, string>> = inbox
    const names = [...BOOKINGS].map(([message, event]) => {
      expect(text[message]).toBeDefined()
      expect(mailFindings(event, mailFileName(event))).toEqual([])
      return mailFileName(event)
    })
    expect(new Set(names).size).toBe(samples.length)
  })

  it("stands at the newest by when it was sent, whatever order they came in", () => {
    expect(stands(CONFIRMED)).toEqual(on("2026-12-30"))
    expect(stands(CONFIRMED, MOVED)).toEqual(on("2026-12-31"))
    expect(stands(MOVED, CONFIRMED)).toEqual(on("2026-12-31"))
  })

  it("settles a tie by the greater id, and puts a time it can't read under every other", () => {
    const at = (id: string, sent: string): { id: string; sent: string } => ({
      id,
      sent,
    })
    const [early, late] = ["2026-12-30T09:00:00Z", "2026-12-30T10:00:00Z"]
    const [a, b] = [at("b-18f0a", early), at("b-18f0b", early)]
    // Neither is the form `sent` takes, though `Date.parse` reads both.
    const [x, y] = [
      at("b-18f0y", "2027-02-30T00:00:00Z"),
      at("b-18f0z", "2027-01-01T00:00:00"),
    ]
    expect([x, y].map(({ sent }) => Date.parse(sent))).not.toContain(NaN)
    for (const [these, stands] of [
      [[a, b], b],
      [[at("b-18f0a", late), b], at("b-18f0a", late)],
      [[x, a], a],
      [[x, y], y],
    ] as const) {
      expect(standingBooking(these)).toEqual(stands)
      expect(standingBooking([...these].reverse())).toEqual(stands)
    }
    // A fraction still counts, as an instant.
    const finer = at("b-18f0a", "2026-12-30T10:00:00.5Z")
    expect(standingBooking([finer, at("b-18f0b", late)])).toEqual(finer)
    expect(standingBooking([])).toBeNull()
  })

  it("takes a cancelled appointment off, until a later message sets it again", () => {
    const held = booking("M10 confirmed")
    expect(stands(held, OFF)).toEqual({ state: "cancelled" })
    expect(stands(OFF, held)).toEqual({ state: "cancelled" })
    const again = { ...held, sent: "2026-12-30T18:00:00Z" }
    expect(stands(OFF, again)).toEqual(on("2026-12-31"))
  })

  it("stands over a lapse, never over a step mail showed done, each step on its own", () => {
    expect(stands(settled("lapsed"), CONFIRMED)).toEqual(on("2026-12-30"))
    const scheduled: JobStep = {
      ...settled("lapsed"),
      settled: "scheduled",
      on: "2026-12-29",
      evidence: "invite",
    }
    expect(stands(scheduled, CONFIRMED)).toEqual(on("2026-12-30"))
    expect(stands(settled("done"), CONFIRMED)).toEqual({
      state: "done",
      by: "signal",
    })
    expect(stands(CONFIRMED, OFF)).toEqual(on("2026-12-30"))
  })

  it("stands at the first settlement when mail has no booking, as home keeps it", () => {
    const booked: JobStep = {
      ...settled("lapsed"),
      settled: "scheduled",
      on: "2026-12-29",
      evidence: "invite",
    }
    expect(stands(booked, settled("lapsed"))).toEqual(on("2026-12-29"))
    expect(stands(settled("lapsed"), booked)).toEqual({ state: "lapsed" })
  })

  it("leaves my answer standing, and says beside it what mail has otherwise", () => {
    const mine = (day?: string): NextStepAnswer => ({
      id: "a1",
      outcomeId: ASK,
      at: "2026-12-29T23:00:00Z",
      answer: "scheduled",
      ...(day === undefined ? {} : { on: day }),
    })
    expect(stepState(mine("2026-12-30"), MOVED)).toEqual({
      state: "scheduled",
      on: "2026-12-30",
      by: "owner",
    })
    expect(bookingBeside(mine("2026-12-30"), CONFIRMED)).toBeNull()
    expect(bookingBeside(mine("2026-12-30"), MOVED)).toBe(MOVED)
    expect(bookingBeside(mine(), MOVED)).toBe(MOVED)
    expect(bookingBeside(mine("2026-12-30"), OFF)).toBe(OFF)
    const went: NextStepAnswer = {
      id: "a3",
      outcomeId: ASK,
      at: "2026-12-29T23:00:00Z",
      answer: "go",
    }
    expect(bookingBeside(went, MOVED)).toBe(MOVED)
    // By my own day, whatever zone the message names.
    const far = read({
      ...CONFIRMED,
      appointment: {
        at: {
          day: "2026-12-31",
          time: "07:00",
          until: null,
          zone: "Asia/Seoul",
        },
        mode: null,
        join: null,
        place: null,
      },
    })
    expect(stands(far)).toEqual(on("2026-12-30"))
    expect(bookingBeside(mine("2026-12-30"), far)).toBeNull()
    const undated = read({
      ...CONFIRMED,
      appointment: { at: null, mode: "video", join: null, place: null },
    })
    expect(stands(undated)).toEqual(on(null))
    expect(bookingBeside(mine("2026-12-30"), undated)).toBeNull()
    // Nothing beside an answer that isn't a booking, or beside no answer.
    const done: NextStepAnswer = {
      id: "a2",
      outcomeId: ASK,
      at: "2026-12-29T23:00:00Z",
      answer: "done",
    }
    expect([bookingBeside(done, MOVED), bookingBeside(null, MOVED)]).toEqual([
      null,
      null,
    ])
    expect(bookingBeside(mine("2026-12-30"), settled("lapsed"))).toBeNull()
  })

  it("is refused without each fact there or null, or with an appointment called off", () => {
    if (CONFIRMED.says !== "booked") throw new Error("a booking")
    const { appointment } = CONFIRMED
    const { join: _join, ...missing } = appointment
    for (const part of [
      { appointment: missing },
      { appointment: { ...appointment, join: "http://meet.example" } },
      { appointment: { ...appointment, join: "https:///meet.example" } },
      {
        appointment: {
          ...appointment,
          join: `https://a.example/${"a/".repeat(1024)}`,
        },
      },
      { says: "cancelled" },
      { appointment: undefined },
      { note: "x" },
      // Whole seconds, so home and the phone compare the same instant.
      { sent: "2026-12-30T16:05:00.5Z" },
    ]) {
      expect(parseMailEvent(JSON.stringify({ ...CONFIRMED, ...part })).ok).toBe(
        false
      )
    }
  })

  it("takes and refuses the same appointments as the mailbox, which reads this list too (#4555, gate 6)", () => {
    const takes = (appointment: unknown): boolean =>
      parseJobBooking(JSON.stringify({ ...CONFIRMED, appointment })).ok
    expect(appointments.takes.filter((a) => !takes(a))).toEqual([])
    expect(appointments.refuses.filter(takes)).toEqual([])
  })

  it("is named for its ask and its message, in a zone calendars know", () => {
    const id = bookingId(ASK, "18f0000000000021")
    expect(CONFIRMED.id).toBe(id)
    expect(mailFindings(CONFIRMED, "booking-other.json")).toHaveLength(1)
    for (const wrong of [bookingId(ASK, "18f0-a2"), `booking-${ASK}`, "b"]) {
      const file = { ...CONFIRMED, id: wrong }
      expect(mailFindings(file, `${wrong}.json`)).toHaveLength(1)
    }
    const at = {
      day: "2026-12-30",
      time: "14:00",
      until: null,
      zone: "Pacific/Nowhere",
    }
    const zoned = read({
      ...CONFIRMED,
      appointment: { at, mode: null, join: null, place: null },
    })
    expect(mailFindings(zoned, mailFileName(zoned))).toEqual([
      expect.stringContaining("Pacific/Nowhere is no time zone"),
    ])
    const placed = read({
      ...CONFIRMED,
      appointment: {
        at: null,
        mode: null,
        join: null,
        place: "docs.google.com/file/x",
      },
    })
    expect(mailFindings(placed, mailFileName(placed))).toEqual([
      expect.stringContaining("at appointment.place"),
    ])
  })
})
