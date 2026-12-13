/**
 * How far off each guess runs (CLK11, #3714): each learnable number's guess
 * set against what the owner said over it, live or recalled, and the week's
 * bias from its measured guesses (`bias.ts`).
 */
import { describe, expect, it } from "vitest"

import type { Measured } from "@/lib/clock/bias"
import { measure, weeksOf } from "@/lib/clock/bias"
import type { Known } from "@/lib/clock/fold"
import { fold } from "@/lib/clock/fold"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { CheckIn, ClockEvent, Day, Recorded } from "@/lib/clock/types"

import { at, facts, said } from "./world"

const P = CLOCK_POLICY
const TUE: Day = 1
const SAT: Day = 5

/** What Clock knows with `checkIns` said and `recorded` by the apps, on the sample week's shifts. */
function known(
  checkIns: ReadonlyArray<CheckIn>,
  recorded: ReadonlyArray<Recorded> = [],
  events: ReadonlyArray<ClockEvent> = []
): Known {
  const k = fold([])
  return {
    ...k,
    facts: facts({ events }),
    happened: { ...k.happened, checkIns, recorded },
  }
}

/** The measured guesses of `param` on `day`, read well after it. */
const on = (
  k: Known,
  day: Day,
  param: Measured["param"]
): ReadonlyArray<Measured> =>
  measure(k, P, at(day + 2, 12), day, day + 1).filter((x) => x.param === param)

describe("CLB1: a work-day night is measured by how long the owner said they slept", () => {
  it("a night recalled the same morning: its length against the guess, weighed as live, its lag kept", () => {
    // Guess for Tuesday: asleep 01:30–07:30 (six hours before a 09:00 shift).
    const night = said({
      from: at(TUE - 1, 23, 30),
      until: at(TUE, 7, 30),
      kind: "sleep",
      recordedAt: at(TUE, 7, 35),
    })
    expect(on(known([night]), TUE, "sleep.workdayMinutes")).toEqual([
      {
        param: "sleep.workdayMinutes",
        day: TUE,
        bias: 120,
        said: "recalled",
        lag: 8 * 60 + 5,
        weight: 1,
      },
    ])
  })

  it("a night recalled days later weighs half", () => {
    const night = said({
      from: at(TUE - 1, 23, 30),
      until: at(TUE, 7, 30),
      kind: "sleep",
      recordedAt: at(TUE + 3, 20),
    })
    expect(on(known([night]), TUE, "sleep.workdayMinutes")[0]?.weight).toBe(
      P.tune.recalledWeight
    )
  })

  it("a night said live ends where the owner next said anything", () => {
    const sleep = said({ from: at(TUE, 0, 30), kind: "sleep" })
    const up = said({ from: at(TUE, 7), kind: "other" })
    expect(on(known([sleep, up]), TUE, "sleep.workdayMinutes")).toEqual([
      expect.objectContaining({ bias: 30, said: "live", lag: null, weight: 1 }),
    ])
  })

  it("past its cap, so long as nothing ended it first: a cap is a guess of the end, not the end", () => {
    // Seven and a half hours: past the before-work cap (six), ended by the owner.
    const sleep = said({ from: at(TUE - 1, 23, 30), kind: "sleep" })
    const up = said({ from: at(TUE, 7), kind: "rest" })
    expect(on(known([sleep, up]), TUE, "sleep.workdayMinutes")[0]?.bias).toBe(
      90
    )
  })

  it("practice an app recorded ends a night said live", () => {
    const sleep = said({ from: at(TUE - 1, 23), kind: "sleep" })
    const session: Recorded = {
      from: at(TUE, 6, 30),
      minutes: 20,
      practice: "topik",
      reached: "finished",
    }
    expect(
      on(known([sleep], [session]), TUE, "sleep.workdayMinutes")[0]?.bias
    ).toBe(90)
  })

  it.each([
    ["nothing said after it", []],
    ["the next thing said only after the drive", [at(TUE, 18)]],
  ])("a night said live with %s has no end said: not measured", (_, next) => {
    const sleep = said({ from: at(TUE, 0), kind: "sleep" })
    const after = next.map((from) => said({ from, kind: "leisure" }))
    expect(on(known([sleep, ...after]), TUE, "sleep.workdayMinutes")).toEqual(
      []
    )
  })

  it("a span said later over part of the night is what holds there", () => {
    const sleep = said({
      from: at(TUE - 1, 23),
      until: at(TUE, 7),
      kind: "sleep",
      recordedAt: at(TUE, 7),
    })
    // Up from 06:00, said later still.
    const up = said({
      from: at(TUE, 6),
      until: at(TUE, 7),
      kind: "other",
      recordedAt: at(TUE, 8),
    })
    expect(on(known([sleep, up]), TUE, "sleep.workdayMinutes")[0]?.bias).toBe(
      60
    )
  })

  it("a guess an event clipped is not measured", () => {
    const night = said({
      from: at(TUE - 1, 23, 30),
      until: at(TUE, 7, 30),
      kind: "sleep",
      recordedAt: at(TUE, 7, 30),
    })
    const event: ClockEvent = {
      id: "e",
      kind: "errand",
      note: "",
      from: at(TUE, 5),
      until: at(TUE, 5, 30),
    }
    expect(
      on(known([night], [], [event]), TUE, "sleep.workdayMinutes")
    ).toEqual([])
  })

  it("a night not yet over is not measured", () => {
    const night = said({
      from: at(TUE - 1, 23, 30),
      until: at(TUE, 7, 30),
      kind: "sleep",
      recordedAt: at(TUE, 7, 30),
    })
    expect(
      measure(known([night]), P, at(TUE, 9), TUE, TUE + 1).filter(
        (x) => x.param === "sleep.workdayMinutes"
      )
    ).toEqual([])
  })
})

