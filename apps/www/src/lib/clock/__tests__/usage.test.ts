import { describe, expect, it } from "vitest"

import { fold } from "@/lib/clock/fold"
import type { ClockRecord } from "@/lib/clock/record"
import { isClockRecord } from "@/lib/clock/record"
import { usageTotals } from "@/lib/clock/usage"

import { ONE_OF_EACH } from "./one-of-each"
import { at } from "./world"

const USAGE = ONE_OF_EACH.find(
  (r): r is Extract<ClockRecord, { kind: "usage" }> => r.kind === "usage"
)
if (USAGE === undefined) throw new Error("ONE_OF_EACH has no usage record")

/** USAGE with its body's fields replaced. */
const withBody = (over: Record<string, unknown>): unknown => ({
  ...USAGE,
  body: { ...USAGE.body, ...over },
})

describe("a stretch of phone use as kept", () => {
  it("is a record the phone and home hold", () => {
    expect(isClockRecord(USAGE)).toBe(true)
  })

  it.each<[string, Record<string, unknown>]>([
    ["no apps", { apps: [] }],
    [
      "more than 24 apps",
      {
        apps: Array.from({ length: 25 }, (_, i) => [`App ${String(i)}`, 1]),
      },
    ],
    [
      "an app named twice",
      {
        apps: [
          ["X", 1],
          ["X", 2],
        ],
      },
    ],
    ["an app with no minutes", { apps: [["X", 0]] }],
    [
      "apps together longer than the stretch",
      {
        apps: [
          ["YouTube", 40],
          ["X", 10],
        ],
      },
    ],
    ["a name past 64 units", { apps: [["x".repeat(65), 1]] }],
    ["a stretch over a day", { until: at(1, 7) + 1441 }],
    ["a stretch that ends before it starts", { until: at(1, 7) }],
  ])("is refused with %s", (_, over) => {
    expect(isClockRecord(withBody(over))).toBe(false)
  })
})

describe("where the phone time went", () => {
  const use = [
    {
      from: at(1, 7),
      until: at(1, 8),
      apps: [
        { name: "YouTube", minutes: 30 },
        { name: "X", minutes: 10 },
      ],
    },
    { from: at(2, 21), until: at(2, 22), apps: [{ name: "X", minutes: 25 }] },
    {
      from: at(9, 9),
      until: at(9, 10),
      apps: [{ name: "Claude", minutes: 50 }],
    },
  ]

  it("sums each app over the days asked, the most first", () => {
    expect(usageTotals(use, 0, 7)).toEqual({
      apps: [
        { name: "X", minutes: 35 },
        { name: "YouTube", minutes: 30 },
      ],
      minutes: 65,
    })
  })

  it("is nothing over days with none", () => {
    expect(usageTotals(use, 3, 9)).toEqual({ apps: [], minutes: 0 })
  })

  it("reads every phone's stretches, this phone's own once", () => {
    const heard = { ...USAGE, id: "u2" }
    const known = fold([USAGE], [], [], [USAGE, heard])
    expect(known.happened.phoneUse).toHaveLength(2)
    expect(known.happened.phoneUse[0]?.apps).toEqual([
      { name: "YouTube", minutes: 32 },
      { name: "X", minutes: 8 },
    ])
  })
})
