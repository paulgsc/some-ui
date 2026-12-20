import { focusRuntime, stepFocus } from "@rust-rounds/lib/week-play/focus"
/**
 * The focus screen's step (RR34): Fold it in waits on a cadence, asks the
 * routine only for one sooner than Monday, and says what keeping the ask
 * came to.
 */
import type { RustAskBody } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

const AT = Date.parse("2026-11-19T18:00:00.000Z")

describe("the focus screen", () => {
  it("folds nothing in before a cadence is picked, nor with no focus open", () => {
    const closed = { draft: null, notice: null }
    expect(
      stepFocus(closed, { type: "fold", at: "2026-11-19T19:00:00.000Z" }).state
    ).toBe(closed)
    const open = stepFocus(closed, {
      type: "open",
      week: "2026-w47",
      at: "2026-11-19T18:00:00.000Z",
    }).state
    expect(
      stepFocus(open, { type: "fold", at: "2026-11-19T19:00:00.000Z" })
    ).toEqual({
      state: open,
      effects: [],
    })
  })

  it("asks the routine for a sooner cadence, and says when this phone couldn't keep the ask", () => {
    const asked: Array<RustAskBody> = []
    let now = AT
    const focus = focusRuntime(
      "2026-w47",
      () => now,
      (ask) => {
        asked.push(ask)
        return false
      }
    )
    focus.open()
    focus.dispatch({ type: "cadence", cadence: "in6h" })
    now = Date.parse("2026-11-19T19:30:00.000Z")
    focus.fold()
    // Six hours from Fold it in, and about the take said when it opened.
    expect(asked).toEqual([
      {
        stamp: "rust-20261119T193000000Z",
        ask: "focus",
        due: "2026-11-20T01:30:00.000Z",
        ref: "2026-w47:FOCUS:2026-11-19T18:00:00.000Z",
      },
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
    focus.fold()
    expect(focus.getSnapshot()).toEqual({ draft: null, notice: "monday" })
  })
})
