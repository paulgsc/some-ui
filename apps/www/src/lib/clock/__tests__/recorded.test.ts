import type { Sitting } from "@some-ui/engagement"
import { findAffordance, PIPELINES } from "@some-ui/engagement"
import { describe, expect, it, onTestFinished } from "vitest"

import { fold } from "@/lib/clock/fold"
import { clockDay } from "@/lib/clock/nudge"
import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import { practiceOn, sessionsOn } from "@/lib/clock/reckon"
import { recordedOf } from "@/lib/clock/recorded"
import { instantOf } from "@/lib/clock/time"
import type { Happened, Minute, Recorded } from "@/lib/clock/types"

import { at, facts, said, world } from "./world"

const MON = 0

/** A sitting of `affordance` from `from` to `until`, ending as `ending` says. */
const sitting = (
  from: Minute,
  until: Minute,
  over: Partial<Sitting> = {}
): Sitting => ({
  pipeline: "rust-rounds",
  affordance: "card",
  surface: "apk",
  from: instantOf(from).toISOString(),
  until: instantOf(until).toISOString(),
  place: "read",
  ending: "part-way",
  ...over,
})

describe("CLS2: Clock's sources", () => {
  it("names only affordances the registry lists, live, each a flow", () => {
    for (const [practice, sources] of Object.entries(CLOCK_POLICY.sources)) {
      expect(sources.length, practice).toBeGreaterThan(0)
      for (const s of sources) {
        const a = findAffordance(PIPELINES, s.pipeline, s.affordance, s.surface)
        expect(a, `${practice}: ${s.pipeline}/${s.affordance}`).toBeDefined()
        expect(a?.retired, s.affordance).toBeUndefined()
        expect(a?.flow, s.affordance).toBeDefined()
      }
    }
  })

  it("gives each affordance to one practice at most", () => {
    const keys = Object.values(CLOCK_POLICY.sources)
      .flat()
      .map((s) => `${s.pipeline}/${s.affordance}/${s.surface}`)
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe("CLS2: sittings as recorded practice", () => {
  it("is the practice its source names, in Clock's minutes through the one it was left", () => {
    expect(
      recordedOf(
        [
          sitting(at(MON, 19), at(MON, 19, 25)),
          sitting(at(MON, 20), at(MON, 20, 5), {
            pipeline: "topik",
            affordance: "ready-set",
            place: "summary",
            ending: "finished",
          }),
          sitting(at(MON, 21), at(MON, 21, 40), {
            pipeline: "jobs",
            affordance: "interview-week",
            ending: "exercised",
          }),
        ],
        CLOCK_POLICY
      )
    ).toEqual([
      {
        from: at(MON, 19),
        minutes: 26,
        practice: "rust-rounds",
        reached: "stayed",
      },
      { from: at(MON, 20), minutes: 6, practice: "topik", reached: "finished" },
      {
        from: at(MON, 21),
        minutes: 41,
        practice: "interview",
        reached: "exercised",
      },
    ])
  })

  it("is stayed from stayedMinutes on, and no practice short of it, when it finished and exercised nothing (C1861)", () => {
    const { stayedMinutes } = CLOCK_POLICY
    const reached = (minutes: number, ending: Sitting["ending"]): string =>
      recordedOf(
        [sitting(at(MON, 19), at(MON, 19, minutes), { ending })],
        CLOCK_POLICY
      )[0]?.reached ?? "none"
    expect(reached(stayedMinutes, "part-way")).toBe("stayed")
    expect(reached(stayedMinutes - 1, "part-way")).toBe("none")
    expect(reached(stayedMinutes - 1, null)).toBe("none")
    expect(reached(1, "exercised")).toBe("exercised")
  })

  it("leaves out a sitting no source names", () => {
    expect(
      recordedOf(
        [
          sitting(at(MON, 19), at(MON, 19, 30), { affordance: "week-ticket" }),
          sitting(at(MON, 19), at(MON, 19, 30), { surface: "web" }),
        ],
        CLOCK_POLICY
      )
    ).toEqual([])
  })
})

describe("CLS2: what Clock reads of recorded practice", () => {
  const recorded = recordedOf(
    [sitting(at(MON, 19, 10), at(MON, 19, 40), { ending: "exercised" })],
    CLOCK_POLICY
  )

  it("fold keeps it as happened", () => {
    expect(fold([], [], recorded).happened.recorded).toEqual(recorded)
    expect(fold([]).happened.recorded).toEqual([])
  })

  it("counts it as done, and it supersedes a check-in of the same practice inside it", () => {
    const checkIn = said({
      from: at(MON, 19),
      until: at(MON, 20),
      kind: "practice",
      practice: "rust-rounds",
    })
    const other = said({
      from: at(MON, 21),
      until: at(MON, 22),
      kind: "practice",
      practice: "topik",
    })
    const happened: Partial<Happened> = {
      ...fold([], [], recorded).happened,
      checkIns: [checkIn, other],
    }
    const w = world(at(MON, 23), happened)
    expect(sessionsOn(MON, w)).toEqual([
      { from: at(MON, 19, 10), practice: "rust-rounds" },
      { from: at(MON, 21), practice: "topik" },
    ])
    const kept = freeze(MON, facts(), CLOCK_POLICY, at(MON, 6))
    expect(practiceOn(kept, w).done).toBe(2)
  })

  it("covers through the minute it was last left, and stays only by its real length", () => {
    const base = Date.parse(instantOf(at(MON, 19, 30)).toISOString())
    const one = (fromS: number, untilS: number): Recorded | undefined =>
      recordedOf(
        [
          {
            ...sitting(at(MON, 19), at(MON, 19)),
            from: new Date(base + fromS * 1000).toISOString(),
            until: new Date(base + untilS * 1000).toISOString(),
            ending: "exercised",
          },
        ],
        CLOCK_POLICY
      ).at(0)
    // 19:30:50 to 19:40:10 covers 19:30 through 19:40.
    expect(one(50, 610)).toMatchObject({ from: at(MON, 19, 30), minutes: 11 })
    // Left exactly at 19:40:00, it still covers that minute.
    expect(one(0, 600)).toMatchObject({ from: at(MON, 19, 30), minutes: 11 })
    // Left the second it began, it covers that one minute.
    expect(one(0, 0)).toMatchObject({ from: at(MON, 19, 30), minutes: 1 })
    const stayed = (seconds: number): number =>
      recordedOf(
        [
          {
            ...sitting(at(MON, 19), at(MON, 19)),
            from: new Date(base).toISOString(),
            until: new Date(base + seconds * 1000).toISOString(),
            ending: null,
          },
        ],
        CLOCK_POLICY
      ).length
    const ten = CLOCK_POLICY.stayedMinutes * 60
    expect(stayed(ten - 30)).toBe(0)
    expect(stayed(ten)).toBe(1)
  })

  it("a sitting only opened is no practice: it neither counts nor supersedes what was said (C1861)", () => {
    const glance = recordedOf(
      [sitting(at(MON, 19, 10), at(MON, 19, 12), { ending: null })],
      CLOCK_POLICY
    )
    expect(glance).toEqual([])
    const checkIn = said({
      from: at(MON, 19),
      until: at(MON, 20),
      kind: "practice",
      practice: "rust-rounds",
    })
    const w = world(at(MON, 23), {
      ...fold([], [], glance).happened,
      checkIns: [checkIn],
    })
    expect(sessionsOn(MON, w)).toEqual([
      { from: at(MON, 19), practice: "rust-rounds" },
    ])
  })

  it("across a change of the clocks, covers the wall's minutes and stays only by its real length", () => {
    // A zone whose clocks spring forward at 07:00Z on 8 March 2026.
    const zone = process.env.TZ
    process.env.TZ = "America/New_York"
    onTestFinished(() => {
      if (zone === undefined) delete process.env.TZ
      else process.env.TZ = zone
    })
    const from = "2026-03-08T06:58:00.000Z"
    const over = (
      minutes: number,
      ending: Sitting["ending"]
    ): Array<Recorded> => [
      ...recordedOf(
        [
          {
            ...sitting(at(MON, 19), at(MON, 19)),
            from,
            until: new Date(Date.parse(from) + minutes * 60_000).toISOString(),
            ending,
          },
        ],
        CLOCK_POLICY
      ),
    ]
    // Six real minutes, 01:58 to 03:04 on the wall: not stayed.
    expect(over(6, null)).toEqual([])
    // Exercised, it covers the wall's 01:58 through 03:04.
    expect(over(6, "exercised").at(0)?.minutes).toBe(67)
  })

  it("marks the reminder's planned hours of its practice done that day", () => {
    // The practice the day's plan has first, recorded that morning.
    const first = clockDay(fold([]), at(MON, 0), CLOCK_POLICY).planned.at(0)
    if (first === undefined) throw new Error("nothing planned")
    const source = CLOCK_POLICY.sources[first.practice][0]
    const done = recordedOf(
      [
        sitting(at(MON, 6), at(MON, 6, 40), {
          ...source,
          ending: "exercised",
        }),
      ],
      CLOCK_POLICY
    )
    const day = clockDay(fold([], [], done), at(MON, 7), CLOCK_POLICY)
    const today = day.planned.filter(
      (p) => p.practice === first.practice && p.at < instantOf(at(MON + 1, 0))
    )
    expect(today.length).toBeGreaterThan(0)
    for (const p of today) expect(p.done).toBe(true)
  })
})
