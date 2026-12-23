/**
 * Practice Home's line for the week (RR13), read lightly from what the
 * week's stores and apps/www's takes desk really write: the same week the
 * screen opens on (`currentWeek`), its deadline and the tickets said, then
 * what was sent, then that it closed and the week whose essay the card then
 * links to (RR17); the rounds' line while no week is held.
 */
import { rustWeekEntry } from "@rust-rounds/entry"
import { WEEK_TAKES_KEY } from "@rust-rounds/lib/play/keys"
import { QUILLMOSS_WEEK } from "@rust-rounds/lib/sample-week"
import { CARD_WORDS } from "@rust-rounds/lib/week-play/card-words"
import { currentWeek, weekBefore } from "@rust-rounds/lib/week-play/runtime"
import { weeksSent } from "@rust-rounds/lib/week-play/store"
import type { HeldWeek } from "@rust-rounds/lib/weeks"
import { keptWeeks } from "@rust-rounds/lib/weeks"
import { inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

const held = (id: string, opens: string): HeldWeek => ({
  week: { ...QUILLMOSS_WEEK, id, opens },
  sha256: "a",
  runs: {},
  ended: [],
})

const W46 = held("2026-w46", QUILLMOSS_WEEK.opens)
const W47 = held("2026-w47", "2026-11-16T00:00:00-08:00")
const MID_46 = Date.parse("2026-11-11T18:00:00Z")

/** A take on the desk as apps/www's `lib/takes-desk` keeps it. */
const take = (line: string, over: object = {}): object => ({
  id: line,
  line,
  takenAt: MID_46,
  durationMs: 3_000,
  mimeType: "audio/webm",
  waits: true,
  ...over,
})

describe("the week just before (RR40, C2758)", () => {
  it("is the calendar week before, whatever order they are held in", () => {
    expect(weekBefore([W47, W46], W47)).toBe(W46)
    expect(weekBefore([W46, W47], W47)).toBe(W46)
  })

  it("is none when that week isn't held: an older one is not last week", () => {
    const w48 = held("2026-w48", "2026-11-23T00:00:00-08:00")
    expect(weekBefore([w48, W46], w48)).toBeNull()
    expect(weekBefore([W47, W46], W46)).toBeNull()
  })

  it("crosses a change of the clocks, either way", () => {
    const w44 = held("2026-w44", "2026-10-26T00:00:00-07:00")
    const w45 = held("2026-w45", "2026-11-02T00:00:00-08:00")
    expect(weekBefore([w45, w44], w45)).toBe(w44)
    const w10 = held("2026-w10", "2026-03-02T00:00:00-08:00")
    const w11 = held("2026-w11", "2026-03-09T00:00:00-07:00")
    expect(weekBefore([w11, w10], w11)).toBe(w10)
  })

  it("crosses the year, a year of 53 weeks too", () => {
    const w53 = held("2026-w53", "2026-12-28T00:00:00-08:00")
    const w01 = held("2027-w01", "2027-01-04T00:00:00-08:00")
    expect(weekBefore([w01, w53], w01)).toBe(w53)
  })
})

describe("Practice Home's line for the week (RR13)", () => {
  it("is null while the phone holds no week", () => {
    expect(rustWeekEntry(inMemoryStorage(), MID_46)).toBeNull()
  })

  it("names the week the screen opens on, its deadline, and the tickets said", () => {
    const storage = inMemoryStorage()
    // Stored newest first, as an exchange reads them.
    keptWeeks(storage).hold({ weeks: [W47, W46], unread: [] })
    storage.setItem(
      WEEK_TAKES_KEY,
      JSON.stringify([
        take("2026-w46:QM-311"),
        take("2026-w46:QM-312", { standing: "earlier" }),
        take("2026-w46:PASTE:2026-11-11T18:00:00.000Z"),
      ])
    )
    expect(currentWeek([W47, W46], MID_46)).toBe(W46)
    expect(rustWeekEntry(storage, MID_46)).toEqual({
      line: CARD_WORDS.open(W46.week, 1, 3),
      essay: null,
    })
    // Before either opens, the one that opens first.
    const before = Date.parse("2026-11-01T00:00:00Z")
    expect(currentWeek([W47, W46], before)).toBe(W46)
    expect(rustWeekEntry(storage, before)?.line).toBe(
      CARD_WORDS.open(W46.week, 1, 3)
    )
  })

  it("counts a ticket answered by several points once, said, sent and closed (TC1)", () => {
    const storage = inMemoryStorage()
    keptWeeks(storage).hold({ weeks: [W46], unread: [] })
    storage.setItem(
      WEEK_TAKES_KEY,
      JSON.stringify([
        take("2026-w46:QM-311:1"),
        take("2026-w46:QM-311:2"),
        take("2026-w46:QM-311"),
        take("2026-w46:QM-312:1"),
        // Superseded, for something else, or another week's: none counts.
        take("2026-w46:QM-313:1", { standing: "earlier" }),
        take("2026-w46:QM-313:read:friction"),
        take("2026-w46:QM-313:reading:1:2026-11-11T18:00:00.000Z"),
        take("2026-w46:opening:1"),
        take("2026-w45:QM-313:1"),
      ])
    )
    expect(rustWeekEntry(storage, MID_46)?.line).toBe(
      CARD_WORDS.open(W46.week, 2, 3)
    )
    weeksSent(storage).keep(() => [
      {
        week: "2026-w46",
        at: "2026-11-12T00:00:00.000Z",
        answers: [
          { ticket: "QM-311", point: 1, take: "t", recordedAt: "x" },
          { ticket: "QM-311", point: 2, take: "u", recordedAt: "x" },
          { ticket: "QM-312", take: "v", recordedAt: "x" },
        ],
        passed: ["QM-313"],
      },
    ])
    expect(rustWeekEntry(storage, MID_46)?.line).toBe(
      CARD_WORDS.sent(W46.week, 2, 3)
    )
    const after = Date.parse(QUILLMOSS_WEEK.due) + 60_000
    expect(rustWeekEntry(storage, after)?.line).toBe(
      CARD_WORDS.closedSent(W46.week, 2, 3)
    )
  })

  it("gives a week with no company its card too (C2543)", () => {
    const { company: _company, ...ownCode } = QUILLMOSS_WEEK
    const storage = inMemoryStorage()
    const week: HeldWeek = { ...W46, week: ownCode }
    keptWeeks(storage).hold({ weeks: [week], unread: [] })
    expect(rustWeekEntry(storage, MID_46)).toEqual({
      line: CARD_WORDS.open(week.week, 0, 3),
      essay: null,
    })
  })

  it("says what was sent, then that the week closed, from the last send by the deadline", () => {
    const storage = inMemoryStorage()
    keptWeeks(storage).hold({ weeks: [W46], unread: [] })
    const after = Date.parse(QUILLMOSS_WEEK.due) + 60_000
    expect(rustWeekEntry(storage, after)).toEqual({
      line: CARD_WORDS.closed(W46.week),
      essay: "2026-w46",
    })
    weeksSent(storage).keep(() => [
      {
        week: "2026-w46",
        at: "2026-11-12T00:00:00.000Z",
        answers: [{ ticket: "QM-311", take: "t", recordedAt: "x" }],
        passed: ["QM-312", "QM-313"],
      },
    ])
    expect(rustWeekEntry(storage, MID_46)).toEqual({
      line: CARD_WORDS.sent(W46.week, 1, 3),
      essay: null,
    })
    // Sent again, the last send by the deadline is what the card says (RR22);
    // one stamped after it never counts.
    weeksSent(storage).keep((kept) => [
      ...kept,
      {
        week: "2026-w46",
        at: "2026-11-13T00:00:00.000Z",
        answers: [
          { ticket: "QM-311", take: "t", recordedAt: "x" },
          { ticket: "QM-312", take: "u", recordedAt: "y" },
        ],
        passed: ["QM-313"],
      },
      {
        week: "2026-w46",
        at: new Date(after).toISOString(),
        answers: [],
        passed: ["QM-311", "QM-312", "QM-313"],
      },
    ])
    expect(rustWeekEntry(storage, MID_46)?.line).toBe(
      CARD_WORDS.sent(W46.week, 2, 3)
    )
    expect(rustWeekEntry(storage, after)).toEqual({
      line: CARD_WORDS.closedSent(W46.week, 2, 3),
      essay: "2026-w46",
    })
  })
})
