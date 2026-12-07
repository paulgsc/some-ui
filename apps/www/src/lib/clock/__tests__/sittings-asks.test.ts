import { describe, expect, it } from "vitest"

import { WEEKS_SHOWN } from "@/lib/clock/over-time"
import type { ClockPolicy } from "@/lib/clock/policy"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import {
  affordanceGroups,
  ASKED_MAX,
  firstDayRead,
  halves,
  leftsAsk,
  windowsOf,
} from "@/lib/clock/sittings-asks"
import { instantOf, minuteOf } from "@/lib/clock/time"
import { DAY, dayOf } from "@/lib/clock/types"
import { leftsPath } from "@/lib/home-link/app-event-lefts"

const DAY_MS = 86_400_000
/** Home's longest window. */
const HOME_MAX_MS = 35 * DAY_MS

const withZone = <T>(zone: string, run: () => T): T => {
  const was = process.env.TZ
  process.env.TZ = zone
  try {
    return run()
  } finally {
    if (was === undefined) delete process.env.TZ
    else process.env.TZ = was
  }
}

describe("CLS3: Clock reads home's lefts in windows home takes", () => {
  it.each([
    ["a Monday morning", "2026-12-07T00:05:00"],
    ["a Sunday night", "2026-12-13T23:59:00"],
    ["the week the clocks went back", "2026-11-04T12:00:00"],
    ["the week the clocks went forward", "2026-03-12T12:00:00"],
    [
      "a day whose first window holds a change of the clocks",
      "2026-12-01T12:00:00",
    ],
  ])(
    "covers every day Clock shows on %s, once, in windows of at most 35 days",
    (_, local) => {
      withZone("America/New_York", () => {
        const now = new Date(local)
        const today = dayOf(minuteOf(now))
        const windows = windowsOf(today, now.getTime())
        const first = firstDayRead(today)
        expect(first).toBe(today - (today % 7) - 7 * (WEEKS_SHOWN - 1))
        // The read starts the day before, for a sitting across its midnight.
        expect(windows[0]?.fromMs).toBe(instantOf((first - 1) * DAY).getTime())
        expect(windows.at(-1)?.toMs).toBe(now.getTime())
        expect(windows.length).toBeLessThanOrEqual(2)
        for (const w of windows)
          expect(w.toMs - w.fromMs).toBeLessThanOrEqual(HOME_MAX_MS)
        expect(windows.slice(1).map((w) => w.fromMs)).toEqual(
          windows.slice(0, -1).map((w) => w.toMs + 1)
        )
      })
    }
  )

  it("asks each affordance the policy's sources name once, at most 16 a read", () => {
    const named = Object.values(CLOCK_POLICY.sources).flat()
    const groups = affordanceGroups(CLOCK_POLICY)
    expect(groups.flat()).toHaveLength(
      new Set(named.map((s) => JSON.stringify(s))).size
    )
    const many: ClockPolicy = {
      ...CLOCK_POLICY,
      sources: {
        ...CLOCK_POLICY.sources,
        topik: Array.from({ length: 20 }, (_, i) => ({
          pipeline: "topik",
          affordance: `a${String(i)}`,
          surface: "apk" as const,
        })),
      },
    }
    const split = affordanceGroups(many)
    expect(split.every((g) => g.length <= ASKED_MAX)).toBe(true)
    expect(split.flat().length).toBeGreaterThan(ASKED_MAX)
  })

  it("names each affordance as home reads it, the window's ends in UTC", () => {
    const ask = leftsAsk(
      { fromMs: Date.UTC(2026, 11, 1), toMs: Date.UTC(2026, 11, 2) - 1 },
      [{ pipeline: "topik", affordance: "ready-set", surface: "apk" }]
    )
    const query = new URLSearchParams(leftsPath(ask).split("?")[1])
    expect(query.get("from")).toBe("2026-12-01T00:00:00.000Z")
    expect(query.get("to")).toBe("2026-12-01T23:59:59.999Z")
    expect(query.getAll("affordance")).toEqual(["topik.ready-set.apk"])
  })

  it("halves a window into two that meet without overlap, down to an hour", () => {
    const window = { fromMs: 0, toMs: 4 * 3_600_000 }
    const split = halves(window)
    expect(split).not.toBeNull()
    const [early, late] = split ?? []
    expect(early?.fromMs).toBe(0)
    expect(late?.fromMs).toBe((early?.toMs ?? 0) + 1)
    expect(late?.toMs).toBe(window.toMs)
    expect(halves({ fromMs: 0, toMs: 3_600_000 })).toBeNull()
  })
})
