import { describe, expect, it } from "vitest"

import { tickedRuns } from "."

describe("tickedRuns", () => {
  it("splits at backticked names and gives the message back whole", () => {
    expect(tickedRuns("cannot move out of index of `Vec<Ride>` here")).toEqual([
      { text: "cannot move out of index of ", ticked: false },
      { text: "`Vec<Ride>`", ticked: true },
      { text: " here", ticked: false },
    ])
    for (const text of ["`a` and `b`", "a lone ` tick", "``", "```"]) {
      expect(
        tickedRuns(text)
          .map((run) => run.text)
          .join("")
      ).toBe(text)
    }
  })
})