describe("CLB1: a night before a day off gives its length and when the owner got up", () => {
  it("measures both against the guess (01:00–08:00)", () => {
    const night = said({
      from: at(SAT, 0),
      until: at(SAT, 9, 30),
      kind: "sleep",
      recordedAt: at(SAT, 10),
    })
    const k = known([night])
    expect(on(k, SAT, "sleep.offMinutes")[0]?.bias).toBe(150)
    expect(on(k, SAT, "sleep.offWake")[0]?.bias).toBe(90)
    expect(on(k, SAT, "sleep.workdayMinutes")).toEqual([])
  })
})

describe("CLB1: only a night said is measured, never a nap or a doze in a night nobody said", () => {
  const offOf = (k: Known): ReadonlyArray<Measured> => [
    ...on(k, SAT, "sleep.offMinutes"),
    ...on(k, SAT, "sleep.offWake"),
  ]

  it.each([
    [
      "only a nap recalled, after the guessed wake",
      [
        said({
          from: at(SAT, 10, 30),
          until: at(SAT, 11, 30),
          kind: "sleep",
          recordedAt: at(SAT, 12),
        }),
      ],
    ],
    [
      "a doze said live late in the guess, the night before it not said",
      [
        said({ from: at(SAT, 6), kind: "sleep" }),
        said({ from: at(SAT, 8), kind: "other" }),
      ],
    ],
  ])("%s: not measured", (_, checkIns) => {
    expect(offOf(known(checkIns))).toEqual([])
  })

  const night = said({
    from: at(SAT, 0),
    until: at(SAT, 9, 30),
    kind: "sleep",
    recordedAt: at(SAT, 10),
  })

  it.each([
    [
      "recalled",
      said({
        from: at(SAT, 10, 30),
        until: at(SAT, 11, 30),
        kind: "sleep",
        recordedAt: at(SAT, 12),
      }),
    ],
    [
      "said live, its end never said",
      said({ from: at(SAT, 10, 30), kind: "sleep" }),
    ],
  ])(
    "a nap %s beside a night said: the night is measured, the nap left out",
    (_, nap) => {
      const k = known([night, nap])
      expect(on(k, SAT, "sleep.offMinutes")[0]?.bias).toBe(150)
      expect(on(k, SAT, "sleep.offWake")[0]?.bias).toBe(90)
    }
  )
})

