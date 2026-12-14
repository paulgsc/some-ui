import { describe, expect, it } from "vitest"

import { stepSwitch, SWITCH_START } from "@/lib/device-signals/switch"

describe("the wake alarm switch", () => {
  const shown = stepSwitch(SWITCH_START, {
    type: "read",
    on: false,
    sentClosedAt: null,
  })

  it("shows what the phone read", () => {
    expect(shown).toEqual({
      at: "shown",
      on: false,
      sentClosedAt: null,
      problem: null,
    })
  })

  it("turns, then shows what was turned", () => {
    const turning = stepSwitch(shown, { type: "turn" })
    expect(turning.at).toBe("turning")
    expect(stepSwitch(turning, { type: "turn" })).toBe(turning)
    expect(stepSwitch(turning, { type: "turned", on: true })).toMatchObject({
      at: "shown",
      on: true,
    })
  })

  it("keeps a turn under way over a read that lands during it", () => {
    const turning = stepSwitch(shown, { type: "turn" })
    expect(
      stepSwitch(turning, { type: "read", on: false, sentClosedAt: 5 })
    ).toBe(turning)
  })

  it("says a failed turn and keeps what was shown", () => {
    const turning = stepSwitch(shown, { type: "turn" })
    expect(
      stepSwitch(turning, { type: "failed", problem: "That didn’t work." })
    ).toEqual({ ...shown, problem: "That didn’t work." })
  })

  it("says the phone couldn't be read, and shows it once it is", () => {
    const unread = stepSwitch(SWITCH_START, {
      type: "failed",
      problem: "No alarm here.",
    })
    expect(unread).toEqual({ at: "unread", problem: "No alarm here." })
    expect(stepSwitch(unread, { type: "turn" })).toBe(unread)
    expect(
      stepSwitch(unread, { type: "read", on: true, sentClosedAt: 1 })
    ).toMatchObject({ at: "shown", on: true, sentClosedAt: 1 })
  })
})
