/**
 * When a focus is folded in (RR34, C2562): six hours on, the next morning at
 * 06:00 on the owner's clock across a change of offset, or Monday's routine
 * with no ask; and its ask, as the mailbox takes it.
 */
import { askStamp, dueOf, focusAsk } from "@rust-rounds/lib/focus"
import { describe, expect, it } from "vitest"

describe("when a focus is folded in", () => {
  it("is due six hours after it is folded in", () => {
    expect(dueOf("in6h", "2026-11-19T18:00:00.000Z")).toBe(
      "2026-11-20T00:00:00.000Z"
    )
  })

  it("is due at 06:00 Pacific the next day, in standard and daylight time", () => {
    // 10:00 Pacific on Thu 19 Nov (UTC-8): Fri 20 Nov 06:00 is 14:00Z.
    expect(dueOf("tomorrow", "2026-11-19T18:00:00.000Z")).toBe(
      "2026-11-20T14:00:00.000Z"
    )
    // 22:30 Pacific on Sat 31 Oct (UTC-7) is 05:30Z on 1 Nov; the clocks go
    // back that night, so Sun 1 Nov 06:00 is 14:00Z.
    expect(dueOf("tomorrow", "2026-11-01T05:30:00.000Z")).toBe(
      "2026-11-01T14:00:00.000Z"
    )
    // 23:00 Pacific on Sun 19 Jul (UTC-7): Mon 20 Jul 06:00 is 13:00Z.
    expect(dueOf("tomorrow", "2026-07-20T06:00:00.000Z")).toBe(
      "2026-07-20T13:00:00.000Z"
    )
  })

  it("asks nothing for Monday's routine", () => {
    expect(dueOf("monday", "2026-11-19T18:00:00.000Z")).toBeNull()
    expect(
      focusAsk("2026-w47:FOCUS:x", "2026-11-19T18:00:00.000Z", "monday")
    ).toBeNull()
  })

  it("asks by the moment it was said, about the focus take", () => {
    expect(askStamp("2026-11-19T18:00:00.123Z")).toBe(
      "rust-20261119T180000123Z"
    )
    expect(
      focusAsk(
        "2026-w47:FOCUS:2026-11-19T18:00:00.123Z",
        "2026-11-19T18:00:00.123Z",
        "tomorrow"
      )
    ).toEqual({
      stamp: "rust-20261119T180000123Z",
      ask: "focus",
      due: "2026-11-20T14:00:00.000Z",
      ref: "2026-w47:FOCUS:2026-11-19T18:00:00.123Z",
    })
  })
})