describe("CLB1: a night is measured by its core, a later bedtime or an earlier wake included", () => {
  /** A sleep recalled from `from` to `until`, said five minutes after it ended. */
  const slept = (from: number, until: number): CheckIn =>
    said({ from, until, kind: "sleep", recordedAt: until + 5 })

  it.each([
    ["a later bedtime, 02:00–07:30", at(TUE, 2), at(TUE, 7, 30), -30],
    ["an earlier wake, 01:30–06:30", at(TUE, 1, 30), at(TUE, 6, 30), -60],
    ["both, 02:30–06:30", at(TUE, 2, 30), at(TUE, 6, 30), -120],
  ])(
    "before a work day (guess 01:30–07:30), %s: measured",
    (_, from, until, bias) => {
      expect(
        on(known([slept(from, until)]), TUE, "sleep.workdayMinutes")
      ).toEqual([expect.objectContaining({ bias })])
    }
  )

  it.each([
    [
      "a later bedtime and wake, 03:00–09:00",
      [slept(at(SAT, 3), at(SAT, 9))],
      -60,
      60,
    ],
    [
      "an earlier wake, 00:30–06:00",
      [slept(at(SAT, 0, 30), at(SAT, 6))],
      -90,
      -120,
    ],
    [
      "sleep said live at 02:00, something else at 09:00",
      [
        said({ from: at(SAT, 2), kind: "sleep" }),
        said({ from: at(SAT, 9), kind: "other" }),
      ],
      0,
      60,
    ],
  ])(
    "before a day off (guess 01:00–08:00), %s: measured",
    (_, checkIns, length, wake) => {
      const k = known(checkIns)
      expect(on(k, SAT, "sleep.offMinutes")[0]?.bias).toBe(length)
      expect(on(k, SAT, "sleep.offWake")[0]?.bias).toBe(wake)
    }
  )

  it.each([
    [
      "a doze of two hours across the middle, 03:00–05:00",
      [slept(at(SAT, 3), at(SAT, 5))],
    ],
    [
      "a run wholly after the middle, 05:00–09:00",
      [slept(at(SAT, 5), at(SAT, 9))],
    ],
    [
      "a night said, then a sleep said live in the guess whose end nobody said",
      [
        slept(at(SAT, 1), at(SAT, 6)),
        said({ from: at(SAT, 7), kind: "sleep" }),
      ],
    ],
    // Runs into the window's start (21:00 Friday): where it began is not seen.
    [
      "a sleep from before the window looked in, 20:00–09:30",
      [slept(at(SAT - 1, 20), at(SAT, 9, 30))],
    ],
  ])("%s: not measured", (_, checkIns) => {
    const k = known(checkIns)
    expect([
      ...on(k, SAT, "sleep.offMinutes"),
      ...on(k, SAT, "sleep.offWake"),
    ]).toEqual([])
  })
})

describe("CLB1: a night broken by a short wake is one night, measured by the time asleep", () => {
  // Before Saturday (guess 01:00–08:00): asleep 23:30–05:00 and 05:20–08:00, up twenty minutes between.
  it.each([
    [
      "said live",
      [
        said({ from: at(SAT - 1, 23, 30), kind: "sleep" }),
        said({ from: at(SAT, 5), kind: "other" }),
        said({ from: at(SAT, 5, 20), kind: "sleep" }),
        said({ from: at(SAT, 8), kind: "other" }),
      ],
    ],
    [
      "recalled in parts",
      [
        said({
          from: at(SAT - 1, 23, 30),
          until: at(SAT, 5),
          kind: "sleep",
          recordedAt: at(SAT, 9),
        }),
        said({
          from: at(SAT, 5, 20),
          until: at(SAT, 8),
          kind: "sleep",
          recordedAt: at(SAT, 9),
        }),
      ],
    ],
  ])(
    "%s: its length is the time asleep, its wake the last part's end",
    (_, checkIns) => {
      const k = known(checkIns)
      expect(on(k, SAT, "sleep.offMinutes")).toEqual([
        expect.objectContaining({ bias: 490 - 420 }),
      ])
      expect(on(k, SAT, "sleep.offWake")).toEqual([
        expect.objectContaining({ bias: 0 }),
      ])
    }
  )

  it("a wake as long as the limit ends the night: the part that meets the guess most is measured", () => {
    // Up 03:00–04:00 (an hour): the night is 04:00–08:00, which is the core.
    const k = known([
      said({ from: at(SAT - 1, 23, 30), kind: "sleep" }),
      said({ from: at(SAT, 3), kind: "other" }),
      said({ from: at(SAT, 3) + P.tune.nightWake, kind: "sleep" }),
      said({ from: at(SAT, 8), kind: "other" }),
    ])
    expect(on(k, SAT, "sleep.offMinutes")[0]?.bias).toBe(240 - 420)
    expect(on(k, SAT, "sleep.offWake")[0]?.bias).toBe(0)
  })
})

