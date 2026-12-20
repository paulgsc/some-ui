/**
 * The focus screen's step (RR34): Fold it in waits on a cadence, asks the
 * routine only for one sooner than Monday, and says what keeping the ask
 * came to.
 */
import type { RoundsAsk } from "@rust-rounds/lib/focus"
import { focusRuntime, stepFocus } from "@rust-rounds/lib/week-play/focus"
import { describe, expect, it } from "vitest"

const AT = Date.parse("2026-11-19T18:00:00.000Z")

describe("the focus screen", () => {
  it("folds nothing in before a cadence is picked, nor with no focus open", () => {
    const closed = { draft: null, notice: null }
    expect(stepFocus(closed, { type: "fold" }).state).toBe(closed)
    const open = stepFocus(closed, {
      type: "open",
      week: "2026-w47",
      at: "2026-11-19T18:00:00.000Z",
    }).state
    expect(stepFocus(open, { type: "fold" })).toEqual({
      state: open,
      effects: [],
    })
  })

  it("asks the routine for a sooner cadence, and says when this phone couldn't keep the ask", () => {
    const asked: Array<RoundsAsk> = []
    const focus = focusRuntime(
      "2026-w47",
      () => AT,
      (ask) => {
        asked.push(ask)
        return false
      }
    )
    focus.open()
    focus.dispatch({ type: "cadence", cadence: "in6h" })
    focus.dispatch({ type: "fold" })
    expect(asked.map(({ ask, due }) => [ask, due])).toEqual([
      ["focus", "2026-11-20T00:00:00.000Z"],
    ])
    expect(focus.getSnapshot()).toEqual({ draft: null, notice: "notAsked" })
  })

  it("leaves a focus to Monday's routine without asking", () => {
    const ask = (): boolean => {
      throw new Error("asked")
    }
    const focus = focusRuntime("2026-w47", () => AT, ask)
    focus.open()
    focus.dispatch({ type: "cadence", cadence: "monday" })
    focus.dispatch({ type: "fold" })
    expect(focus.getSnapshot()).toEqual({ draft: null, notice: "monday" })
  })
})