describe("CLB1: a recalled span awake that cuts a live night weighs as recalled", () => {
  it("live 00:00–09:00, corrected days later to up at 07:00: measured from the recall, at its weight", () => {
    const k = known([
      said({ from: at(SAT, 0), kind: "sleep" }),
      said({ from: at(SAT, 9), kind: "other" }),
      said({
        from: at(SAT, 7),
        until: at(SAT, 9),
        kind: "other",
        recordedAt: at(SAT + 1, 12),
      }),
    ])
    expect(on(k, SAT, "sleep.offWake")).toEqual([
      expect.objectContaining({
        bias: -60,
        said: "recalled",
        lag: at(SAT + 1, 12) - at(SAT, 7),
        weight: P.tune.recalledWeight,
      }),
    ])
  })

  it("a recalled half hour up inside the night: its length weighs as recalled, its wake as live", () => {
    const k = known([
      said({ from: at(SAT, 0), kind: "sleep" }),
      said({ from: at(SAT, 9), kind: "other" }),
      said({
        from: at(SAT, 7),
        until: at(SAT, 7, 30),
        kind: "other",
        recordedAt: at(SAT + 1, 12),
      }),
    ])
    expect(on(k, SAT, "sleep.offMinutes")).toEqual([
      expect.objectContaining({
        bias: 510 - 420,
        said: "recalled",
        weight: P.tune.recalledWeight,
      }),
    ])
    expect(on(k, SAT, "sleep.offWake")).toEqual([
      expect.objectContaining({ bias: 60, said: "live", weight: 1 }),
    ])
  })
})

describe("CLB1: a night's wake weighs by what said its end", () => {
  it("a sleep recalled days later only at the start: the length weighs as recalled, the wake said live as live", () => {
    const k = known([
      said({
        from: at(SAT - 1, 23),
        until: at(SAT, 0, 30),
        kind: "sleep",
        recordedAt: at(SAT + 1, 12),
      }),
      said({ from: at(SAT, 0, 30), kind: "sleep" }),
      said({ from: at(SAT, 8), kind: "other" }),
    ])
    expect(on(k, SAT, "sleep.offMinutes")).toEqual([
      expect.objectContaining({
        bias: 540 - 420,
        said: "recalled",
        weight: P.tune.recalledWeight,
      }),
    ])
    expect(on(k, SAT, "sleep.offWake")).toEqual([
      expect.objectContaining({ bias: 0, said: "live", weight: 1 }),
    ])
  })

  it("a night recalled whole: its wake weighs as recalled too", () => {
    const k = known([
      said({
        from: at(SAT, 0),
        until: at(SAT, 8),
        kind: "sleep",
        recordedAt: at(SAT + 1, 12),
      }),
    ])
    expect(on(k, SAT, "sleep.offWake")).toEqual([
      expect.objectContaining({
        said: "recalled",
        weight: P.tune.recalledWeight,
      }),
    ])
  })
})

describe("CLB1: a lie-in past the window is looked on to its end", () => {
  const lie = (until: number): CheckIn =>
    said({ from: at(SAT, 2), until, kind: "sleep", recordedAt: until + 30 })

  it("recalled 02:00–12:30: measured, though it runs past the four hours looked after the guess", () => {
    const k = known([lie(at(SAT, 12, 30))])
    expect(on(k, SAT, "sleep.offMinutes")[0]?.bias).toBe(630 - 420)
    expect(on(k, SAT, "sleep.offWake")[0]?.bias).toBe(270)
  })

  it("said live, 02:00 then up at 12:30: measured as the recalled one is", () => {
    const k = known([
      said({ from: at(SAT, 2), kind: "sleep" }),
      said({ from: at(SAT, 12, 30), kind: "other" }),
    ])
    expect(on(k, SAT, "sleep.offMinutes")[0]?.bias).toBe(630 - 420)
    expect(on(k, SAT, "sleep.offWake")[0]?.bias).toBe(270)
  })

  it("still asleep at the longest a night runs: not measured", () => {
    const k = known([lie(at(SAT, 2) + P.tune.longestNight + 60)])
    expect([
      ...on(k, SAT, "sleep.offMinutes"),
      ...on(k, SAT, "sleep.offWake"),
    ]).toEqual([])
  })
})

describe("CLB1: winding down is measured by when the owner said something else", () => {
  it("home after a late shift, the guess past the first bedtime: not measured", () => {
    // Friday 15:15–Saturday 00:15: home at 00:45, Saturday's night guessed from 01:00.
    const k: Known = {
      ...known([
        said({ from: at(SAT, 0, 50), kind: "leisure" }),
        said({ from: at(SAT, 3), kind: "sleep" }),
      ]),
      facts: facts({
        shiftOn: (day) =>
          day === SAT - 1
            ? {
                from: at(SAT - 1, 15, 15),
                until: at(SAT, 0, 15),
                source: "timesheet",
              }
            : null,
      }),
    }
    expect(on(k, SAT - 1, "windDownMinutes")).toEqual([])
  })

  it("home after the next night's guessed start: not measured", () => {
    // Tuesday 14:30–23:00, home at 23:30; Wednesday's 06:00 shift puts its night's guess before that.
    const k: Known = {
      ...known([
        said({ from: at(TUE, 23, 35), kind: "leisure" }),
        said({ from: at(TUE + 1, 5), kind: "other" }),
      ]),
      facts: facts({
        shiftOn: (day) =>
          day === TUE
            ? { from: at(TUE, 14, 30), until: at(TUE, 23), source: "timesheet" }
            : day === TUE + 1
              ? {
                  from: at(TUE + 1, 6),
                  until: at(TUE + 1, 14),
                  source: "timesheet",
                }
              : null,
      }),
    }
    expect(on(k, TUE, "windDownMinutes")).toEqual([])
  })

  // Home at 17:30 after a 09:00–17:00 shift; the guess runs to 18:30.
  it("leisure from getting home until practice said at 19:00: half an hour longer", () => {
    const wind = said({ from: at(TUE, 17, 35), kind: "leisure" })
    const next = said({
      from: at(TUE, 19),
      kind: "practice",
      practice: "topik",
    })
    expect(on(known([wind, next]), TUE, "windDownMinutes")).toEqual([
      expect.objectContaining({ bias: 30, said: "live" }),
    ])
  })

  it.each([
    ["from getting home", at(TUE, 17, 30)],
    ["within half an hour of it", at(TUE, 17, 55)],
  ])("something else said %s is a wind-down of none", (_, from) => {
    const next = said({ from, kind: "other" })
    expect(on(known([next]), TUE, "windDownMinutes")[0]?.bias).toBe(-60)
  })

  it("leisure until sleep said at 23:00: the cap on leisure is a guess of its end, not the end", () => {
    const wind = said({ from: at(TUE, 17, 30), kind: "leisure" })
    const bed = said({ from: at(TUE, 23), kind: "sleep" })
    expect(on(known([wind, bed]), TUE, "windDownMinutes")).toEqual([
      expect.objectContaining({ bias: 270, said: "live" }),
    ])
  })

  it("leisure that runs on over an errand is not measured: a fact cut into it (C1769)", () => {
    const wind = said({ from: at(TUE, 17, 35), kind: "leisure" })
    const bed = said({ from: at(TUE, 23), kind: "sleep" })
    const k = {
      ...known([wind, bed]),
      facts: facts({
        events: [
          {
            id: "e1",
            kind: "errand" as const,
            note: "",
            from: at(TUE, 19),
            until: at(TUE, 20),
          },
        ],
      }),
    }
    expect(on(k, TUE, "windDownMinutes")).toEqual([])
  })

  it.each([
    ["in the shift", "other" as const, at(TUE, 16, 30)],
    ["on the drive home", "drive" as const, at(TUE, 17)],
  ])(
    "something said live %s, before getting home, is no answer about the evening",
    (_, kind, from) => {
      const before = said({ from, kind })
      const wind = said({ from: at(TUE, 17, 35), kind: "leisure" })
      const next = said({
        from: at(TUE, 19),
        kind: "practice",
        practice: "topik",
      })
      expect(on(known([before, wind, next]), TUE, "windDownMinutes")).toEqual([
        expect.objectContaining({ bias: 30, said: "live" }),
      ])
    }
  )

  it("leisure said afterwards over an errand is the owner's account of it, and measured", () => {
    const wind = said({
      from: at(TUE, 17, 30),
      until: at(TUE, 20),
      kind: "leisure",
    })
    const next = said({ from: at(TUE, 20), kind: "other" })
    const k = {
      ...known([wind, next]),
      facts: facts({
        events: [
          {
            id: "e1",
            kind: "errand" as const,
            note: "",
            from: at(TUE, 19),
            until: at(TUE, 19, 30),
          },
        ],
      }),
    }
    expect(on(k, TUE, "windDownMinutes")).toEqual([
      expect.objectContaining({ bias: 90 }),
    ])
  })

  it("leisure said live during an errand, ended within it, is the owner's account of it", () => {
    const before = said({
      from: at(TUE, 17, 30),
      until: at(TUE, 19, 10),
      kind: "leisure",
    })
    const during = said({ from: at(TUE, 19, 10), kind: "leisure" })
    const next = said({ from: at(TUE, 20), kind: "other" })
    const k = {
      ...known([before, during, next]),
      facts: facts({
        events: [
          {
            id: "e1",
            kind: "errand" as const,
            note: "",
            from: at(TUE, 19),
            until: at(TUE, 20),
          },
        ],
      }),
    }
    expect(on(k, TUE, "windDownMinutes")).toEqual([
      expect.objectContaining({ bias: 90 }),
    ])
  })

  it("a second errand of the same name is another fact: leisure said in the first runs into it", () => {
    const before = said({
      from: at(TUE, 17, 30),
      until: at(TUE, 19, 30),
      kind: "leisure",
    })
    const during = said({ from: at(TUE, 19), kind: "leisure" })
    const next = said({ from: at(TUE, 20, 45), kind: "other" })
    const errand = (id: string, from: number, until: number) =>
      ({ id, kind: "errand", note: "", from, until }) as const
    const k = {
      ...known([before, during, next]),
      facts: facts({
        events: [
          errand("e1", at(TUE, 19), at(TUE, 19, 30)),
          errand("e2", at(TUE, 20), at(TUE, 20, 30)),
        ],
      }),
    }
    expect(on(k, TUE, "windDownMinutes")).toEqual([])
  })

  it("leisure said during an errand runs on past it, as said (C1769, C2132), and is measured to the next thing said", () => {
    const before = said({
      from: at(TUE, 17, 30),
      until: at(TUE, 19, 5),
      kind: "leisure",
    })
    const during = said({ from: at(TUE, 19, 5), kind: "leisure" })
    const next = said({ from: at(TUE, 20, 5), kind: "other" })
    const k = {
      ...known([before, during, next]),
      facts: facts({
        events: [
          {
            id: "e1",
            kind: "errand" as const,
            note: "",
            from: at(TUE, 19),
            until: at(TUE, 20),
          },
        ],
      }),
    }
    expect(on(k, TUE, "windDownMinutes")).toEqual([
      expect.objectContaining({ bias: 95 }),
    ])
  })

  it("something else said as an errand begins still ends the wind-down", () => {
    const wind = said({ from: at(TUE, 17, 35), kind: "leisure" })
    const next = said({ from: at(TUE, 19), kind: "other" })
    const k = {
      ...known([wind, next]),
      facts: facts({
        events: [
          {
            id: "e1",
            kind: "errand" as const,
            note: "",
            from: at(TUE, 19),
            until: at(TUE, 20),
          },
        ],
      }),
    }
    expect(on(k, TUE, "windDownMinutes")).toEqual([
      expect.objectContaining({ bias: 30, said: "live" }),
    ])
  })

  it.each([
    ["nothing said", []],
    [
      "only said hours after getting home",
      [said({ from: at(TUE, 20), kind: "leisure" })],
    ],
    [
      "leisure that runs out with nothing after it",
      [said({ from: at(TUE, 17, 30), kind: "leisure" })],
    ],
    // Wednesday's night is guessed from 01:30: past it, the next thing said came after a gap nobody said.
    [
      "leisure with the next thing said only after the night's guessed start",
      [
        said({ from: at(TUE, 17, 30), kind: "leisure" }),
        said({ from: at(TUE + 1, 2), kind: "other" }),
      ],
    ],
  ])("%s: not measured", (_, checkIns) => {
    expect(on(known(checkIns), TUE, "windDownMinutes")).toEqual([])
  })
})

describe("CLB1: a week's bias is the weighted mean of its measured guesses, once it has enough", () => {
  const m = (day: Day, bias: number, weight = 1): Measured => ({
    param: "sleep.workdayMinutes",
    day,
    bias,
    said: weight === 1 ? "live" : "recalled",
    lag: weight === 1 ? null : 3 * 1440,
    weight,
  })

  it("weighs a late recall half, and leaves a week with too few unmeasured", () => {
    const weeks = weeksOf(
      [m(0, 60), m(1, 90, 0.5), m(7, 60)],
      "sleep.workdayMinutes",
      0,
      7,
      P
    )
    expect(weeks).toEqual([
      { start: 0, bias: 70, live: 1, recalled: 1 },
      { start: 7, bias: null, live: 1, recalled: 0 },
    ])
  })
})
